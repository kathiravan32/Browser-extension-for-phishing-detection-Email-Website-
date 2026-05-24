document.addEventListener('DOMContentLoaded', () => {
  const threshold = document.getElementById('threshold');
  const notifySusp = document.getElementById('notifySusp');
  const whitelist = document.getElementById('whitelist');
  const saveBtn = document.getElementById('save');
  const status = document.getElementById('status');

  chrome.storage.local.get(['settings'], data => {
    const s = data.settings || { threshold: 60, notifyOnSuspicious: true, whitelist: [] };
    threshold.value = s.threshold;
    notifySusp.checked = !!s.notifyOnSuspicious;
    whitelist.value = (s.whitelist || []).join('\n');
  });

  saveBtn.addEventListener('click', () => {
    const s = { threshold: Number(threshold.value) || 60, notifyOnSuspicious: notifySusp.checked, whitelist: whitelist.value.split(/\r?\n/).map(l=>l.trim()).filter(Boolean) };
    chrome.storage.local.set({ settings: s }, () => {
      status.textContent = 'Saved';
      setTimeout(() => status.textContent = '', 2000);
    });
  });
});
