# Phishing Detector Extension — Complete Guide

A real-time phishing detection browser extension that analyzes URLs, sender behavior, and suspicious patterns using local heuristics and optional ML models.

## Features

✓ **Real-time URL analysis** — examines domain, IP, punycode, suspicious words  
✓ **Local heuristics** + optional remote ML scoring via `/analyze` API  
✓ **Gmail integration** — automatically scans incoming emails for phishing links and suspicious senders  
✓ **Whitelist/blacklist** — manually manage trusted/untrusted domains via popup UI  
✓ **Configurable threshold** — adjust alert sensitivity (0-100) in options  
✓ **User notifications** — alerts on phishing (high risk) and optional suspicious site warnings  
✓ **Report endpoint** — submit suspicious URLs with reasons to logging service  
✓ **Icons** — custom extension icons (16x48x128 SVG)

## Quick Start

### Load the Extension (Chrome/Edge)

1. Open `chrome://extensions` (or `edge://extensions`)
2. Toggle **Developer mode** (top-right corner)
3. Click **Load unpacked**
4. Select the extension folder (where `manifest.json` is located)
5. The Phishing Detector icon appears in your toolbar

### Use the Extension

- **Check Website**: Click the extension icon → click "Check Website" to analyze the current page
- **Manage Domains**: Use "Add domain to whitelist" / "Add domain to blacklist"  
- **Configure**: Right-click extension icon → Options → set threshold and manage whitelist
- **Report Suspicious URLs**: Click extension icon → click "Report Suspicious" to log the URL

## Files & Structure

```
phishing_extension/
├── manifest.json             # Extension metadata & permissions
├── popup.html / popup.js     # Main popup UI (check, whitelist, report)
├── detector.js               # Heuristic analysis engine
├── background.js             # Service worker (background analysis, notifications)
├── content_script.js         # Gmail scanning (links & senders)
├── options.html / options.js # Settings UI (threshold, whitelist)
├── icons/                    # Extension icons (16, 48, 128 SVG)
├── server/                   # Optional Flask API
│   ├── app.py               # /analyze (ML/heuristic) & /report endpoints
│   └── requirements.txt      # Flask, scikit-learn, numpy
├── package.ps1              # PowerShell script to create ZIP
├── README.md                # This file
└── phishing_detector_v1.0.zip # Packaged extension (run package.ps1 to re-create)
```

## Optional: Run Local API Server

The extension will call `http://127.0.0.1:8000/analyze` if available. To set up:

```bash
# Setup virtual environment
python -m venv venv
venv\Scripts\activate          # Windows

# Install dependencies
pip install -r server/requirements.txt

# Run server
python server/app.py
```

Server endpoints:
- **POST /analyze** — `{"url": "...", "pageText": "..."}` → `{"risk_score": 0-100, "risk_level": "SAFE|SUSPICIOUS|PHISHING"}`
- **POST /report** — `{"url": "...", "reason": "...", "timestamp": "..."}` → logs to `reports/phishing_reports.log`

If the server is unavailable, the extension falls back to local heuristics.

## Heuristics Explained

Local analysis scores URLs based on:
- **IP addresses** in hostname (+30 points)
- **Punycode/homograph attacks** (+40 points)
- **Use of @** in URL (+25 points)
- **Suspicious TLDs** (e.g., .zip, .tk) (+20 points)
- **Many subdomains** or odd hyphens (+10 points)
- **Long URLs** or encoded characters (+5-8 points)
- **Suspicious words** (login, verify, secure, etc.) — contextual scoring

**Scoring:**
- 0-29: SAFE (green)
- 30-59: SUSPICIOUS (orange)
- 60-100: PHISHING (red)

## Configuration (Options Page)

Open the options by right-clicking the extension icon and selecting "Options":

- **Alert threshold**: Minimum risk score to trigger notifications (default 60)
- **Notify on suspicious**: Also notify for scores ≥30 (default on)
- **Whitelist**: Hostnames to always trust (one per line)

## Gmail Integration

The content script automatically runs on `https://mail.google.com/*`:
- Extracts all links and mailto senders
- Analyzes each link against heuristics
- Checks for suspicious sender patterns (e.g., "support@", "security@")
- Notifies if phishing links are found

## Packaging & Distribution

To create a distributable ZIP file (after any changes):

```powershell
powershell -ExecutionPolicy Bypass -File package.ps1
```

This generates `phishing_detector_v1.0.zip` containing all essential files.

## ML Model Integration (Optional)

`server/app.py` includes optional scikit-learn integration:
- Builds a lightweight **LogisticRegression** model on startup
- Analyzes URL features (length, % encoding, IP presence, TLD, etc.)
- Scores 0-100; blends with heuristic score
- Falls back to heuristics if scikit-learn unavailable

For production:
- Train on a larger phishing dataset (e.g., PhishTank, URLhaus)
- Use `joblib` to serialize and load a pre-trained model
- Replace the synthetic dataset with real training data

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Extension doesn't appear | Reload page (F5) or check DevTools for errors (Ctrl+Shift+I) |
| Permissions denied | Check `manifest.json` has `"permissions"` and `"host_permissions"` |
| Email analysis not running | Verify Gmail content script matches (check `manifest.json` `content_scripts`) |
| Server not responding | Ensure Flask app is running on `http://127.0.0.1:8000` |
| Whitelist not saving | Check if browser's storage is available (not private mode or blocked) |

## Security Notes

- **Local-first design**: All heuristic analysis runs locally in the browser
- **No data sent** to remote services unless you configure the optional `/analyze` API
- **Report feature**: Sends URL + reason to local `/report` endpoint only
- **Whitelist/blacklist**: Stored locally in `chrome.storage.local`

## Future Enhancements

- Integration with public phishing databases (PhishTank, URLhaus APIs)
- Machine learning model training on real phishing datasets
- Browser extension stores (Chrome Web Store, Edge Add-ons)
- Advanced email header analysis (SPF, DKIM, DMARC)
- Real-time user feedback loop and community reporting

## License

Open source — modify and distribute freely.

---

**Get started:** Load the extension now and visit `chrome://extensions` → Developer mode → Load unpacked!

