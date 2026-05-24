# 🧪 KEYWORD DETECTION - DEBUGGING GUIDE

## The Problem
"Keywords are not being detected in Gmail emails"

---

## Step 1: Verify Extension is Loaded ✅

1. Open `chrome://extensions`
2. Find "Phishing Detector"
3. **Ensure it's enabled** (toggle switch ON)
4. **Check for errors** - click "Errors" link if present
5. **Reload** the extension (click reload button)

---

## Step 2: Test with Console Logging 📡

### 2A. On Gmail Page:

1. Go to https://mail.google.com
2. Open DevTools: **F12**
3. Click **Console** tab
4. Look for this message on page load:
   ```
   [Phishing Detector] Content script initialized on Gmail
   ```

   **If NOT visible**:
   - Extension isn't running on Gmail
   - Check manifest.json `matches` field
   - Reload extension and refresh Gmail

---

### 2B. Open a Gmail Email:

1. Open **any Gmail email**
2. In Console, you should see:
   ```
   [Phishing Detector] Analyzing email with X links and Y chars of content
   ```

   **If Y = 0 or message doesn't appear**:
   - Content extraction is failing
   - Go to Step 3 to debug extraction

---

### 2C. With Phishing Keywords:

1. Send yourself an email with these exact words:
   ```
   verify account confirm password unusual activity
   ```

2. Open it, check Console for:
   ```
   [Detector] Found keywords: verify account, confirm password, unusual activity
   [Detector] Score now: 65
   ```

   **If this doesn't appear**:
   - Keywords aren't being matched
   - Go to Step 4

---

## Step 3: Debug Email Content Extraction 🔍

### In DevTools Console (on an open Gmail email):

Run these commands:

**Command A: Test each selector**
```javascript
// Test Gmail email body selector
console.log('Selector .a3s.aiL:', document.querySelector('.a3s.aiL')?.innerText?.length || 'NOT FOUND');
console.log('Selector [data-message-id]:', document.querySelector('[data-message-id]')?.innerText?.length || 'NOT FOUND');
console.log('Selector .ii:', document.querySelector('.ii')?.innerText?.length || 'NOT FOUND');
```

**Expected output**:
```
Selector .a3s.aiL: 450
Selector [data-message-id]: 1200
Selector .ii: 2000
```

**If all show "NOT FOUND"**:
- Gmail updated its DOM structure
- Need to find new selectors (see Step 3B)

**If one shows a number**:
- That selector is working
- Update content_script.js to use that one first

---

### Command B: Find current Gmail email selectors 🎯

Copy-paste this in Console:

```javascript
// Find email container
let emailContainer = document.querySelector('[role="main"]');
console.log('Main container found:', !!emailContainer);

// Try to find email body text
let possibleBodies = document.querySelectorAll('[role="main"] *');
for (let el of possibleBodies) {
  let text = el.innerText;
  if (text && text.includes('verify') || text?.includes('click') || text?.includes('confirm')) {
    console.log('FOUND EMAIL CONTENT:', el.className, el.id, el.tagName);
    console.log('Content preview:', text.substring(0, 200));
    break;
  }
}
```

This will show you which **actual selector** contains the email body in **current Gmail**.

---

## Step 4: Test Keyword Matching Logic 🔎

In DevTools Console:

```javascript
// Simulate detector logic
const PHISHING_KEYWORDS = [
  'verify account', 'confirm password', 'unusual activity',
  'suspended account', 'reactivate account', 'account locked'
];

// Your test email text
const testText = 'Click here to verify your account. Please confirm password immediately.';

// Check if keywords match
const combined = testText.toLowerCase();
const found = PHISHING_KEYWORDS.filter(kw => combined.includes(kw));
console.log('Keywords found:', found);
console.log('Match:', found.length > 0 ? 'YES ✅' : 'NO ❌');
```

**Expected output**:
```
Keywords found: ["verify account", "confirm password"]
Match: YES ✅
```

**If "NO"**:
- Keywords might not match exactly due to punctuation/spacing
- Check email text carefully

---

## Step 5: Check Background Service Worker 🛠️

1. Go to `chrome://extensions`
2. Find "Phishing Detector"
3. Click **"Inspect views: service worker"** (bottom)
4. New DevTools window opens
5. Go to **Console** tab
6. On Gmail, open an email
7. Look for:
   ```
   [Background] Received ANALYZE_URL message for: https://...
   [Background] Analysis result: {risk_score: 45, risk_level: "SUSPICIOUS", reasons: [...]}
   ```

**If messages don't appear**:
- Content script messaging is broken
- Check if chrome.runtime.sendMessage is working

---

## Step 6: Test Full Detection Chain 🔗

Create a test with **ALL components**:

**In Gmail Console (content_script context):**
```javascript
// Simulate what content script does
const emailContent = document.querySelector('.a3s.aiL')?.innerText || 'verify account';
const testLink = 'https://evil.com/verify';

chrome.runtime.sendMessage(
  { type: 'ANALYZE_URL', url: testLink, pageText: emailContent },
  response => {
    console.log('Reply from background:', response);
  }
);
```

**Expected in Service Worker console**:
```
[Background] Received ANALYZE_URL message for: https://evil.com/verify
[Detector] Found keywords: verify account
[Background] Analysis result: {score: 45, level: "SUSPICIOUS", ...}
```

---

## Step 7: Check Browser Logs for Hard Errors 🚨

1. Go to `chrome://extensions`
2. Find "Phishing Detector"
3. **Check the red "Errors" badge**
4. If present, click to see what crashed
5. Common errors:
   - `Cannot read property 'analyzeUrl' of null` → detector.js not loading
   - `Content script timed out` → manifest issues
   - `Invalid URL` → link extraction problems

---

## Common Issues & Fixes

| Issue | Cause | Fix |
|-------|-------|-----|
| `[Phishing Detector] Content script initialized...` doesn't appear | manifest.json issue or extension not loaded | Reload extension (chrome://extensions) |
| Script initialized but no "Analyzing email" message | Email content not found | Run Step 3B to find new Gmail selector |
| Found keywords but no score increase | Keyword matching off by space/punctuation | Check email text in Step 4 |
| Message not reaching background | content_script.js broken | Check background console for errors |
| Background shows 'detector unavailable' | detector.js fetch failed | Check chrome://extensions error log |

---

## Quick Test Email Template 📧

Send yourself this email to test:

**Subject**: Account Verification Needed

**Body**:
```
Dear Customer,

We need you to verify your account immediately.

Please click here to confirm your password and confirm identity.

Your account has been suspended due to unusual activity.

We detected suspicious behavior and need you to reactivate account.

Click immediately to authorize transaction and avoid account locked status.

Thanks,
Support Team
```

This email contains 10+ phishing keywords and should trigger score 85+ (PHISHING level).

---

## Debug Output Reference

**Expected workflow when checking a phishing email**:

```
[Console - Gmail page]
[Phishing Detector] Content script initialized on Gmail
[Phishing Detector] Analyzing email with 2 links and 450 chars of content

[Console - Service Worker]
[Background] Received ANALYZE_URL message for: https://evil.com/verify
[Detector] Found keywords: ["verify account", "confirm password", "click here"]
[Detector] Found CRITICAL keywords: ["verify account", "confirm password", "click here"]
[Detector] Score now: 75
[Background] Analysis result: {
  risk_score: 75,
  risk_level: "PHISHING",
  reasons: ["Phishing keywords detected: ...", "⚠️ CRITICAL KEYWORDS detected: ..."]
}

[Result in Gmail]
🚨 Badge appears in email: "PHISHING DETECTED - Do not open links..."
```

---

## 🎯 Next Steps

1. **Run Step 2A** - Check if content script loads
2. **If not loaded** → Reload extension, check manifest
3. **If loaded but no analyzing** → Run Step 3B for new selectors
4. **If analyzing but no keywords** → Run Step 4 tests
5. **Share console output** - Screenshot of what you see

