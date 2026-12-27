/* Tabella: what is in a medicine, its brand names, details for professionals, and the Sources page
 * (version 5.3).
 *
 *   What's in it     each active ingredient with its amount ("Paracetamol 500 mg + Caffeine 65 mg") and a
 *                    picture of the form, from the Saudi (SFDA) list or the US product list (FDA NDC Directory)
 *   All strengths    every strength of the active ingredient on the Saudi and US lists, by form
 *   Brand names      other Saudi brands with the same active ingredients
 *   Not found        what to do, and "Teach the app this name"
 *   #/sources        where the app's facts come from, with counts, and the names you taught it
 *
 * The amounts are worked out on the Mac (strengths.py). Text from the FDA and the SFDA is always
 * placed with textContent, never as HTML.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.contents = function (kit) {
    const { $, el, button, fill, icon, note, errorNote, loading, api, toast, openOutside, state, t, tf, ARABIC } = kit;

    // The picture of each form (see FORMS in strengths.py), and the icon that draws it.
    const PICTURES = { tablet: "tablet", capsule: "pill", liquid: "bottle", inhaler: "inhaler", injection: "pen",
      drops: "drop", spray: "spray", cream: "tube", patch: "patch", suppository: "bullet", sachet: "sachet", pill: "pill" };
    const SAUDI_ROWS = 5;            // Saudi products shown before "Show all"
    const AT_ONCE = 3;               // SFDA "Details" pages asked at the same time
    const GLOSSARY = [
      ["mg", "milligram", "One thousandth of a gram. Most tablets and capsules are measured in mg."],
      ["mcg (µg)", "microgram", "One thousandth of a milligram, for very small amounts: inhalers, thyroid tablets, vitamin B12. 1,000 mcg = 1 mg."],
      ["g", "gram", "1,000 mg."],
      ["mL", "millilitre", "For liquids. A medicine spoon holds 5 mL. “Each 5 mL has 120 mg” means one 5 mL spoon gives 120 mg."],
      ["units (IU)", "international units", "For insulin, heparin and vitamins A, D and E. Insulin pens are dialled in units."],
      ["%", "per cent", "For creams, gels and drops: 1% means 1 g in every 100 g (or 100 mL), which is 10 mg in each gram or mL."],
    ];
    const LEGAL = { otc: "No prescription needed (OTC)", prescription: "Prescription only" };

    // ---------- small pieces ----------

    const niceName = kit.niceName;          // "PANADOL EXTRA" -> "Panadol Extra"
    function legalWords(text) { return LEGAL[String(text || "").trim().toLowerCase()] || text || ""; }
    function joined(items) { return items.map((item) => `${item.name} ${item.text}`.trim()).join(" + "); }

    function formPic(picture, big) {
      const kind = PICTURES[picture] ? picture : "pill";
      return el("span", { class: `form-pic ${kind}${big ? " big" : ""}`, "aria-hidden": "true" }, icon(PICTURES[kind]));
    }

    // One product's amounts: "Each tablet has" [Paracetamol 500 mg] [Caffeine 65 mg].
    function amounts(contents, options) {
      const opts = options || {};
      if (!contents) return null;
      const items = contents.items || [];
      const body = [];
      if (contents.unclear || !items.length) {
        if ((contents.names || []).length) {                  // the ingredients, even when the strength is unclear
          body.push(el("p", { class: "amount-raw" }, el("span", { class: "amount-lead", text: "Active ingredients" }), " ",
            el("strong", { text: contents.names.join(" + ") })));
        }
        body.push(el("p", { class: "amount-raw" },
          el("span", { class: "amount-lead", text: "Strength" }), " ",
          el("strong", { text: contents.raw || contents.text || "Not listed" }),
          contents.unclear ? el("span", { class: "small-print", text: ` (as ${opts.source || "the list"} writes it: check the box)` }) : null));
      } else {
        const lead = contents.unitMissing ? (opts.waiting ? "Strength (getting the unit ...)" : "Strength (unit not listed)") : contents.lead;
        body.push(el("p", { class: "amount-lead", text: lead }),
          el("ul", { class: "dose-chips", "aria-label": contents.text || "Active ingredients" }, items.map((item) =>
            el("li", { class: "dose-chip", dir: "auto" },
              el("span", { class: "dc-name", text: item.name }), " ",
              el("strong", { class: "dc-amount", dir: "ltr", text: item.text }),
              item.was ? el("span", { class: "dc-was pro-only", text: ` = ${item.was}` }) : null))));
        if (contents.five && contents.five.length) {
          body.push(el("p", { class: "amount-extra" }, icon("drop"), el("span", { text: `In each 5 mL spoon: ${joined(contents.five)}` })));
        }
        if (contents.whole && contents.whole.items.length) {
          body.push(el("p", { class: "amount-extra" }, icon("pen"), el("span", { text: `${t(contents.whole.lead)}: ${joined(contents.whole.items)}` })));
        }
        if (contents.corrected) {        // SFDA's list has this strength wrong: the amounts above are the leaflet's
          body.push(el("p", { class: "small-print amount-fixed" }, el("span", { text: "SFDA's list says:" }), " ",
            el("bdi", { class: "amount-listed", dir: "ltr", translate: "no", text: contents.corrected }), " · ",
            el("span", { text: "These are the amounts in the product's leaflet, checked by a pharmacist." })));
        }
        if (contents.fromName) {         // SFDA's unit is for 1 mL, the product's own name says how many mL it is
          body.push(el("p", { class: "small-print amount-fixed" }, el("span", { text: "SFDA's list says:" }), " ",
            el("bdi", { class: "amount-listed", dir: "ltr", translate: "no", text: contents.fromName }), " · ",
            el("span", { text: "The product's own name gives these amounts for the volume above. Check it on the box." })));
        }
        if (opts.listed !== false) {
          body.push(el("p", { class: "pro-only small-print", text: `As listed: ${items.map((item) => item.substance).join(", ")} · ${contents.raw}` }));
        }
      }
      return el("div", { class: "amounts" + (opts.compact ? " compact" : "") },
        opts.picture === false ? null : formPic(contents.picture, opts.big),
        el("div", { class: "amounts-body" }, body));
    }

    // ---------- the SFDA "Details" of each product (the unit of the strength lives there) ----------

    const details = new Map();        // register number -> { status: "loading" | "ok" | "error", product, waiting }
    const queue = [];
    let running = 0;

    function pump() {
      while (running < AT_ONCE && queue.length) {
        const job = queue.shift();
        running += 1;
        job().finally(() => { running -= 1; pump(); });
      }
    }

    function wantDetails(product, done) {
      if (!product || !product.reg) return null;
      let entry = details.get(product.reg);
      if (entry && entry.status === "error" && Date.now() - entry.at > 60000) entry = null;     // try again later
      if (entry) {
        if (entry.status === "loading" && !entry.waiting.includes(done)) entry.waiting.push(done);
        return entry;
      }
      entry = { status: "loading", waiting: [done] };
      details.set(product.reg, entry);
      queue.push(() => api.get("/api/saudi/details", { reg: product.reg, nid: product.nid || "" })
        .then((data) => { entry.status = "ok"; entry.product = data.product; })
        .catch((error) => { entry.status = "error"; entry.error = error.message; entry.at = Date.now(); })
        .finally(() => entry.waiting.splice(0).forEach((callback) => {
          try { if (callback) callback(entry); } catch (error) { console.error(error); }
        })));
      pump();
      return entry;
    }

    // A product as the screens show it: the list's facts, plus its Details once they are here.
    function withDetails(product) {
      const entry = details.get(product.reg);
      return entry && entry.status === "ok" ? Object.assign({}, product, entry.product) : product;
    }

    function sameIngredients(a, b) {
      const key = (product) => (product.ingredients || []).slice().sort().join("|");
      return key(a) !== "" && key(a) === key(b);
    }

    // ---------- What's in it (the medicine page) ----------

    const refreshMain = () => kit.refreshWhatsIn();

    // The products the "What's in it" card is about: the Saudi products with the name you typed
    // (up to 3 strengths of the same medicine), or else the US label's products.
    function mainProducts(med) {
      const saudi = med.saudi || { products: [] };
      if (!(saudi.by === "trade" || saudi.by === "taught") || !saudi.products.length) return [];
      const first = saudi.products[0];
      return saudi.products.filter((product) => sameIngredients(product, first)).slice(0, 3);
    }

    function proSwitch() {
      const box = el("input", { type: "checkbox", checked: !!state.settings.pro });
      box.addEventListener("change", () => kit.saveSetting({ pro: box.checked }));
      return el("label", { class: "switch pro-switch" }, box, el("span", { class: "switch-ui", "aria-hidden": "true" }), "For professionals");
    }

    function whatsInCard(med) {
      const products = mainProducts(med);
      const us = state.contents && state.contents.setId === state.labelId ? state.contents : null;
      const items = [];
      let sub = "", source = "";
      if (products.length) {
        sub = "As registered in Saudi Arabia (SFDA)";
        source = "Amounts from the SFDA Drugs List, with the unit from each product's details.";
        products.forEach((product) => {
          const entry = wantDetails(product, refreshMain);
          const full = withDetails(product);
          items.push(el("div", { class: "wi-item" },
            formPic(full.contents && full.contents.picture, true),
            el("div", { class: "wi-text" },
              el("strong", { class: "wi-name", text: niceName(product.trade) }),
              amounts(full.contents, { picture: false, waiting: entry && entry.status === "loading", source: "SFDA" }),
              el("p", { class: "wi-meta", text: [kit.I18N.form(full.form), t(legalWords(full.legal)), full.price ? `${full.price} ${t("SAR")}` : ""].filter(Boolean).join(" · ") }),
              proSaudi(full))));
        });
        const others = (med.saudi.products.length - products.length);
        if (others > 0) items.push(el("p", { class: "small-print", text: `${others} more on the Saudi list below.` }));
      } else if (us && us.data && (us.data.sets.length || us.data.fromLabel)) {
        const label = us.data.label;
        sub = `On this US label: ${label.brand}`;
        source = us.data.sets.length ? "Amounts from the FDA's product list (NDC Directory) for this label." : "From the label's own words.";
        us.data.sets.slice(0, 4).forEach((set) => items.push(el("div", { class: "wi-item" },
          formPic(set.picture, true),
          el("div", { class: "wi-text" },
            el("strong", { class: "wi-name", text: set.form ? kit.I18N.form(titleWords(set.form)) : label.brand }),
            amounts(set, { picture: false, source: "the FDA" }),
            el("p", { class: "pro-only small-print", text: set.ndc.length ? `NDC ${set.ndc.slice(0, 4).join(", ")}${set.ndc.length > 4 ? " ..." : ""}` : "" })))));
        if (us.data.sets.length > 4) items.push(el("p", { class: "small-print", text: `And ${us.data.sets.length - 4} more strengths on this label.` }));
        if (!us.data.sets.length) items.push(el("p", { class: "wi-label-words", text: us.data.fromLabel }));
      } else if (us && us.loading) {
        items.push(loading("Reading the strength of each ingredient ..."));
      } else {
        return null;
      }
      return el("section", { class: "card whats-in", id: "whatsIn", "aria-labelledby": "whatsInTitle" },
        el("div", { class: "wi-head" },
          el("div", {}, el("h3", { id: "whatsInTitle", class: "with-icon", "aria-level": "2" }, icon("pill"), "What's in it"),
            sub ? el("p", { class: "small-print", text: sub }) : null),
          proSwitch()),
        el("div", { class: "wi-list" }, items),
        el("p", { class: "dose-warning" }, icon("info"), el("span", {
          text: "This shows how much medicine is inside, not how much to take. Take the dose your doctor or pharmacist told you." })),
        glossary(),
        el("p", { class: "source", text: `${source} Check it against your box.` }));
    }

    // ---------- All strengths: every concentration of the active ingredient, by form (allstrengths.py) ----------

    const LISTS = {
      saudi: { title: "In Saudi Arabia (SFDA)", icon: "shield", none: "No product on the Saudi list has exactly this." },
      us: { title: "In the US (FDA)", icon: "globe", none: "No finished US medicine has exactly this." },
    };

    function strengthsCard(med) {
      const of = med.strengthsOf || {};
      if (!(of.names || []).length) return null;
      const key = `${med.query}|${of.scientific || of.us}`;
      if (!state.strengths || state.strengths.key !== key) {
        state.strengths = { key, open: "", saudi: { loading: true }, us: { loading: true } };
        askStrengths(med, state.strengths, "saudi");
        askStrengths(med, state.strengths, "us");
      }
      const all = state.strengths;
      const empty = (part) => !part.loading && !(part.data && part.data.groups.length);
      if (empty(all.saudi) && empty(all.us) && !all.saudi.error && !all.us.error) return null;      // nothing on either list
      const name = of.names.join(" + ");
      return el("section", { class: "card strengths-card", id: "strengthsCard", "aria-labelledby": "strengthsTitle" },
        el("h3", { id: "strengthsTitle", class: "with-icon" }, icon("sliders"), `All strengths of ${name}`),
        el("p", { class: "small-print", text: "Every product on the list with exactly this active ingredient. Tap a strength to see its products." }),
        strengthsPart(med, all, "saudi"), strengthsPart(med, all, "us"),
        el("p", { class: "dose-warning" }, icon("info"), el("span", {
          text: "These are the strengths that are made, not how much to take. Never swap one strength for another without your doctor or pharmacist." })));
    }

    // The Saudi list answers in steps (its units are on another page): each answer is shown, then the rest is asked.
    async function askStrengths(med, all, where) {
      const of = med.strengthsOf;
      const current = () => state.strengths === all && state.med === med;
      let last = -1;
      for (let step = 0; step < 40; step += 1) {
        let data;
        try {
          data = await api.get("/api/strengths", { from: where, scientific: of.scientific || "", us: of.us || "" });
        } catch (error) {
          data = Object.assign({ groups: [], products: 0 }, all[where].data, { error: error.message });
        }
        if (!current()) return;
        const more = !data.error && data.todo > 0 && data.todo !== last;
        last = data.todo;
        all[where] = { data, loading: more, error: data.error || (data.todo > 0 && !more ? "The Saudi list stopped answering." : "") };
        refreshStrengths(med);
        if (!more) return;
      }
    }

    function refreshStrengths(med) {
      const old = document.getElementById("strengthsCard");
      if (!old || state.med !== med) return;
      const focused = old.contains(document.activeElement) ? document.activeElement.dataset.strength : "";
      const fresh = strengthsCard(med) || el("div", { id: "strengthsCard", hidden: true });
      old.replaceWith(fresh);
      if (focused) { const same = fresh.querySelector(`[data-strength="${CSS.escape(focused)}"]`); if (same) same.focus({ preventScroll: true }); }
    }

    function strengthsPart(med, all, where) {
      const part = all[where], data = part.data;
      if (data && data.off) return null;                             // the iPhone website without the Saudi relay
      const again = () => { all[where] = { loading: true, data }; refreshStrengths(med); askStrengths(med, all, where); };
      return el("div", { class: "st-part" },
        el("h4", { class: "with-icon" }, icon(LISTS[where].icon), LISTS[where].title),
        data ? data.groups.map((group) => strengthsGroup(med, all, where, group)) : null,
        part.loading ? loading(where === "us" ? "Reading the US list ..." : data && data.total
          ? `Reading the Saudi list: ${data.done} of ${data.total} pages ...` : "Reading the Saudi list ...") : null,
        part.error ? errorNote(part.error, again) : null,
        !part.loading && !part.error && data && !data.groups.length ? el("p", { class: "small-print", text: LISTS[where].none }) : null,
        !part.loading && data && data.groups.length ? el("p", { class: "source" },
          where === "us" ? `From the FDA's product list (NDC Directory): ${kit.plural(data.products, "product")}.`
            : `From the SFDA Drugs List: ${kit.plural(data.products, "product")}.`,
          data.unclear ? ` ${kit.plural(data.unclear, "product")} left out: the list's strength is not clear.` : null,
          data.more ? " The list has more products than the app read." : null) : null);
    }

    function strengthsGroup(med, all, where, group) {
      const id = (row) => `${where}|${group.kind}|${row.text}`;
      const chip = (row) => button({ class: `chip strength-chip${row.unclear ? " unclear" : ""}`, "aria-expanded": String(all.open === id(row)),
        dataset: { strength: id(row) }, onClick: () => { all.open = all.open === id(row) ? "" : id(row); refreshStrengths(med); } },
      el("bdi", { class: "st-text", dir: "ltr", translate: "no", text: row.text }),
      row.also ? el("bdi", { class: "chip-sub", dir: "ltr", translate: "no", text: row.also }) : null);
      const usual = group.rows.filter((row) => !row.unclear && !row.rare);
      const rare = group.rows.filter((row) => !row.unclear && row.rare);
      const unclear = group.rows.filter((row) => row.unclear);
      const open = group.rows.find((row) => all.open === id(row));
      return el("div", { class: "st-group" }, formPic(group.picture),
        el("div", { class: "st-body" },
          el("strong", { class: "st-title", text: group.title }),
          usual.length ? el("div", { class: "chips" }, usual.map(chip)) : null,
          rare.length ? el("div", { class: "st-few" }, el("span", { class: "small-print", text: "Rare on this list (1 or 2 products):" }),
            el("div", { class: "chips" }, rare.map(chip))) : null,
          unclear.length ? el("div", { class: "st-few" }, el("span", { class: "small-print", text: "As the list writes them, check the box:" }),
            el("div", { class: "chips" }, unclear.map(chip))) : null,
          open ? strengthProducts(med, all, where, open) : null));
    }

    function strengthProducts(med, all, where, row) {
      if (where === "us") {
        return el("p", { class: "st-open small-print" }, `${kit.plural(row.count, "product")}. `,
          row.brands.length ? el("span", {}, el("span", { text: "Names on the US list:" }), " ",
            el("bdi", { dir: "ltr", translate: "no", text: row.brands.join(", ") })) : el("span", { text: "Sold under the ingredient's own name." }));
      }
      const shown = all.everything === all.open ? row.products : row.products.slice(0, SAUDI_ROWS);
      return el("div", { class: "st-open saudi-list" }, shown.map((product) => saudiRow(product, kit.addToMine)),
        shown.length < row.products.length ? button({ class: "btn small", dataset: { strength: "everything" },
          onClick: () => { all.everything = all.open; refreshStrengths(med); } }, `Show all ${row.products.length}`)
          : row.count > row.products.length ? el("p", { class: "small-print", text: `And ${row.count - row.products.length} more products with this strength.` }) : null);
    }

    function titleWords(text) {
      return String(text || "").toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (all, before, letter) => before + letter.toUpperCase());
    }

    function glossary() {
      return el("details", { class: "glossary" },
        el("summary", {}, "What do mg, mcg and mL mean?"),
        el("dl", {}, GLOSSARY.map(([short, long, text]) => el("div", { class: "gl-row" },
          el("dt", {}, el("strong", { text: short }), el("span", { text: ` ${long}` })), el("dd", { text })))));
    }

    // In the label area: what this US label's products have, in one line (when the card above is about Saudi products).
    function usLine() {
      const us = state.contents;
      if (!us || us.setId !== state.labelId || !state.med || !mainProducts(state.med).length) return null;
      if (us.loading) return el("p", { class: "us-line small-print" }, el("span", { class: "spinner" }), "Reading this US label's strengths ...");
      if (!us.data || !us.data.sets.length) return us.data && us.data.fromLabel ? el("p", { class: "us-line" }, icon("book"),
        el("span", {}, el("strong", { text: "This US label: " }), us.data.fromLabel)) : null;
      const sets = us.data.sets.slice(0, 3).map((set) => `${set.text}${set.lead === "Contains" ? ""
        : ARABIC ? "، " + t(set.lead.replace(/ has$/, "")) : ", " + set.lead.replace(/ has$/, "").toLowerCase()}`);
      return el("p", { class: "us-line" }, icon("book"),
        el("span", {}, el("strong", { text: "This US label: " }), sets.join(" · "), us.data.sets.length > 3 ? ` · and ${us.data.sets.length - 3} more` : ""));
    }

    // ---------- details for professionals ----------

    function factRows(rows) {
      return el("dl", { class: "pro-facts" }, rows.filter((row) => row && row[1] && (!Array.isArray(row[1]) || row[1].length))
        .map(([name, value]) => el("div", {}, el("dt", { text: name }), el("dd", { dir: "auto" }, Array.isArray(value) ? value.join(", ") : value))));
    }

    // One fact on several lines (each manufacturer on its own line).
    function lines(list) {
      return list.length ? el("span", { class: "pf-lines" }, list.map((text) => el("span", { text }))) : "";
    }

    // SFDA writes "Name: AJA PHARMACEUTICAL INDUSTRIES | Country: Saudi Arabia" -> "AJA PHARMACEUTICAL INDUSTRIES (Saudi Arabia)"
    function maker(text) {
      const found = /^\s*Name:\s*(.*?)\s*\|\s*Country:\s*(.*?)\s*$/i.exec(text || "");
      return found ? `${found[1]}${found[2] ? ` (${found[2]})` : ""}` : String(text || "");
    }

    // SFDA's shelf life is a number of months ("48"), with no unit on the page.
    function shelfLife(text) {
      return /^\s*\d{1,3}\s*$/.test(text || "") ? `${String(text).trim()} months` : text;
    }

    // "Methylxanthine [EPC]" -> "Methylxanthine" (the row already says which kind of class it is)
    function tagless(list) { return (list || []).map((item) => String(item).replace(/\s*\[(?:EPC|MoA|PE|CS)\]$/, "")); }

    // folded: in the Saudi list, the details open on a click, so the list stays short.
    function proSaudi(product, folded) {
      if (!product.reg) return null;
      const atc = (product.atc || []).join(", ");
      const box = el("div", { class: folded ? "pro-box" : "pro-only pro-box" }, factRows([
        ["SFDA register no.", product.reg], ["ATC", atc], ["Scientific name", product.scientific],
        ["Strength", [product.strength, product.strengthUnit].filter(Boolean).join(" ")], ["Route", product.route],
        ["Package", [product.packageType, product.packageSize, product.size ? `(${product.size} ${product.sizeUnit || ""})`.replace(" )", ")") : ""].filter(Boolean).join(" ")],
        ["Legal status", product.legal], ["Storage", product.storage], ["Shelf life", shelfLife(product.shelfLife)],
        ["Manufacturer", lines((product.manufacturers || []).map(maker))],
        ["Marketing company", [product.company, product.companyCountry].filter(Boolean).join(", ")],
        ["Status", [product.authorization, product.marketing].filter(Boolean).join(" · ")],
      ]), product.sfdaUrl ? button({ class: "link-btn", onClick: () => openOutside(product.sfdaUrl) }, icon("external"), "This product on the SFDA website") : null);
      return folded ? el("details", { class: "pro-only pro-fold" }, el("summary", {}, "SFDA details"), box) : box;
    }

    function proUsCard() {
      const us = state.contents;
      const label = state.label;
      if (!us || us.setId !== state.labelId || !us.data || !label) return null;
      const data = us.data, d = data.details, s = data.label;
      const classes = d.classes || {};
      return el("section", { class: "card pro-only pro-card", "aria-label": "Details and sources for professionals" },
        el("h3", { class: "with-icon" }, icon("book"), "Details and sources (for professionals)"),
        factRows([
          ["US label", `${s.brand} · ${s.maker}`], ["Generic name", s.generic], ["Type", s.kind], ["Route", s.route],
          ["Label set ID", s.setId], ["Version", s.version ? `${s.version} (effective ${s.date})` : s.date], ["SPL ID", s.splId],
          ["Pharmacologic class (EPC)", tagless(classes.EPC)], ["Mechanism of action (MoA)", tagless(classes.MoA)],
          ["Physiologic effect (PE)", tagless(classes.PE)], ["Chemical structure (CS)", tagless(classes.CS)],
          ["Marketing category", d.categories], ["Labeler", d.labelers], ["RxCUI", d.rxcui], ["UNII", d.unii],
          ["NDC product codes", d.ndc.length ? d.ndc.slice(0, 12).join(", ") + (d.ndc.length > 12 ? t(` and ${d.ndc.length - 12} more`) : "") : ""],
          ["Strength as listed", data.sets.map((set) => set.raw).filter(Boolean).slice(0, 6).join(" | ")],
          ["Label's own words", data.fromLabel],
        ]),
        us.data.error ? el("p", { class: "small-print", text: `The FDA product list could not be read: ${us.data.error}` }) : null,
        el("div", { class: "note-actions" },
          s.dailymed ? button({ class: "btn small", onClick: () => openOutside(s.dailymed) }, icon("external"), "Label on DailyMed") : null,
          button({ class: "btn small", onClick: () => openOutside(data.source.url) }, icon("external"), "About the NDC Directory")),
        el("p", { class: "source", text: "Sources: FDA drug label and NDC Directory, through openFDA. openFDA data are not validated for clinical use." }));
    }

    // ---------- the Saudi list on the medicine page ----------

    function saudiRow(product, onAdd) {
      const entry = wantDetails(product, (done) => updateRow(product, onAdd, done));
      const full = withDetails(product);
      return el("div", { class: "saudi-row", dataset: { reg: product.reg } },
        formPic(full.contents && full.contents.picture),
        el("div", { class: "sr-text" },
          el("strong", { text: niceName(product.trade) }),
          amounts(full.contents, { picture: false, compact: true, waiting: entry && entry.status === "loading", source: "SFDA", listed: false }),
          el("span", { class: "sr-meta", text: [kit.I18N.form(full.form), t(legalWords(full.legal))].filter(Boolean).join(" · ") }),
          proSaudi(full, true)),
        product.price ? el("span", { class: "sr-price", text: `${product.price} ${t("SAR")}` }) : null,
        button({ class: "btn small", onClick: () => onAdd(full) }, kit.icon("plus"), "Add to My medicines"));
    }

    function updateRow(product, onAdd) {
      document.querySelectorAll(`.saudi-row[data-reg="${CSS.escape(product.reg)}"]`).forEach((old) => {
        const focused = old.contains(document.activeElement);
        const fresh = saudiRow(product, onAdd);
        old.replaceWith(fresh);
        if (focused) { const target = fresh.querySelector("button"); if (target) target.focus({ preventScroll: true }); }
      });
    }

    function saudiCard(med, onAdd) {
      const saudi = med.saudi || { products: [] };
      if (saudi.error) {
        return el("p", { class: "small-print with-icon" }, icon("info"), `The Saudi (SFDA) list could not be searched: ${saudi.error}`);
      }
      if (!saudi.products.length) return findSaudiCard(med, onAdd);
      const all = state.saudiAll || saudi.products.length <= SAUDI_ROWS + 1;
      const shown = all ? saudi.products : saudi.products.slice(0, SAUDI_ROWS);
      const heading = { scientific: "Brands with this ingredient", taught: "Products with the ingredients you taught", trade: "Products with this name" }[saudi.by] || "";
      const card = el("section", { class: "card saudi-card", id: "saudiCard", "aria-label": "Registered in Saudi Arabia" },
        el("div", { class: "block-head" },
          el("h3", { class: "with-icon" }, icon("shield"), "Registered in Saudi Arabia (SFDA)"),
          el("span", { class: "small-print", text: heading })),
        el("div", { class: "saudi-list" }, shown.map((product) => saudiRow(product, onAdd))),
        all ? null : button({ class: "btn small ghost", onClick: () => { state.saudiAll = true; kit.refreshSaudi(); } },
          `Show all ${saudi.products.length}`),
        saudi.more ? el("p", { class: "small-print" }, "SFDA has more. ",
          button({ class: "link-btn", onClick: () => openOutside(saudi.url || "https://www.sfda.gov.sa/en/drugs-list") }, "See them all on the SFDA website")) : null,
        saudi.by === "trade" || saudi.by === "taught" ? sameBlock(med, onAdd) : null,
        el("p", { class: "small-print" }, "From the SFDA Drugs List (sfda.gov.sa), searched just now. Prices are in Saudi riyals. ",
          kit.reportButton({ kind: "saudi", ref: med.query, title: `Saudi products for ${med.name || med.query}` })));
      return card;
    }

    // Other Saudi products with exactly the same active ingredients (other brands, other strengths).
    function sameBlock(med, onAdd) {
      const first = med.saudi.products[0];
      const key = `${med.query}|${first.scientific}`;
      const current = () => state.same && state.same.key === key;     // still the same medicine page
      if (!current()) {
        state.same = { key, status: "loading", products: [] };
        const exclude = med.saudi.products.map((product) => product.reg).join(",");
        api.get("/api/saudi/same", { scientific: first.scientific, exclude: exclude.slice(0, 1500), strength: first.strength })
          .then((data) => { if (current()) Object.assign(state.same, { status: "ok", products: data.products, more: data.more, url: data.url }); })
          .catch((error) => { if (current()) Object.assign(state.same, { status: "error", error: error.message }); })
          .finally(() => { if (current()) renderSame(med, onAdd); });
      }
      return el("div", { class: "same-block", id: "sameBlock" }, sameBody(med, onAdd));
    }

    function sameBody(med, onAdd) {
      const same = state.same;
      const title = el("h4", { class: "with-icon" }, icon("link"), "Same active ingredients, other names");
      if (same.status === "loading") return [title, loading("Looking for other brands ...")];
      if (same.status === "error") return [title, el("p", { class: "small-print", text: `Other brands could not be searched: ${same.error}` })];
      if (!same.products.length) return [title, el("p", { class: "small-print", text: "No other product on the SFDA list has exactly these active ingredients." })];
      return [title,
        el("p", { class: "small-print", text: "Other products on the Saudi list with exactly the same active ingredients. The strength or form may differ: ask your pharmacist before you swap." }),
        el("div", { class: "saudi-list" }, same.products.map((product) => saudiRow(product, onAdd))),
        same.more ? el("p", { class: "small-print" }, button({ class: "link-btn", onClick: () => openOutside(same.url) }, "See more on the SFDA website")) : null];
    }

    function renderSame(med, onAdd) {
      const box = document.getElementById("sameBlock");
      if (box && state.med === med) fill(box, sameBody(med, onAdd));
    }

    // Names on the Saudi list that contain what you typed inside another word (Motrin -> Lamotrine, Motrinex).
    // They are never shown as this medicine: only offered to open, with a warning.
    function lookAlikes(med) {
      const names = (med.saudi && med.saudi.similar) || [];
      if (!names.length) return null;
      return el("div", { class: "look-alikes" },
        el("p", { class: "small-print with-icon" }, icon("alert"),
          `Names on the Saudi list that look like “${med.name}”. They may be different medicines: open one only if it is the name on your box.`),
        el("div", { class: "chips" }, names.map((name) => button({ class: "chip", onClick: () => kit.go(name) }, niceName(name)))));
    }

    // No Saudi product has this name: find the Saudi products with the same ingredients (Tylenol -> Panadol, Adol ...).
    // The active ingredients of the US label on show ("acetaminophen, aspirin and caffeine"), else the name searched.
    function usIngredients(med) {
      const label = med.labels.find((item) => item.setId === state.labelId) || med.labels[0];
      return String((label && label.generic) || med.search || "").toLowerCase().replace(/\s*\(nsaids?\)/g, "").replace(/\s+/g, " ").trim();
    }

    function findSaudiCard(med, onAdd) {
      if (!med.search || !med.labels.length) return null;      // (nothing found at all: the "what to do" box has it)
      const find = state.findSaudi && state.findSaudi.query === med.query ? state.findSaudi : null;
      const generic = find ? find.generic : usIngredients(med);
      const words = generic + (kit.otherName(generic) ? ` (${kit.otherName(generic)})` : "");
      let body;
      if (!find) {
        body = [el("p", { text: `No product on the Saudi (SFDA) list has the name “${med.name}”.` }),
          el("p", { class: "small-print find-words", text: `Its active ingredients: ${words}.` }),
          el("div", { class: "note-actions" },
            button({ class: "btn small", onClick: () => findSaudi(med, onAdd) }, icon("search"), "Find Saudi products with the same ingredients"))];
      } else if (find.status === "loading") {
        body = [loading("Searching the SFDA list ...")];
      } else if (find.status === "error") {
        body = [errorNote(find.error, () => findSaudi(med, onAdd))];
      } else if (!find.products.length) {
        body = [el("p", { text: `No product on the SFDA list has exactly ${words}.` }),
          button({ class: "link-btn", onClick: () => openOutside(med.links.sfda) }, "Search the SFDA website yourself")];
      } else {
        body = [el("p", { class: "small-print", text: `Saudi products with exactly ${words}. The strength or form may differ.` }),
          el("div", { class: "saudi-list" }, find.products.map((product) => saudiRow(product, onAdd))),
          find.more ? button({ class: "link-btn", onClick: () => openOutside(find.url) }, "See more on the SFDA website") : null];
      }
      return el("section", { class: "card saudi-card", id: "saudiCard", "aria-label": "In Saudi Arabia" },
        el("h3", { class: "with-icon" }, icon("shield"), "In Saudi Arabia (SFDA)"), body, lookAlikes(med));
    }

    async function findSaudi(med, onAdd) {
      const find = { query: med.query, generic: usIngredients(med), status: "loading", products: [] };
      state.findSaudi = find;
      kit.refreshSaudi();
      try {
        const data = await api.get("/api/saudi/same", { us: find.generic });
        Object.assign(find, { status: "ok", products: data.products, more: data.more, url: data.url });
      } catch (error) {
        Object.assign(find, { status: "error", error: error.message });
      }
      if (state.findSaudi === find && state.med === med) kit.refreshSaudi();     // still on this medicine's page
    }

    // ---------- not found: what to do ----------

    function notFound(med) {
      const saudi = med.saudi || { products: [] };
      const sites = [
        button({ class: "btn small", onClick: () => openOutside(med.links.sfda) }, icon("external"), "SFDA Drugs List"),
        button({ class: "btn small", onClick: () => openOutside(med.links.dailymed) }, icon("external"), "DailyMed (US labels)"),
      ];
      if (med.guide) {
        return el("div", { class: "empty" },
          el("h3", { text: "No US FDA label was found for this name" }),
          el("p", { text: "The step-by-step guide above still works. Check the leaflet in your box for the rest." }),
          el("div", { class: "note-actions" }, sites));
      }
      if (saudi.products.length) {
        const first = saudi.products[0];
        return el("div", { class: "empty" },
          el("h3", { text: `No US label for “${med.name}”` }),
          el("p", { text: "It is registered in Saudi Arabia (see below), but no US label has this name or its active ingredients. " +
            "Medicines sold only outside the US have no US label." }),
          first.ingredients && first.ingredients.length
            ? el("p", { class: "small-print", text: `Active ingredients: ${first.ingredients.join(" + ")}. Read the leaflet in your box, or ask your pharmacist.` }) : null,
          el("div", { class: "note-actions" }, sites));
      }
      const typed = med.name || med.typed;
      const ingredient = el("input", { type: "text", class: "text-input", dir: "auto", maxlength: "60", placeholder: "Like paracetamol",
        "aria-label": "Active ingredient" });
      const searchIngredient = (event) => {
        if (event) event.preventDefault();
        if (ingredient.value.trim()) kit.go(ingredient.value.trim());
        else ingredient.focus();
      };
      const guesses = [];
      [...(med.didYouMean || []), ...(saudi.similar || [])].forEach((name) => {
        if (!guesses.some((known) => known.toLowerCase() === name.toLowerCase())) guesses.push(name);
      });
      return el("div", { class: "not-found" },
        el("h3", { "aria-level": "2", text: `Nothing found for “${med.name}”` }),
        guesses.length
          ? el("div", { class: "nf-guess" }, el("span", { text: "Did you mean:" }),
            el("div", { class: "chips" }, guesses.slice(0, 6).map((name) => button({ class: "chip", onClick: () => kit.go(name) },
              niceName(/[A-Z]/.test(name) ? name : kit.titleCase(name)))))) : null,
        el("p", { class: "nf-lead", text: "What to do:" }),
        el("ol", { class: "nf-steps" },
          el("li", {}, el("strong", { text: "Check the spelling. " }), "Type the English name printed on the box, like Panadol Extra. Arabic names like بنادول work for many brands."),
          el("li", {}, el("strong", { text: "Search by the active ingredient. " }), "It is printed on the box, usually under the brand name.",
            el("form", { class: "nf-search", onSubmit: searchIngredient }, ingredient, button({ class: "btn small", type: "submit" }, icon("search"), "Search"))),
          el("li", {}, el("strong", { text: "Look it up on the official sites. " }), "The SFDA list has every medicine registered in Saudi Arabia.",
            el("div", { class: "note-actions" }, sites)),
          el("li", {}, el("strong", { text: "Add it to My medicines anyway. " }), "Reminders work for any medicine. Add its active ingredient so the interaction check knows it.",
            el("div", { class: "note-actions" }, button({ class: "btn small", onClick: () => kit.addToMine(null) }, icon("plus"), "Add to My medicines"))),
          el("li", {}, el("strong", { text: "Ask your pharmacist. " }), "Show them the box or the leaflet.")),
        teachForm(typed, () => kit.openMedicine(med.query)),
        el("p", { class: "small-print", text: "The app wrote this name down, so the pharmacist can see it under Settings → Sources → Names nobody found." }));
    }

    // "Teach the app this name": a brand and its active ingredients (saved in data/names.json on the Mac).
    function teachForm(name, onSaved) {
      const nameInput = el("input", { type: "text", class: "text-input", dir: "auto", maxlength: "60", value: name || "",
        placeholder: "Like Panadol Cold & Flu" });
      const ingredientsInput = el("input", { type: "text", class: "text-input", maxlength: "200",
        placeholder: "Like paracetamol, pseudoephedrine" });
      const status = el("p", { class: "small-print", role: "status" });
      const form = el("form", { class: "teach-form card" },
        el("h4", { class: "with-icon", "aria-level": "3" }, icon("edit"), "Teach the app this name"),
        el("p", { class: "small-print", text: "For the pharmacist: give the active ingredients in English, as on the box. Next time, " +
          "searching this name finds the US label, the Saudi products and the interactions of those ingredients." }),
        el("label", { class: "field" }, el("span", { class: "field-label", text: "Medicine name" }), nameInput),
        el("label", { class: "field" }, el("span", { class: "field-label", text: "Active ingredients" }), ingredientsInput,
          el("span", { class: "field-hint", text: "Separate them with commas." })),
        el("div", { class: "note-actions" }, button({ class: "btn primary small", type: "submit" }, icon("check"), "Save the name")),
        status);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        status.textContent = t("Saving ...");
        try {
          const data = await api.post("/api/names/save", { name: nameInput.value, ingredients: ingredientsInput.value });
          status.textContent = "";
          toast(`Saved: ${data.saved.name} = ${data.saved.ingredients}`, "good");
          if (onSaved) onSaved(data);
        } catch (error) {
          status.textContent = error.message;
        }
      });
      return form;
    }

    // ---------- #/sources: where the facts come from ----------

    async function open() {
      kit.showView("sourcesView");
      document.title = `${t("Sources")} · Tabella`;
      const main = $("#sourcesMain");
      if (!main.firstChild) fill(main, loading("Loading ..."));
      let data;
      try {
        data = await api.get("/api/sources");
      } catch (error) {
        fill(main, errorNote(error.message, open));
        return;
      }
      fill(main,
        el("div", { class: "med-head" },
          el("a", { class: "back-btn", href: "#/" }, icon("arrow-left"), "Home"),
          el("h1", { text: "Sources: where the facts come from" }),
          el("p", { class: "med-sub", text: "What the app looks up, what it knows by itself, and the names you taught it." })),
        el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("globe"), "Looked up live, each time"),
          el("ul", { class: "source-list" }, data.live.map((item) => el("li", {},
            el("div", {}, el("strong", { text: item.what }), el("span", { class: "small-print", text: ` · ${item.who}` }),
              el("p", { text: item.gives })),
            button({ class: "btn small ghost", onClick: () => openOutside(item.url) }, icon("external"), "Open"))))),
        el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("box"), "Built into the app"),
          el("table", { class: "data-table" },
            el("thead", {}, el("tr", {}, el("th", { text: "What" }), el("th", { text: "How many" }), el("th", { text: "For example" }))),
            el("tbody", {}, data.builtIn.map((row) => el("tr", {},
              el("td", {}, el("strong", { text: row.what }), el("span", { class: "pro-only small-print", text: ` ${row.file}` })),
              el("td", { class: "num", text: String(row.count) }),
              el("td", { dir: "auto", text: row.detail }))))),
          el("p", { class: "small-print", text: kit.STORE
            ? "“When to take it” has no table of its own: it is read from each US label's own words. " +
              "The guides and supplement cards are drafts until Tabella's pharmacist checks them."
            : "“When to take it” has no table of its own: it is read from each US label's own words. " +
              "The guides and interaction rules are drafts until a pharmacist checks them." })),
        data.review ? el("section", { class: "card" },
          el("div", { class: "block-head" },
            el("h2", { class: "with-icon" }, icon("shield"), `Checked by a pharmacist: ${data.review.checked} of ${data.review.total} items`),
            el("a", { class: "btn small", href: "#/review" }, "Pharmacist review")),
          kit.STORE ? el("p", { class: "small-print", text: "Every built-in item (names, spellings, guides, videos, fixed texts) shows “DRAFT” until Tabella's pharmacist has checked it." })
            : el("p", { class: "small-print", text: `Every built-in item (names, spellings, rules, guides, videos, fixed texts) is numbered like the printed review sheet. ` +
            `${data.review.fix} need a fix, ${data.review.ask} are marked “not sure”. ` +
            `Problem reports: ${data.reports.open} open of ${data.reports.total}.` })) : null,
        el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("search"), "When a medicine is not found"),
          el("ol", { class: "nf-steps" },
            el("li", { text: "The app tries the brand name on the US labels and the Saudi list, then the active ingredient." }),
            el("li", { text: "A Saudi brand with no US label shows the US label of its active ingredient." }),
            el("li", { text: "Close spellings are offered (“Did you mean”), with the official SFDA and DailyMed sites." }),
            el("li", { text: "A name nobody found is written down below. Teach the app its active ingredients, and the next search finds it." }))),
        namesCard("Names nobody found", data.yours.missing, "missing",
          "Searched in this app and found nowhere: the newest 50 are kept."),
        namesCard("Names you taught the app", data.yours.taught, "taught",
          "Each one is searched by its active ingredients."),
        teachForm("", () => open()),
        el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("users"), "Your own records"),
          el("ul", { class: "know-list" },
            kit.STORE ? null : el("li", {}, icon("check"), el("span", { text: `${kit.plural(data.yours.medscape, "interaction")} checked by the pharmacist in a trusted source (Medscape, Drugs.com …)` })),
            el("li", {}, icon("check"), el("span", {
              text: `${kit.plural(data.yours.medicines, "medicine")} for ${kit.plural(data.yours.people, "person", "people")} in the family` })),
            kit.WEB ? null : el("li", {}, icon(data.ai && data.ai.installed ? "check" : "info"), el("span", {
              text: data.ai && data.ai.installed ? "The AI helper (Claude) is installed. Sign-in is on the Ask screen."
                : "The AI helper (Claude) is not installed yet: the Ask screen shows how." })))),
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: "For learning only. Every fact shown says where it came from. Check it against the leaflet in your box." })));
    }

    function namesCard(title, list, which, hint) {
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon(which === "taught" ? "bookmark" : "alert"), `${t(title)} (${list.length})`),
        el("p", { class: "small-print", text: hint }),
        list.length ? el("ul", { class: "names-list" }, list.map((item) => el("li", {},
          el("div", {},
            el("strong", { dir: "auto", text: item.name }),
            el("span", { class: "small-print", text: which === "taught" ? ` = ${item.ingredients} · added ${item.added}`
              : ` · searched ${kit.plural(item.count, "time")}, last on ${item.last}` })),
          el("div", { class: "nl-actions" },
            which === "missing" ? button({ class: "btn small", onClick: (event) => teachHere(event, item.name) }, icon("edit"), "Teach") : null,
            which === "taught" ? button({ class: "btn small ghost", onClick: () => kit.go(item.name) }, icon("search"), "Search") : null,
            button({ class: "btn small ghost", "aria-label": `Remove ${item.name}`, onClick: () => removeName(item.name, which) }, icon("trash"))))))
          : el("p", { class: "small-print", text: "None yet." }));
    }

    function teachHere(event, name) {
      const row = event.currentTarget.closest("li");
      if (row.querySelector(".teach-form")) return;
      const form = teachForm(name, () => open());
      row.append(form);
      form.querySelectorAll("input")[1].focus();
    }

    async function removeName(name, which) {
      if (!window.confirm(tf("Remove “{1}” from this list?", name))) return;
      try {
        await api.post("/api/names/remove", { name, list: which });
        open();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    return { views: ["sources"], open, whatsInCard, strengthsCard, usLine, proUsCard, saudiCard, notFound, amounts, formPic, teachForm, glossary };
  };
})();
