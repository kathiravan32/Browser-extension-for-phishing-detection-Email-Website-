// content_script.js - Multi-platform email sender/link checks with visual indicators
function extractEmailContent() {
  // Try to extract email body content from various email platforms
  let emailText = '';
  
  // Gmail selectors (expanded for multiple Gmail DOM variants)
  const gmailSelectors = [
    '.a3s.aiL',
    'div.a3s',
    'div.ii.gt',
    'div.adn',
    '[data-message-id] .gmail_quote',
    '[role="main"] .message',
    '.ii',
    '.aHl',
    '.ajR',        // newer Gmail containers
    '.ha',         // header/above-message containers
    'div[role="main"] .adn .ii'
  ];
  
  // Outlook selectors
  const outlookSelectors = [
    '[aria-label*="message body"]',
    '[role="article"]',
    '.itemBody',
    '.ms-fontColor-neutralPrimary'
  ];
  
  // Yahoo Mail selectors
  const yahooSelectors = [
    '[data-test-id="message-body"]',
    '.msg-content',
    '.message-content'
  ];
  
  // ProtonMail selectors
  const protonSelectors = [
    '[data-testid="message-body"]',
    '.message-body'
  ];
  
  const allSelectors = [...gmailSelectors, ...outlookSelectors, ...yahooSelectors, ...protonSelectors];
  
  // Try all selectors
  for (const selector of allSelectors) {
    const elements = document.querySelectorAll(selector);
    elements.forEach(element => {
      if (element && element.innerText && element.innerText.trim()) {
        emailText += ' ' + element.innerText;
      }
    });
  }
  
  // Fallback: get all visible text within common email containers
  if (!emailText.trim()) {
    const containers = document.querySelectorAll('article, [role="article"], .message, .email-body, [data-message-id]');
    containers.forEach(container => {
      if (container && container.innerText) {
        emailText += ' ' + container.innerText;
      }
    });
  }
  
  // Last resort: get body text if nothing found
  if (!emailText.trim() && document.body) {
    emailText = document.body.innerText || '';
  }
  
  return emailText;
}

function extractSendersAndLinks() {
  const senders = new Set();
  const links = new Set();

  // Extract mailto links (sender emails)
  document.querySelectorAll('a[href^="mailto:"]').forEach(a => {
    const email = a.getAttribute('href').replace('mailto:', '');
    if (email) senders.add(email);
  });

  // Extract all HTTP/HTTPS links from the email
  document.querySelectorAll('a[href]').forEach(a => {
    const href = a.href;
    // Filter out internal email links and keep only actual URLs
    if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
      try {
        new URL(href); // Validate URL
        links.add(href);
      } catch (e) {}
    }
  });

  // Extract emails from known Gmail sender nodes and header containers (more robust)
  const senderSelectors = ['span.gD', '.g2', '.gA .yW', 'span[email]', '[data-hovercard-id]', '.yP', '.yX.xY .yW'];
  document.querySelectorAll(senderSelectors.join(',')).forEach(s => {
    const email = (s.getAttribute && (s.getAttribute('email') || s.getAttribute('data-email'))) || s.innerText || '';
    const cleaned = (email || '').trim();
    if (cleaned && cleaned.includes('@')) senders.add(cleaned.replace(/^"|"$/g, ''));
  });

  // Extract from other common sender containers
  document.querySelectorAll('[data-email], [data-sender], [role="heading"] + div').forEach(el => {
    const text = el.innerText || el.getAttribute('data-email') || el.getAttribute('data-sender');
    if (text && text.includes('@')) {
      senders.add(text.trim());
    }
  });

  // Also extract URLs from text content (in case links aren't clickable)
  const emailContent = extractEmailContent();
  const urlRegex = /https?:\/\/[^
\s<>"]*[^
\s.,;:!?<>"]/g;
  const foundUrls = emailContent.match(urlRegex) || [];
  foundUrls.forEach(url => {
    try { new URL(url); links.add(url); } catch (e) {}
  });

  // Also extract URLs from text content (in case links aren't clickable)
  const emailContent = extractEmailContent();
  const urlRegex = /https?:\/\/[^\s<>"{}|\\^`\[\]]*[^\s.,;:!?<>"{}|\\^`\[\]]/g;
  const foundUrls = emailContent.match(urlRegex) || [];
  foundUrls.forEach(url => {
    try {
      new URL(url);
      links.add(url);
    } catch (e) {}
  });

  return {
    senders: Array.from(senders).slice(0, 20),
    links: Array.from(links).slice(0, 50)
  };
}

function injectEmailBadge(level, score) {
  // Find email containers across different platforms
  const emailContainers = document.querySelectorAll(
    '[role="main"], [role="article"], [data-message-id], .ii, article, .message, ' +
    '[aria-label*="message body"], .itemBody, [data-test-id="message-body"], .msg-content'
  );
  
  if (emailContainers.length === 0) return;
  
  let badgeHTML = '';
  let bgColor = '#4CAF50';
  
  if (level === 'PHISHING') {
    badgeHTML = '🚨 PHISHING DETECTED - Do not open links or provide credentials';
    bgColor = '#FF6B6B';
  } else if (level === 'SUSPICIOUS') {
    badgeHTML = '⚡ SUSPICIOUS - Be cautious with links';
    bgColor = '#FFB84D';
  } else if (level === 'SAFE') {
    badgeHTML = '✅ Email appears safe';
    bgColor = '#4CAF50';
  }
  
  // Inject into the first email container if not already present
  const container = emailContainers[0];
  if (!container || container.querySelector('[data-phishing-detector]')) return;
  
  const badge = document.createElement('div');
  badge.setAttribute('data-phishing-detector', 'true');
  badge.style.cssText = `
    background: ${bgColor};
    color: white;
    padding: 10px 12px;
    border-radius: 6px;
    margin: 8px 0;
    font-weight: 600;
    font-size: 13px;
    border-left: 4px solid #fff;
    box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    display: flex;
    align-items: center;
    gap: 8px;
    z-index: 10000;
  `;
  badge.textContent = badgeHTML;
  
  if (container.firstChild) {
    container.insertBefore(badge, container.firstChild);
  } else {
    container.appendChild(badge);
  }
  
  console.log('[Phishing Detector] Badge injected with level:', level, 'score:', score);
}

async function runChecks() {
  const { senders, links } = extractSendersAndLinks();
  const emailContent = extractEmailContent();
  
  if (!links.length && !emailContent.trim()) {
    console.log('[Phishing Detector] No email content or links found');
    return;
  }
  
  console.log('[Phishing Detector] Analyzing email with', links.length, 'links and', emailContent.length, 'chars of content');
  console.log('[Phishing Detector] Senders found:', senders);
  console.log('[Phishing Detector] Links found:', links.slice(0, 5), links.length > 5 ? `... and ${links.length - 5} more` : '');
  
  let maxRiskLevel = 'SAFE';
  let maxScore = 0;
  const analyzedLinks = [];
  
  // Analyze all links found
  for (const link of links) {
    try {
      const resp = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Analysis timeout')), 10000);
        chrome.runtime.sendMessage(
          { type: 'ANALYZE_URL', url: link, pageText: emailContent },
          (response) => {
            clearTimeout(timeout);
            if (chrome.runtime.lastError) {
              reject(chrome.runtime.lastError);
            } else {
              resolve(response);
            }
          }
        );
      });
      
      if (resp) {
        analyzedLinks.push({ url: link, score: resp.risk_score, level: resp.risk_level });
        
        if (resp.risk_score > maxScore) {
          maxScore = resp.risk_score;
        }
        
        if (resp.risk_level === 'PHISHING') {
          maxRiskLevel = 'PHISHING';
          chrome.runtime.sendMessage({ 
            type: 'PHISHING_FOUND', 
            url: link, 
            score: resp.risk_score 
          }).catch(err => console.error('Failed to send PHISHING_FOUND message:', err));
          break;
        } else if (resp.risk_level === 'SUSPICIOUS' && maxRiskLevel === 'SAFE') {
          maxRiskLevel = 'SUSPICIOUS';
        }
      }
    } catch (error) {
      console.error('[Phishing Detector] Error analyzing link:', link, error);
    }
  }
  
  // Check senders for suspicious patterns
  const suspiciousSender = senders.find(s => 
    /support|security|billing|service|noreply|no-reply|alert|no_reply|notification|donotreply|do-not-reply/.test(
      (s || '').toLowerCase()
    )
  );
  
  if (suspiciousSender && maxRiskLevel !== 'PHISHING') {
    maxRiskLevel = 'SUSPICIOUS';
    chrome.runtime.sendMessage({ 
      type: 'SUSPICIOUS_SENDER', 
      sender: suspiciousSender 
    }).catch(err => console.error('Failed to send SUSPICIOUS_SENDER message:', err));
  }
  
  // Inject visual badge into email
  console.log('[Phishing Detector] Analysis complete - Risk level:', maxRiskLevel, 'Score:', maxScore);
  injectEmailBadge(maxRiskLevel, maxScore);
  
  // Send a summary message to background so the extension can update its badge / notify
  try {
    chrome.runtime.sendMessage({ type: 'EMAIL_ANALYSIS', level: maxRiskLevel, score: maxScore, links: analyzedLinks.slice(0,5) });
  } catch (e) { console.warn('Could not send EMAIL_ANALYSIS message', e); }

  // Log analyzed results
  if (analyzedLinks.length > 0) {
    console.log('[Phishing Detector] Analyzed links:', analyzedLinks);
  }
}

// Run checks after page loads and emails are rendered
console.log('[Phishing Detector] Content script initialized');

// Initial analysis after delay
setTimeout(runChecks, 1500);

// Run again after additional delay to catch slow-loading emails
setTimeout(runChecks, 3000);

// Monitor for DOM changes (email opens, new messages, page navigation)
const observer = new MutationObserver(() => {
  // Debounce to avoid running checks too frequently
  clearTimeout(window.phishingChecksTimeout);
  window.phishingChecksTimeout = setTimeout(runChecks, 800);
});

observer.observe(document.body, { 
  childList: true, 
  subtree: true,
  attributes: true,
  attributeFilter: ['data-message-id', 'aria-expanded', 'data-expanded']
});

// Also listen for keyboard/click events to detect user opening emails
document.addEventListener('click', () => {
  clearTimeout(window.phishingChecksTimeout);
  window.phishingChecksTimeout = setTimeout(runChecks, 600);
}, true);

// Listen for common email platform navigation
window.addEventListener('hashchange', () => {
  console.log('[Phishing Detector] Page URL changed, re-analyzing');
  setTimeout(runChecks, 1000);
});

// Periodic checks every 5 seconds in case mutations aren't caught
setInterval(runChecks, 5000);

console.log('[Phishing Detector] Content script initialized on email platform');
