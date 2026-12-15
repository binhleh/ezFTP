// Đa ngôn ngữ. Khoá = câu tiếng Việt gốc. Dùng chung cho tiến trình chính (require) và giao diện (script tag).
(function (root) {
  'use strict';
  const ROWS = typeof require === 'function' ? require('./i18n-data.js') : root.I18N_ROWS;
  const LANGS = [
    { code: 'vi', name: 'Tiếng Việt', locale: 'vi-VN' },
    { code: 'en', name: 'English', locale: 'en-US' },
    { code: 'zh', name: '简体中文', locale: 'zh-CN' },
    { code: 'ja', name: '日本語', locale: 'ja-JP' },
    { code: 'ko', name: '한국어', locale: 'ko-KR' },
    { code: 'es', name: 'Español', locale: 'es-ES' },
    { code: 'fr', name: 'Français', locale: 'fr-FR' },
  ];
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const maps = {};
  LANGS.forEach((l, i) => {
    const m = new Map();
    for (const r of ROWS) m.set(r[0], r[i]);
    maps[l.code] = m;
  });
  const keys = new Set(ROWS.map((r) => r[0]));
  const keysNorm = new Map(ROWS.map((r) => [norm(r[0]), r[0]]));
  let lang = 'vi';

  const valid = (c) => LANGS.some((l) => l.code === c);
  const info = () => LANGS.find((l) => l.code === lang);

  function t(key, vars) {
    let s = maps[lang].get(key);
    if (s === undefined) s = key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (x, k) => (k in vars ? vars[k] : x));
    return s;
  }
  function setLang(c) {
    lang = valid(c) ? c : 'vi';
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      retranslate();
    }
  }

  // ───────── Dịch giao diện tĩnh (HTML) và chuỗi gán trực tiếp ─────────
  const textRec = new Map(); // text node → { key, lead, trail, out }
  const attrRec = new Map(); // element → { attr: { key, out } }
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  const SKIP = 'tbody, .job-name, .side-item, .pop-name, .pop-host, script, style, textarea, .no-tr';

  function skipped(el) { return !el || (el.closest && el.closest(SKIP)); }

  function trText(node) {
    if (skipped(node.parentElement)) return;
    const cur = node.data;
    let rec = textRec.get(node);
    if (!(rec && cur === rec.out)) {
      const k = keysNorm.get(norm(cur));
      if (!k || !norm(cur)) { textRec.delete(node); return; }
      const lead = cur.match(/^\s*/)[0];
      const trail = cur.match(/\s*$/)[0];
      rec = { key: k, lead, trail, out: cur };
    }
    const out = rec.lead + t(rec.key) + rec.trail;
    if (out !== cur) node.data = out;
    rec.out = out;
    textRec.set(node, rec);
  }
  function trAttrs(el) {
    if (skipped(el)) return;
    for (const a of ATTRS) {
      if (!el.hasAttribute || !el.hasAttribute(a)) continue;
      const cur = el.getAttribute(a);
      let m = attrRec.get(el);
      let rec = m && m[a];
      if (!(rec && cur === rec.out)) {
        const k = keysNorm.get(norm(cur));
        if (!k) { if (m) delete m[a]; continue; }
        rec = { key: k, out: cur };
      }
      const out = t(rec.key);
      if (out !== cur) el.setAttribute(a, out);
      rec.out = out;
      if (!m) { m = {}; attrRec.set(el, m); }
      m[a] = rec;
    }
  }
  function sweep(node) {
    if (node.nodeType === 3) return trText(node);
    if (node.nodeType !== 1) return;
    trAttrs(node);
    for (const c of node.childNodes) sweep(c);
  }
  function retranslate() {
    for (const n of [...textRec.keys()]) { if (!n.isConnected) textRec.delete(n); else trText(n); }
    for (const e of [...attrRec.keys()]) { if (!e.isConnected) attrRec.delete(e); else trAttrs(e); }
    document.title = 'ezFTP';
  }

  if (typeof document !== 'undefined') {
    const start = () => {
      sweep(document.body);
      new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === 'characterData') trText(m.target);
          else if (m.type === 'attributes') trAttrs(m.target);
          else for (const n of m.addedNodes) sweep(n);
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  const api = {
    LANGS, t, setLang, valid, info,
    get lang() { return lang; },
    locale: () => info().locale,
    fmtNumber(n, digits) { return new Intl.NumberFormat(info().locale, { maximumFractionDigits: digits }).format(n); },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.I18N = api;
})(typeof window !== 'undefined' ? window : globalThis);
