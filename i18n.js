/* Tabella in English and Arabic.
 *
 * The screens are written in English. In Arabic, each text is looked up in the Arabic word list (ar.js):
 *   - a fixed text by its English words:            "Search" -> "بحث"
 *   - a text with a value in it by its pattern:     "Take {1} at {2}." -> "تناول {1} الساعة {2}."
 * A pattern's Arabic can say a number of things: "{#1:medicine}" -> "دواء واحد", "دواءان", "3 أدوية", "11 دواءً".
 * Anything that is not in the list stays in English (a medicine's name, the FDA label, your own notes).
 *
 * This file runs first, before the page is drawn: it decides the language and turns the page right-to-left
 * for Arabic. Numbers stay 0-9 in both languages, as on the medicine box.
 */
(function () {
  "use strict";

  const root = document.documentElement;
  const AR = Object.create(null);            // English -> Arabic (ar.js fills it)
  const PLURALS = Object.create(null);       // "medicine" -> { one, two, few, many, hundred }
  const PATTERNS = [];                       // the texts with values in them, ready to match
  const FOUND = new Map();                   // texts already matched against the patterns
  let compiled = false;
  const LETTER = /[A-Za-z]/;
  const ISOLATE = (value) => `⁨${value}⁩`;     // keeps a name or a time in its own direction

  // ---------- which language ----------

  function readChoice() {
    try { return localStorage.getItem("tabella-language") || ""; } catch (error) { return ""; }
  }
  function deviceLanguage() {
    const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]);
    return /^ar\b/i.test(list[0] || "") ? "ar" : "en";
  }
  function resolve(choice) {
    return choice === "ar" || choice === "en" ? choice : deviceLanguage();
  }

  // The Mac's own window: the choice saved in its settings (written into the page by the Mac).
  // A phone (phone mode, or the iPhone edition): this phone's own choice, kept on the phone.
  const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
  const written = root.getAttribute("data-language") || "";
  const saved = written && !/^%/.test(written) ? written : "";
  const choice = saved && LOCAL ? saved : readChoice() || saved || "auto";
  const lang = resolve(choice);
  root.setAttribute("lang", lang);
  root.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  if (lang === "ar") root.classList.add("i18n-wait");      // shown once its words are in Arabic (style.css)

  // ---------- the word list ----------

  // An amount in the middle of an Arabic sentence stays "500 mg", never "mg 500".
  const AMOUNT = /(^|[^\w.,\u2066-\u2068])(\d[\d.,]*\s(?:mg|mcg|g|mL|ml|IU))(?!\w)/g;

  window.TabellaArabic = function (entries) {
    if (lang !== "ar") return;                // in English the list is not needed
    for (const [english, arabic] of Object.entries(entries || {})) {
      if (typeof arabic === "string" && arabic) AR[english.trim()] = arabic.trim().replace(AMOUNT, (whole, before, amount) => before + ISOLATE(amount));   // spaces around a piece are kept by t()
    }
    compiled = false;
    FOUND.clear();
  };
  window.TabellaArabicPlurals = function (entries) { if (lang === "ar") Object.assign(PLURALS, entries || {}); };

  function escape(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function compile() {
    PATTERNS.length = 0;
    for (const [english, arabic] of Object.entries(AR)) {
      if (!/\{\d\}/.test(english)) continue;
      const pieces = english.split(/(\{\d\})/);
      const counted = new Set(Array.from(arabic.matchAll(/\{#(\d):/g), (found) => Number(found[1])));
      const slots = [];
      let source = "^";
      let anchor = "";
      for (const piece of pieces) {
        const slot = /^\{(\d)\}$/.exec(piece);
        if (slot) {
          slots.push(Number(slot[1]));
          source += counted.has(Number(slot[1])) ? "(\\d+)" : "([\\s\\S]*?)";     // "{#1:month}" only fits a number
        }
        else {
          source += escape(piece);
          if (piece.length > anchor.length) anchor = piece;
        }
      }
      if (anchor.replace(/[^A-Za-z]/g, "").length < 3) continue;   // too loose to be safe
      PATTERNS.push({ regex: new RegExp(source + "$"), arabic, slots, anchor });
    }
    PATTERNS.sort((a, b) => b.anchor.length - a.anchor.length);   // the most specific first
    compiled = true;
  }

  // Arabic counting: 1 دواء واحد, 2 دواءان, 3-10 أدوية, 11-99 دواءً, 100 دواء.
  function countWords(count, word) {
    const forms = PLURALS[word];
    const n = Number(count);
    if (!forms || !Number.isFinite(n)) return null;
    if (n === 1 && forms.one) return forms.one;
    if (n === 2 && forms.two) return forms.two;
    const rest = Math.abs(n) % 100;
    if (n === 0 || (rest >= 3 && rest <= 10)) return `${n} ${forms.few}`;
    if (rest >= 11) return `${n} ${forms.many}`;
    return `${n} ${forms.hundred || forms.many}`;
  }

  // Put the values into an Arabic (or English) text: {1}, {2} ... and {#1:word} for a number of things.
  function fillIn(template, values, arabic) {
    return template.replace(/\{(#?)(\d)(?::([a-z-]+))?\}/g, (whole, counted, slot, word) => {
      const value = values[Number(slot)];
      if (value === undefined || value === null) return "";
      if (counted && word) return (arabic && countWords(value, word)) || String(value);
      if (!arabic) return String(value);
      const said = t(String(value));                  // a value can be a text of the list too (a time of day, a kind)
      return said && (LETTER.test(said) || /[:\/]|\d-\d/.test(said)) ? ISOLATE(said) : said;
    });
  }

  function byPattern(text) {
    if (!compiled) compile();
    if (FOUND.has(text)) return FOUND.get(text);
    let result = null;
    for (const pattern of PATTERNS) {
      if (!text.includes(pattern.anchor)) continue;
      const match = pattern.regex.exec(text);
      if (!match) continue;
      const values = {};
      pattern.slots.forEach((slot, index) => { values[slot] = match[index + 1]; });
      result = fillIn(pattern.arabic, values, true);
      break;
    }
    if (FOUND.size > 5000) FOUND.clear();
    FOUND.set(text, result);
    return result;
  }

  // ---------- what the screens use ----------

  // A text in the person's language (unchanged in English, or when the list doesn't have it).
  function t(text) {
    if (lang !== "ar" || typeof text !== "string" || !text) return text;
    const exact = AR[text];
    if (exact !== undefined) return exact;
    const inner = text.trim();
    if (!inner || !LETTER.test(inner)) return text;
    if (inner !== text && AR[inner] !== undefined) return text.replace(inner, () => AR[inner]);
    if (inner.length > 600) return text;                                   // a paragraph of the official label
    const found = byPattern(inner);
    return found === null ? text : (inner === text ? found : text.replace(inner, () => found));
  }

  // A dosage form from the Saudi list, whatever its capitals: "modified-release tablet" -> "أقراص معدّلة الإطلاق".
  function form(text) {
    if (lang !== "ar" || typeof text !== "string" || !text.trim()) return text;
    const inner = text.trim();
    const tidy = inner[0].toUpperCase() + inner.slice(1).toLowerCase();
    return AR[inner] !== undefined ? AR[inner] : AR[tidy] !== undefined ? AR[tidy] : text;
  }

  // A value with Latin letters or numbers in its own direction inside an Arabic line: "500 mg", never "mg 500".
  function bidi(value) {
    const text = value === undefined || value === null ? "" : String(value);
    return lang === "ar" && text && (LETTER.test(text) || /\d/.test(text)) ? ISOLATE(text) : text;
  }

  // A text with values: tf("Take {1} at {2}.", name, time).
  function tf(english, ...values) {
    const map = {};
    values.forEach((value, index) => { map[index + 1] = value; });
    const inner = english.trim();
    if (lang === "ar" && AR[inner] !== undefined) return english.replace(inner, () => fillIn(AR[inner], map, true));
    return fillIn(english, map, false);
  }

  // "3 medicines" in English; "3 أدوية" in Arabic.
  function plural(count, word, words) {
    if (lang === "ar") {
      const said = countWords(count, word);
      if (said) return said;
    }
    return `${count} ${count === 1 ? word : words || `${word}s`}`;
  }

  const MONTHS = {
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
      "December"],
    ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
  };
  const DAYS = {
    en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
  };

  // Every text of a part of the page that was written in index.html (and its tips for VoiceOver).
  const SKIP = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA"]);
  const ATTRIBUTES = ["placeholder", "aria-label", "title", "alt"];
  function translateDom(start) {
    if (lang !== "ar" || !start) return;
    const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        for (let parent = node.parentElement; parent && parent !== start.parentElement; parent = parent.parentElement) {
          if (SKIP.has(parent.tagName) || parent.getAttribute("translate") === "no") return NodeFilter.FILTER_REJECT;
        }
        return LETTER.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach((node) => { node.nodeValue = t(node.nodeValue); });
    const elements = start.nodeType === 1 ? [start, ...start.querySelectorAll("*")] : [];
    for (const element of elements) {
      if (element.closest("[translate='no']")) continue;
      for (const name of ATTRIBUTES) {
        const value = element.getAttribute(name);
        if (value && LETTER.test(value)) element.setAttribute(name, t(value));
      }
    }
  }

  // The words are in place: show the page (style.css keeps an Arabic page hidden until then).
  function ready() { root.classList.remove("i18n-wait"); }

  // Remember this phone's choice (a phone keeps its own language; the Mac keeps it in its settings too).
  function remember(language) {
    try { localStorage.setItem("tabella-language", language); } catch (error) { /* private browsing */ }
  }

  window.TabellaI18n = {
    lang, choice, isArabic: lang === "ar", local: LOCAL, t, tf, plural, translateDom, ready, remember, resolve, bidi, form,
    deviceLanguage, months: MONTHS[lang], days: DAYS[lang], has: (text) => AR[text] !== undefined,
    count: () => Object.keys(AR).length,
  };
})();
