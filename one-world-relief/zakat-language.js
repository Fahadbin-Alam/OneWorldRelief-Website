/* One World Relief — Zakat page language switch.
 * English lives in zakat.html. Other languages load on demand from
 * assets/zakat-lang/<code>-v1.json (only top-level files, assets/ and projects/ are deployed), a flat map of English text -> translation.
 * Elements marked data-t (plus the skip link and phone menu) have their English text swapped; data-t-aria swaps
 * aria-label. Qur'an links (data-quran="s:a") open a published translation in
 * the chosen language. Hadith links stay on Sunnah.com (Arabic + English).
 * Exposes window.OWR_ZAKAT_I18N = { t, language, setLanguage }.
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "owrZakatLanguageV2";
  const FILE_VERSION = "v1";
  const LANGUAGES = Object.freeze({
    en: { dir: "ltr" },
    bn: { dir: "ltr", font: "Noto+Sans+Bengali:wght@400;600;700;800", quran: "bengali_rwwad" },
    hi: { dir: "ltr", font: "Noto+Sans+Devanagari:wght@400;600;700;800", quran: "hindi_omari" },
    ur: { dir: "rtl", font: "Noto+Nastaliq+Urdu:wght@400;600;700", quran: "urdu_junagarhi" },
    ar: { dir: "rtl", font: "Noto+Naskh+Arabic:wght@400;600;700", quran: "arabic_moyassar" },
  });
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const normalize = (text) => String(text).replace(/\s+/g, " ").trim();
  const cache = Object.create(null);
  let dictionary = null;
  let language = "en";
  let requestId = 0;

  function fill(text, vars) {
    return vars ? text.replace(/\{(\w+)\}/g, (match, key) => (hasOwn(vars, key) ? String(vars[key]) : match)) : text;
  }
  function t(text, vars) {
    const key = normalize(text);
    const translated = dictionary && typeof dictionary[key] === "string" && dictionary[key] ? dictionary[key] : text;
    return fill(translated, vars);
  }

  function quranUrl(code, reference) {
    const [surah, ayah] = reference.split(":");
    const key = LANGUAGES[code]?.quran;
    if (!key) return `https://quran.com/${surah}/${ayah}`;
    return `https://quranenc.com/${code === "ar" ? "ar" : "en"}/browse/${key}/${surah}/${ayah}`;
  }

  const englishText = new WeakMap();
  const englishAria = new WeakMap();
  function applyToPage() {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.lang = language;
    root.dir = LANGUAGES[language].dir;
    root.dataset.zakatLanguage = language;
    // The skip link and phone menu keep plain shared markup, so they are matched by selector.
    document.querySelectorAll("[data-t], .skip-link, .mobile-nav-menu > summary").forEach((element) => {
      if (!englishText.has(element)) englishText.set(element, normalize(element.textContent));
      element.textContent = t(englishText.get(element));
    });
    document.querySelectorAll("[data-t-aria]").forEach((element) => {
      if (!englishAria.has(element)) englishAria.set(element, normalize(element.getAttribute("aria-label") || ""));
      element.setAttribute("aria-label", t(englishAria.get(element)));
    });
    document.querySelectorAll("a[data-quran]").forEach((link) => { link.href = quranUrl(language, link.dataset.quran); });
    document.querySelectorAll("[data-lang]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.lang === language));
    });
    const note = document.getElementById("zakatLanguageNote");
    if (note) note.hidden = language === "en";
    document.dispatchEvent(new CustomEvent("owr:zakat-language", { detail: { language } }));
  }

  function loadFont(code) {
    const family = LANGUAGES[code]?.font;
    if (!family || document.getElementById(`zakatFont-${code}`)) return;
    const link = document.createElement("link");
    link.id = `zakatFont-${code}`;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${family}&display=swap`;
    document.head.appendChild(link);
  }

  async function loadDictionary(code) {
    if (cache[code]) return cache[code];
    const response = await global.fetch(`assets/zakat-lang/${code}-${FILE_VERSION}.json`, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Translation file returned ${response.status}`);
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Translation file is not a map");
    cache[code] = Object.freeze(data);
    return cache[code];
  }

  function remember(code) {
    try { global.localStorage.setItem(STORAGE_KEY, code); } catch (_error) { /* Storage is optional. */ }
    try {
      const url = new URL(global.location.href);
      if (code === "en") url.searchParams.delete("lang"); else url.searchParams.set("lang", code);
      global.history.replaceState(global.history.state, "", url);
    } catch (_error) { /* Address bar update is optional. */ }
  }

  async function setLanguage(code, options = {}) {
    const next = hasOwn(LANGUAGES, code) ? code : "en";
    const ticket = ++requestId;
    let nextDictionary = null;
    if (next !== "en") {
      loadFont(next);
      try { nextDictionary = await loadDictionary(next); } catch (_error) { return false; }
    }
    if (ticket !== requestId) return false;
    dictionary = nextDictionary;
    language = next;
    applyToPage();
    if (options.remember !== false) remember(next);
    return true;
  }

  global.OWR_ZAKAT_I18N = Object.freeze({
    t,
    get language() { return language; },
    languages: Object.keys(LANGUAGES),
    quranUrl,
    setLanguage,
  });

  if (typeof document === "undefined") return;
  document.querySelectorAll("[data-lang]").forEach((button) => {
    button.addEventListener("click", () => setLanguage(button.dataset.lang));
  });
  let initial = "";
  try { initial = new URL(global.location.href).searchParams.get("lang") || ""; } catch (_error) { initial = ""; }
  if (!hasOwn(LANGUAGES, initial)) {
    try { initial = global.localStorage.getItem(STORAGE_KEY) || ""; } catch (_error) { initial = ""; }
  }
  if (hasOwn(LANGUAGES, initial) && initial !== "en") setLanguage(initial, { remember: false });
})(typeof window !== "undefined" ? window : globalThis);
