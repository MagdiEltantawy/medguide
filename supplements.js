/* Tabella: vitamins and supplements (version 6.2).
 *
 *   A card           on a supplement's page (search "Melatonin", "vit b12", "مغنيسيوم"): what it is, what it may
 *                    help with and how good the evidence is, the dose, who should ask first, side effects, the
 *                    medicines it affects, tips and the sources
 *   #/supplements    every card, by section, with the notes that hold for all supplements
 *   Home             the "Vitamins and supplements" block
 *
 * The cards come from supplements.py. They are DRAFTS until a pharmacist checks them (Pharmacist review,
 * section 10). app.js gives this file its helpers ("kit"). Text is always placed with textContent, never as HTML.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.supplements = function (kit) {
    const { $, el, button, fill, icon, note, errorNote, loading, api, openOutside, reviewBadge, t, tf, ARABIC } = kit;
    // The names on the home screen: the ones people ask about most.
    const HOME = ["Melatonin", "Magnesium glycinate", "Vitamin D", "Vitamin B12", "Omega-3", "CoQ10", "Berberine",
      "Alpha lipoic acid", "Weight management", "Creatine", "Electrolytes", "Collagen", "Ashwagandha", "Fibre", "NMN"];
    let list = null;            // /api/supplements, kept while the app is open

    // In Arabic, a card's name is the reviewed one in the word list (ar.js); else its first Arabic spelling.
    function arabicName(name, spelling) {
      const words = window.TabellaI18n;
      return words && words.has(name) ? t(name) : spelling || name;
    }

    function evidence(level, words) {
      return el("span", { class: `badge ev ev-${level}`, text: words });
    }

    function block(title, iconName, items, extra) {
      if (!items || !items.length) return null;
      return el("div", { class: "supp-part" },
        el("h3", { class: "with-icon" }, icon(iconName), title),
        el("ul", { class: "supp-list" }, items.map((text) => el("li", { dir: "auto", text }))),
        extra || null);
    }

    function sources(s, where) {
      return el("div", { class: "supp-sources" },
        el("h3", { class: "with-icon" }, icon("book"), "Sources"),
        el("ul", { class: "supp-source-list" }, s.sources.map((source) => el("li", {},
          button({ class: "link-btn", onClick: () => openOutside(source.url) }, icon("external"), source.title)))),
        el("p", { class: "small-print", text: s.fromSearch
          ? `Written on ${kit.niceDate(s.checkedOn)} from what a web search showed of the pages above.`
          : `Written on ${kit.niceDate(s.checkedOn)} from the pages above.` }),
        s.checkedBy.map((line) => el("p", { class: s.reviewed ? "small-print" : "small-print draft-line", text: line })),
        kit.reportButton(where));
    }

    // ---------- on a supplement's page ----------

    function card(data) {
      const s = data.supplement;
      const where = { kind: "supplement", ref: s.key, title: s.name };
      return el("section", { class: "card supp-card", "aria-labelledby": "suppWhat" },
        el("div", { class: "supp-head" },
          el("span", { class: "supp-icon", "aria-hidden": "true" }, icon("leaf")),
          el("div", { class: "supp-head-text" },
            el("h2", { id: "suppWhat", translate: "no", text: tf("About {1}", ARABIC ? arabicName(s.name, s.arabic[0]) : s.name) }),
            ARABIC ? el("p", { class: "supp-arabic", dir: "ltr", lang: "en", translate: "no", text: s.name })     // in Arabic: the English name under it
              : s.arabic.length ? el("p", { class: "supp-arabic", dir: "rtl", lang: "ar", text: s.arabic.join(" · ") }) : null),
          reviewBadge(s.reviewed)),
        el("p", { class: "supp-what", text: s.what }),
        el("div", { class: "supp-part" },
          el("h3", { class: "with-icon" }, icon("check"), "What people take it for"),
          el("ul", { class: "supp-uses" }, s.uses.map((use) => el("li", {},
            evidence(use.level, use.words), el("span", { text: use.text })))),
          el("p", { class: "small-print", text: s.fromNih ? "How well studies support each use, from the US National Institutes of Health."
            : "How well studies support each use, from the pages under Sources." })),
        el("div", { class: "supp-dose" },
          el("div", {}, el("h3", { class: "with-icon" }, icon("pill"), "How much"), el("p", { text: s.dose })),
          el("div", {}, el("h3", { class: "with-icon" }, icon("clock"), "How to take it"), el("p", { text: s.how }))),
        block("Ask your doctor or pharmacist first", "alert", s.askFirst),
        block("Side effects", "info", s.sideEffects),
        block("Medicines it can affect", "ban", s.medicines,
          s.ingredients.length ? el("p", { class: "small-print", text: "Add it to My medicines too, so the interaction check includes it." }) : null),
        block("Good to know", "steps", s.tips),
        s.related.length ? el("div", { class: "supp-part" },
          el("h3", { text: "Read each one" }),
          el("div", { class: "chips" }, s.related.map((item) => button({ class: "chip", onClick: () => kit.go(item.name) }, icon("leaf"), item.name)))) : null,
        s.otherNames.length ? el("p", { class: "small-print supp-names", dir: "auto", text: `Also sold as: ${s.otherNames.join(", ")}.` }) : null,
        sources(s, where));
    }

    // The notes that hold for every supplement.
    function general(lines) {
      return el("section", { class: "card supp-general", "aria-labelledby": "suppGeneral" },
        el("h3", { id: "suppGeneral", class: "with-icon", "aria-level": "2" }, icon("shield"), "Before you take any supplement"),
        el("ul", { class: "know-list" }, lines.map((line) => el("li", {}, icon("check"), el("span", { text: line })))));
    }

    // Instead of the US label box: none, or the US labels of real medicines with the same ingredient.
    function labelLine(data, showLabels) {
      const s = data.supplement;
      if (data.labelError) {
        return el("p", { class: "small-print with-icon" }, icon("info"), `US medicine labels with ${s.name} could not be loaded: ${data.labelError}`);
      }
      if (data.labels.length && s.fdaNote) {
        return note("info", "", s.fdaNote, [button({ class: "btn small", onClick: showLabels }, icon("book"), "Show these US labels")]);
      }
      return el("p", { class: "small-print with-icon" }, icon("info"), s.noLabel);
    }

    function sourceNote(data) {
      return el("p", { class: "source-note" }, icon("info"), el("span", {
        text: data.supplement.fromNih
          ? "This card is written in plain words from US National Institutes of Health fact sheets (Office of Dietary Supplements " +
            "and NCCIH) and MedlinePlus. Products differ: read your product's label and ask your pharmacist."
          : "This card is written in plain words from the pages under Sources. Products differ: read your product's label and " +
            "ask your pharmacist." }),
      el("a", { class: "link-btn", href: "#/sources" }, "Sources"));
    }

    // ---------- #/supplements ----------

    async function open(parts) {
      kit.showView("supplementsView");
      document.title = `${t("Vitamins and supplements")} · Tabella`;
      const main = $("#supplementsMain");
      if (!list) {
        fill(main, loading("Loading ..."));
        try {
          list = await api.get("/api/supplements");
        } catch (error) {
          fill(main, errorNote(error.message, () => open(parts)));
          return;
        }
      }
      if (location.hash.replace(/^#\/?/, "").split("/")[0] !== "supplements") return;     // moved on while loading
      draw(main);
      const section = parts && parts[1] ? document.getElementById(`supp-${parts[1]}`) : null;
      if (section) section.scrollIntoView({ block: "start" });
    }

    function tile(item) {
      return el("a", { class: "supp-tile", href: `#/m/${encodeURIComponent(item.name)}`, dataset: { find: findWords(item) } },
        el("span", { class: "st-head" },
          el("span", { class: "st-name", translate: "no", text: ARABIC ? arabicName(item.name, item.arabic) : item.name }),
          item.reviewed ? null : el("span", { class: "badge warn", text: "Draft" })),
        ARABIC ? el("span", { class: "st-arabic", dir: "ltr", lang: "en", translate: "no", text: item.name })
          : item.arabic ? el("span", { class: "st-arabic", dir: "rtl", lang: "ar", text: item.arabic }) : null,
        el("span", { class: "st-what", text: item.what }));
    }

    function findWords(item) {
      return [item.name, item.arabic, ARABIC ? arabicName(item.name, "") : "", item.key.replace(/-/g, " ")].join(" ").toLowerCase();
    }

    function draw(main) {
      const sections = list.sections.map((section) => el("section", { class: "supp-section", id: `supp-${section.key}`, "aria-labelledby": `supp-${section.key}-title` },
        el("h2", { id: `supp-${section.key}-title`, text: section.title }),
        el("div", { class: "supp-grid" }, section.cards.map(tile))));
      const empty = el("p", { class: "empty-find", hidden: true, text: "No supplement has that name. Try another spelling, or search it with the box at the top." });
      const find = el("input", { type: "search", class: "text-input", dir: "auto", placeholder: "Find a supplement, like magnesium or فيتامين د",
        "aria-label": "Find a supplement" });
      find.addEventListener("input", () => {
        const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let shown = 0;
        sections.forEach((section) => {
          let here = 0;
          section.querySelectorAll(".supp-tile").forEach((node) => {
            const ok = words.every((word) => node.dataset.find.includes(word));
            node.hidden = !ok;
            if (ok) here += 1;
          });
          section.hidden = !here;
          shown += here;
        });
        empty.hidden = shown > 0;
      });
      const drafts = list.count - list.reviewed;
      fill(main,
        el("div", { class: "med-head" },
          el("a", { class: "back-btn", href: "#/" }, icon("arrow-left"), "Home"),
          el("h1", { text: "Vitamins and supplements" }),
          el("p", { class: "med-sub", text: `${list.count} supplements in plain words: what each one is for, how good the evidence is, ` +
            "how much to take, and the medicines it affects." })),
        drafts ? note("warn", drafts === list.count ? "These cards are drafts" : `${drafts} of ${list.count} cards are drafts`,
          "A pharmacist has not checked them yet. Ask your pharmacist before you start a supplement.") : null,
        general(list.general),
        el("div", { class: "supp-legend" }, el("span", { class: "small-print", text: "On each card, how well studies support each use:" }),
          Object.entries(list.evidence).map(([level, words]) => evidence(level, words))),
        el("div", { class: "find-row supp-find" }, find),
        sections,
        empty,
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: `Written on ${kit.niceDate(list.checkedOn)} and ${kit.niceDate(list.moreOn)} from US National Institutes of Health ` +
            "fact sheets (Office of Dietary Supplements and NCCIH) and MedlinePlus. Each card lists its own pages. For learning " +
            "only: it does not replace your doctor or pharmacist." }),
        el("a", { class: "link-btn", href: "#/sources" }, "Sources"),
        kit.reportButton({ kind: "supplement", ref: "list", title: "Vitamins and supplements" })));
    }

    // ---------- home ----------

    function fillHome() {
      const box = $("#supplementChips");
      if (!box) return;
      fill(box, HOME.map((name) => button({ class: "chip", onClick: () => kit.go(name) }, icon("leaf"), name)));
    }

    return { views: ["supplements"], open, card, general, labelLine, sourceNote, fillHome };
  };
})();
