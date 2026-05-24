// background.js - service worker for MV3

// Global error handlers to prevent service worker from crashing
self.addEventListener('error', (event) => {
  console.error('Service worker error:', event.error);
  event.preventDefault();
});

self.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  event.preventDefault();
});

// Keep service worker active - declare all event listeners immediately
console.log('[Background] Service worker starting...');

chrome.runtime.onInstalled.addListener(() => {
  console.log('Phishing Detector installed');
  // set default settings if not present
  chrome.storage.local.get(['settings'], data => {
    if (!data.settings) {
      chrome.storage.local.set({ settings: { threshold: 60, notifyOnSuspicious: true, whitelist: [] } });
    }
  });
});

// Keep track of active analysis jobs
const activeJobs = new Set();

function loadSettings() {
  return new Promise(resolve => {
    chrome.storage.local.get(['settings'], data => {
      try {
        resolve(data.settings || { threshold: 60, notifyOnSuspicious: true, whitelist: [] });
      } catch (e) {
        console.error('Error in loadSettings resolve:', e);
        resolve({ threshold: 60, notifyOnSuspicious: true, whitelist: [] });
      }
    });
  });
}

async function analyzeUrlWithDetector(url, pageText = '') {
  try {
    const moduleUrl = chrome.runtime.getURL('detector.js');
    const res = await fetch(moduleUrl);
    if (!res.ok) throw new Error(`Failed to fetch detector: ${res.status}`);
    
    const code = await res.text();
    // evaluate the detector code in a function scope; the file assigns analyzeUrl to self
    const wrapper = new Function(code + '\nreturn self && self.analyzeUrl ? self.analyzeUrl : (typeof analyzeUrl !== "undefined" ? analyzeUrl : null);');
    const analyzeFn = wrapper();
    if (!analyzeFn) {
      console.error('Detector function not found');
      return { risk_score: 0, risk_level: 'UNKNOWN', reasons: ['detector unavailable'] };
    }
    
    const result = await analyzeFn(url, pageText);
    return result || { risk_score: 0, risk_level: 'UNKNOWN', reasons: ['no result'] };
  } catch (e) {
    console.error('Analysis failed:', e);
    return { risk_score: 0, risk_level: 'UNKNOWN', reasons: ['analysis error: ' + e.message] };
  }
}

async function analyzeAndNotify(url, pageText = '') {
  const jobId = Math.random().toString(36).substr(2, 9);
  activeJobs.add(jobId);
  
  try {
    const settings = await loadSettings();
    const result = await analyzeUrlWithDetector(url, pageText);
    const score = result.risk_score || 0;
    const threshold = settings.threshold || 60;

    if (score >= threshold) {
      try {
        await chrome.notifications.create('alert-' + Date.now(), {
          type: 'basic',
          title: 'Phishing Warning',
          message: `High risk detected for ${url} (score ${score})`,
          buttons: [{ title: 'Open' }, { title: 'Ignore' }]
        });
      } catch (err) {
        console.error('Notification failed:', err);
      }
    } else if (settings.notifyOnSuspicious && score >= 30) {
      try {
        await chrome.notifications.create('alert-' + Date.now() + '-susp', {
          type: 'basic',
          title: 'Suspicious Site',
          message: `Potential risk for ${url} (score ${score})`,
          buttons: [{ title: 'Open' }, { title: 'Ignore' }]
        });
      } catch (err) {
        console.error('Notification failed:', err);
      }
    }

    return result;
  } catch (e) {
    console.error('analyzeAndNotify error:', e);
    return { risk_score: 0, risk_level: 'UNKNOWN', reasons: ['error: ' + e.message] };
  } finally {
    activeJobs.delete(jobId);
  }
}

// When a tab finishes loading, run a quick check unless whitelisted
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active && tab.url && tab.url.startsWith('http')) {
    loadSettings().then(settings => {
      try {
        const urlObj = new URL(tab.url);
        if (settings.whitelist && settings.whitelist.includes(urlObj.hostname)) {
          console.log('[Background] URL whitelisted, skipping analysis');
          return;
        }
      } catch (e) {
        console.error('URL whitelist check failed:', e);
      }

      chrome.scripting.executeScript({
        target: { tabId },
        func: () => ({ href: location.href, text: document.body ? document.body.innerText : '' })
      }).then(async (injectionResults) => {
        if (injectionResults && injectionResults[0] && injectionResults[0].result) {
          const data = injectionResults[0].result;
          await analyzeAndNotify(data.href, data.text);
        }
      }).catch(async (error) => {
        console.error('Script injection failed:', error);
        await analyzeAndNotify(tab.url, '');
      });
    }).catch(error => {
      console.error('Failed to load settings:', error);
    });
  }
});

// handle notification button clicks
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (buttonIndex === 0) {
    // Open: open a new tab to let user inspect
    chrome.tabs.create({ url: 'chrome://newtab' });
  }
});

// respond to blacklist/whitelist storage keys
chrome.storage.onChanged.addListener((changes, area) => {
  try {
    if (area === 'local') {
      if (changes.blacklist) console.log('Blacklist updated');
      if (changes.whitelist) console.log('Whitelist updated');
      if (changes.settings) console.log('Settings updated');
    }
  } catch (e) {
    console.error('Storage change handler error:', e);
  }
});

// messages from popup or content script
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  try {
    if (!msg || !msg.type) {
      console.log('[Background] Invalid message received');
      return false;
    }
    
    if (msg.type === 'ANALYZE_URL') {
      console.log('[Background] Received ANALYZE_URL message for:', msg.url);
      analyzeAndNotify(msg.url, msg.pageText || '').then(r => {
        console.log('[Background] Analysis result:', r);
        try {
          sendResponse(r);
        } catch (e) {
          console.error('Error sending response:', e);
        }
      }).catch(e => {
        console.error('[Background] Analysis promise rejected:', e);
        try {
          sendResponse({ risk_score: 0, risk_level: 'UNKNOWN', reasons: ['error'] });
        } catch (err) {
          console.error('Error sending error response:', err);
        }
      });
      return true; // keep channel open for async response
    }

    if (msg.type === 'SUSPICIOUS_SENDER') {
      console.log('[Background] Suspicious sender detected:', msg.sender);
      chrome.notifications.create('sender-' + Date.now(), {
        type: 'basic',
        title: 'Suspicious Sender',
        message: `Suspicious sender: ${msg.sender}`
      }).catch(err => console.error('Notification failed:', err));
      // also set a subtle action badge
      try { chrome.action.setBadgeText({ text: '!' }); chrome.action.setBadgeBackgroundColor({ color: '#FFB84D' }); } catch(e){}
      return true;
    }

    if (msg.type === 'PHISHING_FOUND') {
      console.log('[Background] Phishing link found:', msg.url);
      chrome.notifications.create('phish-' + Date.now(), {
        type: 'basic',
        title: 'Phishing Link Found',
        message: `Detected phishing link: ${msg.url} (score ${msg.score})`
      }).catch(err => console.error('Notification failed:', err));
      try { chrome.action.setBadgeText({ text: '‼' }); chrome.action.setBadgeBackgroundColor({ color: '#FF6B6B' }); } catch(e){}
      return true;
    }

    if (msg.type === 'EMAIL_ANALYSIS') {
      // store last email result and update action badge so user sees automatic scan state
      try {
        const level = msg.level || 'SAFE';
        const score = msg.score || 0;
        chrome.storage.local.set({ lastEmailAnalysis: { level, score, ts: Date.now() } });
        if (level === 'PHISHING') {
          chrome.action.setBadgeText({ text: '‼' });
          chrome.action.setBadgeBackgroundColor({ color: '#FF6B6B' });
        } else if (level === 'SUSPICIOUS') {
          chrome.action.setBadgeText({ text: '!' });
          chrome.action.setBadgeBackgroundColor({ color: '#FFB84D' });
        } else {
          chrome.action.setBadgeText({ text: '' });
        }
      } catch (e) {
        console.error('Failed to update badge for EMAIL_ANALYSIS:', e);
      }
      return true;
    }
    
  } catch (e) {
    console.error('[Background] Critical error in message handler:', e);
    try {
      sendResponse({ error: e.message });
    } catch (err) {
      console.error('Failed to send error response:', err);
    }
  }
  
  return false;
});

console.log('[Background] Service worker initialization complete');
