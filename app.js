/* Medicine Guide: the screens.
 *
 * Everything you see is built here with plain JavaScript (no frameworks). Text from the FDA
 * and from YouTube is always placed with textContent, never as HTML, so it can't run code.
 * The app's own engine (server.py) answers on /api/... and needs the token written into the page.
 */
(function () {
  "use strict";

  const TOKEN = (document.querySelector('meta[name="medguide-token"]') || {}).content || "";
  // The web edition (iPhone): the app's engine runs inside this page (engine.js), with no Mac at all.
  const ENGINE = window.MedGuideEngine || null;
  const WEB = !!ENGINE;
  if (WEB) document.documentElement.setAttribute("data-web", "");   // style.css hides Mac-only buttons
  // Phone mode: this page came from the Mac over Wi-Fi (an address like 192.168.1.23, not "this computer").
  const REMOTE = !WEB && !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
  // iPhone, iPad or Android: you tap, and touch and hold, instead of clicking and pressing keys.
  const TOUCH = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform || ""));
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const MEDSCAPE_URL = "https://reference.medscape.com/drug-interactionchecker";   // the interaction reference
  const TABS = ["overview", "how", "videos", "label"];
  const EXAMPLES = ["Panadol", "Symbicort", "Ozempic", "Ventolin", "Augmentin", "بنادول"];
  const OTHER_NAMES = { acetaminophen: "paracetamol", albuterol: "salbutamol" };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const state = {
    start: null,
    settings: { theme: "auto", textSize: "normal", autoplay: true, speak: false, pro: false },
    med: null,            // the medicine on screen (answer of /api/lookup)
    medSeq: 0,
    label: null,          // the chosen label (answer of /api/label)
    labelId: "",
    labelSeq: 0,
    labelLoading: false,
    labelFail: "",
    pickerOpen: false,
    tab: "overview",
    player: null,
    medArea: null,        // the video player in the medicine's Videos tab
    videos: { keys: "", loading: false, blocks: null, error: "" },   // its how-to videos
    libArea: null,        // the video player in the video library
    libSeq: 0,
    techniqueIndex: {},   // every kind of how-to video (from /api/start), by key
    prefill: null,        // "Add to My medicines": the medicine handed to the family screens (family.js)
    contents: null,       // what is in the chosen US label's products (answer of /api/contents)
    saudiAll: false,      // "Show all" on the Saudi list
    same: null,           // other Saudi brands with the same ingredients (contents.js)
    findSaudi: null,      // Saudi products for a US-only name (contents.js)
    parts: {},            // the screens in family.js and ask.js
    pharmacist: null,     // pharmacist mode: who is set up, and who unlocked it (safety.js)
    pharmacistSession: "",   // the code from unlocking pharmacist mode (in memory only: a reload locks it)
  };
  // safety.js fills these in: asking for the pharmacist's PIN, and the "Report a problem" box.
  const hooks = { unlock: null, report: null };

  // ---------- icons ----------

  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    power: '<path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    "arrow-left": '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    steps: '<path d="M10 6h10M10 12h10M10 18h10M4 6h1M4 12h1M4 18h1"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
    book: '<path d="M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2z"/><path d="M5 20a2 2 0 0 0 2 1h12v-3"/>',
    play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor" stroke="none"/>',
    prev: '<path d="m15 18-6-6 6-6"/>',
    next: '<path d="m9 18 6-6-6-6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    trash: '<path d="M4 7h16M10 7V4h4v3M6.5 7l1 13h9l1-13"/>',
    bookmark: '<path d="M6 3.5h12v17l-6-4-6 4z"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
    volume: '<path d="M4 9.5v5h4l5 4v-13l-5 4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
    replay: '<path d="M4 12a8 8 0 1 0 2.34-5.66"/><path d="M4 4v5h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    food: '<path d="M5.5 3v5a2 2 0 0 0 4 0V3M7.5 3v5M7.5 10v11"/><path d="M17.5 21V3c-2.3 1.6-3.2 4.6-3.2 8.5h3.2"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    // safety, privacy and help (safety.js)
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.8M12 17.3v.01"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M5 19.5h14"/>',
    upload: '<path d="M12 15.5V4.5M7 9l5-5 5 5"/><path d="M5 19.5h14"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
    phone: '<path d="M6.5 3.5h3l1.5 4-2 1.3a10 10 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    folder: '<path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.3l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v9.3A1.5 1.5 0 0 1 19 19.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
    print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="7.5" rx="1.5"/><path d="M7 14h10v6.5H7z"/>',
    // the family screens (family.js and ask.js)
    home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    today: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8 5.7-5.8"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.4 1.9 5 4.9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    chat: '<path d="M4 5h16v11H9.5L5 20v-4H4z"/><path d="m12 7.6.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z"/>',
    pill: '<g transform="rotate(-45 12 12)"><path d="M12 8H7.5a4 4 0 0 0 0 8H12z" fill="currentColor" stroke="none" opacity=".3"/><rect x="3.5" y="8" width="17" height="8" rx="4"/><path d="M12 8v8"/></g>',
    box: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
    camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 8.5h2.5V11H8zM13.5 8.5H16V11h-2.5zM8 13h2.5v2.5H8zM13.5 13.5h.01M16 13h.01M14.5 15.5H16"/>',
    // kinds of medicine, for the video library
    pen: '<g transform="rotate(45 12 12)"><rect x="9" y="5.5" width="6" height="11" rx="1.5"/><path d="M10.5 5.5V3h3v2.5M12 16.5v4"/><rect x="10.5" y="9" width="3" height="3.5" rx=".6"/></g>',
    vial: '<rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="M10 6v1.5M14 6v1.5"/><rect x="7.5" y="7.5" width="9" height="14" rx="2"/><path d="M7.5 12.5h9M7.5 17h9"/>',
    syringe: '<g transform="rotate(45 12 12)"><rect x="9.5" y="6" width="5" height="10" rx="1"/><path d="M12 6V2.5M9.5 2.5h5M12 16v5.5M9.5 9h2M9.5 12h2"/></g>',
    inhaler: '<rect x="11" y="2.5" width="6" height="6" rx="1.5"/><path d="M9.5 8.5h9V19a2 2 0 0 1-2 2H5a1.5 1.5 0 0 1-1.5-1.5v-3A1.5 1.5 0 0 1 5 15h4.5z"/>',
    drop: '<path d="M12 3c3.4 4.4 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.6-6.6 6-11z"/>',
    bullet: '<g transform="rotate(45 12 12)"><path d="M12 3.5c2.6 0 4.2 3.2 4.2 7V19a1.8 1.8 0 0 1-1.8 1.8H9.6A1.8 1.8 0 0 1 7.8 19v-8.5c0-3.8 1.6-7 4.2-7z"/></g>',
    patch: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><rect x="8" y="8" width="8" height="8" rx="1.5"/><path d="M6.5 12h.01M17.5 12h.01M12 6.5h.01M12 17.5h.01"/>',
    // forms of medicine, for "What's in it"
    tablet: '<circle cx="12" cy="12" r="8.5"/><path d="M6 12h12"/>',
    bottle: '<path d="M9.5 3h5v3h-5z"/><path d="M8.5 6h7l1.5 3v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9z"/><path d="M7 12h10M7 17h10"/>',
    spray: '<rect x="7" y="9" width="10" height="12" rx="2.5"/><path d="M10 9V6h4v3M11 6V3h2v3M17.5 4.5l2-1M17.5 7l2.5 0"/>',
    tube: '<path d="M5 4h14l-2 13H7z"/><path d="M9.5 17h5v2.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M8 8h8"/>',
    sachet: '<path d="M5 3.5h14v17H5z"/><path d="M5 7h14M8 3.5l1 1.5 1-1.5 1 1.5 1-1.5 1 1.5 1-1.5 1 1.5 1-1.5"/><path d="M9 12h6M9 15h4"/>',
  };

  function icon(name, extra) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "icon" + (extra ? " " + extra : ""));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.innerHTML = ICONS[name] || "";
    return svg;
  }
  function fillIcons(root) {
    $$("[data-icon]", root).forEach((node) => { if (!node.firstChild) node.append(icon(node.dataset.icon)); });
  }

  // ---------- building the page ----------

  function el(tag, props) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of Array.prototype.slice.call(arguments, 2).flat(Infinity)) {
      if (child === undefined || child === null || child === false) continue;
      node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }
  const button = (props, ...children) => el("button", Object.assign({ type: "button" }, props), ...children);

  // Like node.replaceChildren(), but lists are opened up and empty values are skipped (never shown as "null").
  function fill(node, ...children) {
    node.replaceChildren(...children.flat(Infinity).filter((child) => child !== undefined && child !== null && child !== false));
    return node;
  }

  // A video picture from YouTube. If it can't load, a plain placeholder takes its place.
  function thumbnail(src, lazy) {
    if (!src) return el("span", { class: "thumb-missing", "aria-hidden": "true" }, icon("video"));
    const img = el("img", { src, alt: "", loading: lazy ? "lazy" : null });
    img.addEventListener("error", () => img.replaceWith(el("span", { class: "thumb-missing", "aria-hidden": "true" }, icon("video"))), { once: true });
    return img;
  }

  function titleCase(text) {
    return String(text || "").split(" ").map((word) => word.slice(0, 1).toUpperCase() + word.slice(1)).join(" ");
  }
  function plural(count, word) { return `${count} ${word}${count === 1 ? "" : "s"}`; }
  function isTyping(target) {
    return target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  }
  function debounce(fn, wait) {
    let timer = 0;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
  }

  function note(tone, title, lines, actions) {
    const iconName = tone === "danger" || tone === "warn" ? "alert" : tone === "ok" ? "check" : "info";
    return el("div", { class: `note ${tone}`, role: tone === "danger" ? "alert" : null },
      icon(iconName),
      el("div", { class: "note-body" },
        title ? el("strong", { text: title }) : null,
        [].concat(lines || []).filter(Boolean).map((line) => (line instanceof Node ? line : el("p", { text: line }))),
        actions && actions.length ? el("div", { class: "note-actions" }, actions) : null));
  }
  function errorNote(message, retry) {
    return note("danger", "That didn't work", message,
      retry ? [button({ class: "btn small", onClick: retry }, icon("refresh"), "Try again")] : []);
  }
  function loading(text) {
    return el("div", { class: "loading-row", role: "status" }, el("span", { class: "spinner" }), el("span", { text }));
  }
  function skeleton() {
    return el("div", { class: "card skeleton", "aria-hidden": "true" }, el("span"), el("span"), el("span"), el("span"));
  }

  let toastTimer = 0;
  function toast(message, tone) {
    const box = $("#toast");
    box.replaceChildren(icon(tone === "bad" ? "alert" : tone === "good" ? "check" : "info"), el("span", { text: message }));
    box.className = "toast" + (tone ? " " + tone : "");
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, tone === "bad" ? 7000 : 3500);
  }

  // ---------- talking to the app's engine ----------

  class ApiError extends Error {}

  // The web edition hands each question to the engine inside this page; the Mac app asks its server.
  async function send(method, url, options) {
    if (!WEB) {
      const response = await fetch(url, options);
      let data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      return { ok: response.ok, status: response.status, data };
    }
    const answer = await ENGINE.request(method, url, options.body || "", options.headers["X-MedGuide-Pharmacist"] || "");
    return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, data: answer.data };
  }

  async function request(method, path, params, body, retried) {
    const url = params ? `${path}?${new URLSearchParams(params)}` : path;
    const options = { method, cache: "no-store", headers: { "X-MedGuide-Token": TOKEN } };
    if (state.pharmacistSession) options.headers["X-MedGuide-Pharmacist"] = state.pharmacistSession;
    if (body !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }
    let response;
    try {
      response = await send(method, url, options);
    } catch (error) {
      throw new ApiError(WEB ? (error && error.message) || "The app's engine stopped. Close the app and open it again."
        : REMOTE
        ? "Can't reach Medicine Guide on your Mac. Check that it is running there, and that this phone is on the same Wi-Fi."
        : "The app is not answering. If you closed its Terminal window, start Medicine Guide again.");
    }
    const data = response.data;
    // Pharmacist mode is needed: ask for the PIN (or set it up), then try once more.
    if (!response.ok && data && data.pharmacist && hooks.unlock && !retried) {
      state.pharmacistSession = "";
      if (await hooks.unlock(data.pharmacist, data.error)) return request(method, path, params, body, true);
    }
    if (!response.ok) throw new ApiError((data && data.error) || `Something went wrong (error ${response.status}). Please try again.`);
    return data || {};
  }
  const api = {
    get: (path, params) => request("GET", path, params),
    post: (path, body) => request("POST", path, null, body || {}),
  };

  async function openOutside(url) {
    if (REMOTE || WEB) {            // on the iPhone: open the page right here, on the phone
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      await api.post("/api/open", { url });
      toast("Opened in your web browser.");
    } catch (error) {
      toast(error.message, "bad");
    }
  }

  // ---------- photos and files in the web edition ----------
  // The Mac app shows your pill and box photos from /photos/... on its server. The web edition keeps them
  // inside the engine, so each photo is fetched once, kept as a "blob" address, and put in place when ready.

  const PHOTO_WAIT = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#photo=";
  const photoCache = new Map();          // name -> blob address (or a promise while loading)

  function photoUrl(name) {
    if (!WEB) return `/photos/${encodeURIComponent(name)}?t=${encodeURIComponent(TOKEN)}`;
    const known = photoCache.get(name);
    if (typeof known === "string") return known;
    if (!known) photoCache.set(name, loadPhoto(name));
    return PHOTO_WAIT + encodeURIComponent(name);
  }

  async function loadPhoto(name) {
    try {
      const data = await api.get("/api/photo", { name });
      const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
      const address = URL.createObjectURL(new Blob([bytes], { type: data.type || "image/jpeg" }));
      photoCache.set(name, address);
      $$(`img[src="${PHOTO_WAIT + encodeURIComponent(name)}"]`).forEach((img) => { img.src = address; });
    } catch (error) {
      photoCache.delete(name);
    }
  }

  if (WEB) {                             // a photo shown before its file arrived gets it as soon as it is added
    new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node.nodeType !== 1) continue;
          const images = node.tagName === "IMG" ? [node] : Array.from(node.querySelectorAll("img"));
          for (const img of images) {
            const src = img.getAttribute("src") || "";
            if (!src.startsWith(PHOTO_WAIT)) continue;
            const known = photoCache.get(decodeURIComponent(src.slice(PHOTO_WAIT.length)));
            if (typeof known === "string") img.src = known;
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function fileBlob(file) {
    if (file.base64 !== undefined) {
      return new Blob([Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))], { type: file.type });
    }
    return new Blob([file.text || ""], { type: `${file.type}; charset=utf-8` });
  }

  // Save or share a file the engine made (a copy of everything, a spreadsheet, a calendar file).
  async function saveFile(file) {
    const blob = fileBlob(file);
    if (TOUCH && navigator.canShare && typeof File === "function") {
      const shared = new File([blob], file.name, { type: file.type });
      if (navigator.canShare({ files: [shared] })) {
        try {
          await navigator.share({ files: [shared], title: file.name });
          return "shared";
        } catch (error) {
          if (error && error.name === "AbortError") return "cancelled";
        }
      }
    }
    const address = URL.createObjectURL(blob);
    const link = el("a", { href: address, download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(address), 60000);
    return "saved";
  }

  // The web edition reads the code on a medicine box inside the engine's worker (zxing); the Mac reads it
  // on its server. image: the photo's bytes (Uint8Array) or a camera frame (ImageData) -> [{text, kind}].
  const decode = WEB && ENGINE.decode ? (image) => ENGINE.decode(image) : null;

  // A calendar file opens best from a real web address: the page puts it in the app's own cache, where the
  // offline helper (sw.js) hands it to Safari, which then offers "Add All". Without the helper: a download.
  async function openCalendarFile(file) {
    if (WEB && window.caches && navigator.serviceWorker && navigator.serviceWorker.controller) {
      try {
        const address = `calendar/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.ics`;
        const cache = await caches.open("medguide-files");
        for (const old of await cache.keys()) await cache.delete(old);      // only the newest file is needed
        await cache.put(new URL(address, location.href).href, new Response(file.text, { headers: {
          "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="medicines.ics"' } }));
        location.href = address;
        return "opened";
      } catch (error) { /* fall back to a download */ }
    }
    return saveFile(file);
  }

  // ---------- settings ----------

  function applySettings(settings) {
    Object.assign(state.settings, settings || {});
    const root = document.documentElement;
    const s = state.settings;
    if (s.theme === "light" || s.theme === "dark") root.setAttribute("data-theme", s.theme);
    else root.removeAttribute("data-theme");
    if (s.textSize === "large" || s.textSize === "larger") root.setAttribute("data-text", s.textSize);
    else root.removeAttribute("data-text");
    $$("#themeChoice button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.theme)));
    $$("#textChoice button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.textSize)));
    $("#autoplayChoice").checked = !!s.autoplay;
    $("#speakChoice").checked = !!s.speak;
    if (s.pro) root.setAttribute("data-pro", ""); else root.removeAttribute("data-pro");   // details for professionals
    $$("#proChoice, .pro-switch input").forEach((box) => { box.checked = !!s.pro; });
    if (state.player) state.player.updateToggles();
  }

  async function saveSetting(change) {
    const before = {};
    Object.keys(change).forEach((key) => { before[key] = state.settings[key]; });
    applySettings(change);
    try {
      const data = await api.post("/api/settings", change);
      applySettings(data.settings);
      return true;
    } catch (error) {
      applySettings(before);                  // not saved: show the old choice again
      toast(error.message, "bad");
      return false;
    }
  }

  let lastFocus = null;
  function openSettings() {
    lastFocus = document.activeElement;
    $("#settingsModal").hidden = false;
    $("#connectionResult").replaceChildren();
    const first = $("#themeChoice button[aria-checked='true']") || $("#settingsModal button");
    first.focus();
  }
  function closeSettings() {
    $("#settingsModal").hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function setupSettings() {
    $("#settingsButton").addEventListener("click", openSettings);
    $("#settingsModal").addEventListener("click", (event) => {
      if (event.target.id === "settingsModal" || event.target.closest("[data-close]")) closeSettings();
    });
    document.addEventListener("keydown", (event) => {     // Escape closes it, wherever the focus is
      if (event.key === "Escape" && !$("#settingsModal").hidden) { event.preventDefault(); closeSettings(); }
    });
    $("#settingsModal").addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusable = $$("button, input, [tabindex='0']", $("#settingsModal")).filter((node) => !node.disabled && node.offsetParent);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    $$("#themeChoice button").forEach((b) => b.addEventListener("click", () => saveSetting({ theme: b.dataset.value })));
    $$("#textChoice button").forEach((b) => b.addEventListener("click", () => saveSetting({ textSize: b.dataset.value })));
    $("#autoplayChoice").addEventListener("change", (event) => saveSetting({ autoplay: event.target.checked }));
    $("#speakChoice").addEventListener("change", (event) => saveSetting({ speak: event.target.checked }));
    $("#proChoice").addEventListener("change", (event) => saveSetting({ pro: event.target.checked }));
    $("#sourcesLink").addEventListener("click", () => { closeSettings(); location.hash = "#/sources"; });
    $$("[data-goto]", $("#settingsModal")).forEach((link) => link.addEventListener("click", () => {
      closeSettings();
      location.hash = link.dataset.goto;
    }));
    $("#checkConnection").addEventListener("click", checkConnection);
  }

  let checking = false;
  async function checkConnection() {
    if (checking) return;              // (not "disabled": that would take the keyboard focus away)
    checking = true;
    const list = $("#connectionResult");
    const buttonNode = $("#checkConnection");
    buttonNode.setAttribute("aria-busy", "true");
    list.replaceChildren(el("li", {}, el("span", { class: "spinner" }), "Checking ..."));
    try {
      const result = await api.get("/api/connection");
      const row = (name, value) => el("li", { class: value === "ok" ? "ok" : "bad" },
        icon(value === "ok" ? "check" : "alert"), `${name}: ${value === "ok" ? "working" : value}`);
      list.replaceChildren(row("FDA medicine labels", result.fda), row("YouTube videos", result.youtube));
    } catch (error) {
      list.replaceChildren(el("li", { class: "bad" }, icon("alert"), error.message));
    } finally {
      checking = false;
      buttonNode.removeAttribute("aria-busy");
    }
  }

  // ---------- home ----------

  // The home picture: medicines made to look real, with no names on anything (light or dark with the
  // theme, from style.css). If the picture can't be loaded, the drawn scene is shown instead.
  function showHero(looks) {
    const art = $("#heroArt");
    const drawn = () => {
      art.classList.remove("photo");
      art.dataset.hero = "drawn";
      if (window.Scenes) art.innerHTML = window.Scenes.hero(looks);
    };
    if (art.dataset.hero === "drawn") return drawn();
    if (art.dataset.hero) return;
    art.dataset.hero = "photo";
    art.classList.add("photo");
    const found = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(art).backgroundImage || "");
    if (!found) return drawn();
    const probe = new Image();
    probe.onerror = drawn;
    probe.src = found[1];
  }

  function renderHome() {
    const start = state.start || { guides: [], recent: [], library: [] };
    if (state.parts.safety) fill($("#homeNotes"), state.parts.safety.homeNotes(start));
    if (state.parts.learn) state.parts.learn.fillHome(start);
    fill($("#examples"),
      el("span", { class: "label", text: "Try:" }),
      EXAMPLES.map((name) => button({ class: "chip", dir: "auto", onClick: () => go(name) }, name)));
    showHero(start.guides.map((g) => g.look));

    renderFamilyStrip(start);
    $("#recentBlock").hidden = !start.recent.length;
    $("#recentList").replaceChildren(...start.recent.map((name) =>
      button({ class: "chip", dir: "auto", onClick: () => go(name) }, icon("clock"), name)));

    $("#guideGrid").replaceChildren(...start.guides.map((guide) => {
      const art = el("div", { class: "guide-thumb" });
      if (window.Scenes) art.innerHTML = window.Scenes.thumb(guide.look);
      return el("a", { class: "guide-card", href: `#/m/${encodeURIComponent(guide.key)}/how` },
        art,
        el("div", { class: "guide-info" },
          el("div", { class: "row" }, el("h3", { text: guide.title }), reviewBadge(guide.reviewed)),
          el("p", { text: guide.device }),
          el("span", { class: "badge primary" }, icon("steps"), `${guide.steps} animated steps`)));
    }));

    $("#libraryGrid").replaceChildren(...(start.library || []).map((group) =>
      el("a", { class: "group-card", href: `#/videos/${group.key}` },
        el("span", { class: "gc-icon" }, icon(group.icon)),
        el("span", { class: "gc-body" },
          el("span", { class: "gc-title", text: group.title }),
          el("span", { class: "gc-what", text: group.what }),
          el("span", { class: "gc-count" }, icon("video"), plural(group.count, "video"))))));
  }

  function renderFamilyStrip(start) {
    const family = start.family || [];
    const avatar = (person) => el("span", { class: `avatar c-${person.color || "teal"}`, "aria-hidden": "true",
      text: (Array.from((person.name || "?").trim())[0] || "?").toUpperCase() });
    fill($("#familyStrip"),
      family.length
        ? [family.map((person) => el("a", { class: "person-chip", href: `#/family/${person.id}` }, avatar(person),
          el("span", { class: "pch-text" }, el("bdi", { class: "pch-name", text: person.name }),
            el("span", { class: "pch-count", text: person.medicines ? plural(person.medicines, "medicine") : "No medicines yet" })))),
        el("div", { class: "strip-actions" },
          el("a", { class: "btn primary", href: "#/today" }, icon("today"), "Today's doses"),
          el("a", { class: "btn", href: "#/ask" }, icon("chat"), "Ask"))]
        : el("div", { class: "strip-empty" },
          el("p", { text: "Add each person's medicines, with a photo of the real pill and box. The app reminds you, lets you tick each dose, checks the box with the camera and warns about interactions." }),
          el("div", { class: "strip-actions" },
            el("a", { class: "btn primary", href: "#/family" }, icon("users"), "Add your family"),
            el("a", { class: "btn", href: "#/ask" }, icon("chat"), "Ask the AI helper"))));
  }

  function setupHome() {
    $("#clearRecent").addEventListener("click", async () => {
      try {
        await api.post("/api/recent/clear");
        if (state.start) state.start.recent = [];
        renderHome();
        toast("Recent searches cleared.", "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    });
  }

  // "Report a problem" (safety.js shows the box): what is wrong, on the screen you are on.
  function report(where) {
    if (hooks.report) hooks.report(where);
  }
  function reportButton(where, text) {
    return button({ class: "link-btn report-link", onClick: () => report(where) }, icon("alert"), text || "Report a problem");
  }

  function reviewBadge(reviewed) {
    return reviewed
      ? el("span", { class: "badge ok", title: "Checked by a pharmacist or doctor" }, icon("shield"), "Checked")
      : el("span", { class: "badge warn", title: "Not yet checked by a pharmacist or doctor" }, "Draft");
  }

  async function showHome() {
    stopActivity();
    state.med = null;
    state.medSeq += 1;                       // a medicine that is still loading is not shown
    state.libSeq += 1;
    showView("homeView");
    document.title = "Medicine Guide";
    $("#searchInput").value = "";
    $("#searchClear").hidden = true;
    try {
      setStart(await api.get("/api/start"));
      renderHome();
    } catch (error) {
      /* the home page still works with what we had */
    }
  }

  // Which menu item (top bar, and the tab bar on a phone) belongs to each screen.
  const NAV = { homeView: "home", medicineView: "home", todayView: "today", familyView: "family", askView: "ask", libraryView: "videos",
    helpView: "help", learnView: "help" };

  function showView(id) {
    $$(".view").forEach((view) => { view.hidden = view.id !== id; });
    $$("[data-nav]").forEach((link) => {
      if (link.dataset.nav === NAV[id]) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    window.scrollTo(0, 0);
  }

  // ---------- search box ----------

  const search = { options: [], active: -1 };

  function setupSearch() {
    const input = $("#searchInput"), list = $("#suggestList"), clear = $("#searchClear");
    // The full hint does not fit an iPhone's search box, so narrow screens get a short one.
    const longHint = input.placeholder, narrow = window.matchMedia("(max-width: 480px)");
    const fitHint = () => { input.placeholder = narrow.matches ? "Name, like Panadol" : longHint; };
    fitHint();
    narrow.addEventListener("change", fitHint);

    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      search.active = -1;
    };
    const highlight = (index) => {
      search.active = index;
      $$("li", list).forEach((li, i) => li.setAttribute("aria-selected", String(i === index)));
      if (index >= 0) {
        input.setAttribute("aria-activedescendant", `opt-${index}`);
        list.children[index].scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    };
    const choose = (index) => {
      const item = search.options[index];
      if (!item) return;
      input.value = titleCase(item.name);
      close();
      go(item.name);
    };
    const update = () => {
      clear.hidden = !input.value;
      const value = input.value.trim().toLowerCase();
      const names = state.start ? state.start.names : [];
      if (!value) { search.options = []; close(); return; }
      const starts = [], contains = [];
      for (const item of names) {
        const fields = [item.name, item.search];
        if (fields.some((field) => field.startsWith(value))) starts.push(item);
        else if (value.length >= 3 && fields.some((field) => field.includes(value))) contains.push(item);
      }
      search.options = starts.concat(contains).slice(0, 8);
      search.active = -1;
      list.replaceChildren(...search.options.map((item, index) => el("li", {
        id: `opt-${index}`, role: "option", "aria-selected": "false",
        onMousedown: (event) => { event.preventDefault(); choose(index); },
      },
        el("span", { class: "s-name", text: titleCase(item.name) }),
        el("span", { class: "s-search", text: item.search !== item.name ? item.search : "" }),
        item.guide ? el("span", { class: "badge primary", text: "Guide" }) : null,
        item.video ? el("span", { class: "badge info", text: "Video" }) : null)));
      list.hidden = !search.options.length;
      input.setAttribute("aria-expanded", String(!list.hidden));
    };

    input.addEventListener("input", update);
    input.addEventListener("focus", () => { if (input.value) update(); });
    input.addEventListener("blur", () => setTimeout(close, 150));
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && search.options.length) {
        event.preventDefault();
        list.hidden = false;
        input.setAttribute("aria-expanded", "true");
        highlight(Math.min(search.active + 1, search.options.length - 1));
      } else if (event.key === "ArrowUp" && search.options.length) {
        event.preventDefault();
        highlight(Math.max(search.active - 1, -1));
      } else if (event.key === "Enter" && search.active >= 0 && !list.hidden) {
        event.preventDefault();
        choose(search.active);
      } else if (event.key === "Escape") {
        close();
      }
    });
    $("#searchForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) { input.focus(); toast("Type a medicine name first."); return; }
      close();
      input.blur();
      go(query);
    });
    clear.addEventListener("click", () => { input.value = ""; update(); input.focus(); });
    document.addEventListener("keydown", (event) => {
      if (event.key === "/" && !isTyping(event.target) && $("#settingsModal").hidden) {
        event.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  // Scroll so the top of a part of the page sits just below the search bar.
  // (scrollIntoView would put it at the very top, hidden under the bar.)
  function scrollToPart(node) {
    const barBottom = $(".topbar").getBoundingClientRect().bottom;
    window.scrollBy({ top: node.getBoundingClientRect().top - barBottom - 12, behavior: "smooth" });
  }

  // ---------- moving between screens ----------

  function go(query, tab) {
    const hash = `#/m/${encodeURIComponent(query)}${tab ? "/" + tab : ""}`;
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function where() {
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    if (parts[0] === "m" && parts[1]) {
      let query = "";
      try { query = decodeURIComponent(parts[1]); } catch (error) { query = ""; }
      if (query.trim()) return { view: "medicine", query: query.trim(), tab: parts[2] || "" };
    }
    if (parts[0] === "videos") return { view: "library", key: parts[1] || "" };
    const part = Object.values(state.parts).find((item) => item.views.includes(parts[0]));
    if (part) {
      return { view: "part", part, parts: parts.map((piece) => { try { return decodeURIComponent(piece); } catch (error) { return ""; } }) };
    }
    return { view: "home" };
  }

  async function route() {
    const place = where();
    if (place.view === "part") {                  // Today, Family or Ask (family.js, ask.js)
      stopActivity();
      state.med = null;
      state.medSeq += 1;
      state.libSeq += 1;
      $("#searchInput").value = "";
      $("#searchClear").hidden = true;
      return place.part.open(place.parts);
    }
    if (place.view === "library") return openLibrary(place.key);
    if (place.view !== "medicine") return showHome();
    if (state.med && state.med.query === place.query && !state.med.failed) {
      showView("medicineView");
      selectTab(place.tab || "overview", false);       // no tab in the address = the overview (as selectTab writes it)
      return;
    }
    return openMedicine(place.query, place.tab);
  }

  function stopActivity() {
    if (state.player) { state.player.destroy(); state.player = null; }
    parkVideo(state.medArea);
    parkVideo(state.libArea);
    if ("speechSynthesis" in window) { try { window.speechSynthesis.cancel(); } catch (error) { /* ignore */ } }
  }

  // ---------- one medicine ----------

  async function openMedicine(query, tab) {
    const seq = ++state.medSeq;
    stopActivity();
    Object.assign(state, { med: null, label: null, labelId: "", labelFail: "", labelLoading: false, pickerOpen: false, medArea: null,
      contents: null, saudiAll: false, same: null, findSaudi: null });
    state.videos = { keys: "", loading: false, blocks: null, error: "" };
    showView("medicineView");
    $("#searchInput").value = query;
    $("#searchClear").hidden = false;
    $("#medTitle").textContent = titleCase(query);
    $("#medBadges").replaceChildren();
    $("#medSub").textContent = "Looking it up ...";
    $("#tab-how").hidden = true;
    selectTab("overview", false);
    $("#panel-overview").replaceChildren(loading("Searching medicine labels ..."), skeleton());
    ["how", "videos", "label"].forEach((name) => $(`#panel-${name}`).replaceChildren());

    let data;
    try {
      data = await api.get("/api/lookup", { q: query });
    } catch (error) {
      if (seq !== state.medSeq) return;
      state.med = { query, failed: true };
      $("#medSub").textContent = "";
      $("#panel-overview").replaceChildren(errorNote(error.message, () => openMedicine(query, tab)));
      return;
    }
    if (seq !== state.medSeq) return;
    data.query = query;
    state.med = data;
    document.title = `${data.name} · Medicine Guide`;
    $("#tab-how").hidden = !data.guide;
    renderHead();
    renderOverview();
    if (data.guide) renderGuide();
    renderVideos();
    renderLabelPanel();
    selectTab(tab === "how" && data.guide ? "how" : (tab === "videos" || tab === "label") ? tab : "overview", false);
    if (data.labels.length) loadLabel(data.labels[0].setId);
  }

  function renderHead() {
    const data = state.med;
    $("#medTitle").textContent = data.name;
    const badges = [];
    if (data.guide) badges.push(el("span", { class: "badge primary" }, icon("steps"), "Step-by-step guide"));
    if (state.label && state.label.summary.kind) {
      const kind = state.label.summary.kind;
      badges.push(el("span", { class: `badge ${kind === "Prescription" ? "info" : "ok"}`, text: kind }));
    }
    $("#medBadges").replaceChildren(...badges);

    const sub = [];
    if (data.typed && data.typed !== data.name.toLowerCase()) {
      sub.push("You typed ", el("bdi", { text: data.typed }), ". ");
    }
    const other = OTHER_NAMES[data.search] || otherName(data.search);     // "acetaminophen and caffeine" -> "paracetamol and caffeine"
    if (other && other === data.name.toLowerCase()) {
      sub.push("In the US it is called ", el("strong", { text: data.search }), ".");
    } else if (data.search && data.search !== data.name.toLowerCase()) {
      sub.push("Contains ", el("strong", { text: data.search }), other ? ` (also called ${other})` : "", ".");
    } else if (labelGeneric(data) && labelGeneric(data) !== data.name.toLowerCase()) {      // a brand: Motrin -> ibuprofen
      const generic = labelGeneric(data), also = otherName(generic);
      sub.push("Contains ", el("strong", { text: generic }), also ? ` (also called ${also})` : "", ".");
    } else {
      sub.push("Medicine information in plain words.");
    }
    $("#medSub").replaceChildren(...sub);
  }

  function selectTab(name, updateHash) {
    if (!TABS.includes(name) || (name === "how" && !(state.med && state.med.guide))) name = "overview";
    const previous = state.tab;
    state.tab = name;
    $$("#tabs [role=tab]").forEach((tab) => {
      const on = tab.dataset.tab === name;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    TABS.forEach((tab) => { $(`#panel-${tab}`).hidden = tab !== name; });
    if (previous === "how" && name !== "how" && state.player) state.player.leave();
    if (previous === "videos" && name !== "videos") parkVideo(state.medArea);
    if (name === "how" && state.player) state.player.enter();
    if (name === "videos") loadTechniques();
    if (updateHash !== false && state.med && state.med.query) {
      history.replaceState(null, "", `#/m/${encodeURIComponent(state.med.query)}${name === "overview" ? "" : "/" + name}`);
    }
  }

  function setupTabs() {
    $$("#tabs [role=tab]").forEach((tab) => tab.addEventListener("click", () => selectTab(tab.dataset.tab)));
    $("#tabs").addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const tabs = $$("#tabs [role=tab]").filter((tab) => !tab.hidden);
      const index = tabs.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      let next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
      next = (next + tabs.length) % tabs.length;
      tabs[next].focus();
      selectTab(tabs[next].dataset.tab);
    });
  }

  // ---------- overview ----------

  function renderOverview() {
    const data = state.med;
    const parts = [];
    if (data.guide) parts.push(guideCallout(data.guide));
    else if (data.guideHidden) parts.push(note("info", "", "A step-by-step guide for this medicine is waiting to be checked by a pharmacist, so it is hidden for now."));
    parts.push(el("div", { id: "videoSlot", hidden: true }));
    if (data.viaSaudi) {
      parts.push(note("info", `${niceName(data.viaSaudi.trade)} has no US label under its own name`,
        `These are the US labels of its ingredient, ${data.viaSaudi.search}. The product is on the Saudi (SFDA) list below.`));
    }
    const extra = state.parts.contents;            // contents.js: what's in it, brand names, details for professionals
    if (extra) parts.push(extra.whatsInCard(data) || el("div", { id: "whatsIn", hidden: true }));
    parts.push(el("div", { id: "labelArea", class: "panel" }));
    parts.push(extra ? (extra.saudiCard(data, addToMine) || el("div", { id: "saudiCard", hidden: true })) : saudiCard(data));
    parts.push(el("div", { class: "action-row" },
      button({ class: "btn", onClick: () => addToMine(null) }, icon("plus"), "Add to My medicines"),
      button({ class: "btn", onClick: () => openOutside(MEDSCAPE_URL) }, icon("external"), "Interactions on Medscape")),
      el("p", { class: "small-print", text: "My medicines gives reminders with a tick, a camera check of the box, and the interaction check. " +
        "Trusted interaction checkers (Medscape, Drugs.com, WebMD) are the reference: My medicines → Interactions opens them." }));
    if (data.guide) parts.push(goodToKnow(data.guide));
    parts.push(el("p", { class: "source-note" }, icon("info"), el("span", {
      text: `Label information comes from the US Food and Drug Administration (openFDA), shown shorter and plainer. ` +
        `The same medicine sold in ${(state.start && state.start.country) || "your country"} can have a different leaflet: always check the leaflet in your box.`,
    }), el("a", { class: "link-btn", href: "#/sources" }, "Sources"),
    reportButton({ kind: "medicine", ref: data.query, title: data.name })));
    $("#panel-overview").replaceChildren(...parts);
    renderLabelArea();
    renderVideoCallout();
  }

  // Put a fresh "What's in it" card or Saudi card in place of the old one (contents.js calls these).
  function refreshWhatsIn() {
    const old = $("#whatsIn");
    if (!old || !state.med || !state.parts.contents) return;
    old.replaceWith(state.parts.contents.whatsInCard(state.med) || el("div", { id: "whatsIn", hidden: true }));
  }
  function refreshSaudi() {
    const old = $("#saudiCard");
    if (!old || !state.med || !state.parts.contents) return;
    old.replaceWith(state.parts.contents.saudiCard(state.med, addToMine) || el("div", { id: "saudiCard", hidden: true }));
  }
  // The active ingredients of the US label on show: "acetaminophen, aspirin and caffeine" ("" when unknown).
  function labelGeneric(data) {
    const label = (data.labels || []).find((item) => item.setId === state.labelId) || (data.labels || [])[0];
    return label && label.generic ? label.generic.toLowerCase().replace(/\s*\(nsaids?\)/g, "").replace(/\s+/g, " ").trim() : "";
  }

  // "acetaminophen, aspirin and caffeine" -> "paracetamol, aspirin and caffeine" ("" when it is the same)
  function otherName(name) {
    const text = String(name || "");
    const other = text.split(/(,\s*(?:and\s+)?|\s+and\s+)/).map((part) => OTHER_NAMES[part] || part).join("");
    return other === text ? "" : other;
  }

  // "PANADOL EXTRA" -> "Panadol Extra" (words with numbers or dots stay as they are)
  // (short codes like XR, SR and HFA stay in capitals; words with numbers or dots stay as they are: "500MG", "B.P")
  const KEEP_CAPS = new Set(["XR", "SR", "CR", "MR", "ER", "XL", "LA", "OD", "ODT", "DS", "HCT", "HFA", "IV", "IM", "EC", "DT", "MUPS", "SFDA", "IU"]);
  const UNIT_WORDS = { MG: "mg", MCG: "mcg", ML: "mL" };
  function niceName(text) {
    return String(text || "").split(" ").map((word) => UNIT_WORDS[word] ||
      (/^[A-Z][A-Z'-]+$/.test(word) && !KEEP_CAPS.has(word) ? word[0] + word.slice(1).toLowerCase() : word)).join(" ");
  }

  // The products with this name on the Saudi (SFDA) Drugs List.
  function saudiCard(data) {
    const saudi = data.saudi || { products: [] };
    if (saudi.error) {
      return el("p", { class: "small-print with-icon" }, icon("info"), `The Saudi (SFDA) list could not be searched: ${saudi.error}`);
    }
    if (!saudi.products.length) return null;
    return el("section", { class: "card saudi-card", "aria-label": "Registered in Saudi Arabia" },
      el("div", { class: "block-head" },
        el("h3", { class: "with-icon" }, icon("shield"), "Registered in Saudi Arabia (SFDA)"),
        el("span", { class: "small-print", text: saudi.by === "scientific" ? "Products with this ingredient" : "Products with this name" })),
      el("div", { class: "saudi-list" }, saudi.products.map((product) => el("div", { class: "saudi-row" },
        el("div", { class: "sr-text" }, el("strong", { text: product.trade }),
          el("span", { text: [product.scientific, product.strength ? `strength ${product.strength}` : "", product.form].filter(Boolean).join(" · ") })),
        product.price ? el("span", { class: "sr-price", text: `${product.price} SAR` }) : null,
        button({ class: "btn small", onClick: () => addToMine(product) }, icon("plus"), "Add to My medicines")))),
      saudi.more ? el("p", { class: "small-print", text: "More products have this name. Type the full name on your box to see fewer." }) : null,
      el("p", { class: "small-print", text: "From the SFDA Drugs List (sfda.gov.sa), searched just now. Prices are in Saudi riyals." }));
  }

  // Hand the medicine to the family screens: "who is it for?", then the form, filled in.
  function addToMine(product) {
    const data = state.med;
    state.prefill = product
      ? { name: niceName(product.trade), scientific: product.scientific,
        strength: [product.strength, product.strengthUnit].filter(Boolean).join(" "), form: product.form,
        sfda: { reg: product.reg, nid: product.nid, trade: product.trade, scientific: product.scientific,
          strength: product.strength, form: product.form, price: product.price, strengthUnit: product.strengthUnit || "",
          route: product.route || "", legal: product.legal || "", storage: product.storage || "", atc: product.atc || [],
          size: product.size || "", sizeUnit: product.sizeUnit || "", packageType: product.packageType || "" } }
      : { name: titleCase(data.name), scientific: data.search && data.search !== data.name.toLowerCase() ? data.search : "" };
    location.hash = "#/family/add";
  }

  function guideCallout(guide) {
    const art = el("div", { class: "callout-art", "aria-hidden": "true" });
    if (window.Scenes) art.innerHTML = window.Scenes.thumb(guide.look);
    return el("div", { class: "callout" }, art,
      el("div", { class: "callout-text" },
        el("h3", { text: `How to use ${guide.title}, step by step` }),
        el("p", { text: `${guide.animation.length} animated steps. ${guide.device}` }),
        el("div", {}, reviewBadge(guide.reviewed))),
      button({ class: "btn primary big", onClick: () => selectTab("how") }, icon("play"), "Show me how"));
  }

  // For a medicine with how-to videos (and no step-by-step guide): a big "Watch how" at the top.
  function videoCallout() {
    const data = state.med;
    const keys = medTechniqueKeys();
    if (!data || data.guide || !keys.length) return null;
    const kinds = keys.map((key) => state.techniqueIndex[key]);
    return el("div", { class: "callout" },
      el("div", { class: "callout-art video-art", "aria-hidden": "true" },
        thumbnail(kinds[0].thumb, true), el("span", { class: "play-circle" }, icon("play"))),
      el("div", { class: "callout-text" },
        el("h3", { text: `Watch how to use ${data.name}` }),
        el("p", { text: kinds.map((kind) => kind.title).join(" · ") }),
        el("div", {}, el("span", { class: "badge info" }, icon("video"), "Free how-to videos"))),
      button({ class: "btn primary big", onClick: () => selectTab("videos") }, icon("play"), "Watch how"));
  }

  function renderVideoCallout() {
    const slot = $("#videoSlot");
    if (!slot) return;
    const callout = videoCallout();
    fill(slot, callout);
    slot.hidden = !callout;
  }

  function goodToKnow(guide) {
    return el("section", { class: "card", "aria-label": "Good to know" },
      el("div", { class: "section-title" }, el("h3", { text: "Good to know" }), reviewBadge(guide.reviewed)),
      el("ul", { class: "know-list", style: "margin-top:.75rem" },
        guide.steps.map((line) => el("li", {}, icon("check"), el("span", { text: line })))));
  }

  function renderLabelArea() {
    const area = $("#labelArea");
    const data = state.med;
    if (!area || !data) return;
    if (data.labelError) {
      area.replaceChildren(note("danger", "Medicine labels could not be loaded", [data.labelError,
        data.guide ? "The step-by-step guide still works without internet." : ""],
        [button({ class: "btn small", onClick: () => openMedicine(data.query, state.tab) }, icon("refresh"), "Try again")]));
      return;
    }
    if (!data.labels.length) {
      area.replaceChildren(noLabelBox());
      return;
    }
    const extra = state.parts.contents;
    const parts = [labelPicker(), extra ? extra.usLine() : null];
    if (state.labelLoading) parts.push(el("div", { class: "quick-grid" }, skeleton(), skeleton(), skeleton()));
    else if (state.labelFail) parts.push(errorNote(state.labelFail, () => loadLabel(state.labelId)));
    else if (state.label) parts.push(whenCard(state.label.when), quickCards(state.label), extra ? extra.proUsCard() : null);
    fill(area, parts);
  }

  // short: the Full label tab, where "what to do" (on the overview) is not repeated.
  function noLabelBox(short) {
    const data = state.med;
    const found = data.guide || (data.saudi && data.saudi.products.length);
    if (short && state.parts.contents && data.links && !found) {
      return el("div", { class: "empty" },
        el("h3", { text: `No medicine label found for “${data.name}”` }),
        el("p", { text: "What to do next is on the Overview." }),
        el("div", { class: "note-actions" }, button({ class: "btn small", onClick: () => selectTab("overview") }, icon("info"), "Go to the Overview")));
    }
    if (state.parts.contents && data.links) return state.parts.contents.notFound(data);
    return el("div", { class: "empty" },
      el("h3", { text: data.guide ? "No US FDA label was found for this name" : `No medicine label found for “${data.name}”` }),
      el("p", { text: "Check the spelling, or try the ingredient name. It is printed on the box, usually under the brand name." }),
      data.didYouMean && data.didYouMean.length
        ? el("div", {}, el("p", { text: "Did you mean:", style: "margin-bottom:.5rem" }),
          el("div", { class: "chips" }, data.didYouMean.map((name) => button({ class: "chip", onClick: () => go(name) }, titleCase(name)))))
        : null,
      el("p", { class: "small-print", text: "Medicines that are only sold outside the US may not have a US label." }));
  }

  function labelPicker() {
    const data = state.med;
    const current = data.labels.find((label) => label.setId === state.labelId) || data.labels[0];
    const many = data.labels.length > 1;
    const toggle = many ? button({
      class: "btn small", "aria-expanded": String(state.pickerOpen), "aria-controls": "pickerList",
      onClick: () => { state.pickerOpen = !state.pickerOpen; renderLabelArea(); },
    }, state.pickerOpen ? "Hide the list" : `Choose another (${data.labels.length})`) : null;

    const parts = [el("div", { class: "picker-current" },
      el("div", { class: "pc-text" },
        el("span", { class: "pc-label", text: "Showing the label of" }),
        el("span", { class: "pc-name", text: `${current.brand} by ${current.maker}` }),
        el("span", { class: "pc-meta", text: [current.kind, current.route, `updated ${current.date}`].filter(Boolean).join(" · ") })),
      toggle)];
    if (state.pickerOpen && many) {
      parts.push(el("div", { class: "picker-list", id: "pickerList", role: "group", "aria-label": "Labels to choose from" },
        el("p", { class: "picker-hint", text: "Pick the one that matches your box: the maker, the form (tablet, pen, inhaler ...) and the strength. These are US labels." }),
        data.labels.map((label) => labelOption(label, label.setId === current.setId)),
        data.more ? el("p", { class: "small-print", text: `Showing the ${data.labels.length} closest matches.` }) : null));
    }
    return el("div", { class: "picker" }, parts);
  }

  function labelOption(label, chosen) {
    const badges = [
      label.kind ? el("span", { class: `badge ${label.kind === "Prescription" ? "info" : "ok"}`, text: label.kind }) : null,
      label.route ? el("span", { class: "badge", text: label.route }) : null,
      label.original ? el("span", { class: "badge primary", text: "Maker's own label" }) : null,
      label.hasMedguide ? el("span", { class: "badge", text: "Patient leaflet" }) : null,
      label.hasInstructions ? el("span", { class: "badge", text: "Instructions for use" }) : null,
      el("span", { class: "badge", text: `Updated ${label.date}` }),
    ];
    return button({
      class: "label-option", "aria-pressed": String(chosen),
      onClick: () => { state.pickerOpen = false; if (!chosen) loadLabel(label.setId); else renderLabelArea(); },
    },
      el("span", { class: "radio", "aria-hidden": "true" }),
      el("span", { class: "lo-body" },
        el("span", { class: "lo-title" }, label.brand, el("span", { text: ` · ${label.maker}` })),
        el("span", { class: "small-print", text: label.generic }),
        el("span", { class: "lo-meta" }, badges)));
  }

  async function loadLabel(setId) {
    const seq = ++state.labelSeq;
    Object.assign(state, { labelId: setId, label: null, labelFail: "", labelLoading: true });
    loadContents(setId);
    renderLabelArea();
    renderLabelPanel();
    renderVideoCallout();                    // another label can be another device
    if (state.tab === "videos") loadTechniques();
    try {
      const detail = await api.get("/api/label", { id: setId });
      if (seq !== state.labelSeq) return;
      state.label = detail;
    } catch (error) {
      if (seq !== state.labelSeq) return;
      state.labelFail = error.message;
    }
    state.labelLoading = false;
    renderHead();
    renderLabelArea();
    renderLabelPanel();
  }

  // What is in this label's products: each ingredient's strength (FDA NDC Directory).
  async function loadContents(setId) {
    if (state.contents && state.contents.setId === setId && !state.contents.error) return;
    const med = state.med;
    state.contents = { setId, loading: true };
    refreshWhatsIn();
    let found;
    try {
      found = { setId, data: await api.get("/api/contents", { id: setId }) };
    } catch (error) {
      found = { setId, error: error.message };
    }
    if (state.med !== med || state.labelId !== setId) return;
    state.contents = found;
    refreshWhatsIn();
    if (!state.labelLoading) renderLabelArea();
  }

  function quickCards(detail) {
    const icons = { "What it is for": "info", "How to use it": "steps" };
    return el("div", { class: "quick-grid" }, detail.quick.map((card) =>
      el("article", { class: `card quick-card ${card.tone || ""}` },
        el("h3", {}, icon(card.tone ? "alert" : icons[card.title] || "info"), card.title),
        paragraphs(card.lines || [], "", "qc-body"),
        card.source ? el("p", { class: "source", text: card.source }) : null,
        (card.lines || [])[0] === "Not listed on this label." ? el("p", { class: "small-print", text: "Check the leaflet in your box, or ask your pharmacist." }) : null,
        card.section ? el("p", { class: "source pro-only", text: `Label section: ${sectionTitle(detail, card.section)}` }) : null,
        card.section ? button({ class: "link-btn", onClick: () => openSection(card.section) },
          card.cut ? "Read all of it" : "See it in the full label") : null)));
  }

  function sectionTitle(detail, key) {
    const found = (detail.sections || []).find((section) => section.key === key);
    return found ? found.title : key.replace(/_/g, " ");
  }

  // ---------- when to take it: food, the best time, foods and drinks to avoid ----------

  // The label's own words, with the important part marked.
  function markedText(quote) {
    const text = quote.text || "";
    const parts = [];
    let at = 0;
    for (const [start, end] of (quote.marks || []).slice().sort((a, b) => a[0] - b[0])) {
      if (start < at || end > text.length || end <= start) continue;
      if (start > at) parts.push(text.slice(at, start));
      parts.push(el("mark", { text: text.slice(start, end) }));
      at = end;
    }
    parts.push(text.slice(at));
    return parts;
  }

  function whenRow(kind, iconName, label, value, hint, missing) {
    return el("div", { class: `when-row ${kind}${missing ? " missing" : ""}` },
      el("span", { class: "when-icon" }, icon(iconName)),
      el("div", { class: "when-text" },
        el("span", { class: "when-label", text: label }),
        value instanceof Node ? value : el("strong", { class: "when-value", text: value }),
        hint ? el("span", { class: "when-hint", text: hint }) : null));
  }

  function whenCard(when) {
    if (!when) return null;
    const food = when.food || {};
    const time = when.time || {};
    const avoid = when.avoid || [];
    const rows = [];
    if (food.key || when.swallowed) rows.push(whenRow("food", "food", "Food", food.text, food.hint, !food.key));
    rows.push(whenRow("time", "clock", "Best time", time.text || "Not stated on this label",
      time.note || (time.text ? "" : "Follow your prescription, or ask your pharmacist."), !time.text));
    if (avoid.length) {
      rows.push(whenRow("avoid", "ban", "Avoid or limit",
        el("ul", { class: "when-list" }, avoid.map((item) => el("li", { text: item.text }))), "", false));
    }

    // the label's words behind each answer (one line per sentence, even when it backs two answers)
    const words = [];
    const add = (index, tag) => {
      const quote = (when.quotes || [])[index];
      if (!quote) return;
      const same = words.find((item) => item.quote.text === quote.text);
      if (same) { if (!same.tags.includes(tag)) same.tags.push(tag); same.quote.marks = same.quote.marks.concat(quote.marks || []); return; }
      words.push({ quote: { ...quote, marks: (quote.marks || []).slice() }, tags: [tag] });
    };
    add(food.quote, "Food");
    add(time.quote, "Best time");
    (time.extras || []).forEach((index) => add(index, "Best time"));
    (time.more || []).forEach((index) => add(index, "Another schedule"));
    avoid.forEach((item) => add(item.quote, "Avoid"));

    return el("section", { class: "card when-card", "aria-labelledby": "whenTitle" },
      el("h3", { id: "whenTitle" }, icon("clock"), "When to take it"),
      el("div", { class: "when-rows" }, rows),
      words.length ? el("details", { class: "when-words" },
        el("summary", {}, `The label's own words (${words.length})`),
        el("ul", {}, words.map(({ quote, tags }) => el("li", {},
          el("span", { class: "ww-tags" }, tags.map((tag) => el("span", { class: "badge", text: tag }))),
          el("q", {}, markedText(quote)),
          quote.field ? button({ class: "link-btn ww-from", onClick: () => openSection(quote.field) }, `From: ${quote.section}`)
            : el("span", { class: "ww-from", text: `From: ${quote.section}` }))))) : null,
      el("p", { class: "source", text: "Read from this label. What your doctor or pharmacist told you comes first." }));
  }

  function openSection(key) {
    selectTab("label");
    const details = document.getElementById(`sec-${key}`);
    if (!details) return;
    details.hidden = false;
    details.open = true;
    const group = details.closest(".label-group");
    if (group) group.hidden = false;
    scrollToPart(details);
    details.querySelector("summary").focus({ preventScroll: true });
  }

  // ---------- the full label ----------

  function renderLabelPanel() {
    const panel = $("#panel-label");
    const data = state.med;
    if (!panel || !data) return;
    if (data.labelError) {
      panel.replaceChildren(errorNote(data.labelError, () => openMedicine(data.query, "label")));
      return;
    }
    if (!data.labels.length) { panel.replaceChildren(noLabelBox(true)); return; }
    if (state.labelFail) { panel.replaceChildren(errorNote(state.labelFail, () => loadLabel(state.labelId))); return; }
    if (!state.label) { panel.replaceChildren(loading("Loading the label ..."), skeleton()); return; }

    const detail = state.label, s = detail.summary;
    const head = el("div", { class: "label-head" },
      el("div", { class: "lh-text" },
        el("h2", { text: s.brand }),
        el("p", { class: "lh-meta", text: [s.generic, s.maker, s.kind, `updated ${s.date}`].filter(Boolean).join(" · ") })),
      el("div", { class: "lh-actions" },
        detail.dailymed ? button({ class: "btn small", onClick: () => openOutside(detail.dailymed) }, icon("external"), "Official label (DailyMed)") : null,
        button({ class: "btn small", onClick: () => openOutside(MEDSCAPE_URL) }, icon("external"), "Interactions on Medscape")));

    const find = el("input", { type: "search", class: "text-input", dir: "auto", placeholder: "Find a word, like pregnancy, alcohol or children", "aria-label": "Find a word in this label" });
    const count = el("span", { class: "find-count", "aria-live": "polite" });
    const body = el("div", { class: "panel" });
    for (const group of detail.groups) {
      const sections = detail.sections.filter((section) => section.group === group.key);
      if (sections.length) body.append(el("section", { class: "label-group" }, el("h3", { text: group.title }), sections.map(sectionBox)));
    }
    if (!detail.sections.length) body.append(note("info", "", "This label has no readable sections. Open the official label instead."));
    find.addEventListener("input", debounce(() => applyFind(body, find.value, count), 160));
    fill(panel, head,
      state.med.labels.length > 1 ? el("p", { class: "small-print" }, "Not your box? ",
        button({ class: "link-btn", onClick: () => { state.pickerOpen = true; selectTab("overview"); renderLabelArea(); } }, "Choose another label")) : null,
      el("div", { class: "find-row" }, find, count),
      body,
      el("p", { class: "source-note" }, icon("info"), el("span", { text: detail.disclaimer })));
  }

  function readingTime(section) {
    const words = section.paragraphs.join(" ").split(/\s+/).length;
    return words < 120 ? "short" : `${Math.max(1, Math.round(words / 200))} min read`;
  }

  function sectionBox(section) {
    const details = el("details", { class: "sec" + (section.key === "boxed_warning" ? " boxed" : ""), id: `sec-${section.key}`, dataset: { key: section.key } });
    details.open = section.key === "boxed_warning";
    details.append(
      el("summary", {}, section.key === "boxed_warning" ? icon("alert") : null, el("span", { text: section.title }),
        el("span", { class: "sec-count", text: readingTime(section) })),
      paragraphs(section.paragraphs, ""));
    return details;
  }

  // Paragraphs, with lines that start with "• " shown as a list.
  function paragraphs(lines, term, className) {
    const body = el("div", { class: className || "sec-body" });
    let list = null;
    for (const line of lines) {
      if (line.startsWith("• ")) {
        if (!list) { list = el("ul"); body.append(list); }
        list.append(el("li", {}, marked(line.slice(2), term)));
      } else {
        list = null;
        body.append(el("p", {}, marked(line, term)));
      }
    }
    return body;
  }

  function marked(text, term) {
    if (!term) return text;
    const lower = text.toLowerCase(), needle = term.toLowerCase(), parts = [];
    let from = 0, at;
    while ((at = lower.indexOf(needle, from)) !== -1) {
      if (at > from) parts.push(text.slice(from, at));
      parts.push(el("mark", { text: text.slice(at, at + needle.length) }));
      from = at + needle.length;
    }
    if (from < text.length) parts.push(text.slice(from));
    return parts;
  }

  function applyFind(body, value, countNode) {
    const term = value.trim().length >= 2 ? value.trim() : "";
    const needle = term.toLowerCase();
    let found = 0;
    $$("details.sec", body).forEach((details) => {
      const section = state.label.sections.find((item) => item.key === details.dataset.key);
      const hits = term ? section.paragraphs.reduce((sum, line) => sum + line.toLowerCase().split(needle).length - 1, 0) : 0;
      const match = !term || hits > 0 || section.title.toLowerCase().includes(needle);
      details.hidden = !match;
      details.replaceChild(paragraphs(section.paragraphs, term), details.querySelector(".sec-body"));
      details.querySelector(".sec-count").textContent = term && hits ? `found ${hits}×` : readingTime(section);
      if (term) { details.open = match; if (match) found += 1; }
      else details.open = section.key === "boxed_warning";
    });
    $$(".label-group", body).forEach((group) => { group.hidden = !$$("details.sec", group).some((d) => !d.hidden); });
    countNode.textContent = term ? (found ? `Found in ${plural(found, "section")}` : "Not found in this label") : "";
  }

  // ---------- the step-by-step player ----------

  class Player {
    constructor(guide) {
      this.guide = guide;
      this.steps = guide.animation;
      this.index = 0;
      this.elapsed = 0;
      this.playing = false;
      this.finished = false;
      this.userPaused = false;
      this.visible = false;
      this.speaking = false;
      this.timer = 0;
      this.seen = new Set();
      this.build();
      this.show(0);
    }

    build() {
      this.stage = el("div", { class: "stage", role: "img", "aria-label": "Drawing of the current step" });
      this.stepNo = el("span", { class: "step-no" });
      this.stepText = el("p", { class: "step-text", "aria-live": "polite" });
      this.bar = el("div");
      this.playBtn = button({ class: "btn primary play-btn", onClick: () => this.toggle() });
      this.prevBtn = button({ class: "btn", onClick: () => this.go(this.index - 1) }, icon("prev"), "Back");
      this.nextBtn = button({ class: "btn", onClick: () => this.go(this.index + 1) }, "Next", icon("next"));
      this.speakBtn = button({ class: "btn small toggle-btn", title: "Read each step aloud", onClick: () => saveSetting({ speak: !state.settings.speak }).then(() => this.speak()) },
        icon("volume"), "Read aloud");
      this.autoBtn = button({ class: "btn small toggle-btn", title: "Start playing automatically when you open a guide", onClick: () => saveSetting({ autoplay: !state.settings.autoplay }) },
        icon("play"), "Auto-play");
      if (!("speechSynthesis" in window)) this.speakBtn.hidden = true;
      this.list = el("ol", { class: "step-list", "aria-label": "All steps" },
        this.steps.map((step, i) => el("li", {}, button({ onClick: () => this.go(i) },
          el("span", { class: "num", text: String(i + 1) }), el("span", { text: step.text })))));
      this.main = el("div", { class: "player-main" },
        this.stage,
        el("div", { class: "caption" }, this.stepNo, this.stepText),
        el("div", { class: "progress", "aria-hidden": "true" }, this.bar),
        el("div", { class: "controls" }, this.prevBtn, this.playBtn, this.nextBtn, el("span", { class: "spacer" }), this.autoBtn, this.speakBtn));
      this.side = el("div", { class: "player-side" }, this.list);
      this.root = el("div", { class: "player", tabindex: "0", "aria-label": "Step-by-step player. Left and right arrow keys: previous and next step. Space bar: play or pause." },
        this.main, this.side);
      this.root.addEventListener("keydown", (event) => {
        if (event.key === "ArrowRight") { event.preventDefault(); this.go(this.index + 1); }
        else if (event.key === "ArrowLeft") { event.preventDefault(); this.go(this.index - 1); }
        else if (event.key === " " && event.target === this.root) { event.preventDefault(); this.toggle(); }
      });
      this.updateToggles();
      this.updatePlayButton();
    }

    show(index) {
      this.index = Math.max(0, Math.min(index, this.steps.length - 1));
      this.elapsed = 0;
      this.last = performance.now();
      const step = this.steps[this.index];
      if (step.media && step.media.kind === "photo") {
        this.stage.replaceChildren(el("img", { src: step.media.url, alt: "" }));
      } else if (step.media && step.media.kind === "video") {
        const clip = el("video", { src: step.media.url, autoplay: true, loop: true, playsinline: true, muted: true });
        clip.muted = true;
        this.stage.replaceChildren(clip);
      } else {
        this.stage.innerHTML = window.Scenes ? window.Scenes.render(step.scene, this.guide.look) : "";
      }
      if (step.heic) this.stage.append(el("span", { class: "badge warn stage-tag", text: `Your photo ${step.mediaName}.heic can't be shown here: save it as JPG.` }));
      const look = this.guide.look || {};
      this.countFrom = step.scene === "press" ? Number(look.press || 10) : step.scene === "hold" ? Number(look.hold || 10) : 0;
      this.updatePhase();
      this.stepNo.textContent = `Step ${this.index + 1} of ${this.steps.length}`;
      this.stepText.textContent = step.text;
      this.stage.setAttribute("aria-label", `Drawing: ${step.text}`);
      $$("button", this.list).forEach((item, i) => {
        if (i === this.index) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
        const done = this.seen.has(i) && i !== this.index;
        item.classList.toggle("done", done);
        const num = item.querySelector(".num");
        num.replaceChildren(done ? icon("check") : String(i + 1));
      });
      const current = this.list.children[this.index];
      if (current && this.visible) {
        const box = this.list.getBoundingClientRect(), row = current.getBoundingClientRect();
        if (row.top < box.top || row.bottom > box.bottom) this.list.scrollTop += row.top - box.top - 8;
      }
      this.prevBtn.disabled = this.index === 0;
      this.nextBtn.disabled = this.index === this.steps.length - 1;
      this.bar.style.width = "0%";
      this.speak();
    }

    updatePhase() {
      if (!this.countFrom) { this.stage.removeAttribute("data-phase"); return; }
      const lead = 1.5, t = this.elapsed;
      let phase = "start", remaining = this.countFrom, progress = 0;
      if (t >= lead + this.countFrom) { phase = "end"; remaining = 0; progress = 1; }
      else if (t >= lead) { phase = "count"; remaining = Math.ceil(this.countFrom - (t - lead)); progress = (t - lead) / this.countFrom; }
      this.stage.setAttribute("data-phase", phase);
      const number = this.stage.querySelector("[data-count]");
      if (number) number.textContent = String(Math.max(0, remaining));
      const ring = this.stage.querySelector("[data-ring]");
      if (ring) ring.style.strokeDashoffset = String(Number(ring.getAttribute("data-ring")) * Math.min(1, Math.max(0, progress)));
    }

    tick() {
      const now = performance.now();
      this.elapsed += Math.min(0.5, (now - this.last) / 1000);
      this.last = now;
      const total = this.steps[this.index].seconds || 7;
      this.bar.style.width = `${Math.min(100, (this.elapsed / total) * 100)}%`;
      this.updatePhase();
      if (this.elapsed >= total && !this.speaking) {
        this.seen.add(this.index);
        if (this.index < this.steps.length - 1) this.show(this.index + 1);
        else this.finish();
      }
    }

    play() {
      if (this.finished) { this.finished = false; this.seen.clear(); this.show(0); }
      this.removeDone();
      this.playing = true;
      this.userPaused = false;
      this.last = performance.now();
      clearInterval(this.timer);
      this.timer = setInterval(() => this.tick(), 100);
      this.updatePlayButton();
    }

    pause() {
      this.playing = false;
      clearInterval(this.timer);
      this.updatePlayButton();
    }

    toggle() {
      if (this.playing) { this.pause(); this.userPaused = true; }
      else this.play();
    }

    go(index) {
      if (index < 0 || index >= this.steps.length) return;
      if (index > this.index) this.seen.add(this.index);
      this.finished = false;
      this.removeDone();
      this.show(index);
    }

    finish() {
      this.pause();
      this.finished = true;
      this.bar.style.width = "100%";
      const overlay = el("div", { class: "stage-done" },
        el("span", { class: "done-check" }, icon("check")),
        el("h3", { text: `That's all ${this.steps.length} steps` }),
        el("div", { class: "row" },
          button({ class: "btn", onClick: () => this.play() }, icon("replay"), "Watch again"),
          button({ class: "btn primary", onClick: () => selectTab("videos") }, icon("video"), "Watch a video")));
      this.stage.append(overlay);
      this.updatePlayButton();
    }

    removeDone() {
      const overlay = this.stage.querySelector(".stage-done");
      if (overlay) overlay.remove();
    }

    enter() {
      this.visible = true;
      if (state.settings.autoplay && !this.playing && !this.finished && !this.userPaused) this.play();
      this.speak();
      requestAnimationFrame(() => this.reveal());
    }

    // Scroll just enough to show the whole drawing and its buttons (never hiding its top under the search bar).
    reveal() {
      if (!this.visible || !this.root.isConnected) return;
      const box = this.main.getBoundingClientRect();
      const barBottom = $(".topbar").getBoundingClientRect().bottom;
      const needed = Math.min(box.bottom + 16 - window.innerHeight, box.top - barBottom - 16);
      if (needed > 0) window.scrollBy({ top: needed, behavior: "smooth" });
    }

    leave() {
      this.visible = false;
      this.pause();
      if ("speechSynthesis" in window) { try { window.speechSynthesis.cancel(); } catch (error) { /* ignore */ } }
      this.speaking = false;
    }

    speak() {
      this.speaking = false;
      if (!state.settings.speak || !this.visible || !("speechSynthesis" in window)) return;
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const text = `Step ${this.index + 1}. ${this.steps[this.index].text}`;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "en-US";
        utterance.rate = 0.95;
        const stop = () => { if (this.utterance === utterance) this.speaking = false; };
        utterance.onend = stop;
        utterance.onerror = stop;
        this.utterance = utterance;
        this.speaking = true;
        synth.speak(utterance);
        setTimeout(stop, 2500 + text.split(" ").length * 450);   // never wait forever
      } catch (error) {
        this.speaking = false;
      }
    }

    updatePlayButton() {
      this.playBtn.replaceChildren(icon(this.playing ? "pause" : this.finished ? "replay" : "play"),
        this.playing ? "Pause" : this.finished ? "Again" : "Play");
      this.playBtn.setAttribute("aria-label", this.playing ? "Pause the steps" : "Play the steps");
    }

    updateToggles() {
      this.speakBtn.setAttribute("aria-pressed", String(!!state.settings.speak));
      this.autoBtn.setAttribute("aria-pressed", String(!!state.settings.autoplay));
    }

    destroy() {
      this.leave();
      this.root.remove();
    }
  }

  function renderGuide() {
    const guide = state.med.guide;
    if (state.player) state.player.destroy();
    state.player = new Player(guide);
    const review = guide.reviewed
      ? note("ok", "Checked", guide.review, [reportButton({ kind: "guide", ref: guide.key, title: guide.title })])
      : note("warn", guide.review[0], guide.review.slice(1), [reportButton({ kind: "guide", ref: guide.key, title: guide.title })]);
    const tip = WEB ? null : el("p", { class: "media-tip" },     // the web edition has no media folder
      "Tip: you can show your own photo or short video for any step. Put it in the ",
      el("code", { text: "media" }), REMOTE || WEB ? " folder of the app's data folder on your Mac (Settings → Your files), named like "
        : " folder of the app's data folder (Settings → Your files), named like ",
      el("code", { text: `${guide.key}_1.jpg` }), " or ", el("code", { text: `${guide.key}_3.mp4` }), ".");
    state.player.side.prepend(review);       // beside the steps, so the drawing fits in the window
    $("#panel-how").replaceChildren(
      el("div", { class: "how-head" }, el("h2", { text: `How to use ${guide.title}` }), el("p", { class: "block-note", text: guide.device })),
      state.player.root,
      goodToKnow(guide),
      tip);
  }

  // ---------- videos ----------
  // A "video area" is one player (the frame and the details under it) with the video cards that play in it.
  // The medicine page has one in its Videos tab; the video library has one for each kind of video.

  const VIDEO_NOTE = "Videos are made by other people and are not checked by a doctor. The uploader of each video is " +
    "shown under it. Always follow the leaflet in your box.";

  function videoArea(forMedicine) {
    const area = { forMedicine, current: null, scope: null,
      frame: el("div", { class: "video-frame" }), meta: el("div", { class: "video-meta" }) };
    area.root = el("div", { class: "video-layout" }, area.frame, area.meta);
    return area;
  }

  function showEmptyFrame(area, text, busy) {
    area.current = null;
    area.frame.replaceChildren(el("div", { class: "frame-empty" }, busy ? el("span", { class: "spinner" }) : icon("video"), el("p", { text })));
    area.meta.replaceChildren();
    markCurrent(area);
  }

  // The video's picture with a play button (nothing plays until you click it).
  function showPoster(area, video, onPlay) {
    area.current = video;
    area.frame.replaceChildren(button({ class: "frame-poster", "aria-label": `Play: ${video.title}`, onClick: onPlay || (() => playVideo(area, video)) },
      thumbnail(video.thumbnail),
      el("span", { class: "play-circle" }, icon("play"))));
    renderMeta(area, video);
    markCurrent(area);
  }

  function playVideo(area, video) {
    if (!area || !video || !VIDEO_ID.test(video.id)) return;
    area.current = video;
    const src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&modestbranding=1&playsinline=1&autoplay=1`;
    area.frame.replaceChildren(el("iframe", {
      src, title: video.title || "How-to video", allowfullscreen: true,
      allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
      referrerpolicy: "strict-origin-when-cross-origin",
    }));
    renderMeta(area, video);
    markCurrent(area);
    const top = area.frame.getBoundingClientRect().top;
    if (top < $(".topbar").getBoundingClientRect().bottom || top > window.innerHeight * 0.6) scrollToPart(area.frame);
  }

  // A video keeps playing (with sound) on a screen you can't see, so its picture takes its place.
  function parkVideo(area) {
    if (area && area.current && area.frame.querySelector("iframe")) showPoster(area, area.current);
  }

  // Outline the card of the video that is in the player.
  function markCurrent(area) {
    if (!area || !area.scope) return;
    const id = area.current ? area.current.id : "";
    $$(".video-card", area.scope).forEach((card) => card.setAttribute("aria-current", String(card.dataset.id === id)));
  }

  // 2519179 -> "2.5M", 75641 -> "76K"
  function shortCount(count) {
    const n = Number(count) || 0;
    if (n >= 999500) {
      const millions = n / 1e6;
      return `${millions >= 9.95 ? Math.round(millions) : millions.toFixed(1).replace(/\.0$/, "")}M`;
    }
    return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
  }

  function videoBadges(video, withIcon) {
    return [
      video.kind ? el("span", { class: "badge info" }, withIcon ? icon("shield") : null, video.kind) : null,
      video.note ? el("span", { class: "badge", text: video.note }) : null,
      video.lang === "ar" ? el("span", { class: "badge primary", text: "Arabic" }) : null,
    ];
  }

  function renderMeta(area, video) {
    const data = state.med;
    const who = [el("span", { text: video.channel }), videoBadges(video, true)];
    if (!video.kind && video.trusted) who.push(el("span", { class: "badge", text: "Health organisation?" }));
    const facts = [video.views ? `${shortCount(video.views)} views` : "", video.length || ""].filter(Boolean).join(" · ");
    const actions = [];
    if (area.forMedicine && data) {
      actions.push(data.video && data.video.id === video.id
        ? el("span", { class: "badge ok" }, icon("bookmark"), "Your saved video")
        : button({ class: "btn small primary", onClick: () => saveVideo(video) }, icon("bookmark"), `Save for ${data.name}`));
    }
    actions.push(button({ class: "btn small", onClick: () => openOutside(`https://www.youtube.com/watch?v=${video.id}`) }, icon("external"), "Open on YouTube"));
    fill(area.meta,
      el("div", { class: "vm-text" },
        el("span", { class: "vm-title", text: video.title }),
        el("span", { class: "vm-channel" }, who),
        facts ? el("span", { class: "vm-facts", text: facts }) : null),
      el("div", { class: "vm-actions" }, actions));
  }

  function videoCard(area, video) {
    return button({ class: "video-card", dataset: { id: video.id }, "aria-current": "false", onClick: () => playVideo(area, video) },
      el("span", { class: "thumb" }, thumbnail(video.thumbnail, true),
        el("span", { class: "play-mini" }, icon("play")),
        video.length ? el("span", { class: "vc-length", text: video.length }) : null),
      el("span", { class: "vc-body" },
        el("span", { class: "vc-title", text: video.title }),
        el("span", { class: "vc-channel", text: video.channel }),
        video.views ? el("span", { class: "vc-facts", text: `${shortCount(video.views)} views` }) : null,
        el("span", { class: "vc-badges" }, videoBadges(video, false))));
  }

  // The videos of one kind: their cards, or why none of them can play.
  function techniqueVideos(area, block, retry) {
    if (!block.videos.length) {
      return note("warn", block.offline ? "The videos could not be checked" : "These videos can't play right now",
        block.offline ? "The videos need the internet. Is it connected?" : "YouTube says they can no longer play inside other apps.",
        [button({ class: "btn small", onClick: retry }, icon("refresh"), "Try again")]);
    }
    return [
      el("div", { class: "video-grid" }, block.videos.map((video) => videoCard(area, video))),
      block.skipped ? el("p", { class: "small-print", text: `${plural(block.skipped, "video")} could not play and ${block.skipped === 1 ? "was" : "were"} left out.` }) : null,
    ];
  }

  // ---------- the Videos tab of a medicine ----------

  // The kinds of how-to video for the medicine on screen: from the name you typed, and from the label you chose.
  function medTechniqueKeys() {
    const data = state.med;
    if (!data || data.failed) return [];
    const labels = data.labels || [];
    const label = labels.find((item) => item.setId === state.labelId) || labels[0];
    const keys = [].concat(data.techniques || [], (label && label.techniques) || []);
    return Array.from(new Set(keys)).filter((key) => state.techniqueIndex[key]).slice(0, 4);
  }

  function renderVideos() {
    const data = state.med;
    const area = videoArea(true);
    state.medArea = area;
    state.videos = { keys: "", loading: false, blocks: null, error: "" };
    fill($("#panel-videos"),
      area.root,
      el("section", { class: "block", id: "savedVideo" }),
      el("section", { class: "block", id: "techniqueBlocks" }),
      addVideoBox(),
      el("p", { class: "source-note" }, icon("info"), el("span", { text: VIDEO_NOTE })));
    area.scope = $("#panel-videos");
    renderSaved();
    if (data.video) showPoster(area, recordToVideo(data.video), playSaved);
    else updateMedPoster();
    renderTechniques();
  }

  function recordToVideo(record) {
    return { id: record.id, title: record.title, channel: record.channel, channelUrl: record.channel_url,
      thumbnail: record.thumbnail, kind: "", note: "", lang: "", saved: true };
  }

  // With no saved video, the player shows the first how-to video (it plays when you click it).
  function updateMedPoster() {
    const data = state.med, area = state.medArea;
    if (!data || !area || data.video || area.frame.querySelector("iframe")) return;
    const first = (state.videos.blocks || []).map((block) => block.videos[0]).find(Boolean);
    if (first) showPoster(area, first);
    else if (!medTechniqueKeys().length) showEmptyFrame(area, "Add a video below to watch it here.");
    else if (state.videos.blocks || state.videos.error) showEmptyFrame(area, "No video can play right now.");
    else showEmptyFrame(area, "Checking which videos can play ...", true);
  }

  function renderTechniques() {
    const box = $("#techniqueBlocks");
    if (!box || !state.medArea) return;
    const videos = state.videos;
    if (!medTechniqueKeys().length) {
      fill(box, el("div", { class: "card lib-pointer" },
        el("div", { class: "lp-text" },
          el("h3", { text: "No how-to video for this medicine" }),
          el("p", { text: "The Overview tab says how to use it, from its label. The video library has videos for pens, injections, inhalers, drops, patches, and vaginal and rectal medicines." })),
        el("a", { class: "btn", href: "#/videos" }, icon("video"), "All how-to videos")));
      return;
    }
    const head = el("div", { class: "block-head" }, el("h2", { text: "How-to videos" }),
      el("p", { class: "block-note", text: "The most-viewed free videos. Checked: they can play here." }));
    if (videos.error) fill(box, head, errorNote(videos.error, reloadTechniques));
    else if (!videos.blocks) fill(box, head, loading("Checking which videos can play ..."));
    else fill(box, head, videos.blocks.map((block) => techniqueBlock(state.medArea, block)));
    markCurrent(state.medArea);
  }

  function techniqueBlock(area, block) {
    return el("section", { class: "technique-block", "aria-label": block.title },
      el("div", { class: "tb-head" },
        el("span", { class: "tb-group", text: block.groupTitle }),
        el("h3", { text: block.title }),
        el("p", { class: "block-note", text: block.what })),
      techniqueVideos(area, block, reloadTechniques));
  }

  function reloadTechniques() {
    state.videos.keys = "";
    loadTechniques();
  }

  // Ask the app's engine for the videos (it checks with YouTube which ones can still play).
  async function loadTechniques() {
    const data = state.med;
    if (!data || !state.medArea) return;
    const wanted = medTechniqueKeys().join(",");
    if (state.videos.keys === wanted && (state.videos.blocks || state.videos.loading || !wanted)) return;
    state.videos = { keys: wanted, loading: !!wanted, blocks: null, error: "" };
    renderTechniques();
    updateMedPoster();
    if (!wanted) return;
    try {
      const result = await api.get("/api/videos/library", { keys: wanted });
      if (state.med !== data || state.videos.keys !== wanted) return;
      state.videos.blocks = result.techniques;
    } catch (error) {
      if (state.med !== data || state.videos.keys !== wanted) return;
      state.videos.error = error.message;
    }
    state.videos.loading = false;
    renderTechniques();
    updateMedPoster();
  }

  function renderSaved() {
    const box = $("#savedVideo");
    const record = state.med.video;
    if (!record) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    const when = (record.checked_at || "").slice(0, 10);
    box.replaceChildren(el("div", { class: "card checked-video" },
      thumbnail(record.thumbnail),
      el("div", { class: "vm-text" },
        el("span", { class: "badge ok", style: "width:fit-content" }, icon("bookmark"), `Your saved video for ${state.med.name}`),
        el("span", { class: "vm-title", text: record.title }),
        el("span", { class: "small-print", text: `${record.channel}${when ? ` · saved ${when}` : ""}` }),
        el("div", { class: "vm-actions" },
          button({ class: "btn small primary", onClick: playSaved }, icon("play"), "Play"),
          button({ class: "btn small danger", onClick: removeVideo }, icon("trash"), "Remove")))));
  }

  async function playSaved() {
    const data = state.med, area = state.medArea;
    if (!data || !data.video || !area) return;
    const video = recordToVideo(data.video);
    area.frame.replaceChildren(el("div", { class: "frame-empty" }, el("span", { class: "spinner" }), el("p", { text: "Checking that the video still plays ..." })));
    try {
      const result = await api.post("/api/videos/recheck", { key: data.key });
      if (state.med !== data) return;
      if (result.ok) { playVideo(area, video); return; }
      showPoster(area, video, playSaved);
      toast(`Your saved video can't be played: ${result.problem}. Pick another one.`, "bad");
    } catch (error) {
      if (state.med !== data) return;
      showPoster(area, video, playSaved);
      toast(error.message, "bad");
    }
  }

  async function saveVideo(video) {
    const data = state.med;
    if (!data) return;
    try {
      const result = await api.post("/api/videos/save", { key: data.key, link: `https://www.youtube.com/watch?v=${video.id}` });
      if (state.med !== data) return;
      data.video = result.video;
      renderSaved();
      if (state.medArea && state.medArea.current) renderMeta(state.medArea, state.medArea.current);
      toast(`Saved. It will be here next time you look up ${data.name}.`, "good");
    } catch (error) {
      toast(error.message, "bad");
    }
  }

  async function removeVideo() {
    const data = state.med, area = state.medArea;
    if (!data || !window.confirm(`Remove your saved video for ${data.name}?`)) return;
    try {
      await api.post("/api/videos/remove", { key: data.key });
      if (state.med !== data) return;
      const removedId = data.video && data.video.id;
      data.video = null;
      renderSaved();
      if (area && area.current) {
        if (area.current.id === removedId && !area.frame.querySelector("iframe")) updateMedPoster();
        else renderMeta(area, area.current);
      }
      toast("Removed.", "good");
    } catch (error) {
      toast(error.message, "bad");
    }
  }

  // The app window has no right-click menu, so say which keys paste (or, on a phone, what to tap).
  const PASTE_KEYS = TOUCH ? "touch and hold the box, then tap Paste"
    : /Mac/i.test(navigator.platform || navigator.userAgent) ? "press ⌘ Command + V" : "press Ctrl + V";
  const CLICK = TOUCH ? "tap" : "click";

  function addVideoBox() {
    const data = state.med;
    const input = el("input", { type: "text", class: "text-input", inputmode: "url", spellcheck: "false", autocomplete: "off",
      placeholder: "Paste a YouTube link, like https://youtu.be/...", "aria-label": "YouTube link" });
    const result = el("div", { "aria-live": "polite" });
    const submit = el("button", { type: "submit", class: "btn primary" }, icon("check"), "Check link");
    const form = el("form", { class: "link-form" }, input, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const link = input.value.trim();
      if (!link) { input.focus(); return; }
      submit.disabled = true;
      result.replaceChildren(loading("Asking YouTube about this video ..."));
      try {
        const answer = await api.post("/api/videos/check", { link });
        const video = answer.video;
        result.replaceChildren(el("div", { class: "checked-video" },
          thumbnail(video.thumbnail),
          el("div", { class: "vm-text" },
            el("span", { class: "badge ok", style: "width:fit-content" }, icon("check"), "This video can play here"),
            el("span", { class: "vm-title", text: video.title }),
            el("span", { class: "small-print", text: `Uploaded by ${video.channel}` }),
            el("div", { class: "vm-actions" },
              button({ class: "btn small", onClick: () => playVideo(state.medArea, video) }, icon("play"), "Play here"),
              button({ class: "btn small primary", onClick: () => saveVideo(video) }, icon("bookmark"), `Save for ${data.name}`)))));
      } catch (error) {
        result.replaceChildren(note("danger", "", error.message));
      } finally {
        submit.disabled = false;
      }
    });
    return el("section", { class: "card add-video" },
      el("h3", { text: "Add your own video" }),
      el("ol", { class: "add-steps" },
        el("li", {}, "Find a video: ", button({ class: "btn small", onClick: () => openOutside(data.searchUrl) }, icon("external"), "Search on YouTube")),
        el("li", { text: `On the video, ${CLICK} Share, then Copy. (Or copy the address at the top of the page.)` }),
        el("li", { text: `Paste the link in the box below (${PASTE_KEYS}). Then ${CLICK} Check link. Choose videos from hospitals, health services or the medicine's maker.` })),
      form, result);
  }

  // ---------- the video library ----------

  function libraryGroups() {
    return (state.start && state.start.library) || [];
  }

  // Keep the answer of /api/start, and an index of every kind of video in it.
  function setStart(data) {
    state.start = data;
    if (data.pharmacist) {
      state.pharmacist = data.pharmacist;
      if (state.parts.safety) state.parts.safety.updatePill();
    }
    state.techniqueIndex = {};
    for (const group of data.library || []) {
      for (const technique of group.techniques) {
        state.techniqueIndex[technique.key] = Object.assign({ group: group.key, groupTitle: group.title }, technique);
      }
    }
  }

  // #/videos (everything), #/videos/inhalers (one group) or #/videos/ellipta (one kind of video)
  function openLibrary(key) {
    stopActivity();
    state.med = null;
    state.medSeq += 1;                       // a medicine that is still loading is not shown
    showView("libraryView");
    $("#searchInput").value = "";
    $("#searchClear").hidden = true;
    const technique = state.techniqueIndex[key];
    if (technique) renderTechniquePage(technique);
    else renderLibraryList(libraryGroups().find((group) => group.key === key) || null);
  }

  function setLibraryHead(title, sub, back, current) {
    document.title = `${title} · Medicine Guide`;
    $("#libTitle").textContent = title;
    $("#libSub").textContent = sub;
    const backLink = $("#libBack");
    backLink.setAttribute("href", back.href);
    fill(backLink, icon("arrow-left"), back.text);
    const chip = (href, text, on, iconName) =>
      el("a", { class: "chip", href, "aria-current": on ? "page" : null }, iconName ? icon(iconName) : null, text);
    fill($("#libNav"), chip("#/videos", "All", !current),
      libraryGroups().map((group) => chip(`#/videos/${group.key}`, group.title, group.key === current, group.icon)));
  }

  function renderLibraryList(group) {
    state.libSeq += 1;
    state.libArea = null;
    if (group) setLibraryHead(group.title, group.what, { href: "#/videos", text: "All videos" }, group.key);
    else {
      setLibraryHead("How-to videos", "The most-viewed free videos on YouTube from hospitals, health services, " +
        "pharmacists and medicine makers, for medicines that are used in a special way.", { href: "#/", text: "Home" }, "");
    }
    fill($("#libMain"),
      (group ? [group] : libraryGroups()).map((item) => el("section", { class: "block", "aria-label": item.title },
        group ? null : el("div", { class: "block-head" },
          el("h2", { class: "with-icon" }, icon(item.icon), item.title),
          el("p", { class: "block-note", text: plural(item.count, "video") })),
        el("div", { class: "technique-grid" }, item.techniques.map(techniqueCard)))),
      libraryNote());
  }

  function techniqueCard(technique) {
    return el("a", { class: "technique-card", href: `#/videos/${technique.key}` },
      el("span", { class: "thumb" }, thumbnail(technique.thumb, true),
        el("span", { class: "vc-length" }, icon("video"), plural(technique.count, "video"))),
      el("span", { class: "tc-body" },
        el("span", { class: "tc-title", text: technique.title }),
        el("span", { class: "tc-what", text: technique.what }),
        technique.arabic ? el("span", { class: "badge primary", text: "Also in Arabic" }) : null));
  }

  async function renderTechniquePage(technique) {
    const seq = ++state.libSeq;
    const group = libraryGroups().find((item) => item.key === technique.group);
    setLibraryHead(technique.title, technique.what,
      group ? { href: `#/videos/${group.key}`, text: group.title } : { href: "#/videos", text: "All videos" }, technique.group);
    const area = videoArea(false);
    state.libArea = area;
    const list = el("section", { class: "block", "aria-label": "Videos" }, loading("Checking which videos can play ..."));
    const others = group ? group.techniques.filter((item) => item.key !== technique.key) : [];
    fill($("#libMain"),
      area.root,
      list,
      technique.names.length ? el("section", { class: "block" },
        el("div", { class: "block-head" }, el("h2", { text: "Medicines that use it" }),
          el("p", { class: "block-note", text: "Look one up: what it is for, how to use it and its warnings." })),
        el("div", { class: "chips" }, technique.names.map((name) =>
          button({ class: "chip", onClick: () => go(name) }, icon("search"), titleCase(name))))) : null,
      others.length ? el("section", { class: "block" },
        el("h2", { text: `More in ${group.title}` }),
        el("div", { class: "chips" }, others.map((item) => el("a", { class: "chip", href: `#/videos/${item.key}` }, icon("video"), item.title)))) : null,
      libraryNote());
    area.scope = $("#libMain");
    showEmptyFrame(area, "Checking which videos can play ...", true);
    try {
      const result = await api.get("/api/videos/library", { keys: technique.key });
      if (seq !== state.libSeq) return;
      const block = result.techniques[0];
      fill(list, techniqueVideos(area, block, () => renderTechniquePage(technique)));
      if (block.videos.length) showPoster(area, block.videos[0]);
      else showEmptyFrame(area, "No video can play right now.");
    } catch (error) {
      if (seq !== state.libSeq) return;
      fill(list, errorNote(error.message, () => renderTechniquePage(technique)));
      showEmptyFrame(area, "The videos could not be loaded.");
    }
  }

  function libraryNote() {
    const day = niceDate(state.start && state.start.checkedOn);
    return el("p", { class: "source-note" }, icon("info"),
      el("span", { text: `${VIDEO_NOTE}${day ? ` View counts are YouTube's, on ${day}.` : ""}` }));
  }

  // "2026-12-06" -> "6 December 2026"
  function niceDate(text) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || "");
    if (!match) return text || "";
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
      "November", "December"];
    return `${Number(match[3])} ${months[Number(match[2]) - 1]} ${match[1]}`;
  }

  // ---------- closing (browser mode) ----------

  function setupQuit() {
    $("#quitButton").addEventListener("click", async () => {
      if (!window.confirm("Close Medicine Guide?")) return;
      stopActivity();
      try { await api.post("/api/quit"); } catch (error) { /* it is closing anyway */ }
      $(".search").hidden = true;
      $(".top-actions").hidden = true;
      showView("closedView");
    });
  }

  // ---------- start ----------

  // The top bar: when its parts don't fit on one row (a narrow window, larger text, the Pharmacist and
  // Close app buttons), the search moves to a row of its own; if that is still not enough, the menu shows
  // only its icons (their names stay for VoiceOver, and as tips when you point at them).
  function watchTopbar() {
    const bar = $(".topbar");
    if (!bar) return;
    let queued = false;
    const brand = $(".brand", bar), menu = $(".top-actions", bar);
    const tooWide = () => bar.scrollWidth > bar.clientWidth + 1;
    const menuBelowName = () => menu.getBoundingClientRect().top >= brand.getBoundingClientRect().bottom - 4;
    const fit = () => {
      queued = false;
      bar.classList.remove("tight", "tighter");
      if (!tooWide() && !menuBelowName()) return;
      bar.classList.add("tight");
      if (tooWide() || menuBelowName()) bar.classList.add("tighter");
    };
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(fit); } };
    if ("ResizeObserver" in window) {
      const watcher = new ResizeObserver(later);
      watcher.observe(bar);
      watcher.observe(menu);
    }
    window.addEventListener("resize", later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    fit();
  }

  async function init() {
    const kit = { $, $$, el, button, fill, icon, note, errorNote, loading, skeleton, toast, api, plural, titleCase, debounce,
      niceDate, showView, go, reviewBadge, openOutside, state, TOKEN, REMOTE, TOUCH, WEB, photoUrl, saveFile, openCalendarFile, decode,
      saveSetting, refreshWhatsIn, refreshSaudi, otherName, addToMine, openMedicine, niceName,
      hooks, report, reportButton, applySettings };
    for (const [name, make] of Object.entries(window.MedGuideParts || {})) {
      try {
        state.parts[name] = make(kit);
      } catch (error) {
        console.error(`The ${name} screens could not start:`, error);
      }
    }
    fillIcons(document);
    setupHome();
    setupSearch();
    setupTabs();
    setupSettings();
    setupQuit();
    watchTopbar();
    window.addEventListener("hashchange", route);
    try {
      setStart(await api.get("/api/start"));
    } catch (error) {
      $("#homeView").prepend(errorNote(error.message, () => location.reload()));
      return;
    }
    applySettings(state.start.settings);
    state.pharmacist = state.start.pharmacist || null;
    if (state.parts.safety) state.parts.safety.updatePill();
    $("#quitButton").hidden = state.start.mode !== "browser";
    if (REMOTE) $("#filesTitle").textContent = "Your files (on your Mac)";
    if (WEB) {
      $("#filesTitle").textContent = "Your files (on this phone)";
      $("#dataFolder").closest("p").textContent = "Your family's medicines, photos and ticks, saved videos, recent searches and " +
        "settings are kept on this phone only, inside this app. Privacy → Save a copy makes a copy you can keep in Files.";
      $("#mediaFolder").closest("p").hidden = true;
    } else {
      $("#dataFolder").textContent = state.start.folders.data;
      $("#mediaFolder").textContent = state.start.folders.media;
    }
    $("#aboutText").textContent = `Medicine Guide ${state.start.version}. For learning only: it does not replace your doctor, ` +
      "your pharmacist or the leaflet in your box. Medicine labels and US strengths: US FDA (openFDA). " +
      "Saudi products: SFDA Drugs List. Videos: YouTube.";
    renderHome();
    await route();
    if (state.parts.learn) state.parts.learn.maybeTour();       // the tour, once, on the first start
  }

  window.addEventListener("error", (event) => {
    if (event && event.message) toast(`Something went wrong on this screen: ${event.message}`, "bad");
  });

  init();
})();
