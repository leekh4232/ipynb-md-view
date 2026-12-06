import { loadSettings, saveSettings } from './settings.js';

const settings = await loadSettings();
for (const key of ['autoOpen', 'teacherMode']) {
  const box = document.getElementById(key);
  box.checked = settings[key];
  box.addEventListener('change', () => saveSettings({ [key]: box.checked }));
}

document.getElementById('open').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
  window.close();
});

document.getElementById('options').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

if (!(await chrome.extension.isAllowedFileSchemeAccess())) {
  document.getElementById('access').hidden = false;
  document.getElementById('details').addEventListener('click', () => {
    chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
  });
}
