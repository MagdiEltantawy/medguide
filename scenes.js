/* Tabella: the animated step drawings.
 *
 * Each step of a guide names a scene (for example "press" or "breathe_in"). This file draws
 * that scene as an SVG picture in the colours of the device ("look" in guides.py). The moving
 * parts are animated by CSS classes in style.css (names starting with "a-"). Steps with a
 * countdown (press, hold) have parts marked ph-start / ph-count / ph-end, which the step player
 * shows one after another, and a number marked data-count that it counts down.
 */
(function () {
  "use strict";

  let counter = 0;
  let clips = 0;            // each clip path gets its own id, even when one picture draws a device twice
  const HEX = /^#[0-9a-fA-F]{6}$/;

  function color(value, fallback) { return HEX.test(value || "") ? value : fallback; }
  // In Arabic, the words on the drawings come from the Arabic word list (i18n.js and ar.js).
  function say(words) {
    const i18n = typeof window !== "undefined" ? window.TabellaI18n : null;
    return i18n ? i18n.t(String(words)) : String(words);
  }
  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function count(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 1 && n <= 60 ? Math.round(n) : fallback;
  }
  function mix(hex, target, amount) {
    const a = parseInt(hex.slice(1), 16), b = parseInt(target.slice(1), 16);
    const channel = (shift) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
    return "#" + [16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, "0")).join("");
  }
  const light = (hex, amount) => mix(hex, "#ffffff", amount);
  const dark = (hex, amount) => mix(hex, "#000000", amount);

  function looks(look) {
    look = look || {};
    return {
      device: look.device || "autopen",
      body: color(look.color, "#c5ccd4"),
      accent: color(look.button || look.grip || look.cover, "#7b3fa1"),
      look,
    };
  }

  // ---------- shared pieces ----------

  function defs(id, L) {
    const b = L.body, a = L.accent;
    const shade = (gid, base, x2, y2) => `
      <linearGradient id="${id}-${gid}" x1="0" y1="0" x2="${x2}" y2="${y2}">
        <stop offset="0" stop-color="${dark(base, 0.22)}"/><stop offset=".3" stop-color="${light(base, 0.42)}"/>
        <stop offset=".58" stop-color="${base}"/><stop offset="1" stop-color="${dark(base, 0.3)}"/>
      </linearGradient>`;
    return `<defs>
      ${shade("cyl", b, 1, 0)}${shade("cylh", b, 0, 1)}${shade("acc", a, 1, 0)}${shade("acch", a, 0, 1)}
      ${shade("grey", "#8e979f", 1, 0)}${shade("greyh", "#8e979f", 0, 1)}
      ${shade("yellow", "#f0c22e", 1, 0)}${shade("blue", "#2f6fb5", 1, 0)}${shade("metal", "#c9d1d8", 1, 0)}
      <linearGradient id="${id}-white" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#d6dce1"/><stop offset=".3" stop-color="#ffffff"/>
        <stop offset=".65" stop-color="#f1f4f6"/><stop offset="1" stop-color="#c8d0d6"/>
      </linearGradient>
      <linearGradient id="${id}-whiteh" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#d6dce1"/><stop offset=".3" stop-color="#ffffff"/>
        <stop offset=".65" stop-color="#f1f4f6"/><stop offset="1" stop-color="#c8d0d6"/>
      </linearGradient>
      <linearGradient id="${id}-glass" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#bcdcee"/><stop offset=".4" stop-color="#f5fbff"/><stop offset="1" stop-color="#a9cfe4"/>
      </linearGradient>
      <linearGradient id="${id}-glassh" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#bcdcee"/><stop offset=".4" stop-color="#f5fbff"/><stop offset="1" stop-color="#a9cfe4"/>
      </linearGradient>
      <linearGradient id="${id}-skin" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f4cdae"/><stop offset="1" stop-color="#d89c76"/>
      </linearGradient>
      <linearGradient id="${id}-skinflat" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#efc29f"/><stop offset="1" stop-color="#dca37f"/>
      </linearGradient>
      <linearGradient id="${id}-shirt" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4c8fb0"/><stop offset="1" stop-color="#346f8c"/>
      </linearGradient>
      <radialGradient id="${id}-shadow">
        <stop offset="0" stop-color="#0c1a22" stop-opacity=".28"/><stop offset="1" stop-color="#0c1a22" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${id}-glow">
        <stop offset="0" stop-color="#ffffff" stop-opacity=".9"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
      <marker id="${id}-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" class="s-arrowhead"/>
      </marker>
    </defs>`;
  }

  function backdrop() {
    return `<rect width="640" height="400" class="s-bg"/>
      <ellipse cx="320" cy="430" rx="420" ry="120" class="s-bg2"/>`;
  }
  function shadow(id, cx, cy, rx, ry) {
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry || rx / 6}" fill="url(#${id}-shadow)"/>`;
  }
  function text(x, y, words, cls, anchor) {
    return `<text x="${x}" y="${y}" text-anchor="${anchor || "middle"}" class="${cls || "t-mid"}">${esc(say(words))}</text>`;
  }
  function pill(x, y, words, cls, tone) {
    const said = say(words);
    const width = Math.max(60, said.length * 10.5 + 34);
    return `<g class="${cls || ""}">
      <rect x="${x - width / 2}" y="${y - 19}" width="${width}" height="38" rx="19" class="bubble"/>
      <text x="${x}" y="${y + 6}" text-anchor="middle" class="t-mid ${tone || "t-accent"}">${esc(said)}</text></g>`;
  }
  function arrow(id, d, cls) {
    return `<path d="${d}" class="s-arrow ${cls || ""}" marker-end="url(#${id}-arrow)"/>`;
  }
  function turnArrow(id, cx, cy, r, cls) {           // a 3/4 circle arrow (turn / twist / repeat)
    return `<g class="mv ${cls || ""}"><path d="M${cx + r} ${cy} A${r} ${r} 0 1 1 ${cx} ${cy - r}" class="s-arrow" marker-end="url(#${id}-arrow)"/></g>`;
  }
  // (An animated part never carries its own transform attribute: a CSS animation would replace it.
  //  So the position goes on an outer group and the animation on an inner one.)
  function tick(x, y, size, cls) {
    return `<g transform="translate(${x} ${y}) scale(${size || 1})"><g class="mv ${cls || ""}">
      <circle r="15" class="s-good"/><path d="M-7 0l5 5 9-10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
  }
  function cross(x, y, size, cls) {
    return `<g transform="translate(${x} ${y}) scale(${size || 1})"><g class="mv ${cls || ""}">
      <circle r="15" class="s-bad"/><path d="M-6 -6l12 12M6 -6l-12 12" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g></g>`;
  }
  function countdown(cx, cy, r, from, words) {
    const length = (2 * Math.PI * r).toFixed(1);
    return `<g class="ph ph-count">
      <circle cx="${cx}" cy="${cy}" r="${r}" class="ring-bg" stroke-width="12"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" class="ring" stroke-width="12" stroke-dasharray="${length}"
              stroke-dashoffset="0" transform="rotate(-90 ${cx} ${cy})" data-ring="${length}"/>
      <text x="${cx}" y="${cy + 22}" text-anchor="middle" class="t-count" data-count>${from}</text>
      ${words ? text(cx, cy + r + 36, words, "t-small") : ""}
    </g>`;
  }
  function skinBand(id, top) {
    return `<path d="M0 ${top + 14} Q320 ${top - 16} 640 ${top + 14} V400 H0Z" fill="url(#${id}-skinflat)"/>
      <path d="M0 ${top + 14} Q320 ${top - 16} 640 ${top + 14}" stroke="#b97b58" stroke-opacity=".45" stroke-width="2" fill="none"/>`;
  }
  function padlock(x, y, open, cls) {
    const shackle = open ? "M-8 -2v-10a8 8 0 0 1 16 0" : "M-8 -2v-8a8 8 0 0 1 16 0v8";
    return `<g class="${cls || ""}" transform="translate(${x} ${y})">
      <path d="${shackle}" class="s-stroke" stroke-width="3.5" fill="none" ${open ? 'transform="translate(-9 -4) rotate(-20)"' : ""}/>
      <rect x="-12" y="-3" width="24" height="19" rx="4" class="${open ? "s-good" : "s-ink"}"/>
      <circle cx="0" cy="6" r="2.5" fill="#fff"/></g>`;
  }

  // ---------- devices ----------

  // Single-dose auto-injector pen (Mounjaro type), standing up. Local size: 62 x 258, top centre at (0, 0).
  function autopen(id, L, o) {
    o = o || {};
    const b = L.body, a = L.accent;
    const cap = o.cap === false ? "" : `<g class="${o.capClass || ""}">
        <rect x="-31" y="198" width="62" height="60" rx="13" fill="url(#${id}-grey)"/>
        <path d="M-20 212v32M-10 212v32M0 212v32M10 212v32M20 212v32" stroke="#4f575e" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/>
      </g>`;
    return `<g transform="${o.transform || `translate(${o.x || 0} ${o.y || 0}) scale(${o.s || 1})`}">
      ${o.shadow === false ? "" : shadow(id, 0, o.cap === false ? 228 : 262, 52, 10)}
      <g class="${o.pressClass === undefined ? "press-part" : o.pressClass}">
        <rect x="-17" y="0" width="34" height="32" rx="9" fill="url(#${id}-acc)"/>
        <rect x="-11" y="5" width="8" height="20" rx="4" fill="#fff" opacity=".25"/>
      </g>
      <rect x="-25" y="25" width="50" height="16" rx="5" fill="${dark(b, 0.38)}"/>
      <rect x="-29" y="39" width="58" height="22" rx="6" fill="${dark(b, 0.14)}"/>
      <path d="M-29 50h58" stroke="#fff" stroke-opacity=".28" stroke-width="2"/>
      <rect x="-3" y="41" width="6" height="18" rx="2" fill="${a}" class="${o.ringClass || ""}"/>
      <rect x="-29" y="59" width="58" height="146" rx="13" fill="url(#${id}-cyl)"/>
      <rect x="-29" y="86" width="58" height="44" fill="#f8f9fb" opacity=".93"/>
      <rect x="-29" y="86" width="10" height="44" fill="${a}"/>
      <rect x="-13" y="96" width="34" height="5" rx="2.5" fill="#8e979f"/>
      <rect x="-13" y="106" width="24" height="4" rx="2" fill="#c3c9cf"/>
      <rect x="-13" y="115" width="28" height="4" rx="2" fill="#c3c9cf"/>
      <rect x="-9" y="141" width="18" height="46" rx="8" fill="url(#${id}-glass)" stroke="${dark(b, 0.35)}" stroke-width="1.5"/>
      <rect x="-5" y="148" width="4" height="30" rx="2" fill="#fff" opacity=".85"/>
      <rect x="-25" y="203" width="50" height="22" rx="8" fill="#e2eef5" opacity=".9" stroke="#9db4c3" stroke-width="1.5"/>
      ${cap}
    </g>`;
  }

  // Pre-filled pen with a dose dial (SoloStar type), lying flat. Local: needle tip x=-48 ... button end x=418, y -27..27.
  function dialpen(id, L, o) {
    o = o || {};
    const b = L.body, a = L.accent;
    const needle = o.needle ? `<g class="${o.needleClass || ""}">
        <path d="M-50 0H-8" stroke="#7f8a93" stroke-width="2.5" stroke-linecap="round"/>
        <rect x="-12" y="-12" width="18" height="24" rx="4" fill="#eef2f4" stroke="#a7b1b9" stroke-width="1.5"/></g>` : "";
    const cap = o.cap ? `<g class="${o.capClass || ""}">
        <rect x="-8" y="-28" width="166" height="56" rx="17" fill="url(#${id}-cylh)"/>
        <rect x="142" y="-28" width="16" height="56" rx="5" fill="${dark(b, 0.25)}"/>
        <rect x="8" y="-20" width="110" height="6" rx="3" fill="#fff" opacity=".35"/></g>` : "";
    const win = `${id}-win${++clips}`;
    const dose = o.doseStrip
      ? `<g clip-path="url(#${win})"><g class="a-dial">
           ${["0", "10", "20", "30"].map((n, i) => `<text x="259" y="${8 + i * 26}" text-anchor="middle" font-size="19" font-weight="800" fill="#1d2a33">${n}</text>`).join("")}
         </g></g>`
      : `<text x="259" y="8" text-anchor="middle" font-size="19" font-weight="800" fill="#1d2a33">${esc(o.dose == null ? "0" : o.dose)}</text>`;
    return `<g transform="${o.transform || `translate(${o.x || 0} ${o.y || 0}) scale(${o.s || 1})`}">
      <clipPath id="${win}"><rect x="236" y="-15" width="46" height="30" rx="6"/></clipPath>
      ${needle}
      <rect x="-9" y="-9" width="14" height="18" rx="3" fill="#cfd7dd" stroke="#a7b1b9"/>
      <rect x="0" y="-21" width="150" height="42" rx="13" fill="url(#${id}-glassh)" stroke="#9fb7c5" stroke-width="1.5"/>
      <rect x="18" y="-13" width="112" height="26" rx="8" fill="#eef8fc"/>
      <path d="M40 -13v8M60 -13v5M80 -13v8M100 -13v5M120 -13v8" stroke="#7d93a1" stroke-width="1.5"/>
      <rect x="146" y="-27" width="200" height="54" rx="15" fill="url(#${id}-cylh)"/>
      <rect x="168" y="-27" width="48" height="54" fill="#ffffff" opacity=".55"/>
      <rect x="168" y="-27" width="8" height="54" fill="${a}" opacity=".9"/>
      <rect x="236" y="-15" width="46" height="30" rx="6" fill="#ffffff" stroke="${dark(b, 0.35)}" stroke-width="1.5"/>
      ${dose}
      <path d="M284 0l8-6v12z" fill="${dark(b, 0.45)}"/>
      <rect x="344" y="-25" width="48" height="50" rx="11" fill="${dark(b, 0.16)}"/>
      <path d="M353 -19v38M362 -19v38M371 -19v38M380 -19v38" stroke="${dark(b, 0.42)}" stroke-width="2.5" opacity=".6"/>
      <g class="${o.pressClass === undefined ? "press-part-x" : o.pressClass}">
        <rect x="390" y="-16" width="28" height="32" rx="8" fill="url(#${id}-acch)"/>
        <rect x="396" y="-11" width="16" height="6" rx="3" fill="#fff" opacity=".25"/>
      </g>
      ${cap}
    </g>`;
  }

  // Turbuhaler-type dry powder inhaler, standing up. Local: x -37..37, y 0 (top of cap) .. 256 (bottom of grip).
  function turbuhaler(id, L, o) {
    o = o || {};
    const a = L.accent;
    const ridges = [];
    for (let x = -80; x <= 80; x += 11) ridges.push(`M${x} 198v54`);
    const grip = `${id}-grip${++clips}`;
    const cap = o.cap ? `<g class="mv-bottom ${o.capClass || ""}">
        <rect x="-37" y="0" width="74" height="152" rx="25" fill="url(#${id}-white)" stroke="#b2bcc4" stroke-width="1.5"/>
        <rect x="-37" y="120" width="74" height="9" fill="#cbd3d9" opacity=".7"/>
        <rect x="-24" y="16" width="8" height="90" rx="4" fill="#fff" opacity=".7"/></g>` : "";
    return `<g transform="${o.transform || `translate(${o.x || 0} ${o.y || 0}) scale(${o.s || 1})`}">
      <clipPath id="${grip}"><rect x="-35" y="194" width="70" height="62" rx="12"/></clipPath>
      ${o.shadow === false ? "" : shadow(id, 0, 258, 56, 10)}
      <path d="M-17 14h34l10 52h-54z" fill="url(#${id}-white)" stroke="#b3bdc5" stroke-width="1.5"/>
      <path d="M-9 22h18" stroke="#9aa6af" stroke-width="3" stroke-linecap="round"/>
      <rect x="-31" y="62" width="62" height="134" rx="12" fill="url(#${id}-white)" stroke="#b9c3ca" stroke-width="1.5"/>
      <rect x="-31" y="128" width="62" height="34" fill="${a}" opacity=".1"/>
      <rect x="-11" y="92" width="22" height="15" rx="3" fill="#fff" stroke="#97a3ad"/>
      <text x="0" y="104" text-anchor="middle" font-size="10" font-weight="800" fill="${a}">60</text>
      <rect x="-35" y="194" width="70" height="62" rx="12" fill="url(#${id}-acc)"/>
      <g clip-path="url(#${grip})"><g class="${o.ridgeClass || ""}">
        <path d="${ridges.join("")}" stroke="${dark(a, 0.4)}" stroke-width="3.5" opacity=".5"/></g></g>
      ${cap}
    </g>`;
  }

  // Ellipta-type inhaler. Local: centred, body 170 x 124; the cover slides down 48 to open.
  function ellipta(id, L, o) {
    o = o || {};
    const b = L.body, a = L.accent;
    const counter = o.countSwap
      ? `<text x="0" y="55" text-anchor="middle" font-size="14" font-weight="800" fill="#1d2a33" class="${o.countSwap[0]}">30</text>
         <text x="0" y="55" text-anchor="middle" font-size="14" font-weight="800" fill="#1d2a33" class="${o.countSwap[1]}">29</text>`
      : `<text x="0" y="55" text-anchor="middle" font-size="14" font-weight="800" fill="#1d2a33">${o.open ? "29" : "30"}</text>`;
    return `<g transform="${o.transform || `translate(${o.x || 0} ${o.y || 0}) scale(${o.s || 1})`}">
      ${o.shadow === false ? "" : shadow(id, 0, 74, 100, 14)}
      <rect x="-85" y="-58" width="170" height="124" rx="36" fill="url(#${id}-cylh)" stroke="${dark(b, 0.2)}" stroke-width="1.5"/>
      <rect x="-60" y="-50" width="80" height="10" rx="5" fill="#fff" opacity=".4"/>
      <g>
        <rect x="-38" y="-86" width="76" height="40" rx="14" fill="${light(b, 0.35)}" stroke="${dark(b, 0.25)}" stroke-width="1.5"/>
        <rect x="-22" y="-78" width="44" height="8" rx="4" fill="${dark(b, 0.5)}"/>
        <rect x="-50" y="-66" width="11" height="9" rx="2" fill="${dark(b, 0.35)}"/>
      </g>
      <rect x="-18" y="40" width="36" height="22" rx="5" fill="#fff" stroke="${dark(b, 0.3)}"/>
      ${counter}
      <g class="${o.coverClass || ""}" ${o.open && !o.coverClass ? 'transform="translate(0 48)"' : ""}>
        <rect x="-91" y="-94" width="182" height="86" rx="38" fill="url(#${id}-acch)" stroke="${dark(a, 0.25)}" stroke-width="1.5"/>
        <path d="M-60 -24h120" stroke="${dark(a, 0.3)}" stroke-width="3" stroke-linecap="round" opacity=".5"/>
        <path d="M-50 -16h100" stroke="${dark(a, 0.3)}" stroke-width="3" stroke-linecap="round" opacity=".5"/>
        <rect x="-64" y="-84" width="70" height="9" rx="4.5" fill="#fff" opacity=".35"/>
      </g>
    </g>`;
  }

  // Blue "rescue" spray inhaler (for sudden attacks).
  function rescueInhaler(id, o) {
    return `<g transform="translate(${o.x} ${o.y}) scale(${o.s || 1})">
      ${shadow(id, -10, 112, 70, 10)}
      <rect x="-20" y="-92" width="40" height="84" rx="11" fill="url(#${id}-metal)" stroke="#9aa6af" stroke-width="1.5"/>
      <rect x="-30" y="-26" width="60" height="130" rx="16" fill="url(#${id}-blue)"/>
      <rect x="-86" y="62" width="70" height="42" rx="12" fill="url(#${id}-blue)"/>
      <rect x="-86" y="70" width="10" height="26" rx="4" fill="#1d4f86"/>
      <rect x="-18" y="-16" width="9" height="80" rx="4.5" fill="#fff" opacity=".25"/>
    </g>`;
  }

  function device(id, L, o) {
    switch (L.device) {
      case "dialpen": return dialpen(id, L, o);
      case "turbuhaler": return turbuhaler(id, L, o);
      case "ellipta": return ellipta(id, L, o);
      default: return autopen(id, L, o);
    }
  }

  // An inhaler held at the mouth (mouthpiece pointing left, to the lips at mx, my).
  function inhalerAtMouth(id, L, mx, my, s) {
    if (L.device === "turbuhaler") {
      return turbuhaler(id, L, { transform: `translate(${mx} ${my}) rotate(-90) scale(${s}) translate(0 -16)`, shadow: false });
    }
    return elliptaSide(id, L, mx + 4, my, s);
  }

  // A person seen from the side, facing right. The lips are at (x + 218, y + 168) when s = 1.
  function person(id, x, y, o) {
    o = o || {};
    const mouth = o.mouth === "open" ? `<ellipse cx="216" cy="170" rx="5" ry="6" fill="#7b3b32"/>`
      : o.mouth === "puff" ? `<ellipse cx="217" cy="170" rx="4" ry="4" fill="#7b3b32"/>`
      : `<path d="M209 170h9" stroke="#8b4a3f" stroke-width="3" stroke-linecap="round"/>`;
    const lungs = o.lungs ? `<g class="mv ${o.lungs}" opacity=".9">
        <path d="M132 296c-22 2-36 34-33 64 2 16 20 20 33 9z" fill="#f4a6a0" opacity=".85"/>
        <path d="M158 296c22 2 36 34 33 64-2 16-20 20-33 9z" fill="#f4a6a0" opacity=".85"/>
        <path d="M145 276v24m0 0l-11 12m11-12l11 12" stroke="#e07f78" stroke-width="4" fill="none" stroke-linecap="round"/>
      </g>` : "";
    return `<g transform="translate(${x} ${y}) scale(${o.s || 1})">
      <path d="M8 400c0-90 34-136 96-148l58-4c66 10 96 64 96 152z" fill="url(#${id}-shirt)"/>
      ${lungs}
      <path d="M52 250L58 205C22 190 8 150 12 110C16 50 70 10 128 12C178 14 212 46 214 92C215 104 213 112 212 118L232 146C235 151 231 156 222 157L216 158C219 163 219 167 215 170C219 174 218 179 213 182C210 192 207 200 200 206C190 215 172 216 158 212L152 252Z" fill="url(#${id}-skin)"/>
      <path d="M14 118C10 60 60 6 130 8C180 10 214 40 214 86C196 70 170 58 140 60C118 62 100 76 92 98C84 90 70 88 60 96C52 120 40 138 30 150C20 140 14 130 14 118Z" fill="#3a2b22"/>
      <ellipse cx="88" cy="118" rx="13" ry="19" fill="#e2a985"/>
      <path d="M86 108c6 4 7 14 1 20" stroke="#c0815f" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M165 92q12-7 25-1" stroke="#3a2b22" stroke-width="4.5" fill="none" stroke-linecap="round"/>
      ${o.eyes === "closed" ? `<path d="M168 106q8 5 16 0" stroke="#2a2420" stroke-width="3" fill="none" stroke-linecap="round"/>`
                           : `<path d="M168 105q8-7 16 0q-8 5-16 0z" fill="#2a2420"/>`}
      <ellipse cx="172" cy="142" rx="14" ry="9" fill="#e98f7b" opacity=".3"/>
      ${mouth}
    </g>`;
  }

  // A hand seen from the side, fingers pointing right. The wrist is at (0, 0).
  function hand(id, back) {
    const edge = back ? "#b9785a" : "#c0815f";
    return `
      <rect x="-90" y="-20" width="96" height="40" rx="18" fill="url(#${id}-skin)"/>
      <rect x="-10" y="-28" width="74" height="56" rx="24" fill="url(#${id}-skin)" stroke="${edge}" stroke-width="1.2"/>
      <rect x="44" y="-28" width="64" height="14" rx="7" fill="url(#${id}-skin)" stroke="${edge}" stroke-width="1.2"/>
      <rect x="46" y="-14" width="72" height="14" rx="7" fill="url(#${id}-skin)" stroke="${edge}" stroke-width="1.2"/>
      <rect x="46" y="0" width="66" height="14" rx="7" fill="url(#${id}-skin)" stroke="${edge}" stroke-width="1.2"/>
      <rect x="44" y="13" width="54" height="13" rx="6.5" fill="url(#${id}-skin)" stroke="${edge}" stroke-width="1.2"/>
      <rect x="8" y="-52" width="56" height="16" rx="8" fill="url(#${id}-skin)" stroke="${edge}" stroke-width="1.2" transform="rotate(28 12 -44)"/>
      <path d="M100 -24a4 4 0 0 1 0 6M110 -10a4 4 0 0 1 0 6M104 4a4 4 0 0 1 0 6" stroke="#fbe4d5" stroke-width="2" fill="none" opacity=".8"/>`;
  }

  // An Ellipta-type inhaler seen from the side, open, with its mouthpiece at (mx, my).
  function elliptaSide(id, L, mx, my, s) {
    const b = L.body, a = L.accent;
    return `<g transform="translate(${mx} ${my}) scale(${s})">
      <rect x="18" y="-24" width="160" height="48" rx="20" fill="url(#${id}-cylh)" stroke="${dark(b, 0.2)}" stroke-width="1.5"/>
      <path d="M0 -12h26v24H0a6 6 0 0 1-6-6v-12a6 6 0 0 1 6-6z" fill="${light(b, 0.35)}" stroke="${dark(b, 0.25)}" stroke-width="1.5"/>
      <rect x="92" y="-28" width="100" height="56" rx="22" fill="url(#${id}-acch)" stroke="${dark(a, 0.25)}" stroke-width="1.5"/>
      <rect x="104" y="-20" width="58" height="7" rx="3.5" fill="#fff" opacity=".35"/>
    </g>`;
  }

  function sharpsBin(id, x, y, s) {
    return `<g transform="translate(${x} ${y}) scale(${s || 1})">
      ${shadow(id, 0, 150, 92, 12)}
      <path d="M-70 10h140l-12 138h-116z" fill="url(#${id}-yellow)"/>
      <rect x="-80" y="-6" width="160" height="26" rx="8" fill="#d9493a"/>
      <rect x="-34" y="-1" width="68" height="10" rx="5" fill="#7a2018"/>
      <g transform="translate(0 82)" fill="#1d2a33" opacity=".8">
        <circle cy="-14" r="10"/><circle cx="-12" cy="8" r="10"/><circle cx="12" cy="8" r="10"/>
        <circle r="7" fill="#f0c22e"/></g>
    </g>`;
  }

  // ---------- the scenes ----------

  const SCENES = {
    check(id, L) {
      const isPen = L.device === "autopen" || L.device === "dialpen";
      const items = isPen
        ? ["Right medicine and strength", "Not past its expiry date", L.device === "autopen" ? "Liquid clear, not frozen" : "Liquid clear and colourless"]
        : ["Right medicine", "Not past its expiry date", "Not damaged"];
      const pic = L.device === "dialpen" ? dialpen(id, L, { x: 52, y: 205, s: 0.68, cap: true })
        : L.device === "autopen" ? autopen(id, L, { x: 150, y: 70, s: 1.05 })
        : device(id, L, { x: 150, y: L.device === "ellipta" ? 210 : 70, s: 1 });
      const lens = L.device === "dialpen" ? "translate(118 140)" : "translate(170 175)";
      return `${pic}
        <g transform="${lens}"><g class="mv a-float">
          <circle r="34" fill="url(#${id}-glow)" stroke="#5f7280" stroke-width="7"/>
          <path d="M24 24l30 30" stroke="#5f7280" stroke-width="11" stroke-linecap="round"/></g></g>
        <g transform="translate(352 92)">
          <rect width="262" height="200" rx="18" class="s-card"/>
          ${items.map((item, i) => `${tick(32, 44 + i * 58, 1, `a-tick-${i + 1}`)}
             <text x="60" y="${50 + i * 58}" class="t-small" style="fill:var(--stage-ink)">${esc(say(item))}</text>`).join("")}
        </g>`;
    },

    wash(id) {
      const bubbles = [[270, 250, 7], [300, 238, 5], [342, 246, 8], [372, 236, 5], [318, 228, 6]]
        .map(([cx, cy, r], i) => `<g class="mv a-rise d${i + 1}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="#9fc9e6" stroke-width="1.5"/></g>`).join("");
      return `
        <path d="M200 70h130a26 26 0 0 1 26 26v14h-30v-8a6 6 0 0 0-6-6H200z" fill="url(#${id}-metal)" stroke="#9aa6af" stroke-width="1.5"/>
        <rect x="170" y="58" width="40" height="40" rx="9" fill="url(#${id}-metal)" stroke="#9aa6af" stroke-width="1.5"/>
        <rect x="183" y="44" width="54" height="14" rx="7" fill="#9aa6af"/>
        <path d="M341 112V208" class="s-water-stroke a-stream" stroke-width="12" stroke-dasharray="14 10" stroke-linecap="round" opacity=".85"/>
        <g class="a-rub-2"><g transform="translate(446 250) scale(-1 1) rotate(-8)">${hand(id, true)}</g></g>
        <g class="a-rub"><g transform="translate(232 266) rotate(-8)">${hand(id)}</g></g>
        ${bubbles}
        <g transform="translate(520 300)">
          <rect x="-44" y="-20" width="88" height="40" rx="18" fill="#bfe3dc" stroke="#86bfb4" stroke-width="2"/>
          <ellipse cx="-12" cy="-8" rx="18" ry="5" fill="#fff" opacity=".6"/></g>
        ${text(520, 360, "Soap + water", "t-small")}`;
    },

    sites(id) {
      return `
        <g transform="translate(120 0)">
          <circle cx="200" cy="56" r="28" fill="url(#${id}-skin)"/>
          <path d="M188 80h24v16h-24z" fill="url(#${id}-skin)"/>
          <path d="M148 98c20-8 84-8 104 0l16 40-4 106h-128l-4-106z" fill="url(#${id}-skin)"/>
          <path d="M148 100l-30 120c-3 12 12 16 16 6l28-86z" fill="url(#${id}-skin)"/>
          <path d="M252 100l30 120c3 12-12 16-16 6l-28-86z" fill="url(#${id}-skin)"/>
          <path d="M136 244h128l-6 30h-116z" fill="#4c8fb0"/>
          <path d="M142 272h54l-6 120h-40zM204 272h54l-8 120h-40z" fill="url(#${id}-skin)"/>
          <path d="M142 272h54l-2 22h-52zM204 272h54l-2 22h-52z" fill="#4c8fb0"/>
          <g class="mv a-pulse"><ellipse cx="200" cy="196" rx="44" ry="30" class="s-accent" opacity=".45"/></g>
          <circle cx="200" cy="192" r="15" class="s-bg" opacity=".92"/>
          <circle cx="200" cy="192" r="15" stroke="#5f7280" stroke-width="1.5" stroke-dasharray="4 4" fill="none"/>
          <circle cx="200" cy="192" r="3" fill="#a86a4c"/>
          <g class="mv a-pulse d2"><rect x="150" y="300" width="38" height="56" rx="14" class="s-accent" opacity=".45"/></g>
          <g class="mv a-pulse d2"><rect x="212" y="300" width="38" height="56" rx="14" class="s-accent" opacity=".45"/></g>
          <g class="mv a-pulse d4"><path d="M146 116l-14 56 14 4 14-52z" class="s-accent" opacity=".38"/></g>
          <g class="mv a-pulse d4"><path d="M254 116l14 56-14 4-14-52z" class="s-accent" opacity=".38"/></g>
          <g class="a-hop" style="--hop-x1:17px;--hop-y1:128px;--hop-x2:44px;--hop-y2:-52px">
            <circle cx="214" cy="200" r="9" fill="#fff" stroke="var(--stage-accent)" stroke-width="4"/></g>
        </g>
        <g transform="translate(424 96)">
          <circle cx="10" cy="0" r="9" class="s-accent"/>${text(28, 6, "Belly", "t-mid", "start")}
          ${text(28, 28, "5 cm from belly button", "t-small", "start")}
          <circle cx="10" cy="72" r="9" class="s-accent"/>${text(28, 78, "Front of thigh", "t-mid", "start")}
          <circle cx="10" cy="128" r="9" class="s-accent" opacity=".6"/>${text(28, 134, "Upper arm", "t-mid", "start")}
          ${text(28, 156, "if someone helps you", "t-small", "start")}
          <g transform="translate(10 214)">${turnArrow(id, 0, 0, 13, "a-spin-slow")}</g>
          ${text(34, 212, "A new spot", "t-small", "start")}${text(34, 232, "each time", "t-small", "start")}
        </g>`;
    },

    uncap(id, L) {
      return `${autopen(id, L, { x: 320, y: 48, s: 1.12, capClass: "a-cap-off", pressClass: "" })}
        ${padlock(262, 103, false)}${text(244, 108, "Locked", "t-small", "end")}
        ${arrow(id, "M420 250v70", "a-bob")}
        ${text(432, 230, "Pull straight off", "t-mid", "start")}
        ${text(432, 254, "then throw the cap away", "t-small", "start")}`;
    },

    place(id, L) {
      return `${skinBand(id, 300)}
        <g class="a-place">${autopen(id, L, { x: 320, y: 50, s: 1.1, cap: false, shadow: false, pressClass: "", ringClass: "a-unlock" })}</g>
        <g class="a-lock-closed">${padlock(392, 104, false)}</g>
        <g class="a-lock-open">${padlock(392, 104, true)}</g>
        ${text(420, 100, "1. Flat on the skin", "t-mid", "start")}
        ${text(420, 128, "2. Unlock", "t-mid", "start")}`;
    },

    press(id, L) {
      const from = count(L.look.press, 10);
      const label = L.look.press_label || "press and hold";
      if (L.device === "dialpen") {
        return `${skinBand(id, 318)}
          ${dialpen(id, L, { transform: "translate(220 300) rotate(-90) scale(.66)", needle: true, dose: "" })}
          ${pill(330, 60, "Press", "ph ph-start")}
          ${countdown(470, 170, 64, from, label)}
          ${pill(470, 180, "Done", "ph ph-end", "t-good")}`;
      }
      return `${skinBand(id, 304)}
        ${autopen(id, L, { x: 230, y: 56, s: 1.1, cap: false, shadow: false })}
        ${pill(230, 32, "click", "ph ph-start")}
        ${pill(230, 32, "click", "ph ph-end")}
        ${countdown(470, 160, 64, from, label)}
        <g class="ph ph-start">${text(470, 160, "Press and hold", "t-mid")}${text(470, 188, "First click: started", "t-small")}</g>
        <g class="ph ph-end">${text(470, 160, "Second click", "t-mid t-good")}${text(470, 188, "Finished", "t-small")}</g>`;
    },

    sharps(id, L) {
      if (L.device === "dialpen") {
        return `${dialpen(id, L, { x: 40, y: 300, s: 0.6, cap: true, pressClass: "" })}
          <g class="a-drop-in"><g transform="translate(470 40) rotate(80)">
            <path d="M-34 0H4" stroke="#7f8a93" stroke-width="3" stroke-linecap="round"/>
            <rect x="0" y="-12" width="20" height="24" rx="4" fill="#eef2f4" stroke="#a7b1b9" stroke-width="1.5"/></g></g>
          ${sharpsBin(id, 470, 200, 0.95)}
          ${text(470, 386, "Needle in the sharps bin", "t-small")}
          ${text(190, 270, "Cap back on", "t-small")}`;
      }
      return `<g class="a-drop-in">${autopen(id, L, { x: 470, y: -20, s: 0.55, cap: false, shadow: false, pressClass: "" })}</g>
        ${sharpsBin(id, 470, 200, 0.95)}
        ${text(210, 190, "Used pen", "t-mid")}
        ${text(210, 216, "into a sharps bin", "t-mid")}
        ${text(210, 250, "Never in the normal bin", "t-small")}`;
    },

    calendar(id, L) {
      if (L.look.calendar === "daily") {
        return `
          <g transform="translate(150 200)">
            <g class="mv a-spin-slow"><path d="M0 -78v-18M0 78v18M-78 0h-18M78 0h18M-55 -55l-13-13M55 55l13 13M-55 55l-13 13M55 -55l13-13" stroke="#f0b429" stroke-width="7" stroke-linecap="round"/></g>
            <circle r="52" fill="#ffd25e"/><circle r="40" fill="#ffe08a"/>
          </g>
          <g transform="translate(330 196)">
            <circle r="72" class="s-card" stroke="#9fb4c0" stroke-width="4"/>
            <path d="M0 0L0 -60A60 60 0 0 1 60 0z" class="s-accent" opacity=".3"/>
            <path d="M0 0V-46M0 0l30 18" stroke="var(--stage-ink)" stroke-width="6" stroke-linecap="round"/>
            <circle r="6" class="s-ink"/>
          </g>
          ${arrow(id, "M408 196h26")}
          <g transform="translate(530 200)">
            <ellipse rx="64" ry="20" cy="30" fill="url(#${id}-shadow)"/>
            <circle r="56" class="s-card" stroke="#c9d3da" stroke-width="3"/><circle r="38" fill="none" stroke="#dde4e9" stroke-width="3"/>
            <path d="M-80 -40v80M-86 -40v24M-74 -40v24M-86 -16h12" stroke="#8e979f" stroke-width="4" stroke-linecap="round" fill="none"/>
            <path d="M80 -40c10 6 10 34 0 40v40" stroke="#8e979f" stroke-width="4" stroke-linecap="round" fill="none"/>
          </g>
          ${text(150, 330, "Once a day", "t-mid")}
          ${text(330, 330, "within 1 hour", "t-mid")}
          ${text(530, 330, "before your", "t-small")}${text(530, 352, "first meal", "t-small")}`;
      }
      const days = ["M", "T", "W", "T", "F", "S", "S"];
      const cells = [];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 7; col++) {
          const x = 152 + col * 50, y = 132 + row * 56, chosen = col === 3 && row < 2;
          cells.push(chosen
            ? `<g class="mv ${row === 1 ? "a-pulse" : ""}"><circle cx="${x}" cy="${y}" r="21" class="s-accent"/>
               <path d="M${x - 8} ${y}l6 6 11-12" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
            : `<circle cx="${x}" cy="${y}" r="5" class="s-muted" opacity=".35"/>`);
        }
      }
      return `<rect x="112" y="40" width="380" height="290" rx="22" class="s-card"/>
        <path d="M112 62a22 22 0 0 1 22-22h336a22 22 0 0 1 22 22v28H112z" class="s-accent"/>
        <rect x="172" y="28" width="12" height="28" rx="6" class="s-ink"/><rect x="420" y="28" width="12" height="28" rx="6" class="s-ink"/>
        ${days.map((d, i) => `<text x="${152 + i * 50}" y="80" text-anchor="middle" fill="#fff" font-size="15" font-weight="700">${d}</text>`).join("")}
        ${cells.join("")}
        ${arrow(id, "M330 146q34 20 2 40")}
        ${text(358, 172, "7 days", "t-mid t-accent", "start")}
        ${text(300, 370, "The same day every week", "t-mid")}`;
    },

    missed(id) {
      const dots = [];
      for (let day = 0; day <= 7; day++) {
        const x = 70 + day * 72, y = 170;
        if (day === 0) dots.push(cross(x, y, 1.5));
        else if (day <= 4) dots.push(`<g class="mv a-pulse d${day}"><circle cx="${x}" cy="${y}" r="22" class="s-good"/></g>
          <text x="${x}" y="${y + 6}" text-anchor="middle" fill="#fff" font-size="17" font-weight="800">${day}</text>`);
        else if (day < 7) dots.push(`<circle cx="${x}" cy="${y}" r="22" class="s-bad" opacity=".75"/>
          <text x="${x}" y="${y + 6}" text-anchor="middle" fill="#fff" font-size="17" font-weight="800">${day}</text>`);
        else dots.push(`<circle cx="${x}" cy="${y}" r="24" class="s-accent"/>
          <path d="M${x - 9} ${y}l6 6 12-13" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>`);
      }
      return `<path d="M70 170H574" class="s-line" stroke-width="5" stroke-linecap="round"/>
        ${dots.join("")}
        ${text(70, 120, "Missed", "t-mid t-bad")}
        <path d="M120 222h276" class="s-good-stroke" stroke-width="5" stroke-linecap="round"/>
        ${text(250, 256, "Up to 4 days late:", "t-mid t-good")}${text(250, 282, "take it now", "t-mid t-good")}
        <path d="M410 222h86" class="s-bad-stroke" stroke-width="5" stroke-linecap="round"/>
        ${text(452, 256, "Later: skip it", "t-mid t-bad")}
        ${text(574, 120, "Usual day", "t-mid t-accent")}
        ${text(320, 350, "Never take two doses to catch up", "t-small")}`;
    },

    fridge(id, L) {
      // A small pen lying on a shelf whose top edge is at y = shelf.
      const smallPen = L.device === "dialpen"
        ? (x, shelf) => dialpen(id, L, { x: x + 6, y: shelf - 12, s: 0.32, cap: true, pressClass: "" })
        : (x, shelf) => `<g transform="translate(${x + 112} ${shelf - 15}) rotate(90) scale(.42)">${autopen(id, L, { shadow: false, pressClass: "" })}</g>`;
      return `
        ${shadow(id, 250, 352, 150, 16)}
        <rect x="140" y="40" width="220" height="310" rx="20" fill="url(#${id}-white)" stroke="#b2bcc4" stroke-width="2"/>
        <rect x="156" y="56" width="188" height="278" rx="12" fill="#eef7fb"/>
        <path d="M156 150h188M156 244h188" stroke="#c4d6e0" stroke-width="5"/>
        ${smallPen(176, 148)}${smallPen(176, 242)}
        <path d="M360 52l70 24v264l-70 10z" fill="url(#${id}-white)" stroke="#b2bcc4" stroke-width="2"/>
        <rect x="378" y="120" width="8" height="70" rx="4" fill="#b2bcc4"/>
        <g transform="translate(500 90)">
          <rect x="-14" y="0" width="28" height="150" rx="14" class="s-card" stroke="#9fb4c0" stroke-width="3"/>
          <circle cy="170" r="24" fill="#5aaee0"/>
          <rect x="-6" y="70" width="12" height="100" rx="6" fill="#5aaee0"/>
          ${text(40, 88, "2–8 °C", "t-mid t-accent", "start")}
        </g>
        <g transform="translate(560 300)">
          <path d="M0 -22v44M-19 -11l38 22M-19 11l38-22" stroke="#7fb6dc" stroke-width="5" stroke-linecap="round"/>
          <circle r="28" class="s-bad-stroke" stroke-width="5"/><path d="M-20 20l40-40" class="s-bad-stroke" stroke-width="5"/>
        </g>
        ${text(540, 358, "Never freeze", "t-small")}
        ${L.look.fridge_note ? `<rect x="60" y="364" width="400" height="30" rx="15" class="s-card"/>${text(260, 385, L.look.fridge_note, "t-small")}` : ""}`;
    },

    needle(id, L) {
      return `${dialpen(id, L, { x: 230, y: 210, s: 0.82, pressClass: "" })}
        <g class="a-needle-on"><g transform="translate(220 210)">
          <rect x="-58" y="-22" width="60" height="44" rx="10" fill="#eef2f4" stroke="#a7b1b9" stroke-width="2"/>
          <rect x="-64" y="-14" width="14" height="28" rx="5" fill="#d3dbe0"/>
          <path d="M-52 -22v44M-40 -22v44M-28 -22v44" stroke="#c3ccd2" stroke-width="2"/></g></g>
        <g transform="translate(206 150)">${turnArrow(id, 0, 0, 20, "a-spin-slow")}</g>
        ${text(320, 90, "Screw on a new needle", "t-mid")}
        ${text(320, 320, "Then pull off both needle caps", "t-small")}`;
    },

    safety(id, L) {
      return `${dialpen(id, L, { transform: "translate(320 76) rotate(90) scale(.74)", needle: true, dose: "2", pressClass: "a-press-x" })}
        <g transform="translate(320 26)"><g class="mv a-drip"><path d="M0 -10c6 9 9 14 9 19a9 9 0 0 1-18 0c0-5 3-10 9-19z" class="s-water"/></g></g>
        ${text(400, 60, "Needle up", "t-mid", "start")}
        ${arrow(id, "M392 54l-50-16")}
        ${pill(470, 250, "Dial 2")}
        ${text(470, 300, "Press until a drop", "t-small")}${text(470, 322, "comes out", "t-small")}`;
    },

    dial(id, L) {
      return `${dialpen(id, L, { x: -40, y: 210, s: 1.42, doseStrip: true, pressClass: "" })}
        <g transform="translate(482 128)">${turnArrow(id, 0, 0, 26, "a-turn")}</g>
        ${arrow(id, "M327 132v28")}
        ${text(327, 112, "Your dose shows here", "t-mid")}
        ${text(320, 330, "Use the dose your doctor gave you", "t-small")}`;
    },

    turbu_open(id, L) {
      return `${turbuhaler(id, L, { x: 320, y: 70, s: 1.16, cap: true, capClass: "a-cap-up" })}
        <g transform="translate(232 150)">${turnArrow(id, 0, 0, 22, "a-spin-slow")}</g>
        ${text(470, 150, "Unscrew", "t-mid", "start")}${text(470, 178, "and lift off", "t-mid", "start")}`;
    },

    turbu_twist(id, L) {
      return `${turbuhaler(id, L, { x: 320, y: 46, s: 1.2, ridgeClass: "a-twist" })}
        ${arrow(id, "M232 312h-56")}${arrow(id, "M408 312h56")}
        ${pill(320, 40, "click!", "a-blink")}
        ${text(150, 280, "One way", "t-small")}${text(492, 280, "and back", "t-small")}
        ${arrow(id, "M520 160v-60")}${text(520, 190, "Upright", "t-small")}`;
    },

    turbu_close(id, L) {
      return `${turbuhaler(id, L, { x: 320, y: 70, s: 1.16, cap: true, capClass: "a-cap-down" })}
        <g transform="translate(232 150)">${turnArrow(id, 0, 0, 22, "a-spin-slow")}</g>
        ${text(470, 150, "Cap on,", "t-mid", "start")}${text(470, 178, "screw it closed", "t-mid", "start")}`;
    },

    ellipta_open(id, L) {
      return `${ellipta(id, L, { x: 300, y: 214, s: 1.32, coverClass: "a-slide-down", countSwap: ["a-fade-swap-1", "a-fade-swap-2"] })}
        ${arrow(id, "M480 110v90")}
        ${pill(520, 250, "click", "a-fade-swap-2")}
        ${text(470, 84, "Slide down", "t-mid")}
        <g transform="translate(104 92)">
          <path d="M-14 -24l-10 10 10 10M14 -24l10 10-10 10" stroke="var(--stage-muted)" stroke-width="4" fill="none" stroke-linecap="round" class="a-sway mv"/>
          <circle cy="-14" r="30" class="s-bad-stroke" stroke-width="5"/><path d="M-21 7l42-42" class="s-bad-stroke" stroke-width="5"/>
        </g>
        ${text(104, 150, "Don't shake", "t-small")}`;
    },

    ellipta_close(id, L) {
      return `${ellipta(id, L, { x: 300, y: 214, s: 1.32, coverClass: "a-slide-up" })}
        ${arrow(id, "M480 200v-90")}
        ${text(480, 240, "Slide up", "t-mid")}${text(480, 266, "to close", "t-mid")}`;
    },

    breathe_out(id, L) {
      const puffs = [0, 1, 2].map((i) => `<g class="mv a-air-out d${i * 2 + 1}"><circle cx="292" cy="${206 - i * 6}" r="${9 - i}" fill="#a9d3f0" opacity=".8"/></g>`).join("");
      const away = L.device === "turbuhaler"
        ? turbuhaler(id, L, { x: 520, y: 172, s: 0.62 })
        : ellipta(id, L, { open: true, x: 520, y: 300, s: 0.62 });
      return `${person(id, 60, 38, { mouth: "puff", lungs: "a-lungs-out" })}
        ${puffs}
        ${away}
        ${text(470, 92, "Breathe out", "t-mid")}${text(470, 118, "away from the mouthpiece", "t-small")}`;
    },

    breathe_in(id, L) {
      const air = [0, 1, 2, 3].map((i) => `<g class="mv a-air-in d${i + 1}"><circle cx="${400 + i * 10}" cy="${152 + (i % 2) * 12}" r="5" fill="#a9d3f0"/></g>`).join("");
      return `${person(id, 60, 38, { mouth: "open", lungs: "a-lungs-in" })}
        ${inhalerAtMouth(id, L, 278, 206, L.device === "turbuhaler" ? 0.78 : 0.85)}
        ${air}
        ${text(470, 92, L.look.breath || "Deep breath in", "t-mid")}
        ${text(470, 118, "through the mouthpiece", "t-small")}`;
    },

    hold(id, L) {
      const from = count(L.look.hold, 10);
      return `${person(id, 60, 38, { mouth: "closed", eyes: "closed" })}
        <g transform="translate(560 330) scale(.42)">${L.device === "turbuhaler" ? turbuhaler(id, L, { shadow: false, y: -200 }) : ellipta(id, L, { shadow: false })}</g>
        ${countdown(470, 160, 62, from, "Hold your breath")}
        <g class="ph ph-start">${text(470, 160, "Hold your breath", "t-mid")}</g>
        <g class="ph ph-end">${text(470, 152, "Now breathe out", "t-mid t-good")}${text(470, 180, "slowly", "t-mid t-good")}</g>`;
    },

    repeat(id, L) {
      return `<g transform="translate(250 200)">
          <g class="mv a-spin-slow"><path d="M86 0A86 86 0 1 1 0 -86" class="s-arrow" stroke-width="10" marker-end="url(#${id}-arrow)"/></g>
          <text y="12" text-anchor="middle" class="t-big">${esc(say(L.look.repeat || "Repeat"))}</text>
        </g>
        <g transform="translate(430 120) scale(.55)">${turbuhaler(id, L, {})}</g>
        ${text(250, 350, "Need a second puff?", "t-mid")}`;
    },

    rinse(id) {
      const drops = [0, 1, 2].map((i) => `<g class="mv a-drip d${i * 2}"><path d="M300 ${240 + i * 4}c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" class="s-water"/></g>`).join("");
      return `${person(id, 60, 38, { mouth: "puff" })}
        <g transform="translate(410 120)">
          <path d="M-36 0h72l-8 120h-56z" fill="#e9f5fb" stroke="#9fc4d8" stroke-width="3"/>
          <path d="M-31 40h62l-5 76h-52z" fill="#8ec9ea" opacity=".7"/>
          <g class="mv a-swirl"><path d="M-14 62q14 -10 28 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></g>
        </g>
        ${drops}
        <path d="M250 330h120a8 8 0 0 1 8 8c0 30-28 50-68 50s-68-20-68-50a8 8 0 0 1 8-8z" fill="url(#${id}-white)" stroke="#b2bcc4" stroke-width="2"/>
        ${text(520, 150, "Rinse", "t-mid", "start")}${text(520, 178, "with water", "t-small", "start")}
        ${text(400, 300, "Spit it out", "t-mid", "start")}`;
    },

    rescue(id, L) {
      return `<rect x="40" y="40" width="270" height="300" rx="22" class="s-card"/>
        <rect x="330" y="40" width="270" height="300" rx="22" class="s-card"/>
        ${ellipta(id, L, { x: 175, y: 182, s: 0.78, shadow: false })}
        ${text(175, 82, "Every day", "t-mid")}${text(175, 284, "Once a day", "t-small")}
        ${cross(96, 316, 0.8)}${text(114, 322, "Not for attacks", "t-small t-bad", "start")}
        ${rescueInhaler(id, { x: 480, y: 168, s: 0.92 })}
        <g transform="translate(572 132)"><path d="M6 -24l-18 26h12l-6 22 18-28h-12z" fill="#f0b429" class="a-blink"/></g>
        ${text(465, 82, "Sudden attack", "t-mid t-bad")}
        ${tick(374, 316, 0.8)}${text(392, 322, "Rescue inhaler", "t-small t-good", "start")}`;
    },

    done(id) {
      return `<g transform="translate(320 180)">
          <g class="mv a-pulse"><circle r="92" class="s-good" opacity=".18"/></g>
          <circle r="66" class="s-good"/>
          <path d="M-28 2l18 18 38-42" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        ${text(320, 330, "All done", "t-big")}`;
    },
  };

  function render(scene, look) {
    const id = "mg" + (++counter);
    const L = looks(look);
    const draw = SCENES[scene] || SCENES.done;
    return `<svg viewBox="0 0 640 400" class="scene scene-${esc(scene)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      ${defs(id, L)}${backdrop()}${draw(id, L)}</svg>`;
  }

  // A still picture of a device, for cards.
  function thumb(look) {
    const id = "mg" + (++counter);
    const L = looks(look);
    let pic;
    if (L.device === "dialpen") pic = dialpen(id, L, { transform: "translate(110 268) rotate(-16) scale(1)", pressClass: "" });
    else if (L.device === "turbuhaler") pic = turbuhaler(id, L, { x: 255, y: 70, s: 1.12, cap: true }) + turbuhaler(id, L, { x: 390, y: 70, s: 1.12 });
    else if (L.device === "ellipta") pic = ellipta(id, L, { x: 320, y: 214, s: 1.4 });
    else pic = autopen(id, L, { x: 260, y: 56, s: 1.12 }) + autopen(id, L, { x: 390, y: 84, s: 1.12, cap: false, shadow: true, pressClass: "" });
    return `<svg viewBox="0 0 640 400" class="scene thumb-static" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      ${defs(id, L)}${backdrop()}${pic}</svg>`;
  }

  // The picture on the home page: all the guide devices together.
  function hero(lookList) {
    const id = "mg" + (++counter);
    const byDevice = {};
    (lookList || []).forEach((look) => { if (look && look.device && !byDevice[look.device]) byDevice[look.device] = looks(look); });
    const pick = (name) => byDevice[name] || looks({ device: name });
    const parts = [
      dialpen(id + "d", pick("dialpen"), { transform: "translate(170 352) rotate(-6) scale(.72)", pressClass: "" }),
      autopen(id + "a", pick("autopen"), { x: 140, y: 60, s: 1.0 }),
      turbuhaler(id + "t", pick("turbuhaler"), { x: 290, y: 52, s: 1.0 }),
      ellipta(id + "e", pick("ellipta"), { x: 480, y: 200, s: 1.12 }),
    ];
    const allDefs = ["a", "t", "e", "d"].map((k) => defs(id + k, pick({ a: "autopen", t: "turbuhaler", e: "ellipta", d: "dialpen" }[k]))).join("");
    return `<svg viewBox="0 0 640 400" class="scene thumb-static" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      ${allDefs}${backdrop()}
      <circle cx="520" cy="70" r="120" class="s-bg2" opacity=".6"/>
      ${parts.join("")}</svg>`;
  }

  window.Scenes = { render, thumb, hero, names: Object.keys(SCENES) };
})();
