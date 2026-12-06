// The viewer page: renders a .ipynb / .md file with NotePDF's renderer and
// sheets, and adds the outline sidebar, the minimap, theme and font controls
// and PDF export (plain or with an instructor mark in Teacher Mode).
import { renderMarkdown, renderNotebook } from './vendor/render.js';
import { DEFAULTS, MARKS, PAPER_SIZES, loadSettings, saveSettings, splitTags } from './settings.js';
import { THEMES, CODE_VARS, themeById } from './themes.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const viewer = $('v-viewer');
const doc = $('v-doc');
const toc = $('v-toc');
const filter = $('v-toc-filter');
const minimap = $('v-minimap');
const mmContent = $('v-mm-content');
const mmView = $('v-mm-view');

const FONT_STEPS = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.75, 2];
const RUNNING = "color:#909090;font-family:'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;";

let settings = { ...DEFAULTS };
let source = null; // { name, kind: 'ipynb' | 'md', url?: file URL, text }
let headings = [];
let links = [];
let current = -1;
const imageCache = new Map(); // file URL -> blob URL
const imageSigs = new Map(); // file URL -> size:sha1, to notice a changed image

// ---------- settings ----------

function applyTheme(id) {
  const theme = themeById(id);
  root.dataset.viewerTheme = theme.id;
  root.dataset.viewerBase = theme.base;
  root.dataset.mdrTheme = theme.base;
  const [bg, fg, border, lineNumber] = CODE_VARS[theme.code];
  root.dataset.mdrCodeBlockTheme = isDark(bg) ? 'dark' : 'light';
  root.style.setProperty('--code-bg', bg);
  root.style.setProperty('--code-fg', fg);
  root.style.setProperty('--code-border', border);
  root.style.setProperty('--line-number-color', lineNumber);
  const link = $('v-code-theme');
  const href = `media/themes/${theme.code}.css`;
  if (link.getAttribute('href') !== href) {
    link.dataset.loading = '1';
    link.onload = link.onerror = () => delete link.dataset.loading;
    link.setAttribute('href', href);
  }
  $('v-theme-name').textContent = theme.label;
  $('v-theme-swatch').querySelectorAll('i').forEach((i, n) => (i.style.background = theme.swatch[n]));
  themeMenu.querySelectorAll('[data-theme-id]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeId === theme.id)));
}

function isDark(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 128;
}

function applyFont(scale) {
  root.style.fontSize = `${settings.baseFontSize * scale}px`;
  root.style.setProperty('--v-doc-w', `${Math.round(settings.docWidth * Math.min(scale, 1.6))}px`);
  $('v-font-reset').textContent = scale === 1 ? '원본' : `${Math.round(scale * 100)}%`;
  $('v-font-down').disabled = scale <= FONT_STEPS[0];
  $('v-font-up').disabled = scale >= FONT_STEPS[FONT_STEPS.length - 1];
}

function applyPanels() {
  document.body.classList.toggle('v-left-open', settings.leftOpen);
  document.body.classList.toggle('v-right-open', settings.rightOpen);
  $('v-toggle-left').setAttribute('aria-pressed', String(settings.leftOpen));
  $('v-toggle-right').setAttribute('aria-pressed', String(settings.rightOpen));
}

function applyTeacher() {
  $('v-teacher').setAttribute('aria-checked', String(settings.teacherMode));
  $('v-teacher-pdf-wrap').hidden = !settings.teacherMode;
  if (!settings.teacherMode) closeMarkMenu();
}

// Options-page settings that only need CSS: fonts, line numbers, table cells
// and the PDF's forced page starts.
function applyDocumentOptions() {
  root.dataset.tableNowrap = settings.tableNowrap;
  if (settings.showLineNumbers === 'auto') delete root.dataset.lineNumbers;
  else root.dataset.lineNumbers = settings.showLineNumbers;
  const breakAt = { h1: 'h1', 'h1-h2': 'h1, .mdr-content h2' }[settings.pageBreakBefore];
  const css = [
    settings.bodyFontFamily && `body .mdr-content, .mdr-content .markdown-body { font-family: ${settings.bodyFontFamily} !important; }`,
    settings.codeFontFamily &&
      `.mdr-content pre, .mdr-content code, .mdr-content .jp-RenderedText { font-family: ${settings.codeFontFamily} !important; }`,
    breakAt && `@media print { .mdr-content ${breakAt} { break-before: page; } }`,
  ].filter(Boolean);
  let style = $('v-user-css');
  if (!style) {
    style = document.createElement('style');
    style.id = 'v-user-css';
    document.head.appendChild(style);
  }
  style.textContent = css.join('\n');
}

function applyAll() {
  applyDocumentOptions();
  applyTheme(settings.theme);
  applyFont(settings.fontScale);
  applyPanels();
  applyTeacher();
}

function update(values) {
  Object.assign(settings, values);
  void saveSettings(values);
}

// Keeps the reading position when the layout width changes.
function keepPlace(change) {
  const ratio = viewer.scrollHeight > viewer.clientHeight ? viewer.scrollTop / (viewer.scrollHeight - viewer.clientHeight) : 0;
  change();
  requestAnimationFrame(() => {
    viewer.scrollTop = ratio * (viewer.scrollHeight - viewer.clientHeight);
    refreshMinimap();
  });
}

// Theme menu: light themes first, then dark ones, each with its swatch.
const themeMenu = $('v-theme-menu');
themeMenu.innerHTML = ['light', 'dark']
  .map(
    (base) =>
      `<div class="v-menu-title">${base === 'light' ? '라이트' : '다크'}</div>` +
      THEMES.filter((t) => t.base === base)
        .map(
          (t) =>
            `<button role="menuitemradio" data-theme-id="${t.id}"><span class="v-swatch">${t.swatch
              .map((c) => `<i style="background:${c}"></i>`)
              .join('')}</span><span>${t.label}</span></button>`
        )
        .join('')
  )
  .join('');
themeMenu.querySelectorAll('[data-theme-id]').forEach((button) =>
  button.addEventListener('click', () => {
    closeThemeMenu();
    update({ theme: button.dataset.themeId });
    applyTheme(settings.theme);
    refreshMinimap();
  })
);
function closeThemeMenu() {
  themeMenu.hidden = true;
  $('v-theme').setAttribute('aria-expanded', 'false');
}
$('v-theme').addEventListener('click', (event) => {
  event.stopPropagation();
  const open = themeMenu.hidden;
  themeMenu.hidden = !open;
  $('v-theme').setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', (event) => {
  if (!themeMenu.hidden && !themeMenu.contains(event.target)) closeThemeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeThemeMenu();
});
$('v-font-down').addEventListener('click', () => stepFont(-1));
$('v-font-up').addEventListener('click', () => stepFont(1));
$('v-font-reset').addEventListener('click', () => setFont(1));

function stepFont(direction) {
  const at = FONT_STEPS.indexOf(settings.fontScale);
  const index = at < 0 ? FONT_STEPS.indexOf(1) : at;
  setFont(FONT_STEPS[Math.max(0, Math.min(FONT_STEPS.length - 1, index + direction))]);
}

function setFont(scale) {
  if (scale === settings.fontScale) return;
  update({ fontScale: scale });
  keepPlace(() => applyFont(scale));
}

$('v-toggle-left').addEventListener('click', () => {
  update({ leftOpen: !settings.leftOpen });
  keepPlace(applyPanels);
});
$('v-toggle-right').addEventListener('click', () => {
  update({ rightOpen: !settings.rightOpen });
  keepPlace(applyPanels);
});
$('v-teacher').addEventListener('click', () => {
  update({ teacherMode: !settings.teacherMode });
  applyTeacher();
  toast(settings.teacherMode ? 'Teacher Mode를 켰습니다. 강사 PDF 단추로 강사 마크를 넣을 수 있습니다' : 'Teacher Mode를 껐습니다');
});

// The popup changes the same settings.
// Settings that change what is rendered, not only how it looks.
const RENDER_KEYS = ['hideCodeCells', 'hideOutputs', 'excludeCellTags', 'breakBeforeTags', 'tocDepth'];
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  // A cleared storage (options page reset) reports the old values only.
  for (const [key, change] of Object.entries(changes)) settings[key] = 'newValue' in change ? change.newValue : DEFAULTS[key];
  applyAll();
  if (source && Object.keys(changes).some((k) => RENDER_KEYS.includes(k))) show(source, false);
  if (['liveReload', 'pollSeconds', 'watchDropped', 'watchImages'].some((k) => k in changes)) startPolling();
  refreshMinimap();
});

// ---------- loading ----------

// file:// URLs are read with XHR: fetch() does not support the file scheme.
function readFileUrl(url, type = 'text') {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = type;
    xhr.onload = () => (xhr.status === 0 || xhr.status === 200 ? resolve(xhr.response) : reject(new Error(`HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error('읽을 수 없음'));
    xhr.send();
  });
}

function kindOf(name) {
  return /\.ipynb$/i.test(name) ? 'ipynb' : 'md';
}

async function openUrl(url) {
  const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || url);
  try {
    const text = await readFileUrl(url);
    show({ name, kind: kindOf(name), url, text }, true);
    startPolling();
  } catch {
    const allowed = await chrome.extension.isAllowedFileSchemeAccess();
    showEmpty(
      allowed
        ? `${name} 파일을 읽지 못했습니다. 경로를 확인해 주세요`
        : '파일을 열려면 chrome://extensions 에서 이 확장의 「세부정보 → 파일 URL에 대한 액세스 허용」을 켜 주세요. 그 전에는 파일을 이 창에 끌어다 놓아 볼 수 있습니다'
    );
  }
}

// A file from a drop or the picker. With a file handle (watchDropped) it can
// be read again later, so it is watched like a file:// URL.
async function openLocalFile(file, handle = null) {
  stopPolling();
  const text = await file.text();
  show({ name: file.name, kind: kindOf(file.name), text, handle, stamp: `${file.lastModified}:${file.size}` }, false);
  startPolling();
}

function showEmpty(hint = '') {
  document.body.classList.add('v-no-doc');
  $('v-empty').hidden = false;
  $('v-hint').textContent = hint;
  $('v-pdf').disabled = true;
  $('v-pdf-lock').disabled = true;
  $('v-teacher-pdf').disabled = true;
  buildToc();
  refreshMinimap();
}

// ---------- rendering ----------

function show(next, restoreScroll) {
  const sameFile = Boolean(source && ((next.url && source.url === next.url) || (next.handle && source.handle === next.handle)));
  const scroll = sameFile ? viewer.scrollTop : restoreScroll ? savedScroll(next.url) : 0;
  source = next;
  document.title = next.name;
  $('v-filename').textContent = next.name;
  const kind = $('v-kind');
  kind.hidden = false;
  kind.textContent = next.kind === 'ipynb' ? 'Notebook' : 'Markdown';
  kind.classList.toggle('is-md', next.kind === 'md');
  updateLiveBadge();

  let meta = [];
  try {
    let html;
    if (next.kind === 'ipynb') {
      const nb = JSON.parse(next.text);
      html = renderNotebook(nb, {
        hideCodeCells: settings.hideCodeCells,
        hideOutputs: settings.hideOutputs,
        excludeCellTags: splitTags(settings.excludeCellTags),
        breakBeforeTags: splitTags(settings.breakBeforeTags),
      });
      meta = notebookMeta(nb);
    } else {
      html = renderMarkdown(next.text);
      meta = markdownMeta(next.text);
    }
    doc.replaceChildren(holdImages(html));
  } catch (error) {
    doc.innerHTML = `<h2>파일을 그리지 못했습니다</h2><pre>${escapeHtml(String(error?.message ?? error))}</pre>`;
  }
  $('v-meta').innerHTML = meta.map(([label, value]) => `<span class="v-chip">${label} <b>${value}</b></span>`).join('');

  document.body.classList.remove('v-no-doc');
  $('v-empty').hidden = true;
  $('v-pdf').disabled = false;
  $('v-pdf-lock').disabled = false;
  $('v-teacher-pdf').disabled = false;

  fixLinks();
  buildToc();
  viewer.scrollTop = scroll;
  onScroll();
  refreshMinimap();
  void resolveImages().then(refreshMinimap);
}

function notebookMeta(nb) {
  const cells = nb.cells ?? [];
  const count = (type) => cells.filter((c) => c.cell_type === type).length;
  const kernel = nb.metadata?.kernelspec?.display_name ?? nb.metadata?.language_info?.name;
  return [
    ['마크다운', count('markdown')],
    ['코드', count('code')],
    ...(kernel ? [['커널', escapeHtml(kernel)]] : []),
  ];
}

function markdownMeta(text) {
  const chars = text.replace(/\s/g, '').length;
  return [
    ['글자', chars.toLocaleString('ko-KR')],
    ['읽는 시간', `약 ${Math.max(1, Math.round(chars / 500))}분`],
  ];
}

// Headings get GitHub-style ids so in-document links (#제목) work; links to
// other .ipynb / .md files open in the viewer.
function fixLinks() {
  const used = new Map();
  doc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
    if (h.id) return;
    const base =
      h.textContent
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-') || 'section';
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    h.id = n ? `${base}-${n}` : base;
  });
  doc.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href');
    if (href.startsWith('#')) return;
    if (/^(https?:|mailto:)/i.test(href)) {
      a.target = '_blank';
      a.rel = 'noopener';
      return;
    }
    if (!source.url) return;
    try {
      const url = new URL(href, source.url);
      if (url.protocol === 'file:' && /\.(ipynb|md|markdown)$/i.test(url.pathname)) {
        a.href = `viewer.html?file=${encodeURIComponent(url.href.split('#')[0])}`;
      } else {
        a.href = url.href;
      }
    } catch {
      // leave it
    }
  });
}

doc.addEventListener('click', (event) => {
  const a = event.target.closest?.('a[href^="#"]');
  if (!a) return;
  event.preventDefault();
  const id = decodeURIComponent(a.getAttribute('href').slice(1));
  const target = document.getElementById(id) ?? document.getElementById(id.toLowerCase());
  if (target && doc.contains(target)) scrollToElement(target);
});

// Parsed in a <template> so relative image paths are not requested from the
// extension's own folder; they wait in data-src until resolveImages.
function holdImages(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('img[src]').forEach((img) => {
    const raw = img.getAttribute('src');
    if (/^(data:|blob:|https?:)/i.test(raw)) return;
    const cached = source?.url ? cachedImage(raw) : null;
    img.dataset.src = raw;
    if (cached) img.setAttribute('src', cached);
    else img.removeAttribute('src');
  });
  return template.content;
}

function cachedImage(raw) {
  try {
    return imageCache.get(new URL(raw, source.url).href) ?? null;
  } catch {
    return null;
  }
}

// Images next to the file: an extension page may not load file:// URLs
// directly, so they are read with XHR and shown as blob: URLs.
async function resolveImages() {
  if (!source?.url) return;
  const jobs = [...doc.querySelectorAll('img[data-src]')].map(async (img) => {
    const raw = img.dataset.src;
    let url;
    try {
      url = new URL(raw, source.url);
    } catch {
      return;
    }
    if (url.protocol !== 'file:') return;
    try {
      if (!imageCache.has(url.href)) {
        const blob = await readFileUrl(url.href, 'blob');
        imageCache.set(url.href, URL.createObjectURL(blob));
        imageSigs.set(url.href, await blobSignature(blob));
      }
      img.src = imageCache.get(url.href);
      await img.decode().catch(() => {});
    } catch {
      img.alt = img.alt || raw;
    }
  });
  await Promise.all(jobs);
}

// ---------- live reload ----------

// Every pollSeconds the open file is read again (file:// URL by XHR, a
// dropped or picked file through its handle) and, when watchImages is on, the
// image files it links. A change re-renders in place.
let poll = 0;
let checking = false;

function watching() {
  if (!settings.liveReload || !source) return false;
  return Boolean(source.url || (source.handle && settings.watchDropped));
}

function updateLiveBadge() {
  $('v-live').hidden = !watching();
}

function startPolling() {
  stopPolling();
  updateLiveBadge();
  if (!watching()) return;
  poll = setInterval(() => void checkOnce(), Math.max(0.5, settings.pollSeconds) * 1000);
}
function stopPolling() {
  clearInterval(poll);
}

async function checkOnce() {
  if (checking || !watching() || document.hidden) return;
  checking = true;
  try {
    const text = await readChanged();
    if (text !== null && text !== source.text) {
      show({ ...source, text }, false);
      flashLive();
    } else if (source.url && settings.watchImages && (await refreshChangedImages())) {
      flashLive();
    }
  } catch {
    // the file may be mid-save; try again next time
  } finally {
    checking = false;
  }
}

// The file's text when it may have changed, else null.
async function readChanged() {
  if (source.url) return readFileUrl(source.url);
  const file = await source.handle.getFile();
  const stamp = `${file.lastModified}:${file.size}`;
  if (stamp === source.stamp) return null;
  source.stamp = stamp;
  return file.text();
}

// Reads the linked images again; a changed one gets a new blob URL in the
// document and the minimap. Returns whether any changed.
async function refreshChangedImages() {
  const urls = new Set();
  for (const img of doc.querySelectorAll('img[data-src]')) {
    try {
      const url = new URL(img.dataset.src, source.url);
      if (url.protocol === 'file:' && imageCache.has(url.href)) urls.add(url.href);
    } catch {
      // not a URL
    }
  }
  let changed = false;
  for (const href of urls) {
    const blob = await readFileUrl(href, 'blob').catch(() => null);
    if (!blob) continue;
    const sig = await blobSignature(blob, imageSigs.get(href));
    if (sig === imageSigs.get(href)) continue;
    const old = imageCache.get(href);
    const next = URL.createObjectURL(blob);
    imageCache.set(href, next);
    imageSigs.set(href, sig);
    document.querySelectorAll(`img[src="${old}"]`).forEach((img) => (img.src = next));
    URL.revokeObjectURL(old);
    changed = true;
  }
  return changed;
}

// Size plus a SHA-1 of the bytes. The hash is skipped when the size alone
// already differs from the previous signature.
async function blobSignature(blob, previous = '') {
  if (previous && !previous.startsWith(`${blob.size}:`)) return `${blob.size}:`;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', await blob.arrayBuffer()));
  return `${blob.size}:${Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

function flashLive() {
  const live = $('v-live');
  live.classList.remove('is-flash');
  void live.offsetWidth;
  live.classList.add('is-flash');
}

// A tab in the background is not checked; look at once when it comes back.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void checkOnce();
});

function savedScroll(url) {
  try {
    return Number(sessionStorage.getItem(`scroll:${url}`)) || 0;
  } catch {
    return 0;
  }
}

// ---------- outline (left) ----------

function buildToc() {
  toc.textContent = '';
  current = -1;
  const levels = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].slice(0, settings.tocDepth).join(', ');
  headings = source ? [...doc.querySelectorAll(levels)].filter((h) => h.textContent.trim()) : [];
  const minLevel = headings.reduce((m, h) => Math.min(m, Number(h.tagName[1])), 6);
  links = headings.map((h) => {
    const level = Number(h.tagName[1]);
    const a = document.createElement('a');
    a.textContent = h.textContent.trim();
    a.title = a.textContent;
    a.dataset.level = String(level - minLevel + 1);
    a.dataset.depth = String(level - minLevel);
    a.style.setProperty('--depth', String(level - minLevel));
    a.addEventListener('click', () => scrollToElement(h));
    toc.appendChild(a);
    return a;
  });
  $('v-toc-count').textContent = String(headings.length);
  if (links.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'v-toc-empty';
    empty.textContent = source ? '제목이 없습니다' : '문서를 열면 목차가 보입니다';
    toc.appendChild(empty);
  }
  applyFilter();
}

function applyFilter() {
  const query = filter.value.trim().toLowerCase();
  links.forEach((a, i) => {
    const text = headings[i].textContent.trim();
    const at = query ? text.toLowerCase().indexOf(query) : -1;
    a.hidden = Boolean(query) && at < 0;
    a.style.setProperty('--depth', query ? '0' : a.dataset.depth);
    if (at >= 0) {
      a.innerHTML = `${escapeHtml(text.slice(0, at))}<mark>${escapeHtml(text.slice(at, at + query.length))}</mark>${escapeHtml(text.slice(at + query.length))}`;
    } else {
      a.textContent = text;
    }
  });
}
filter.addEventListener('input', applyFilter);
filter.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    filter.value = '';
    applyFilter();
  } else if (event.key === 'Enter') {
    const first = links.find((a) => !a.hidden);
    first?.click();
  }
});

function scrollToElement(el) {
  const top = el.getBoundingClientRect().top - viewer.getBoundingClientRect().top + viewer.scrollTop;
  viewer.scrollTo({ top: Math.max(0, top - 16), behavior: 'smooth' });
  el.classList.remove('v-flash-target');
  void el.offsetWidth;
  el.classList.add('v-flash-target');
}

// The current heading is the last one whose top has passed the top quarter of
// the viewer; at the very bottom it is the last visible heading. Its parent
// headings are marked as the trail.
function markCurrent() {
  if (headings.length === 0) return;
  const viewTop = viewer.getBoundingClientRect().top;
  const line = viewTop + Math.min(140, viewer.clientHeight / 4);
  let index = 0;
  headings.forEach((h, i) => {
    if (h.getBoundingClientRect().top <= line) index = i;
  });
  if (viewer.scrollTop + viewer.clientHeight >= viewer.scrollHeight - 2) {
    for (let i = headings.length - 1; i > index; i--) {
      if (headings[i].getBoundingClientRect().top < viewTop + viewer.clientHeight) {
        index = i;
        break;
      }
    }
  }
  if (index === current) return;
  current = index;
  links.forEach((a) => a.classList.remove('is-current', 'is-trail'));
  links[index].classList.add('is-current');
  let level = Number(headings[index].tagName[1]);
  for (let i = index - 1; i >= 0 && level > 1; i--) {
    const l = Number(headings[i].tagName[1]);
    if (l < level) {
      links[i].classList.add('is-trail');
      level = l;
    }
  }
  const a = links[index];
  if (!a.hidden && (a.offsetTop < toc.scrollTop + 8 || a.offsetTop + a.offsetHeight > toc.scrollTop + toc.clientHeight - 8)) {
    toc.scrollTo({ top: a.offsetTop - toc.clientHeight / 3, behavior: 'smooth' });
  }
}

// ---------- minimap (right) ----------

let mmScale = 0;
let mmOffset = 0;

// A scaled copy of the document. Rebuilt after each render and layout change.
function refreshMinimap() {
  if (!source || !settings.rightOpen) {
    mmContent.textContent = '';
    mmView.hidden = true;
    return;
  }
  const width = doc.offsetWidth;
  if (!width) return;
  mmContent.innerHTML = `<article class="mdr-content">${doc.innerHTML}</article>`;
  mmContent.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  mmContent.style.width = `${width}px`;
  mmScale = minimap.clientWidth / width;
  mmContent.style.transform = `scale(${mmScale})`;
  mmView.hidden = false;
  syncMinimap();
}

function docBox() {
  const top = doc.getBoundingClientRect().top - viewer.getBoundingClientRect().top + viewer.scrollTop;
  return { top, height: doc.offsetHeight };
}

function syncMinimap() {
  if (!mmScale || mmView.hidden) return;
  const { top, height } = docBox();
  const mapH = height * mmScale;
  const room = minimap.clientHeight;
  const range = viewer.scrollHeight - viewer.clientHeight;
  const progress = range > 0 ? viewer.scrollTop / range : 0;
  mmOffset = mapH > room ? progress * (mapH - room) : 0;
  mmContent.style.top = `${-mmOffset}px`;
  mmView.style.top = `${(viewer.scrollTop - top) * mmScale - mmOffset}px`;
  mmView.style.height = `${viewer.clientHeight * mmScale}px`;
}

function minimapToScroll(y) {
  const { top } = docBox();
  return (y + mmOffset) / mmScale + top - viewer.clientHeight / 2;
}

minimap.addEventListener('pointerdown', (event) => {
  if (!mmScale) return;
  event.preventDefault();
  const rect = minimap.getBoundingClientRect();
  const onView = event.target === mmView;
  if (!onView) viewer.scrollTop = minimapToScroll(event.clientY - rect.top);
  const startY = event.clientY;
  const startScroll = viewer.scrollTop;
  const { height } = docBox();
  const mapH = height * mmScale;
  const room = minimap.clientHeight;
  const range = viewer.scrollHeight - viewer.clientHeight;
  // Dragging the frame moves the document as if the whole map fit the panel.
  const perPx = mapH > room ? range / Math.max(1, room - viewer.clientHeight * mmScale) : 1 / mmScale;
  minimap.classList.add('is-dragging');
  minimap.setPointerCapture(event.pointerId);
  const move = (e) => {
    viewer.scrollTop = startScroll + (e.clientY - startY) * perPx;
  };
  const up = () => {
    minimap.classList.remove('is-dragging');
    minimap.removeEventListener('pointermove', move);
    minimap.removeEventListener('pointerup', up);
    minimap.removeEventListener('pointercancel', up);
  };
  minimap.addEventListener('pointermove', move);
  minimap.addEventListener('pointerup', up);
  minimap.addEventListener('pointercancel', up);
});
minimap.addEventListener('wheel', (event) => {
  viewer.scrollTop += event.deltaY;
}, { passive: true });

// ---------- scrolling ----------

let ticking = false;
function onScroll() {
  const range = viewer.scrollHeight - viewer.clientHeight;
  $('v-progress').firstElementChild.style.width = `${range > 0 ? (viewer.scrollTop / range) * 100 : 0}%`;
  markCurrent();
  syncMinimap();
  if (source?.url) {
    try {
      sessionStorage.setItem(`scroll:${source.url}`, String(Math.round(viewer.scrollTop)));
    } catch {
      // storage may be unavailable
    }
  }
}
viewer.addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    onScroll();
  });
});
let resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(refreshMinimap, 120);
}).observe(viewer);

// ---------- PDF ----------

const markMenu = $('v-mark-menu');
function buildMarkMenu() {
  markMenu.innerHTML =
    '<div class="v-menu-title">강사 마크를 모든 페이지 오른쪽 위에 넣습니다</div>' +
    MARKS.map(
      (m) =>
        `<button role="menuitem" data-mark="${m.mark}"><img class="v-mark-img" src="media/marks/${m.mark}.png" alt="" />` +
        `<span class="v-mark-text"><b>${m.label}</b><small>${m.description}</small></span></button>`
    ).join('') +
    '<label class="v-menu-option"><input type="checkbox" id="v-mark-lock" /> 비밀번호 걸기</label>';
  markMenu.querySelectorAll('[data-mark]').forEach((b) =>
    b.addEventListener('click', () => {
      closeMarkMenu();
      update({ mark: b.dataset.mark });
      if ($('v-mark-lock').checked) void exportWithPassword(b.dataset.mark);
      else void exportPdf(b.dataset.mark);
    })
  );
}
function closeMarkMenu() {
  markMenu.hidden = true;
  $('v-teacher-pdf').setAttribute('aria-expanded', 'false');
}
$('v-teacher-pdf').addEventListener('click', (event) => {
  event.stopPropagation();
  const open = markMenu.hidden;
  markMenu.hidden = !open;
  $('v-teacher-pdf').setAttribute('aria-expanded', String(open));
  markMenu.querySelectorAll('[data-mark]').forEach((b) => b.classList.toggle('is-last', b.dataset.mark === settings.mark));
});
document.addEventListener('click', (event) => {
  if (!markMenu.hidden && !markMenu.contains(event.target)) closeMarkMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMarkMenu();
});
$('v-pdf').addEventListener('click', () => void exportPdf(null));
$('v-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('v-pdf-lock').addEventListener('click', () => void exportWithPassword(null));

// Asks for the password (remembered one filled in), then converts.
const pwDialog = $('v-pw');
async function exportWithPassword(mark) {
  if (!source) return;
  const { pdfPassword } = await chrome.storage.local.get({ pdfPassword: '' });
  const input = $('v-pw-input');
  input.value = pdfPassword;
  input.type = 'password';
  $('v-pw-remember').checked = Boolean(pdfPassword);
  $('v-pw-desc').textContent =
    (mark ? `강사 마크(${MARKS.find((m) => m.mark === mark).label})를 넣고 ` : '') +
    `이 비밀번호를 알아야 PDF를 열 수 있습니다. ${permissionText()}`;
  const password = await new Promise((resolve) => {
    const done = (value) => {
      pwDialog.removeEventListener('close', onClose);
      resolve(value);
    };
    const onClose = () => done(pwDialog.returnValue === 'ok' ? input.value : null);
    pwDialog.addEventListener('close', onClose);
    pwDialog.returnValue = '';
    pwDialog.showModal();
    input.select();
  });
  if (!password) return;
  await chrome.storage.local.set({ pdfPassword: $('v-pw-remember').checked ? password : '' });
  await exportPdf(mark, password);
}
function permissionText() {
  const names = { 'annot-forms': '메모·양식 입력', print: '인쇄', copy: '복사', modify: '편집' };
  const allowed = Object.keys(names).filter((k) => settings.pdfPermissions.includes(k));
  const blocked = Object.keys(names).filter((k) => !allowed.includes(k));
  if (blocked.length === 0) return '열고 나면 모든 작업을 허용합니다';
  return `${blocked.map((k) => names[k]).join('·')}은 막고${allowed.length ? ` ${allowed.map((k) => names[k]).join('·')}만 허용합니다` : ' 아무 작업도 허용하지 않습니다'}`;
}
$('v-pw-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!$('v-pw-input').value) return;
  pwDialog.close('ok');
});
$('v-pw-cancel').addEventListener('click', () => pwDialog.close(''));
$('v-pw-show').addEventListener('click', () => {
  const input = $('v-pw-input');
  input.type = input.type === 'password' ? 'text' : 'password';
  input.focus();
});

// The PDF is paper: NotePDF's light look (unless pdfLook is 'screen') at the
// base font size, whatever the screen shows. Returns a function that puts
// the screen settings back.
function paperMode() {
  const theme = settings.theme;
  const scale = settings.fontScale;
  if (settings.pdfLook !== 'screen') applyTheme('light');
  applyFont(1);
  return () => {
    applyTheme(theme);
    applyFont(scale);
  };
}
let restorePrint = null;
window.addEventListener('beforeprint', () => {
  restorePrint ??= paperMode();
});
window.addEventListener('afterprint', () => {
  restorePrint?.();
  restorePrint = null;
});

async function exportPdf(mark, password = '') {
  if (!source) return;
  const title = source.name.replace(/\.(ipynb|md|markdown)$/i, '');
  $('v-busy').hidden = false;
  const restore = paperMode();
  try {
    await codeThemeLoaded();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await resolveImages();
    const page = pageSetup();
    const vars = { file: escapeHtml(title), date: localDate(), page: '<span class="pageNumber"></span>', total: '<span class="totalPages"></span>' };
    const band = (text, align, fontPx) =>
      `<div style="box-sizing:border-box;width:100%;padding:0 ${page.margin}in;${RUNNING}font-size:${fontPx}px;text-align:${align};">${text}</div>`;
    // Like NotePDF, no running text when the margin cannot hold it.
    const room = settings.pdfPageMargin >= settings.headerFooterFontSize * 2;
    const header = mark
      ? band(`<img src="${await markDataUrl(mark)}" style="height:20px;" />`, 'right', settings.headerFooterFontSize)
      : band(room ? fill(settings.headerText, vars) : '', settings.headerAlign, settings.headerFooterFontSize);
    const footer = band(room ? fill(settings.footerText, vars) : '', settings.footerAlign, settings.headerFooterFontSize);
    const result = await chrome.runtime.sendMessage({
      type: 'print',
      options: {
        paperWidth: page.width,
        paperHeight: page.height,
        marginTop: page.margin,
        marginBottom: page.margin,
        marginLeft: page.margin,
        marginRight: page.margin,
        headerTemplate: header,
        footerTemplate: footer,
      },
    });
    if (!result?.ok) throw new Error(result?.error ?? '알 수 없는 오류');
    let bytes = Uint8Array.from(atob(result.data), (c) => c.charCodeAt(0));
    if (password) {
      const { encryptPdf } = await import('./vendor/encrypt.js');
      bytes = await encryptPdf(bytes, password, {
        ownerPassword: settings.ownerPassword || password,
        permissions: settings.pdfPermissions,
      });
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const base = fill(settings.outputFileName || '{name}', { name: title, date: localDate() }).trim() || title;
    const filename = `${base}.pdf`.replace(/[\\/:*?"<>|]/g, '_');
    await chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: settings.saveAs });
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    const notes = [mark && `강사 마크: ${MARKS.find((m) => m.mark === mark).label}`, password && '비밀번호 걸림'].filter(Boolean);
    toast(`${filename} 을(를) 다운로드 폴더에 저장했습니다${notes.length ? ` (${notes.join(', ')})` : ''}`);
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/already attached|Another debugger/i.test(message)) {
      toast('개발자 도구가 열려 있으면 PDF를 바로 만들 수 없습니다. 개발자 도구를 닫고 다시 시도해 주세요', true);
    } else {
      toast(`PDF를 만들지 못했습니다: ${message}`, true);
    }
  } finally {
    restore();
    $('v-busy').hidden = true;
  }
}

// Paper size in inches from the options (NotePDF's table, in mm).
function pageSetup() {
  const [short, long] = PAPER_SIZES[settings.pdfPageSize] ?? PAPER_SIZES.A4;
  const [w, h] = settings.pdfPageOrientation === 'landscape' ? [long, short] : [short, long];
  return { width: w / 25.4, height: h / 25.4, margin: settings.pdfPageMargin / 96 };
}

function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (whole, key) => (key in vars ? vars[key] : whole));
}

function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The code theme sheet swapped back to the PDF's must be in before printing.
function codeThemeLoaded() {
  const link = $('v-code-theme');
  if (!link.dataset.loading) return Promise.resolve();
  return new Promise((resolve) => link.addEventListener('load', resolve, { once: true }));
}

async function markDataUrl(mark) {
  const blob = await (await fetch(chrome.runtime.getURL(`media/marks/${mark}.png`))).blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

// ---------- drop and file picker ----------

$('v-file').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  if (file) void openLocalFile(file);
});
// With watchDropped, the picker that hands out a file handle is used instead
// of the plain file input, so the file can be read again when it changes.
$('v-file').closest('label').addEventListener('click', async (event) => {
  if (!settings.watchDropped || !window.showOpenFilePicker) return;
  event.preventDefault();
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: 'Notebook · Markdown', accept: { 'text/plain': ['.ipynb', '.md', '.markdown'] } }],
    });
    void openLocalFile(await handle.getFile(), handle);
  } catch {
    // cancelled
  }
});
let dragDepth = 0;
window.addEventListener('dragenter', (event) => {
  event.preventDefault();
  dragDepth++;
  $('v-drop').classList.add('is-over');
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) $('v-drop').classList.remove('is-over');
});
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  $('v-drop').classList.remove('is-over');
  const files = [...(event.dataTransfer?.files ?? [])];
  const index = files.findIndex((f) => /\.(ipynb|md|markdown)$/i.test(f.name));
  if (index < 0) {
    toast('.ipynb 또는 .md 파일만 열 수 있습니다', true);
    return;
  }
  // The handle must be asked for while the drop event is still running.
  const item = [...event.dataTransfer.items].filter((i) => i.kind === 'file')[index];
  const pending = settings.watchDropped && item?.getAsFileSystemHandle ? item.getAsFileSystemHandle().catch(() => null) : null;
  void (async () => openLocalFile(files[index], (await pending) ?? null))();
});

// ---------- misc ----------

let toastTimer = 0;
function toast(message, error = false) {
  const el = $('v-toast');
  el.textContent = message;
  el.classList.toggle('is-error', error);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), error ? 6000 : 3200);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------- start ----------

settings = await loadSettings();
applyAll();
buildMarkMenu();
const fileParam = new URLSearchParams(location.search).get('file');
if (fileParam) await openUrl(fileParam);
else showEmpty();
