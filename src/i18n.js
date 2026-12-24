// Interface language. The English text is the key, i18n/ka.js translates it, a missing entry stays English.
export const LANGS = ['en', 'ka'];
export const LANG_KEY = 'palace1-elec-lang'; // one choice for the whole device (the name it had in the Electrical plan)
const REOPEN = 'planner-reopen';
export let lang = 'en';
let dict = {};

// a saved choice wins, then the link's ?lang=, then the browser's first language
export const pickLang = (saved, param, browser) =>
  [saved, param].find((l) => LANGS.includes(l)) || (/^ka\b/i.test(browser || '') ? 'ka' : 'en');
export const useDict = (l, d) => {
  lang = l;
  dict = d;
};

// "light:Wall" = the same English word with another meaning; English drops the prefix
export const t = (text, ...values) =>
  String(
    dict[text] ??
      String(text).replace(/^(light|col|note|prefix|type|opt|add|run|mat|kind|part):/, ''),
  ).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
// marks a text kept in a table and translated with t() where it is shown
export const msg = (text) => text;

// names that belong to an apartment: optional Georgian ones in the plan's meta.ka
const own = (meta, kind, key) => (lang === 'ka' ? meta?.ka?.[kind]?.[key] : undefined);
export const planName = (meta) => (lang === 'ka' && meta?.ka?.name) || meta?.name;
export const roomName = (meta, r) => own(meta, 'rooms', r.id) || r.name || r.id;
export const shortName = (meta, r) => own(meta, 'short', r.id) || r.short || roomName(meta, r);
export const viewName = (meta, key, v) => own(meta, 'views', key) || v.label || key;
export const itemName = (meta, label) => own(meta, 'labels', label) || t(label);
export const noteText = (note) => dict[`note:${String(note).trim().toLowerCase()}`] || String(note);

const ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'data-ta'];
// the static texts of index.html
export function translatePage(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const s = n.nodeValue.trim();
    if (Object.hasOwn(dict, s)) n.nodeValue = n.nodeValue.replace(s, dict[s]);
    else if (dict.m) n.nodeValue = n.nodeValue.replace(/(\d) m(²)?(?![A-Za-z])/g, '$1 მ$2');
  }
  for (const a of ATTRS)
    for (const e of root.querySelectorAll(`[${a}]`)) {
      const s = e.getAttribute(a);
      if (Object.hasOwn(dict, s)) e.setAttribute(a, dict[s]);
    }
}

const stored = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return null;
  }
};
// switching reloads the page: texts built at import time are built again
function switchTo(l, atRisk) {
  if (l === lang) return;
  const kept = stored(LANG_KEY, l);
  if (
    (!kept || atRisk()) &&
    !confirm(t('Changes that are not saved will be lost. Switch the language?'))
  )
    return void (kept && stored(LANG_KEY, lang));
  const mode = document.querySelector(
    '#move[aria-pressed="true"], #electrical[aria-pressed="true"], #wardrobe[aria-pressed="true"], #lists[aria-pressed="true"]',
  );
  try {
    if (mode) sessionStorage.setItem(REOPEN, mode.id);
  } catch (e) {}
  const url = new URL(location.href);
  if (url.searchParams.has('lang') || !kept) url.searchParams.set('lang', l);
  if (url.href === location.href) location.reload();
  else location.replace(url.href);
}

// loads the dictionary (only for Georgian), translates the page and wires every [data-lang] button
export async function initLang() {
  const l = pickLang(
    stored(LANG_KEY),
    new URLSearchParams(location.search).get('lang'),
    navigator.languages?.[0] || navigator.language,
  );
  if (l === 'ka') useDict(l, (await import('./i18n/ka.js')).default);
  document.documentElement.lang = lang;
  if (lang !== 'en') translatePage(document.documentElement);
}
export const markLang = (root) =>
  root
    .querySelectorAll('[data-lang]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));
export function wireLang(atRisk) {
  markLang(document);
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-lang]');
    if (b) switchTo(b.dataset.lang, atRisk);
  });
}
// the mode that was open before a language switch
export function reopenMode() {
  try {
    const id = sessionStorage.getItem(REOPEN);
    sessionStorage.removeItem(REOPEN);
    if (id) document.getElementById(id)?.click();
  } catch (e) {}
}
