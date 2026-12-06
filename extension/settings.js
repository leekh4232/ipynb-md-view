// Settings kept in chrome.storage.local, shared by the popup and the viewer.
export const DEFAULTS = {
  autoOpen: true, // open file:// .ipynb / .md in the viewer
  theme: 'light', // a theme id from themes.js
  fontScale: 1, // body text scale; 1 = original
  leftOpen: true, // outline sidebar
  rightOpen: true, // minimap
  teacherMode: false, // show the instructor-mark PDF button
  mark: 'all', // last instructor mark chosen
  pdfPassword: '', // remembered PDF password ('' = ask with an empty field)
};

export const MARKS = [
  { mark: 'all', label: '통합', description: '주영아 · 이광호 강사' },
  { mark: 'hossam', label: '호쌤', description: '이광호 강사' },
  { mark: 'jussam', label: '쭈쌤', description: '주영아 강사' },
];

export async function loadSettings() {
  return chrome.storage.local.get(DEFAULTS);
}

export function saveSettings(values) {
  return chrome.storage.local.set(values);
}
