import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const here = (name) => {
  const sibling = new URL(`./${name}`, import.meta.url);
  return existsSync(sibling) ? sibling : new URL(`../${name}`, import.meta.url);
};
const read = (name) => readFileSync(here(name), "utf8");
const normalize = (text) => text.replace(/\s+/g, " ").trim();
const decode = (text) => text.replace(/&amp;/g, "&").replace(/&middot;/g, "·").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"");

export function htmlKeys(html) {
  const keys = [];
  for (const match of html.matchAll(/<(\w+)\b[^>]*\sdata-t(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/g)) {
    assert.doesNotMatch(match[2], /<\w/, `data-t element must contain only text: ${match[0].slice(0, 80)}`);
    keys.push(normalize(decode(match[2])));
  }
  if (html.includes('class="skip-link"')) keys.push("Skip to content");
  if (html.includes('<details class="mobile-nav-menu"><summary>Menu</summary>')) keys.push("Menu");
  for (const match of html.matchAll(/<[^>]*\saria-label="([^"]+)"[^>]*\sdata-t-aria[^>]*>/g)) keys.push(normalize(decode(match[1])));
  return keys;
}

export function scriptKeys(js) {
  const keys = [];
  let index = 0;
  while ((index = js.indexOf("tr(", index)) !== -1) {
    const before = js[index - 1];
    index += 3;
    if (/[\w.]/.test(before)) continue;
    let depth = 1;
    let end = index;
    let quote = null;
    for (; end < js.length && depth > 0; end += 1) {
      const char = js[end];
      if (quote) { if (char === "\\") end += 1; else if (char === quote) quote = null; continue; }
      if (char === "\"" || char === "`") quote = char;
      else if (char === "(") depth += 1;
      else if (char === ")") depth -= 1;
    }
    for (const literal of js.slice(index, end).matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
      if (/^[A-Z{←×−]/.test(literal[1])) keys.push(literal[1]);
    }
  }
  const labels = js.match(/const ASSET_LABELS = Object\.freeze\(\{([\s\S]*?)\}\);/)?.[1] || "";
  for (const literal of labels.matchAll(/: "([^"]+)"/g)) keys.push(literal[1]);
  const steps = js.match(/const stepNames = \[([^\]]+)\]/)?.[1] || "";
  for (const literal of steps.matchAll(/"([^"]+)"/g)) keys.push(literal[1]);
  for (const literal of js.matchAll(/(?:error|errors\[[^\]]+\]|errors\.\w+|missing\[[^\]]+\]|missing\.\w+|issues\.\w+|issues\[[^\]]+\])\s*[:=]\s*"([^"]+)"/g)) keys.push(literal[1]);
  return keys;
}

const TEMPLATED_ENGINE_MESSAGES = [
  "Use no more than 2 decimal places.", "Use no more than 6 decimal places.",
  "Enter a current pure gold price per gram.", "Enter a current pure silver price per gram.",
  "Choose the gold purity.", "Choose the silver purity.", "Enter a trusted current nisab threshold.",
  "Enter a value no greater than {max}.",
];

export function allKeys() {
  return [...new Set([...htmlKeys(read("zakat.html")), ...scriptKeys(read("zakat-calculator.js")), ...TEMPLATED_ENGINE_MESSAGES])];
}

const LANGUAGES = ["bn", "hi", "ur", "ar"];

test("every Zakat page string has a translation in Bengali, Hindi, Urdu and Arabic", () => {
  const keys = allKeys();
  assert.ok(keys.length > 200, `expected the full page to be covered, found ${keys.length} strings`);
  for (const code of LANGUAGES) {
    const dictionary = JSON.parse(read(`assets/zakat-lang/${code}-v1.json`));
    const missing = keys.filter((key) => typeof dictionary[key] !== "string" || !dictionary[key].trim());
    assert.deepEqual(missing, [], `${code} is missing translations`);
    const stale = Object.keys(dictionary).filter((key) => !keys.includes(key));
    assert.deepEqual(stale, [], `${code} has translations for text that is no longer on the page`);
    for (const key of keys) {
      const wanted = [...key.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
      const found = [...dictionary[key].matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
      assert.deepEqual(found, wanted, `${code}: placeholders must match for "${key}"`);
      for (const number of key.match(/\d+(?:\.\d+)?%?/g) || []) {
        assert.ok(dictionary[key].includes(number), `${code}: "${key}" must keep the number ${number}`);
      }
    }
  }
});

test("language switch offers five languages, right-to-left for Urdu and Arabic, and published Qur'an translations", () => {
  const html = read("zakat.html");
  const js = read("zakat-language.js");
  assert.deepEqual([...html.matchAll(/data-lang="(\w+)"/g)].map((match) => match[1]), ["en", "bn", "hi", "ur", "ar"]);
  assert.match(js, /ur: \{ dir: "rtl"/);
  assert.match(js, /ar: \{ dir: "rtl"/);
  for (const key of ["bengali_rwwad", "hindi_omari", "urdu_junagarhi", "arabic_moyassar"]) assert.match(js, new RegExp(key));
  assert.match(html, /<script src="zakat-language-v1\.js"><\/script>\s*<script src="zakat-calculator-simple-v1\.js">/);
  for (const reference of ["bukhari:1395", "bukhari:1405", "bukhari:1454", "bukhari:1464", "abudawud:1573"]) {
    assert.ok(html.includes(`href="https://sunnah.com/${reference}"`), `${reference} should be linked`);
  }
  for (const verse of ["2:43", "9:60"]) assert.ok(html.includes(`data-quran="${verse}"`), `Qur'an ${verse} should be linked`);
});

test("Qur'an links follow the chosen language and the calculator re-renders after a switch", async () => {
  await import(here("zakat-language.js")).catch(() => {});
  const i18n = globalThis.OWR_ZAKAT_I18N;
  assert.equal(i18n.quranUrl("en", "9:60"), "https://quran.com/9/60");
  assert.equal(i18n.quranUrl("bn", "9:60"), "https://quranenc.com/en/browse/bengali_rwwad/9/60");
  assert.equal(i18n.quranUrl("ar", "2:43"), "https://quranenc.com/ar/browse/arabic_moyassar/2/43");
  assert.equal(i18n.t("{amount} above your nisab", { amount: "$5.00" }), "$5.00 above your nisab");
  assert.match(read("zakat-calculator.js"), /addEventListener\?\.\("owr:zakat-language"/);
});
