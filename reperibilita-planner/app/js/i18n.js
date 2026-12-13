/**
 * Traduzioni dell'interfaccia (it di base + en, fr, es, de, pt, ja, ro, pl).
 * - Lingua: scelta salvata dall'utente, altrimenti lingua del dispositivo, altrimenti inglese.
 * - I dizionari (js/locales/<lang>.js) usano come chiave il testo italiano: t("Salva") → "Save".
 *   Le chiavi con {segnaposto} valgono anche come modelli: "Baie {r}" traduce "Baie 33 - 56".
 * - Un MutationObserver traduce da solo i testi e gli attributi (placeholder, title, alt)
 *   che le schede generano dinamicamente.
 * - I testi inseriti dall'utente (nomi operatori, note, sensori) non coincidono con le chiavi e restano com'erano.
 */
(function () {
  const SUPPORTED = ["it", "en", "fr", "es", "de", "pt", "ja", "ro", "pl"];
  const NAMES = { it: "Italiano", en: "English", fr: "Français", es: "Español", de: "Deutsch", pt: "Português", ja: "日本語", ro: "Română", pl: "Polski" };
  const KEY = "rp.lang";

  function detect() {
    try { const s = localStorage.getItem(KEY); if (SUPPORTED.includes(s)) return s; } catch (e) { /* storage */ }
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
    for (const l of langs) {
      const base = String(l).toLowerCase().split("-")[0];
      if (SUPPORTED.includes(base)) return base;
    }
    return "en";
  }

  const lang = detect();
  window.I18N_DICTS = window.I18N_DICTS || {};
  document.documentElement.lang = lang;
  // dizionario caricato in modo sincrono durante il parsing della pagina
  if (lang !== "it") document.write(`<script src="js/locales/${lang}.js"><\/script>`);

  let exact = null;
  let patterns = null;
  function compile() {
    if (exact) return;
    exact = new Map();
    patterns = [];
    const d = window.I18N_DICTS[lang] || {};
    for (const k of Object.keys(d)) {
      exact.set(k, d[k]);
      if (/\{\w+\}/.test(k)) {
        const names = [];
        // {n} e {r} = numeri o intervalli (es. 49, 33 - 56); gli altri segnaposto = qualsiasi testo
        const src = k.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_, n) => { names.push(n); return n === "n" || n === "r" ? "(\\d[\\d\\s\\-–/.,]*?)" : "(.+?)"; });
        patterns.push({ re: new RegExp("^" + src + "$"), names, out: d[k] });
      }
    }
  }

  const fill = (s, p) => (p ? String(s).replace(/\{(\w+)\}/g, (m, n) => (p[n] != null ? p[n] : m)) : String(s));

  function exactLookup(s) {
    if (lang === "it") return null;
    compile();
    return exact.has(s) ? exact.get(s) : null;
  }
  // modelli con {segnaposto}: valgono solo se almeno una parte viene davvero tradotta
  function patternLookup(s) {
    if (lang === "it") return null;
    compile();
    for (const p of patterns) {
      const m = s.match(p.re);
      if (!m) continue;
      const vals = {};
      p.names.forEach((n, i) => { vals[n] = translateText(m[i + 1]) ?? m[i + 1]; });
      const out = fill(p.out, vals);
      if (out !== s) return out;
    }
    return null;
  }
  const lookup = (s) => exactLookup(s) ?? patternLookup(s);

  /** Traduce un testo italiano, con eventuali {segnaposto}. */
  function t(s, params) {
    const r = lookup(String(s));
    return fill(r != null ? r : s, params);
  }

  // emoji/simboli iniziali e finali (es. "📅 Turni", "Nome *", "Stato:") restano fuori dalla chiave
  const EDGE = /^([\s\p{Extended_Pictographic}️‍•·→←↑↓✓✔✖➕➖#*:–-]*)([\s\S]*?)([\s:*!?.…•·]*)$/u;
  function translateText(raw) {
    const trimmed = raw.trim();
    if (!trimmed || !/[A-Za-zÀ-ÿ]/.test(trimmed)) return null;
    const m = trimmed.match(EDGE);
    const core = m && m[2];
    const wrap = (r, keepTail = true) => raw.replace(trimmed, m[1] + r + (keepTail ? m[3] : ""));
    // prima le corrispondenze esatte (con e senza emoji/simboli ai bordi), poi i modelli
    let r = exactLookup(trimmed);
    if (r != null) return raw.replace(trimmed, r);
    if (core) {
      if ((r = exactLookup(core)) != null) return wrap(r);
      if (m[3] && (r = exactLookup(core + m[3])) != null) return wrap(r, false);
    }
    if ((r = patternLookup(trimmed)) != null) return raw.replace(trimmed, r);
    if (core && core !== trimmed && (r = patternLookup(core)) != null) return wrap(r);
    return null;
  }

  const ATTRS = ["placeholder", "title", "alt", "aria-label"];
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  function translateTree(rootNode) {
    if (lang === "it" || !rootNode) return;
    if (rootNode.nodeType === 3) {
      const p = rootNode.parentNode;
      if (p && (SKIP.has(p.nodeName) || p.closest?.("[data-no-i18n]"))) return;
      const r = translateText(rootNode.nodeValue);
      if (r != null && r !== rootNode.nodeValue) rootNode.nodeValue = r;
      return;
    }
    if (rootNode.nodeType !== 1 || rootNode.nodeName === "SCRIPT" || rootNode.nodeName === "STYLE" || rootNode.hasAttribute("data-no-i18n")) return;
    for (const a of ATTRS) {
      const v = rootNode.getAttribute(a);
      if (v) { const r = translateText(v); if (r != null && r !== v) rootNode.setAttribute(a, r); }
    }
    if (rootNode.nodeName === "INPUT" && (rootNode.type === "button" || rootNode.type === "submit") && rootNode.value) {
      const r = translateText(rootNode.value); if (r != null) rootNode.value = r;
    }
    if (SKIP.has(rootNode.nodeName)) return; // testo scritto dall'utente
    for (let c = rootNode.firstChild; c; c = c.nextSibling) translateTree(c);
  }

  let observer = null;
  function observe() {
    if (lang === "it" || observer) return;
    translateTree(document.body);
    document.title = t(document.title);
    observer = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "characterData") translateTree(m.target);
        else if (m.type === "attributes") translateTree(m.target);
        else m.addedNodes.forEach(translateTree);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observe);
  else observe();

  function setLang(l) {
    if (!SUPPORTED.includes(l)) return;
    try { localStorage.setItem(KEY, l); } catch (e) { /* storage */ }
    location.reload();
  }

  /** Data/ora nel formato della lingua scelta. */
  const locale = { it: "it-IT", en: "en-GB", fr: "fr-FR", es: "es-ES", de: "de-DE", pt: "pt-PT", ja: "ja-JP", ro: "ro-RO", pl: "pl-PL" }[lang];

  window.t = t;
  window.I18N = { lang, locale, SUPPORTED, NAMES, t, setLang, translateTree };
})();
