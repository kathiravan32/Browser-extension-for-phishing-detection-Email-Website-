/* 
   STANDALONE KEYWORD DETECTOR TEST
   Copy-paste this entire script into Chrome DevTools Console on a Gmail email
   to test if keyword detection works at all
*/

console.log("=== PHISHING DETECTOR TEST ===\n");

// The keywords we're looking for
const PHISHING_KEYWORDS = [
  'paypal security', 'bank support team', 'microsoft admin', 'google security alert',
  'it helpdesk', 'you have won', 'claim your reward', 'free gift', 'lottery winner',
  'verify account', 'confirm password', 'update payment', 'unusual activity',
  'urgent action', 'suspended account', 'limited time', 'act now',
  'confirm identity', 'verify password', 'reset password', 'click here',
  'click immediately', 'click below', 'confirm email', 'verify email',
  'update information', 'update details', 'reactivate account', 'activate account',
  'approval needed', 'action required', 'confirm details', 'authorize transaction',
  'billing problem', 'payment failed', 'card declined', 'account locked',
  'account will be', 'disable account', 'we detected', 'suspicious activity',
  'verify identity', 're-enter password', 're-enter credentials', 'confirm access',
  'security verification', 'authenticate now', 'expire', 'expired account'
];

const CRITICAL_KEYWORDS = [
  'verify account', 'confirm password', 'unusual activity', 'suspended account',
  'reactivate account', 'account locked', 'click here', 'click immediately',
  'authorize transaction'
];

// Function 1: Try all Gmail selectors to extract email content
function extractEmailContent() {
  const bodySelectors = [
    '.a3s.aiL', '[data-message-id] .gmail_quote', '[role="main"] .message',
    '.ii', '[data-message-id]', 'div[role="main"]'
  ];
  
  let emailText = '';
  for (const selector of bodySelectors) {
    const element = document.querySelector(selector);
    if (element && element.innerText) {
      console.log(`✅ Found content with selector: ${selector}`);
      emailText += ' ' + element.innerText;
    }
  }
  
  if (!emailText.trim()) {
    console.warn('⚠️ No email content found with standard selectors');
    console.log('Trying document.body as fallback...');
    emailText = document.body.innerText || '';
  }
  
  return emailText;
}

// Function 2: Extract all links
function extractLinks() {
  const links = [];
  document.querySelectorAll('a[href]').forEach(a => {
    if (a.href && a.href.startsWith('http')) {
      links.push(a.href);
    }
  });
  return Array.from(new Set(links));
}

// Function 3: Test keyword matching
function testKeywordMatching(text) {
  const combined = text.toLowerCase();
  
  console.log("\n📊 KEYWORD ANALYSIS:");
  console.log(`Text length: ${combined.length} characters`);
  console.log(`Preview: "${combined.substring(0, 200)}..."\n`);
  
  const foundKeywords = PHISHING_KEYWORDS.filter(kw => combined.includes(kw));
  const criticalFound = CRITICAL_KEYWORDS.filter(kw => combined.includes(kw));
  
  console.log(`Regular keywords found: ${foundKeywords.length}`);
  if (foundKeywords.length > 0) {
    console.log("  Keywords:", foundKeywords);
  }
  
  console.log(`\nCRITICAL keywords found: ${criticalFound.length}`);
  if (criticalFound.length > 0) {
    console.log("  🚨 CRITICAL Keywords:", criticalFound);
  }
  
  // Calculate score
  let score = 0;
  if (foundKeywords.length > 0) score += Math.min(50, foundKeywords.length * 15);
  if (criticalFound.length > 0) score += Math.min(40, criticalFound.length * 20);
  
  console.log(`\n🎯 SCORE: ${score}/100`);
  
  if (score >= 60) {
    console.log("☠️ VERDICT: PHISHING");
  } else if (score >= 30) {
    console.log("⚠️ VERDICT: SUSPICIOUS");
  } else {
    console.log("✅ VERDICT: SAFE");
  }
  
  return { foundKeywords, criticalFound, score };
}

// Run the test
console.log("📧 Extracting email content...\n");
const emailContent = extractEmailContent();

console.log(`\n📍 Found ${emailContent.length} characters\n`);

console.log("🔗 Extracting links...");
const links = extractLinks();
console.log(`Found ${links.length} links`);
if (links.length > 0) {
  links.slice(0, 3).forEach(l => console.log(`  - ${l}`));
}

const result = testKeywordMatching(emailContent);

console.log("\n=== TEST COMPLETE ===");
console.log("\n💡 TIP: Copy the 'emailText' variable and paste it below to inspect:");
console.log("emailText");

// Make data accessible for further inspection
window.testData = {
  emailContent,
  links,
  foundKeywords: result.foundKeywords,
  criticalKeywords: result.criticalFound,
  score: result.score
};

console.log("\nℹ️ Test data saved to: window.testData");
