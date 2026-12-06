// Opens .ipynb / .md files in the viewer page and prints the viewer to PDF.
import { DEFAULTS } from './settings.js';

const VIEWER = chrome.runtime.getURL('viewer.html');
const SOURCE = /\.(ipynb|md|markdown)$/i;

// A file:// URL of a notebook or Markdown file is sent to the viewer before
// Chrome shows it as plain text (.md) or downloads it (.ipynb).
chrome.webNavigation.onBeforeNavigate.addListener(
  async ({ tabId, frameId, url }) => {
    if (frameId !== 0) return;
    const { autoOpen } = await chrome.storage.local.get({ autoOpen: DEFAULTS.autoOpen });
    if (!autoOpen) return;
    const path = new URL(url).pathname;
    if (!SOURCE.test(decodeURIComponent(path))) return;
    chrome.tabs.update(tabId, { url: `${VIEWER}?file=${encodeURIComponent(url)}` });
  },
  { url: [{ schemes: ['file'] }] }
);

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'print' && sender.tab?.id !== undefined) {
    printTab(sender.tab.id, msg.options).then(
      (data) => reply({ ok: true, data }),
      (error) => reply({ ok: false, error: String(error?.message ?? error) })
    );
    return true; // reply comes later
  }
  return false;
});

// Page.printToPDF through the debugger: a real PDF with selectable text and
// the running header/footer, without the print dialog. Chrome shows its
// "debugging this browser" bar while attached, so it is detached right away.
async function printTab(tabId, options) {
  const target = { tabId };
  await chrome.debugger.attach(target, '1.3');
  try {
    const result = await chrome.debugger.sendCommand(target, 'Page.printToPDF', {
      printBackground: true,
      displayHeaderFooter: true,
      generateDocumentOutline: true,
      transferMode: 'ReturnAsBase64',
      ...options,
    });
    return result.data;
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}
