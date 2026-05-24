const checkBtn = document.getElementById('checkBtn');
const resultEl = document.getElementById('result');
const pasteInput = document.getElementById('pasteInput');
const pasteScanBtn = document.getElementById('pasteScanBtn');

function sendMessageAsync(msg) {
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resp => resolve(resp)));
}

checkBtn.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  resultEl.innerHTML = '<div style="text-align: center; color: #bb86fc;">🔍 Analyzing...</div>';
  try {
    const injection = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => document.body ? document.body.innerText : ''
    });
    const pageText = (injection && injection[0] && injection[0].result) || '';
    const resp = await sendMessageAsync({ type: 'ANALYZE_URL', url: tab.url, pageText });
    if (!resp) throw new Error('No response');
    
    let statusEmoji = '✅';
    let statusText = 'SAFE';
    let statusColor = '#4CAF50';
    let recommendation = 'This website appears safe.';
    
    if (resp.risk_level === 'PHISHING') {
      statusEmoji = '⚠️';
      statusText = 'PHISHING';
      statusColor = '#FF6B6B';
      recommendation = '🚨 This website is likely phishing. Do NOT enter your credentials!';
    } else if (resp.risk_level === 'SUSPICIOUS') {
      statusEmoji = '⚡';
      statusText = 'SUSPICIOUS';
      statusColor = '#FFB84D';
      recommendation = '⚠️ This website may be suspicious. Be cautious.';
    }

    const reasonsList = resp.reasons && resp.reasons.length > 0 
      ? resp.reasons.map(r => `• ${r}`).join('\n')
      : 'No specific warnings detected.';

    // change popup theme and status image
    const body = document.body;
    body.classList.remove('safe','suspicious','phishing');
    body.classList.add(statusText === 'PHISHING' ? 'phishing' : statusText === 'SUSPICIOUS' ? 'suspicious' : 'safe');
    const statusImage = document.getElementById('statusImage');
    if (statusText === 'PHISHING') statusImage.src = 'icons/alert.svg';
    else if (statusText === 'SUSPICIOUS') statusImage.src = 'icons/alert.svg';
    else statusImage.src = 'icons/safe.svg';

    // also scan any links found in page text (useful for emails opened in the browser)
    const urlRegex = /https?:\/\/[\w\-\.\/%\?&=#:;,+~@\[\]]+/gi;
    const foundLinks = (pageText.match(urlRegex) || []).slice(0, 8); // limit to first 8 links
    if (foundLinks.length > 0) {
      const linkAnalyses = await Promise.all(foundLinks.map(l => sendMessageAsync({ type: 'ANALYZE_URL', url: l, pageText: '' })));
      const linkResults = foundLinks.map((l, i) => ({ url: l, report: linkAnalyses[i] }));
      // if any link is higher-risk than the page itself, elevate the UI
      const maxLinkLevel = linkResults.reduce((acc, it) => {
        if (!it.report) return acc;
        if (it.report.risk_level === 'PHISHING') return 'PHISHING';
        if (it.report.risk_level === 'SUSPICIOUS' && acc !== 'PHISHING') return 'SUSPICIOUS';
        return acc;
      }, resp.risk_level || 'SAFE');
      if (maxLinkLevel === 'PHISHING' && statusText !== 'PHISHING') {
        statusEmoji = '⚠️'; statusText = 'PHISHING'; statusColor = '#FF6B6B'; recommendation = '🚨 One or more links in this page/email look malicious.';
        body.classList.remove('safe','suspicious','phishing'); body.classList.add('phishing'); statusImage.src = 'icons/alert.svg';
      } else if (maxLinkLevel === 'SUSPICIOUS' && statusText === 'SAFE') {
        statusEmoji = '⚡'; statusText = 'SUSPICIOUS'; statusColor = '#FFB84D'; recommendation = '⚠️ One or more links look suspicious.';
        body.classList.remove('safe','suspicious','phishing'); body.classList.add('suspicious'); statusImage.src = 'icons/alert.svg';
      }

      // append per-link findings to the reasons list
      const linkDetails = linkResults.map(it => {
        const lvl = it.report ? it.report.risk_level : 'UNKNOWN';
        const score = it.report ? it.report.risk_score : '-';
        const rs = it.report && it.report.reasons && it.report.reasons.length ? it.report.reasons.join('; ') : '';
        return `• ${it.url} — ${lvl} (score: ${score}) ${rs ? '\n    ' + rs : ''}`;
      }).join('\n\n');

      // include link details in the UI
      resultEl.innerHTML = `
      <div style="text-align: center; margin-bottom: 12px;">
        <div style="font-size: 32px; color: ${statusColor};">${statusEmoji}</div>
        <div style="font-size: 16px; font-weight: bold; color: ${statusColor}; margin: 8px 0;">${statusText}</div>
        <div style="font-size: 12px; color: #c0c0c0; white-space: pre-wrap;">${recommendation}</div>
      </div>
      <div style="border-top: 1px solid #bb86fc; padding-top: 8px; font-size: 11px; color: #a0a0a0;">
        <strong>Score:</strong> ${resp.risk_score}/100
        <div style="margin-top: 8px; white-space: pre-wrap; color: #d0d0d0;">${reasonsList}\n\nLinks found:\n${linkDetails}</div>
      </div>
    `;

    } else {
      // no links — render original content (keeps same layout)
      resultEl.innerHTML = `
      <div style="text-align: center; margin-bottom: 12px;">
        <div style="font-size: 32px; color: ${statusColor};">${statusEmoji}</div>
        <div style="font-size: 16px; font-weight: bold; color: ${statusColor}; margin: 8px 0;">${statusText}</div>
        <div style="font-size: 12px; color: #c0c0c0; white-space: pre-wrap;">${recommendation}</div>
      </div>
      <div style="border-top: 1px solid #bb86fc; padding-top: 8px; font-size: 11px; color: #a0a0a0;">
        <strong>Score:</strong> ${resp.risk_score}/100
        <div style="margin-top: 8px; white-space: pre-wrap; color: #d0d0d0;">${reasonsList}</div>
      </div>
    `;
    }
    
    // final styling for the rendered result (each branch above already sets innerHTML)
    resultEl.style.background = `rgba(${statusColor === '#4CAF50' ? '76, 175, 80' : statusColor === '#FF6B6B' ? '255, 107, 107' : '255, 180, 77'}, 0.2)`;
    resultEl.style.borderLeftColor = statusColor;
  } catch (e) {
    resultEl.innerHTML = '<div style="color: #FF6B6B; text-align: center;">❌ Error analyzing page</div>';
  }
});

// handle "Scan Pasted Content" button
pasteScanBtn.addEventListener('click', async () => {
  const text = (pasteInput.value || '').trim();
  if (!text) { alert('Paste email text or a URL to scan'); pasteInput.focus(); return; }
  resultEl.innerHTML = '<div style="text-align: center; color: #bb86fc;">🔍 Scanning pasted content...</div>';

  const urlRegex = /https?:\/\/[\w\-\.\/%\?&=#:;,+~@\[\]]+/gi;
  const foundLinks = (text.match(urlRegex) || []).slice(0, 8);

  try {
    if (foundLinks.length === 1 && /^https?:\/\//i.test(text.trim())) {
      const resp = await sendMessageAsync({ type: 'ANALYZE_URL', url: text.trim(), pageText: '' });
      const reasonsList = resp.reasons && resp.reasons.length > 0 ? resp.reasons.map(r => `• ${r}`).join('\n') : 'No specific warnings detected.';
      const statusColor = resp.risk_level === 'PHISHING' ? '#FF6B6B' : resp.risk_level === 'SUSPICIOUS' ? '#FFB84D' : '#4CAF50';
      const statusEmoji = resp.risk_level === 'PHISHING' ? '⚠️' : resp.risk_level === 'SUSPICIOUS' ? '⚡' : '✅';
      resultEl.innerHTML = `\n      <div style="text-align: center; margin-bottom: 12px;">\n        <div style="font-size: 32px; color: ${statusColor};">${statusEmoji}</div>\n        <div style="font-size: 16px; font-weight: bold; color: ${statusColor}; margin: 8px 0;">${resp.risk_level}</div>\n        <div style="font-size: 12px; color: #c0c0c0; white-space: pre-wrap;">${resp.risk_level === 'PHISHING' ? '🚨 This link looks malicious.' : resp.risk_level === 'SUSPICIOUS' ? '⚠️ This link may be suspicious.' : 'This link appears safe.'}</div>\n      </div>\n      <div style="border-top: 1px solid #bb86fc; padding-top: 8px; font-size: 11px; color: #a0a0a0;">\n        <strong>Score:</strong> ${resp.risk_score}/100\n        <div style="margin-top: 8px; white-space: pre-wrap; color: #d0d0d0;">${reasonsList}</div>\n      </div>\n    `;
      document.body.classList.remove('safe','suspicious','phishing');
      document.body.classList.add(resp.risk_level === 'PHISHING' ? 'phishing' : resp.risk_level === 'SUSPICIOUS' ? 'suspicious' : 'safe');
      document.getElementById('statusImage').src = resp.risk_level === 'PHISHING' || resp.risk_level === 'SUSPICIOUS' ? 'icons/alert.svg' : 'icons/safe.svg';
      return;
    }

    if (foundLinks.length > 0) {
      const linkAnalyses = await Promise.all(foundLinks.map(l => sendMessageAsync({ type: 'ANALYZE_URL', url: l, pageText: '' })));
      const linkResults = foundLinks.map((l, i) => ({ url: l, report: linkAnalyses[i] }));
      const highest = linkResults.reduce((acc, it) => {
        if (!it.report) return acc;
        if (it.report.risk_level === 'PHISHING') return it.report;
        if (it.report.risk_level === 'SUSPICIOUS' && acc.risk_level !== 'PHISHING') return it.report;
        return acc;
      }, { risk_level: 'SAFE', risk_score: 0 });

      const overallLevel = highest.risk_level || 'SAFE';
      const statusColor = overallLevel === 'PHISHING' ? '#FF6B6B' : overallLevel === 'SUSPICIOUS' ? '#FFB84D' : '#4CAF50';
      const statusEmoji = overallLevel === 'PHISHING' ? '⚠️' : overallLevel === 'SUSPICIOUS' ? '⚡' : '✅';
      const linkDetails = linkResults.map(it => {
        const lvl = it.report ? it.report.risk_level : 'UNKNOWN';
        const score = it.report ? it.report.risk_score : '-';
        const rs = it.report && it.report.reasons && it.report.reasons.length ? it.report.reasons.join('; ') : '';
        return `• ${it.url} — ${lvl} (score: ${score}) ${rs ? '\n    ' + rs : ''}`;
      }).join('\n\n');

      resultEl.innerHTML = `\n      <div style="text-align: center; margin-bottom: 12px;">\n        <div style="font-size: 32px; color: ${statusColor};">${statusEmoji}</div>\n        <div style="font-size: 16px; font-weight: bold; color: ${statusColor}; margin: 8px 0;">${overallLevel}</div>\n        <div style="font-size: 12px; color: #c0c0c0; white-space: pre-wrap;">${overallLevel === 'PHISHING' ? '🚨 One or more pasted links look malicious.' : overallLevel === 'SUSPICIOUS' ? '⚠️ One or more pasted links look suspicious.' : 'No high risk links found.'}</div>\n      </div>\n      <div style="border-top: 1px solid #bb86fc; padding-top: 8px; font-size: 11px; color: #a0a0a0;">\n        <strong>Links scanned:</strong> ${foundLinks.length}\n        <div style="margin-top: 8px; white-space: pre-wrap; color: #d0d0d0;">${linkDetails}</div>\n      </div>\n    `;
      document.body.classList.remove('safe','suspicious','phishing');
      document.body.classList.add(overallLevel === 'PHISHING' ? 'phishing' : overallLevel === 'SUSPICIOUS' ? 'suspicious' : 'safe');
      document.getElementById('statusImage').src = overallLevel === 'PHISHING' || overallLevel === 'SUSPICIOUS' ? 'icons/alert.svg' : 'icons/safe.svg';
      return;
    }

    // no explicit links found — analyze pasted text for phishing keywords
    const resp = await sendMessageAsync({ type: 'ANALYZE_URL', url: 'about:blank', pageText: text });
    const reasonsList = resp.reasons && resp.reasons.length > 0 ? resp.reasons.map(r => `• ${r}`).join('\n') : 'No specific warnings detected.';
    const statusColor = resp.risk_level === 'PHISHING' ? '#FF6B6B' : resp.risk_level === 'SUSPICIOUS' ? '#FFB84D' : '#4CAF50';
    const statusEmoji = resp.risk_level === 'PHISHING' ? '⚠️' : resp.risk_level === 'SUSPICIOUS' ? '⚡' : '✅';
    resultEl.innerHTML = `\n      <div style="text-align: center; margin-bottom: 12px;">\n        <div style="font-size: 32px; color: ${statusColor};">${statusEmoji}</div>\n        <div style="font-size: 16px; font-weight: bold; color: ${statusColor}; margin: 8px 0;">${resp.risk_level}</div>\n        <div style="font-size: 12px; color: #c0c0c0; white-space: pre-wrap;">${resp.risk_level === 'PHISHING' ? '🚨 Pasted content contains high-risk indicators.' : resp.risk_level === 'SUSPICIOUS' ? '⚠️ Pasted content contains suspicious indicators.' : 'No high-risk indicators found in pasted content.'}</div>\n      </div>\n      <div style="border-top: 1px solid #bb86fc; padding-top: 8px; font-size: 11px; color: #a0a0a0;">\n        <strong>Score:</strong> ${resp.risk_score}/100\n        <div style="margin-top: 8px; white-space: pre-wrap; color: #d0d0d0;">${reasonsList}</div>\n      </div>\n    `;
    document.body.classList.remove('safe','suspicious','phishing');
    document.body.classList.add(resp.risk_level === 'PHISHING' ? 'phishing' : resp.risk_level === 'SUSPICIOUS' ? 'suspicious' : 'safe');
    document.getElementById('statusImage').src = resp.risk_level === 'PHISHING' || resp.risk_level === 'SUSPICIOUS' ? 'icons/alert.svg' : 'icons/safe.svg';
  } catch (err) {
    resultEl.innerHTML = '<div style="color: #FF6B6B; text-align: center;">❌ Error scanning pasted content</div>';
  }
});

// Domain whitelist/blacklist UI
const whitelistBtn = document.getElementById('whitelistBtn');
const blacklistBtn = document.getElementById('blacklistBtn');
const whitelistList = document.getElementById('whitelistList');
const blacklistList = document.getElementById('blacklistList');
const currentDomainSpan = document.getElementById('currentDomain');

async function refreshLists() {
  const data = await new Promise(r => chrome.storage.local.get(['settings','blacklist','whitelist'], d => r(d)));
  const settings = data.settings || {};
  const wl = data.whitelist || settings.whitelist || [];
  const bl = data.blacklist || [];
  whitelistList.innerHTML = '';
  blacklistList.innerHTML = '';
  bl && bl.forEach(d => {
    const li = document.createElement('li'); li.textContent = d; 
    const btn = document.createElement('button'); btn.textContent = 'Remove';
    btn.addEventListener('click', () => { updateList('blacklist', d, false); });
    li.appendChild(btn);
    blacklistList.appendChild(li);
  });
  wl && wl.forEach(d => {
    const li = document.createElement('li'); li.textContent = d; 
    const btn = document.createElement('button'); btn.textContent = 'Remove';
    btn.addEventListener('click', () => { updateList('whitelist', d, false); });
    li.appendChild(btn);
    whitelistList.appendChild(li);
  });
}

function updateList(key, domain, add=true) {
  chrome.storage.local.get([key], data => {
    const arr = data[key] || [];
    const set = new Set(arr);
    if (add) set.add(domain);
    else set.delete(domain);
    const newArr = Array.from(set);
    chrome.storage.local.set({ [key]: newArr }, refreshLists);
  });
}

async function setCurrentDomain() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  try { const u = new URL(tab.url); currentDomainSpan.textContent = u.hostname; return u.hostname; } catch(e){ currentDomainSpan.textContent='-'; return null; }
}

whitelistBtn.addEventListener('click', async () => {
  const domain = await setCurrentDomain(); if (!domain) return;
  updateList('whitelist', domain, true);
});
blacklistBtn.addEventListener('click', async () => {
  const domain = await setCurrentDomain(); if (!domain) return;
  updateList('blacklist', domain, true);
  // immediate notification when blacklisting current site
  chrome.runtime.sendMessage({ type: 'PHISHING_FOUND', url: domain, score: 100 });
});

setCurrentDomain().then(refreshLists);

// read last automatic email analysis (if any) and update small UI hint
(async function loadLastEmailAnalysis(){
  try {
    const data = await new Promise(r => chrome.storage.local.get(['lastEmailAnalysis'], d => r(d)));
    const last = (data && data.lastEmailAnalysis) || null;
    if (!last) return;
    const statusImage = document.getElementById('statusImage');
    if (last.level === 'PHISHING') {
      statusImage.src = 'icons/alert.svg';
      document.body.classList.add('phishing');
      resultEl.innerText = `Auto-scan: PHISHING detected (score ${last.score}) — open the email to see details.`;
    } else if (last.level === 'SUSPICIOUS') {
      statusImage.src = 'icons/alert.svg';
      document.body.classList.add('suspicious');
      resultEl.innerText = `Auto-scan: Suspicious email detected (score ${last.score}).`;
    } else {
      statusImage.src = 'icons/safe.svg';
      document.body.classList.add('safe');
      // keep resultEl unchanged for manual scans
    }
  } catch (e) { console.warn('Failed to load lastEmailAnalysis:', e); }
})();

// Report button
const reportBtn = document.getElementById('reportBtn');
reportBtn.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  const reason = prompt('Enter reason for report (e.g., phishing, spam, malware):');
  if (!reason) return;
  try {
    await fetch('http://127.0.0.1:8000/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: tab.url, reason, timestamp: new Date().toISOString() })
    });
    alert('URL reported successfully');
  } catch (e) {
    alert('Failed to report: ' + e.message);
  }
});
