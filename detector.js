// detector.js - simple heuristics + optional remote API integration
const SUSPICIOUS_TLDS = ["zip","review","country","tk","ml","cf","gq"];

// ONLY high-confidence phishing keywords - very specific phrases
const PHISHING_KEYWORDS = [
  'paypal security',
  'paypal account',
  'bank of america security',
  'verify your account',
  'confirm your password',
  'confirm your account',
  'verify your password',
  'unusual activity detected',
  'unusual activity on your account',
  'account suspended',
  'account has been suspended',
  'reactivate your account',
  'account will be closed',
  'account will be disabled',
  'verify your identity',
  'click here immediately',
  'click below to',
  'update your payment',
  'billing information',
  'claim your reward',
  'you have won',
  'lottery winner',
  're-enter password',
  'authorize transaction',
  'limited time offer',
  'act now',
  'confirm access',
  'security check'
];

// CRITICAL keywords - very strong indicators of phishing
const CRITICAL_KEYWORDS = [
  'verify your account',
  'confirm your password',
  'unusual activity detected',
  'account suspended',
  'account has been suspended',
  'click here immediately',
  'reactivate your account',
  'authorize transaction'
];

const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'short.link', 'tiny.cc', 'is.gd'];

// Legitimate domains for major brands (to avoid false positives)
const LEGITIMATE_BRANDS = {
  'paypal': ['paypal.com', 'paypalstatus.com'],
  'amazon': ['amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.ca', 'amazon-aws.com'],
  'microsoft': ['microsoft.com', 'outlook.com', 'office.com', 'live.com'],
  'apple': ['apple.com', 'icloud.com'],
  'google': ['google.com', 'gmail.com', 'accounts.google.com'],
  'bank': ['wellsfargo.com', 'bankofamerica.com', 'chase.com', 'citibank.com']
};

// Typosquatter patterns (0=O, 1=I, 5=S, etc.)
const TYPOSQUATTER_PATTERNS = [
  /payp4l|pay p4l|paypa1/i,
  /amaz0n|amb azion|4mazon|amazo n/i,
  /micr0soft|micro5oft|microsoft0/i,
  /g00gle|goog1e|g0ogle/i,
  /fac3b00k|f4cebook/i
];

// Suspicious domain keywords
const SUSPICIOUS_DOMAIN_KEYWORDS = [
  'support-verify',
  'support-confirm',
  'login-verify',
  'account-recovery',
  'security-alert',
  'auth-verify',
  'confirm-identity',
  'verify-account',
  'update-payment',
  'billing-update',
  'secure-verify'
];

function hasIPAddress(hostname) {
  return /(\d{1,3}\.){3}\d{1,3}/.test(hostname);
}

function countSubdomains(hostname) {
  return hostname.split('.').length - 2;
}

function hasPunycode(hostname) {
  return hostname.startsWith('xn--') || hostname.includes('.xn--');
}

// Only flag @ if it's used for URL spoofing (e.g., realbank.com@attacker.com)
function hasURLSpoofing(url) {
  const atIndex = url.indexOf('@');
  if (atIndex === -1) return false;
  
  // Check if @ appears in the authority section (before the path)
  try {
    const u = new URL(url);
    // In legitimate URLs with @ it's rarely in the hostname credentials
    // Phishing uses it like: https://legitimate.com@attacker.com
    return u.hostname.includes('@');
  } catch (e) {
    return false;
  }
}

function hasShortenerURL(url) {
  return URL_SHORTENERS.some(shortener => url.includes(shortener));
}

// Check if domain mimics a legitimate brand with typosquatting
function hasBrandMimicking(hostname) {
  const reasons = [];
  
  for (const [brand, legitimateDomains] of Object.entries(LEGITIMATE_BRANDS)) {
    // Check if hostname contains the brand name
    if (hostname.toLowerCase().includes(brand)) {
      // Check if it's actually the legitimate domain
      const isLegit = legitimateDomains.some(legit => hostname.toLowerCase().includes(legit));
      if (!isLegit) {
        reasons.push(`Mimics "${brand}" brand but not legitimate domain`);
        return { isMimicking: true, reason: reasons[0], brand };
      }
    }
  }
  
  // Check for typosquatting patterns
  for (const pattern of TYPOSQUATTER_PATTERNS) {
    if (pattern.test(hostname)) {
      const match = hostname.match(pattern);
      reasons.push(`Typosquatting attempt detected: "${match[0]}"`);
      return { isMimicking: true, reason: reasons[0], pattern: match[0] };
    }
  }
  
  return { isMimicking: false, reason: null };
}

// Check for suspicious domain structure
function hasSuspiciousDomainStructure(hostname) {
  // Fake support/login domains
  if (/support\-|auth\-|login\-|verify\-|confirm\-|secure\-|account\-/.test(hostname)) {
    const suspiciousKeywords = ['support', 'auth', 'login', 'verify', 'confirm', 'secure', 'account'];
    const foundKeywords = suspiciousKeywords.filter(kw => hostname.includes(kw));
    
    // Only flag if multiple pseudo-legitimate keywords combined oddly
    if (foundKeywords.length > 1 && !hostname.includes('support.')) {
      return { isSuspicious: true, reason: `Fake domain structure: ${hostname}` };
    }
  }
  
  return { isSuspicious: false, reason: null };
}

async function analyzeUrl(url, pageText = '') {
  try {
    const u = new URL(url);
    let score = 0;
    const reasons = [];

    // URL structure indicators
    if (hasIPAddress(u.hostname)) { score += 30; reasons.push('URL contains raw IP'); }
    if (hasPunycode(u.hostname)) { score += 40; reasons.push('Punycode/homograph attempt'); }
    if (hasURLSpoofing(url)) { score += 30; reasons.push('URL spoofing attempt with @'); }
    if (u.hostname.includes('-') && countSubdomains(u.hostname) > 2) { score += 10; reasons.push('Many suspicious subdomains'); }
    if (SUSPICIOUS_TLDS.includes(u.hostname.split('.').pop())) { score += 20; reasons.push('Suspicious TLD'); }
    if (hasShortenerURL(url)) { score += 25; reasons.push('URL shortener (may hide destination)'); }
    if (url.length > 120) { score += 5; reasons.push('Very long URL'); }

    // --- Domain age check (asks local server /whois if available) ---
    try {
      const whoisUrl = `http://127.0.0.1:8000/whois?domain=${encodeURIComponent(u.hostname)}`;
      const whoisResp = await fetch(whoisUrl, { cache: 'no-store' });
      if (whoisResp && whoisResp.ok) {
        const who = await whoisResp.json();
        if (who && typeof who.age_days === 'number' && who.age_days !== null) {
          // treat very young domains as higher risk
          if (who.age_days <= 90) { score += 30; reasons.push(`Newly registered domain (${who.age_days} days)`); }
          else if (who.age_days <= 365) { score += 10; reasons.push(`Relatively young domain (${who.age_days} days)`); }
        }
      }
    } catch (err) {
      // whois endpoint unavailable — ignore and continue with heuristics
    }

    // Check for brand mimicking and typosquatting
    const brandCheck = hasBrandMimicking(u.hostname);
    if (brandCheck.isMimicking) {
      score += 40; // High score for brand spoofing
      reasons.push('🚨 ' + brandCheck.reason);
      console.log('[Detector] Brand mimicking detected:', brandCheck.reason);
    }
    
    // Check for suspicious domain structure
    const domainCheck = hasSuspiciousDomainStructure(u.hostname);
    if (domainCheck.isSuspicious) {
      score += 35;
      reasons.push('⚠️ ' + domainCheck.reason);
      console.log('[Detector] Suspicious domain structure:', domainCheck.reason);
    }

    // check for many encoded chars
    const pct = (url.match(/%[0-9A-Fa-f]{2}/g) || []).length;
    if (pct > 4) { score += 8; reasons.push('URL has many percent-encodings'); }

    // Check content for phishing keywords
    const combined = (url + ' ' + (pageText || '')).toLowerCase();
    
    // Check for CRITICAL phishing keywords first (highest confidence)
    const criticalFound = CRITICAL_KEYWORDS.filter(kw => combined.includes(kw));
    if (criticalFound.length > 0) {
      score += criticalFound.length * 15; // 15 points per critical keyword
      reasons.push('⚠️ HIGH-RISK keywords: ' + criticalFound.join(', '));
      console.log('[Detector] Found CRITICAL keywords:', criticalFound, 'Score now:', score);
    }
    
    // Check for general phishing keywords (lower confidence)
    const foundKeywords = PHISHING_KEYWORDS.filter(kw => 
      combined.includes(kw) && !criticalFound.some(c => kw.includes(c.split(' ')[0]))
    );
    if (foundKeywords.length > 0) {
      score += Math.min(30, foundKeywords.length * 10); // Max 30 points from general keywords
      reasons.push('Suspicious keywords: ' + foundKeywords.join(', '));
      console.log('[Detector] Found keywords:', foundKeywords, 'Score now:', score);
    }

    // normalize score to 0-100
    score = Math.min(100, Math.max(0, score));
    let level = 'SAFE';
    if (score >= 70) level = 'PHISHING';
    else if (score >= 40) level = 'SUSPICIOUS';

    // Optionally call remote API (if available) to refine
    let remote = null;
    try {
      const apiUrl = 'http://127.0.0.1:8000/analyze';
      const resp = await fetch(apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, pageText })
      });
      if (resp.ok) {
        remote = await resp.json();
        if (typeof remote.risk_score === 'number') {
          // blend scores (simple average)
          score = Math.round((score + remote.risk_score) / 2);
          if (remote.risk_level) level = remote.risk_level;
        }
      }
    } catch (e) {
      // remote API unavailable — that's OK, continue with local heuristics
    }

    return { risk_score: score, risk_level: level, reasons, remote };
  } catch (err) {
    return { risk_score: 0, risk_level: 'UNKNOWN', reasons: ['Invalid URL'] };
  }
}

// expose to non-module environments (background/service worker evaluation)
try { if (typeof self !== 'undefined') self.analyzeUrl = analyzeUrl; } catch(e) {}

// do not use ES module exports so this file can be evaluated inside the
// background service worker via `new Function(...)`.


