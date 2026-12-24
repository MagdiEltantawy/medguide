/* Tabella: safety, privacy and help (version 5.4).
 *
 *   #/review           the pharmacist's review of the built-in medicine data (how far it is)
 *   #/review/<number>  one section, with every item to sign: correct, needs a fix, or not sure
 *   #/reports          problem reports, and what was done about each one (the log of fixes)
 *   #/privacy          what is kept, what leaves this Mac, a copy of your data, deleting it
 *   #/help             who to contact, how to update, and a check of what is installed
 *
 * Also here: the box that asks for the pharmacist's PIN (app.js calls it when the Mac answers
 * "pharmacist mode needed", then tries again), and the "Report a problem" box.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.safety = function (kit) {
    const { $, el, button, fill, icon, note, loading, errorNote, api, toast, state, t, tf, ARABIC } = kit;
    const STATUS_TONE = { checked: "ok", partly: "info", fix: "danger", ask: "warn", changed: "warn", draft: "" };
    const VERDICTS = [["ok", "check", "Correct"], ["fix", "x", "Needs a fix"], ["ask", "help", "Not sure"]];
    const VERDICT_WORDS = { ok: "Correct", fix: "Needs a fix", ask: "Not sure" };
    const FILTERS = [["all", "All"], ["todo", "To check"], ["fix", "Needs a fix"], ["ask", "Not sure"], ["checked", "Checked"]];
    const review = { num: "", data: null, filter: "all" };
    const reportsView = { data: null, filter: "open" };
    // The App Store edition (storebuild.py): no pharmacist mode, sign-offs or AI helper. Problem reports only when it was
    // made with a support address: then they are the person's own notes, to email to Tabella's makers.
    const STORE = !!kit.STORE;
    const storeReports = () => !STORE || !!(state.start && state.start.store && state.start.store.reports);

    // ---------- small pieces ----------

    // A box over the page (closes with Escape, the X, or a click outside it).
    function dialog(title, body, onClose) {
      const last = document.activeElement;
      const onKey = (event) => { if (event.key === "Escape") close(); };
      const box = el("div", { class: "modal" },
        el("div", { class: "modal-box", role: "dialog", "aria-modal": "true", "aria-label": title },
          el("div", { class: "modal-head" }, el("h2", { text: title }),
            button({ class: "icon-btn", "aria-label": "Close", onClick: () => close() }, icon("x"))),
          el("div", { class: "modal-body" }, body)));
      let closed = false;
      function close() {
        if (closed) return;
        closed = true;
        box.remove();
        document.removeEventListener("keydown", onKey);
        if (last && last.focus) last.focus();
        if (onClose) onClose();
      }
      box.addEventListener("mousedown", (event) => { if (event.target === box) close(); });
      document.addEventListener("keydown", onKey);
      document.body.append(box);
      return close;
    }

    function field(label, control, hint) {
      return el("label", { class: "field" }, el("span", { class: "field-label", text: label }), control,
        hint ? el("span", { class: "field-hint", text: hint }) : null);
    }
    function input(props) {
      return el("input", Object.assign({ class: "text-input", type: "text", autocomplete: "off", spellcheck: "false" }, props));
    }
    function pinInput(label) {
      return el("input", { class: "text-input pin-input", type: "password", inputmode: "numeric", autocomplete: "off",
        maxlength: "8", pattern: "[0-9]*", "aria-label": label || "PIN" });
    }
    function head(title, sub, back, backText) {
      return el("div", { class: "med-head" },
        el("a", { class: "back-btn", href: back || "#/" }, icon("arrow-left"), backText || "Home"),
        el("h1", { text: title }),
        sub ? el("p", { class: "med-sub", text: sub }) : null);
    }
    function tile(number, text, tone) {
      return el("div", { class: `tile${tone ? " " + tone : ""}` }, el("span", { class: "tile-n", text: String(number) }),
        el("span", { class: "tile-t", text }));
    }
    function progress(done, total) {
      const bar = el("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total),
        "aria-valuenow": String(done), "aria-label": `${done} of ${total} checked` }, el("div"));
      bar.firstChild.style.width = `${total ? Math.round((100 * done) / total) : 0}%`;
      return bar;
    }
    function nicePath(path) {
      return String(path || "").replace(/^\/Users\/[^/]+/, "~");
    }
    // The Mac app itself (not the iPhone over Wi-Fi, not the web edition): pharmacist mode, printing, folders.
    const onMac = () => !kit.REMOTE && !kit.WEB;
    // The person's own device: the Mac app, or the web edition on their phone. Copies, exports and deleting work here.
    const ownDevice = () => !kit.REMOTE;
    // What to call this device on screen.
    const here = kit.WEB ? (kit.TOUCH ? "this phone" : "this device") : "this Mac";
    const me = () => state.pharmacist && state.pharmacist.me;

    // ---------- pharmacist mode ----------

    function updatePill() {
      const pill = $("#pharmacistPill");
      if (!pill) return;
      const person = me();
      pill.hidden = !person;
      if (person) {
        pill.title = tf("Pharmacist mode is unlocked for {1}. Click to lock it.", person.name);
        const words = person.name.split(" ");                    // "Ph. Sara Ali" -> "Sara", not "Ph."
        const first = words.length > 1 && /\.$/.test(words[0]) ? words[1] : words[0];
        pill.querySelector(".pp-text").textContent = `${first} · ${t("Lock")}`;
      }
    }

    function setPharmacist(info) {
      if (!info) return;
      if (info.session) state.pharmacistSession = info.session;
      if (!info.me) state.pharmacistSession = "";
      state.pharmacist = info;
      updatePill();
    }

    async function lock() {
      try {
        setPharmacist(await api.post("/api/pharmacist/lock"));
      } catch (error) {
        state.pharmacistSession = "";
        if (state.pharmacist) state.pharmacist.me = null;
        updatePill();
      }
      toast("Pharmacist mode is locked.", "good");
      rerender();
    }

    // Ask for the PIN (or set up pharmacist mode). Resolves true when it is unlocked.
    function unlock(step, reason) {
      return new Promise((resolve) => {
        api.get("/api/pharmacist").then((info) => {
          setPharmacist(info);
          if (step === "setup" || !info.set) setupDialog(reason, resolve);
          else unlockDialog(info, reason, resolve);
        }, (error) => { toast(error.message, "bad"); resolve(false); });
      });
    }

    function unlockDialog(info, reason, resolve) {
      let done = false, close = null;
      const finish = (value) => { if (!done) { done = true; resolve(value); } };
      const people = info.people || [];
      let chosen = people.length ? people[0].id : "";
      const pin = pinInput();
      const problem = el("div");
      const who = people.length > 1 ? el("div", { class: "level-choices", role: "radiogroup", "aria-label": "Who are you?" },
        people.map((person, index) => {
          const radio = el("input", { type: "radio", name: "pharmacist", value: person.id, checked: index === 0,
            onChange: () => { chosen = person.id; pin.focus(); } });
          return el("label", { class: "level-choice" }, radio, el("span", {}, el("strong", { text: person.name }),
            person.licence ? el("span", { class: "small-print", text: ` · licence ${person.licence}` }) : null));
        })) : null;
      const submit = el("button", { class: "btn primary", type: "submit" }, icon("unlock"), "Unlock");
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        if (!pin.value) { pin.focus(); return; }
        submit.disabled = true;
        try {
          const result = await api.post("/api/pharmacist/unlock", { id: chosen, pin: pin.value });
          setPharmacist(result);
          toast(`Pharmacist mode is unlocked for ${result.me.name}. It locks after ${result.minutes} minutes without use.`, "good");
          finish(true);
          close();
          rerender();
        } catch (error) {
          fill(problem, note("danger", "", error.message));
          pin.value = "";
          pin.focus();
        } finally {
          submit.disabled = false;
        }
      } },
        reason ? el("p", { text: reason }) : null,
        who ? field("Who are you?", who) : el("p", { class: "small-print" }, "Pharmacist: ", el("strong", { text: people[0] ? people[0].name : "" })),
        field("PIN", pin, "4 to 8 digits"),
        problem,
        el("div", { class: "form-actions" }, submit, button({ class: "btn ghost", onClick: () => close() }, "Cancel")),
        el("p", { class: "small-print", text: "Forgot your PIN? Another pharmacist can remove you and add you again. If you are the only one, see Help → Common problems." }));
      close = dialog("Pharmacist mode", form, () => finish(false));
      pin.focus();
    }

    // Set up pharmacist mode (the first pharmacist), or add another pharmacist.
    function setupDialog(reason, resolve, adding) {
      let done = false, close = null;
      const finish = (value) => { if (!done) { done = true; if (resolve) resolve(value); } };
      const name = input({ maxlength: "60", autocomplete: "name" });
      const licence = input({ maxlength: "40" });
      const pin = pinInput("PIN"), again = pinInput("PIN again");
      const problem = el("div");
      const submit = el("button", { class: "btn primary", type: "submit" }, icon(adding ? "plus" : "shield"), adding ? "Add" : "Set up");
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        submit.disabled = true;
        try {
          const result = await api.post("/api/pharmacist/add", { name: name.value, licence: licence.value, pin: pin.value,
            pinAgain: again.value });
          setPharmacist(result);
          toast(adding ? `${name.value.trim()} can now unlock pharmacist mode with their own PIN.`
            : "Pharmacist mode is set up and unlocked.", "good");
          finish(true);
          close();
          rerender();
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        } finally {
          submit.disabled = false;
        }
      } },
        reason ? el("p", { text: reason }) : null,
        el("p", { class: "small-print", text: adding
          ? "The new pharmacist types their own name and PIN here. Each pharmacist signs in their own name, so a second pharmacist can check the first one's work."
          : "Pharmacist mode lets a pharmacist sign off the app's medicine data, close problem reports, save what trusted interaction checkers say, and set the AI helper's limits. Each pharmacist has their own PIN. Family members can still use everything else." }),
        field("Pharmacist's name", name, "Shown next to each sign-off, like “Ph. Sara Ali”."),
        field("Licence number (optional)", licence, "For example your SCFHS number."),
        el("div", { class: "field-row" }, field("PIN", pin, "4 to 8 digits, not 1234"), field("PIN again", again)),
        problem,
        el("div", { class: "form-actions" }, submit, button({ class: "btn ghost", onClick: () => close() }, "Cancel")));
      close = dialog(adding ? "Add a pharmacist" : "Set up pharmacist mode", form, () => finish(false));
      name.focus();
    }

    function changeDialog() {
      const person = me();
      if (!person) return;
      let close = null;
      const name = input({ maxlength: "60", value: person.name });
      const licence = input({ maxlength: "40", value: person.licence || "" });
      const pin = pinInput("New PIN"), again = pinInput("New PIN again");
      const problem = el("div");
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        try {
          setPharmacist(await api.post("/api/pharmacist/change", { name: name.value, licence: licence.value, pin: pin.value,
            pinAgain: again.value }));
          toast("Your details are saved.", "good");
          close();
          rerender();
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      } },
        field("Your name", name), field("Licence number (optional)", licence),
        el("div", { class: "field-row" }, field("New PIN", pin, "Leave empty to keep your PIN"), field("New PIN again", again)),
        el("p", { class: "small-print", text: "Sign-offs you already made keep the name they were signed with." }),
        problem,
        el("div", { class: "form-actions" }, el("button", { class: "btn primary", type: "submit" }, icon("check"), "Save"),
          button({ class: "btn ghost", onClick: () => close() }, "Cancel")));
      close = dialog("Your details", form);
      name.focus();
    }

    async function removePharmacist(person) {
      if (!window.confirm(tf("Remove {1} from pharmacist mode? Their sign-offs stay.", person.name))) return;
      try {
        setPharmacist(await api.post("/api/pharmacist/remove", { id: person.id }));
        toast(`${person.name} is removed.`, "good");
        rerender();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // The pharmacist-mode card on the Review screen.
    function pharmacistCard() {
      const info = state.pharmacist || { set: false, people: [] };
      const person = info.me;
      if (!info.set) {
        return el("section", { class: "card pharm-card" },
          el("div", { class: "block-head" }, el("h2", { class: "with-icon" }, icon("shield"), "Pharmacist mode"),
            el("span", { class: "badge", text: "Not set up" })),
          el("p", { text: "Set up pharmacist mode to sign items here. Each pharmacist gets their own PIN, so every sign-off shows who checked it and when." }),
          onMac() ? button({ class: "btn primary", onClick: () => setupDialog("", null) }, icon("shield"), "Set up pharmacist mode")
            : el("p", { class: "small-print", text: "Set it up on the Mac first." }));
      }
      return el("section", { class: "card pharm-card" },
        el("div", { class: "block-head" }, el("h2", { class: "with-icon" }, icon(person ? "unlock" : "lock"), "Pharmacist mode"),
          person ? el("span", { class: "badge ok" }, icon("check"), `Unlocked: ${person.name}`) : el("span", { class: "badge", text: "Locked" })),
        el("ul", { class: "pharm-list" }, info.people.map((item) => el("li", {},
          el("span", {}, el("strong", { text: item.name }), item.licence ? el("span", { class: "small-print", text: ` · licence ${item.licence}` }) : null),
          person && onMac() ? button({ class: "btn small ghost", "aria-label": `Remove ${item.name}`, onClick: () => removePharmacist(item) }, icon("trash")) : null))),
        el("div", { class: "form-actions" },
          person ? [button({ class: "btn small", onClick: lock }, icon("lock"), "Lock"),
            button({ class: "btn small ghost", onClick: changeDialog }, icon("edit"), "My details and PIN"),
            onMac() && info.people.length < info.max ? button({ class: "btn small ghost", onClick: () => setupDialog("", null, true) }, icon("plus"), "Add a pharmacist") : null]
            : button({ class: "btn small primary", onClick: () => unlock("unlock", "") }, icon("unlock"), "Unlock with your PIN")),
        el("p", { class: "small-print", text: info.signaturesNeeded > 1
          ? `An item counts as checked when ${info.signaturesNeeded} different pharmacists tick it (set in medguide/config.py).`
          : "An item counts as checked when one pharmacist ticks it. A second pharmacist can add a second signature; for a pharmacy pilot, set SIGNATURES_NEEDED = 2 in medguide/config.py." }));
    }

    // ---------- the review: how far it is ----------

    async function openReview(place) {
      kit.showView("reviewView");
      const main = $("#reviewMain");
      const num = place[1] || "";
      if (num) return openSection(num);
      document.title = `${t("Pharmacist review")} · Tabella`;
      if (review.num || !main.firstChild) fill(main, loading("Loading ..."));
      review.num = "";
      let data;
      try {
        data = await api.get("/api/review");
      } catch (error) {
        fill(main, errorNote(error.message, () => openReview(place)));
        return;
      }
      setPharmacist(data.pharmacist);
      const totals = data.totals;
      fill(main,
        head("Pharmacist review", "Every item the app knows by itself, for a pharmacist to check and sign. The numbers are the same as on the printed review sheet."),
        pharmacistCard(),
        el("section", { class: "card" },
          el("div", { class: "block-head" }, el("h2", { text: `${totals.checked} of ${totals.total} items checked` }),
            onMac() ? button({ class: "btn small", onClick: openSheet }, icon("print"), "Print the review sheet") : null),
          progress(totals.checked, totals.total),
          el("div", { class: "tiles" },
            tile(totals.draft + totals.partly + totals.changed, "To check"),
            tile(totals.fix, "Need a fix", totals.fix ? "danger" : ""),
            tile(totals.ask, "Not sure", totals.ask ? "warn" : ""),
            tile(totals.changed, "Changed since signed", totals.changed ? "warn" : ""),
            tile(totals.checked, "Checked", "ok")),
          el("p", { class: "small-print", text: "Until an item is checked, the app shows it as a DRAFT. A tick stays only while the item is unchanged: if a new version changes it, it shows as changed and needs checking again." }),
          ownDevice() ? el("div", { class: "send-checks" },
            button({ class: "btn small primary", onClick: exportChecks }, icon("download"), "Save my checks to send"),
            el("p", { class: "small-print", text: onMac()
              ? "One file in Downloads with every mark, note and problem report, without names or family data. Attach it to your message to whoever corrects the app's data."
              : "One file with every mark, note and problem report, without names or family data, to save or share." })) : null),
        el("section", { class: "card" },
          el("h2", { text: "Sections" }),
          el("ul", { class: "sec-list" }, data.sections.map((section) => el("li", {},
            el("a", { class: "sec-row", href: `#/review/${encodeURIComponent(section.num)}` },
              el("span", { class: "sec-num", text: section.num }),
              el("span", { class: "sec-text" }, el("strong", { text: section.title }),
                el("span", { class: "small-print", text: [tf("{1} of {2} checked", section.checked, section.total),
                  section.fix ? tf("{1} need a fix", section.fix) : "", section.ask ? tf("{1} not sure", section.ask) : "",
                  section.changed ? tf("{1} changed", section.changed) : ""].filter(Boolean).join(" · ") }),
                progress(section.checked, section.total)),
              icon("next")))))),
        el("details", { class: "card log-card", onToggle: (event) => { if (event.target.open) loadLog(event.target); } },
          el("summary", { text: "Who signed what (the log)" }), el("div", { class: "log-body" })));
    }

    async function loadLog(details) {
      const body = details.querySelector(".log-body");
      fill(body, loading("Loading ..."));
      try {
        const data = await api.get("/api/review/log");
        fill(body, data.log.length ? el("table", { class: "data-table" },
          el("thead", {}, el("tr", {}, ["When", "Item", "What", "Who", "Note"].map((text) => el("th", { text })))),
          el("tbody", {}, data.log.map((entry) => el("tr", {},
            el("td", { text: entry.at.replace("T", " ").slice(0, 16) }),
            el("td", { class: "num", text: entry.number || entry.key }),
            el("td", { text: entry.verdict === "cleared" ? "Took back" : VERDICT_WORDS[entry.verdict] || entry.verdict }),
            el("td", { text: entry.by }),
            el("td", { dir: "auto", translate: "no", text: entry.note || "" })))))
          : el("p", { class: "small-print", text: "Nothing signed yet." }));
      } catch (error) {
        fill(body, errorNote(error.message));
      }
    }

    async function exportChecks() {
      try {
        const result = await api.post("/api/review/export");
        if (result.file) {                     // the web edition: save or share it from the phone
          if (await kit.saveFile(result.file) === "saved") toast(tf("Saved: {1}", result.file.name), "good");
          return;
        }
        toast(tf("Saved in Downloads: {1}. Attach this file to your message.", result.saved.split("/").pop()), "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function openSheet() {
      try {
        await api.post("/api/review/sheet");
        toast("The review sheet opened in your web browser. Press ⌘ Command + P to print it or save it as a PDF.", "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // ---------- the review: one section ----------

    async function openSection(num) {
      const main = $("#reviewMain");
      if (review.num !== num) {
        review.filter = "all";
        fill(main, loading("Loading ..."));
      }
      review.num = num;
      try {
        review.data = await api.get("/api/review/section", { num });
      } catch (error) {
        fill(main, errorNote(error.message, () => openSection(num)));
        return;
      }
      document.title = `${num}. ${t(review.data.title)} · ${t("Pharmacist review")}`;
      renderSection();
    }

    function matches(item) {
      const filter = review.filter;
      if (filter === "all") return true;
      if (filter === "todo") return ["draft", "partly", "changed"].includes(item.status);
      return item.status === filter;
    }

    function renderSection() {
      const data = review.data;
      const items = data.groups.flatMap((group) => group.items);
      const count = (test) => items.filter(test).length;
      const person = me();
      const filters = el("div", { class: "chips", role: "group", "aria-label": "Show" }, FILTERS.map(([key, text]) => {
        const old = review.filter;
        review.filter = key;
        const shown = count(matches);
        review.filter = old;
        return button({ class: "chip", "aria-pressed": String(review.filter === key), onClick: () => { review.filter = key; renderSection(); } },
          `${t(text)} (${shown})`);
      }));
      fill($("#reviewMain"),
        head(`${data.num}. ${t(data.title)}`, data.lead, "#/review", "Pharmacist review"),
        el("div", { class: "rv-bar" },
          el("span", { class: "small-print", text: `${count((item) => item.status === "checked")} of ${items.length} checked` }),
          person ? el("span", { class: "badge ok" }, icon("unlock"), `Signing as ${person.name}`)
            : button({ class: "btn small primary", onClick: () => unlock(state.pharmacist && state.pharmacist.set ? "unlock" : "setup", "") },
              icon("unlock"), "Unlock to sign")),
        filters,
        // In Arabic: the items stay in English, because a sign-off is for those exact words.
        ARABIC ? note("info", "Items are in English", ["You sign the English words, so each item is shown in English. " +
          "The Arabic the app shows is a draft that also needs a pharmacist's check."]) : null,
        data.groups.map((group) => groupView(group)).filter(Boolean),
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: "Correct: tick it. Needs a fix: write the fix. Not sure: write what to look up. Each sign-off saves your name and the date." })));
    }

    function groupView(group) {
      const shown = group.items.filter(matches);
      if (!shown.length) return null;
      const person = me();
      const todo = shown.filter((item) => !item.needsSource && ["draft", "partly", "changed"].includes(item.status) &&
        !mine(item, person));
      return el("section", { class: "card rv-group" },
        el("div", { class: "block-head" },
          el("h2", { text: group.title || "Items" }),
          person && todo.length > 1 ? button({ class: "btn small ghost", onClick: () => signMany(group, todo) }, icon("check"),
            `All ${todo.length} shown are correct`) : null),
        el("div", { class: "rv-cols", "aria-hidden": "true" }, el("span", { text: "#" }), el("span", { text: group.columns.map((column) => t(column)).join(" · ") })),
        el("ol", { class: "rv-list" }, shown.map((item) => itemView(group, item))));
    }

    function mine(item, person) {
      if (!person) return false;
      const name = signatureName(person).toLowerCase();
      return [item.first, item.second].some((sig) => sig && sig.by.toLowerCase() === name);
    }
    function signatureName(person) {
      return person.licence ? `${person.name} (licence ${person.licence})` : person.name;
    }

    function itemView(group, item) {
      const row = el("li", { class: `rv-item rv-${item.status}`, id: `rv-${item.number}` },
        el("span", { class: "rv-num", text: item.number }),
        el("div", { class: "rv-body" },
          el("div", { class: "rv-cells" }, item.cells.map((cell, index) => el("span", {
            class: index === 0 ? "rv-cell first" : "rv-cell", dir: (group.rtl || []).includes(index) ? "rtl" : "auto",
            lang: (group.rtl || []).includes(index) ? "ar" : "en", translate: "no", text: cell }))),
          el("div", { class: "rv-state" },
            el("span", { class: `badge ${STATUS_TONE[item.status] || ""}`, text: item.words }),
            [item.first, item.second].filter(Boolean).map((sig) => el("span", { class: "rv-sig" },
              icon(sig.verdict === "ok" ? "check" : sig.verdict === "fix" ? "x" : "help"),
              el("span", { dir: "auto", text: `${t(VERDICT_WORDS[sig.verdict])}: ${sig.by}, ${kit.niceDate(sig.on)}` +
                (sig.note ? `. ${sig.note}` : "") + (sig.source ? tf(". Source: {1}", sig.source) : "") }))),
            item.status === "changed" && item.was ? el("span", { class: "rv-sig warn-text", text:
              `Changed since ${item.was.by} checked it on ${kit.niceDate(item.was.on)}: check it again.` }) : null),
          item.video ? button({ class: "link-btn", onClick: () => kit.openOutside(`https://www.youtube.com/watch?v=${item.video}`) },
            icon("external"), "Watch it on YouTube") : null,
          actions(group, item)));
      return row;
    }

    function actions(group, item) {
      const person = me();
      if (!person) return null;
      const box = el("div", { class: "rv-actions" });
      const signed = mine(item, person);
      VERDICTS.forEach(([verdict, iconName, text]) => {
        box.append(button({ class: `btn small rv-${verdict}`, onClick: () => {
          if (verdict === "ok" && !item.needsSource) return sign(group, item, "ok", "", "");
          noteForm(group, item, verdict, box);
        } }, icon(iconName), text));
      });
      if (signed) box.append(button({ class: "btn small ghost", onClick: () => takeBack(group, item) }, "Take back"));
      return box;
    }

    function noteForm(group, item, verdict, box) {
      const old = box.parentNode.querySelector(".rv-note");
      if (old) old.remove();
      const text = el("textarea", { class: "text-input", rows: "2", maxlength: "600", dir: "auto",
        "aria-label": verdict === "ok" ? "The leaflet you checked it against" : "Note" });
      const source = verdict === "ok" ? text : null;
      const form = el("form", { class: "rv-note", onSubmit: (event) => {
        event.preventDefault();
        sign(group, item, verdict, source ? "" : text.value, source ? text.value : "");
      } },
        el("span", { class: "field-label", text: verdict === "ok" ? "Which leaflet did you check it against? (Instructions for Use, maker, date)"
          : verdict === "fix" ? "What is wrong, and what should it say?" : "What do you need to look up?" }),
        text,
        el("div", { class: "form-actions" }, el("button", { class: "btn small primary", type: "submit" }, icon("check"), "Save"),
          button({ class: "btn small ghost", onClick: () => form.remove() }, "Cancel")));
      box.after(form);
      text.focus();
    }

    function replaceItem(group, item) {
      const node = document.getElementById(`rv-${item.number}`);
      if (node) node.replaceWith(itemView(group, item));
    }

    async function sign(group, item, verdict, noteText, source) {
      try {
        const result = await api.post("/api/review/sign", { key: item.key, verdict, note: noteText, source });
        Object.assign(item, { status: result.status, words: result.words, first: result.first, second: result.second, was: result.was });
        replaceItem(group, item);
        toast(`${item.number}: ${t(result.words)}.`, "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function signMany(group, items) {
      if (!window.confirm(tf("Did you check all {1} items shown in “{2}”? Each one is signed as correct, in your name.",
        items.length, group.title || "this group"))) return;
      try {
        const result = await api.post("/api/review/sign-many", { keys: items.map((item) => item.key) });
        toast(`${kit.plural(result.signed, "item")} signed as correct.`, "good");
        openSection(review.num);
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function takeBack(group, item) {
      try {
        const result = await api.post("/api/review/clear", { key: item.key });
        Object.assign(item, { status: result.status, words: result.words, first: result.first, second: result.second, was: result.was });
        replaceItem(group, item);
        toast(`${item.number}: your signature is taken back.`);
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // ---------- Report a problem ----------

    function report(where) {
      where = where || { kind: "app" };
      let close = null;
      const kinds = [["wrong", "Wrong information"], ["missing", "Something is missing"], ["unclear", "Hard to understand"],
        ["app", "The app doesn't work right"], ["other", "Something else"]];
      // From a medicine, guide or answer, it is most often wrong information. From Help, the person chooses.
      let kind = where.kind === "app" ? "" : "wrong";
      const choices = el("div", { class: "level-choices", role: "radiogroup", "aria-label": "What kind of problem?" },
        kinds.map(([key, text]) => el("label", { class: "level-choice" },
          el("input", { type: "radio", name: "report-kind", value: key, checked: key === kind, onChange: () => { kind = key; } }),
          el("span", { text }))));
      const text = el("textarea", { class: "text-input", rows: "4", maxlength: "1000", dir: "auto", "aria-label": "What is wrong?",
        placeholder: "For example: the box says 500 mg, but the app says 250 mg." });
      const problem = el("div");
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        if (!kind) {
          fill(problem, note("danger", "", "Choose what kind of problem it is."));
          return;
        }
        try {
          await api.post("/api/reports/add", { where: { kind: where.kind || "app", ref: String(where.ref || "").slice(0, 200),
            title: String(where.title || "").slice(0, 200) }, kind, text: text.value });
          close();
          toast(STORE ? "Thank you. Your report is saved on this iPhone. To send it to Tabella's makers: Help → Problem reports → Email the open reports."
            : "Thank you. Your report is saved. The pharmacist sees it under Help → Problem reports.", "good");
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      } },
        where.title ? el("p", { class: "small-print" }, "About: ", el("bdi", { text: where.title })) : null,
        field("What kind of problem?", choices),
        field("What is wrong? What should it say?", text, "Please don't write anyone's name or private details."),
        problem,
        el("div", { class: "form-actions" }, el("button", { class: "btn primary", type: "submit" }, icon("check"), "Send report"),
          button({ class: "btn ghost", onClick: () => close() }, "Cancel")),
        el("p", { class: "small-print", text: `The report stays on ${here}. Nothing is sent anywhere unless someone chooses to email it. In an emergency, call 997.` }));
      close = dialog("Report a problem", form);
      text.focus();
    }

    // ---------- problem reports (the log of fixes) ----------

    async function openReports() {
      kit.showView("reportsView");
      document.title = `${t("Problem reports")} · Tabella`;
      const main = $("#reportsMain");
      if (!main.firstChild) fill(main, loading("Loading ..."));
      try {
        reportsView.data = await api.get("/api/reports");
      } catch (error) {
        fill(main, errorNote(error.message, openReports));
        return;
      }
      renderReports();
    }

    function renderReports() {
      const data = reportsView.data;
      const shown = data.reports.filter((item) => STORE || reportsView.filter === "all" || item.status === reportsView.filter);
      const counts = { open: 0, fixed: 0, not: 0 };
      data.reports.forEach((item) => { counts[item.status] += 1; });
      const support = (state.start && state.start.settings) || state.settings;
      fill($("#reportsMain"),
        head("Problem reports", STORE ? "The problems you reported. They stay on this iPhone until you email them to Tabella's makers."
          : "What people reported, and what was done about each one. This list is the log of fixes.", "#/help", "Help"),
        el("div", { class: "form-actions" },
          button({ class: "btn primary", onClick: () => report({ kind: "app" }) }, icon("plus"), "Report a problem"),
          ownDevice() ? button({ class: "btn", onClick: exportReports, disabled: !data.reports.length }, icon("download"), "Save as a spreadsheet") : null,
          ownDevice() ? button({ class: "btn", onClick: emailReports, disabled: !counts.open, title: STORE || support.supportEmail ? "" : "Add the support email under Help first" },
            icon("mail"), "Email the open reports") : null),
        STORE ? null : el("div", { class: "chips", role: "group", "aria-label": "Show" },
          [["open", `Open (${counts.open})`], ["fixed", `Fixed (${counts.fixed})`], ["not", `Not a problem (${counts.not})`], ["all", `All (${data.reports.length})`]]
            .map(([key, text]) => button({ class: "chip", "aria-pressed": String(reportsView.filter === key),
              onClick: () => { reportsView.filter = key; renderReports(); } }, text))),
        shown.length ? el("div", { class: "report-list" }, shown.map(reportCard))
          : el("p", { class: "empty", text: STORE ? "No reports." : reportsView.filter === "open" ? "No open reports." : "None." }),
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: STORE ? "Emailing opens a new email with the open reports, for you to check and send. Please don't write anyone's name or private details in a report."
            : "Anyone can report a problem. Only a pharmacist (pharmacist mode) can mark a report fixed, and must say what was changed." })));
    }

    function reportCard(item) {
      const tone = { open: "warn", fixed: "ok", not: "" }[item.status];
      const data = reportsView.data;
      return el("article", { class: `card report-card ${item.status}` },
        el("div", { class: "report-head" },
          el("span", { class: `badge ${tone}`, text: data.status[item.status] }),
          el("span", { class: "small-print", text: `${kit.niceDate(item.at.slice(0, 10))} ${item.at.slice(11, 16)} · ${t(data.where[item.where.kind])}` }),
          el("strong", { dir: "auto", text: item.where.title || item.where.ref || "" })),
        el("p", { class: "report-kind", text: data.kinds[item.kind] }),
        el("p", { class: "report-text", dir: "auto", translate: "no", text: item.text }),
        item.done ? el("p", { class: "report-done" }, icon(item.status === "fixed" ? "check" : "info"),
          el("span", { dir: "auto", text: tf("{1} on {2} by {3}", data.status[item.status], kit.niceDate(item.done.on), item.done.by) +
            (item.done.note ? `: ${item.done.note}` : "") })) : null,
        el("div", { class: "form-actions" },
          STORE ? null : item.status === "open" ? [
            button({ class: "btn small primary", onClick: () => closeReport(item, "fixed") }, icon("check"), "Mark fixed"),
            button({ class: "btn small", onClick: () => closeReport(item, "not") }, "Not a problem")]
            : button({ class: "btn small ghost", onClick: () => updateReport(item, "open", "") }, icon("refresh"), "Open again"),
          button({ class: "btn small ghost", "aria-label": "Delete this report", onClick: () => removeReport(item) }, icon("trash"))));
    }

    function closeReport(item, status) {
      let close = null;
      const text = el("textarea", { class: "text-input", rows: "3", maxlength: "600", dir: "auto", "aria-label": "Note" });
      const problem = el("div");
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        if (await updateReport(item, status, text.value, problem)) close();
      } },
        el("p", { class: "report-text", dir: "auto", translate: "no", text: item.text }),
        field(status === "fixed" ? "What was changed?" : "Why is it not a problem? (optional)", text,
          status === "fixed" ? "For example: “Corrected in the next version: aliases.py now says …”" : ""),
        problem,
        el("div", { class: "form-actions" }, el("button", { class: "btn primary", type: "submit" }, icon("check"), "Save"),
          button({ class: "btn ghost", onClick: () => close() }, "Cancel")));
      close = dialog(status === "fixed" ? "Mark the report fixed" : "Not a problem", form);
      text.focus();
    }

    async function updateReport(item, status, noteText, problem) {
      try {
        const result = await api.post("/api/reports/update", { id: item.id, status, note: noteText });
        Object.assign(item, result.report);
        if (!result.report.done) delete item.done;
        renderReports();
        toast("Saved.", "good");
        return true;
      } catch (error) {
        if (problem) fill(problem, note("danger", "", error.message)); else toast(error.message, "bad");
        return false;
      }
    }

    async function removeReport(item) {
      if (!window.confirm(STORE ? t("Delete this report?")
        : t("Delete this report? A fixed report is part of the log of fixes: usually it is better to keep it."))) return;
      try {
        await api.post("/api/reports/remove", { id: item.id });
        reportsView.data.reports = reportsView.data.reports.filter((other) => other.id !== item.id);
        renderReports();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function exportReports() {
      try {
        const result = await api.post("/api/reports/export");
        if (result.file) {                     // the web edition: save or share it from the phone
          if (await kit.saveFile(result.file) === "saved") toast(`Saved: ${result.file.name}`, "good");
          return;
        }
        toast(`Saved in Downloads: ${result.saved.split("/").pop()}`, "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function emailReports() {
      try {
        const result = await api.post("/api/reports/email");
        if (kit.WEB && result.mailto) {
          location.href = result.mailto;
          return;
        }
        toast("A new email opened in Mail. Check it, then send it.", "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // ---------- privacy ----------

    let noticeLanguage = ARABIC ? "ar" : "en";       // the notice is written in both languages

    async function openPrivacy() {
      kit.showView("privacyView");
      document.title = `${t("Privacy")} · Tabella`;
      const main = $("#privacyMain");
      if (!main.firstChild) fill(main, loading("Loading ..."));
      let data;
      try {
        data = await api.get("/api/privacy");
      } catch (error) {
        fill(main, errorNote(error.message, openPrivacy));
        return;
      }
      const stored = data.stored;
      const consent = data.consent;
      fill(main,
        head("Privacy", `What Tabella keeps, what leaves ${here}, and your choices.`),
        noticeCard(data),
        STORE ? policyCard() : null,
        el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("folder"), `What is kept on ${here}`),
          el("div", { class: "tiles" },
            tile(stored.people, stored.people === 1 ? "Person" : "People"), tile(stored.medicines, "Medicines"),
            tile(stored.photos, "Photos"), tile(stored.ticks, "Ticked doses"),
            storeReports() ? tile(stored.reports, "Problem reports") : null, STORE ? null : tile(stored.signoffs, "Signed items")),
          STORE ? el("p", { class: "small-print", text: tf("{1} MB, kept inside this app on this iPhone only, with a backup in the app's own files.",
            (stored.bytes / 1024 / 1024).toFixed(1)) })
          : kit.WEB ? el("p", { class: "small-print", text: `${(stored.bytes / 1024 / 1024).toFixed(1)} MB, kept inside this app on ${here} only.` })
            : el("p", { class: "small-print" }, `${(stored.bytes / 1024 / 1024).toFixed(1)} MB in one folder that only your Mac user can open: `,
              el("code", { text: nicePath(stored.folder) })),
          onMac() ? button({ class: "btn small", onClick: () => api.post("/api/privacy/folder").catch((error) => toast(error.message, "bad")) },
            icon("folder"), "Show the folder") : null),
        kit.WEB ? note("info", "Lock the phone", ["Use a passcode or Face ID: an iPhone with a passcode keeps everything on it encrypted, this app's data too."])
          : diskCard(data.disk),
        STORE ? storeKeepingCard() : el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("chat"), "The AI helper"),
          kit.WEB ? el("p", { text: "Not in the iPhone edition: nothing is ever sent to Claude from here. The AI helper works in the Mac app." })
          : consent.ai ? [el("p", { text: `On since ${kit.niceDate(consent.ai.on.slice(0, 10))}. Your question and the chosen person's medicines go to Anthropic (Claude) in the USA, never anyone's name.` }),
            button({ class: "btn small danger", onClick: async () => {
              try {
                await api.post("/api/ai/consent", { allowed: false });
                toast("The AI helper is off.", "good");
                openPrivacy();
              } catch (error) {
                toast(error.message, "bad");
              }
            } }, icon("ban"), "Turn the AI helper off")]
            : [el("p", { text: "Off. Nothing is sent to Claude. To turn it on, open Ask: it shows what is sent first." }),
              el("a", { class: "btn small", href: "#/ask" }, icon("chat"), "Open Ask")]),
        el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("download"), "Save a copy of everything"),
          el("p", { text: "One zip file with your family's profiles, medicines, photos, ticks, problem reports and settings. Keep it somewhere safe: it is private." }),
          ownDevice() ? button({ class: "btn", onClick: saveCopy }, icon("download"), kit.WEB ? "Save a copy" : "Save a copy in Downloads")
            : el("p", { class: "small-print", text: "Do this on the Mac." })),
        kit.WEB ? openCopyCard() : null,
        deleteCard(data),
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: STORE ? "Tabella has no account and no company server: your data stays on this iPhone."
            : `Tabella has no account and no company server: your data stays on ${here}. The notice above is a draft for a lawyer to check before the app is used outside your family.` })));
    }

    // The App Store edition: its full privacy policy and terms of use (policy.py), the same texts as its website pages,
    // in the notice's language.
    function policyCard() {
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("info"), "Privacy policy and terms of use"),
        el("p", { text: "The full texts, as published with Tabella on the App Store." }),
        el("div", { class: "form-actions" },
          button({ class: "btn small", onClick: () => openPolicy("privacy") }, icon("lock"), "Privacy policy"),
          button({ class: "btn small", onClick: () => openPolicy("terms") }, icon("info"), "Terms of use")));
    }

    async function openPolicy(page) {
      let data;
      try {
        data = await api.get(`/api/policy?page=${page}`);
      } catch (error) {
        toast(error.message, "bad");
        return;
      }
      const text = data.texts[noticeLanguage] || data.texts.en;
      const arabic = noticeLanguage === "ar";
      const lines = (part) => part.split("\n").map((line) => el("p", { translate: "no", text: line }));
      const content = el("div", { class: "notice-text policy-text", dir: arabic ? "rtl" : "ltr", lang: noticeLanguage },
        text.draft ? el("p", { class: "badge warn notice-draft", translate: "no", text: text.draft }) : null,
        text.intro ? lines(text.intro) : null,
        text.sections.map(([title, part]) => el("div", { class: "notice-part" },
          el("h4", { translate: "no", text: title }), lines(part))),
        el("p", { class: "small-print", text: tf("Updated {1}", kit.niceDate(data.date)) }));
      dialog(text.title, content);
      // The title in its own language and direction, even on screens in the other language (« » on the right side).
      const heading = content.closest(".modal-box").querySelector(".modal-head h2");
      heading.replaceChildren(el("bdi", { dir: arabic ? "rtl" : "ltr", lang: noticeLanguage, translate: "no", text: text.title }));
    }

    // The App Store edition, in place of the AI helper's card: the reminders and the backup.
    function storeKeepingCard() {
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("bell"), "Reminders and the backup"),
        el("p", { text: "Reminders show on the iPhone at each medicine time, even on the lock screen. They name the medicines only if you choose that (Today → Reminders on this iPhone)." }),
        el("p", { text: "Tabella also keeps a backup of your family's medicines in its own files on this iPhone, and brings them back from it if the app's data is ever lost. The iPhone's own backup (iCloud or a computer) includes it." }));
    }

    function noticeCard(data) {
      const notice = data.notice[noticeLanguage];
      const arabic = noticeLanguage === "ar";
      const current = data.consent.noticeCurrent;
      return el("section", { class: "card notice-card", id: "privacyNotice" },
        el("div", { class: "block-head" },
          el("h2", { class: "with-icon" }, icon("lock"), "The privacy notice"),
          el("div", { class: "segmented", role: "radiogroup", "aria-label": "Language" },
            [["en", "English"], ["ar", "العربية"]].map(([key, text]) => button({ role: "radio", "aria-checked": String(noticeLanguage === key),
              lang: key, onClick: () => { noticeLanguage = key; openPrivacy(); } }, text)))),
        el("div", { class: "notice-text", dir: arabic ? "rtl" : "ltr", lang: noticeLanguage },
          el("h3", { translate: "no", text: notice.title }),
          notice.draft ? el("p", { class: "badge warn notice-draft", translate: "no", text: notice.draft }) : null,
          notice.sections.map(([title, text]) => el("div", { class: "notice-part" },
            el("h4", { translate: "no", text: title }),
            text.split("\n").map((line) => el("p", { translate: "no", text: line }))))),
        el("p", { class: "small-print", text: tf("Version {1}, {2}.", data.noticeVersion, kit.niceDate(data.noticeDate)) +
          (data.consent.notice ? " " + tf("You read it on {1}.", kit.niceDate(data.consent.notice.on.slice(0, 10))) : "") }),
        current ? null : button({ class: "btn primary", onClick: async () => {
          try {
            await api.post("/api/privacy/read");
            if (state.start && state.start.privacy) state.start.privacy.noticeCurrent = true;
            toast("Thank you.", "good");
            openPrivacy();
          } catch (error) {
            toast(error.message, "bad");
          }
        } }, icon("check"), "OK, I've read it"));
    }

    function diskCard(disk) {
      const lines = {
        on: ["FileVault is on: everything on this Mac's disk is encrypted, the app's data too."],
        off: ["FileVault is off. Anyone who takes the Mac's disk could read the family's medicines and photos.",
          "To turn it on: Apple menu → System Settings → Privacy & Security → FileVault → Turn On. Keep the recovery key safe."],
        unknown: ["Tabella can't tell whether this Mac's disk is encrypted.",
          "To check: Apple menu → System Settings → Privacy & Security → FileVault. It should say it is on."],
      }[disk] || [];
      return note(disk === "on" ? "ok" : "warn", disk === "on" ? "The disk is encrypted" : "Encrypt the disk", lines);
    }

    function deleteCard(data) {
      const confirmBox = input({ "aria-label": "Type DELETE", placeholder: "DELETE", autocapitalize: "characters" });
      const problem = el("div");
      return el("section", { class: "card danger-zone" },
        el("h2", { class: "with-icon" }, icon("trash"), "Delete everything"),
        el("p", { text: STORE ? "Removes every person, medicine, photo, tick, problem report, saved video and setting from this iPhone, with Tabella's backup and reminders. It can't be undone: save a copy first if you may need it."
          : `Removes every person, medicine, photo, tick, interaction note, problem report, sign-off, saved video and setting from ${here}. It can't be undone: save a copy first if you may need it.` }),
        kit.WEB ? null : el("p", { class: "small-print", text: "Kept: the pharmacist PINs and the iPhone link's key, so nobody else can take over pharmacist mode or the phone link." +
          (data.pharmacistSet ? " Pharmacist mode must be unlocked." : "") }),
        ownDevice() ? el("form", { class: "delete-form", onSubmit: async (event) => {
          event.preventDefault();
          if (!window.confirm(t("Delete everything Tabella keeps about your family? This can't be undone."))) return;
          try {
            await api.post("/api/privacy/delete", { confirm: confirmBox.value });
            toast("Everything is deleted.", "good");
            openPrivacy();
          } catch (error) {
            fill(problem, note("danger", "", error.message));
          }
        } }, field("To delete, type DELETE (or حذف)", confirmBox),
          el("button", { class: "btn danger", type: "submit" }, icon("trash"), "Delete everything"), problem)
          : el("p", { class: "small-print", text: "Do this on the Mac." }));
    }

    async function saveCopy() {
      try {
        const result = await api.post("/api/privacy/export");
        if (result.file) {                     // the web edition: save it in Files, or AirDrop it to the Mac
          if (await kit.saveFile(result.file) === "saved") toast(`Saved: ${result.file.name}`, "good");
          return;
        }
        toast(`Saved in Downloads: ${result.saved.split("/").pop()}`, "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // The web edition: bring a family here from a copy saved on the Mac (or on another phone).
    function openCopyCard() {
      const picker = el("input", { type: "file", accept: ".zip,application/zip", hidden: "" });
      const problem = el("div");
      picker.addEventListener("change", async () => {
        const chosen = picker.files && picker.files[0];
        picker.value = "";
        if (!chosen) return;
        if (!window.confirm(t("Bring in this copy? Its family, medicines, photos and ticks replace the ones here."))) return;
        fill(problem, loading("Opening the copy ..."));
        try {
          const bytes = new Uint8Array(await chosen.arrayBuffer());
          let text = "";
          for (let start = 0; start < bytes.length; start += 0x8000) {
            text += String.fromCharCode.apply(null, bytes.subarray(start, start + 0x8000));
          }
          const result = await api.post("/api/privacy/open", { data: btoa(text) });
          fill(problem);
          const done = tf("Done: {1}, {2} and {3} brought in.", kit.plural(result.stored.people, "person", "people"),
            kit.plural(result.stored.medicines, "medicine"), kit.plural(result.photos, "photo"));
          toast(result.translated ? `${done} ${tf("Also the Arabic of {1}.", kit.plural(result.translated, "label text"))}` : done, "good");
          location.hash = "#/family";
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      });
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("upload"), "Open a copy"),
        el("p", { text: STORE ? "Moving from another iPhone? On it: Settings → Privacy → Save a copy, and send the file to this iPhone (AirDrop, or iCloud Drive). " +
          "Here: tap Open a copy and choose the file."
          : "Moving from the Mac? On the Mac: Privacy → Save a copy in Downloads, then AirDrop the file to this phone. " +
          "Here: tap Open a copy and choose the file (it is in Files → Downloads)." }),
        button({ class: "btn", onClick: () => picker.click() }, icon("upload"), "Open a copy"),
        picker, problem);
    }

    // ---------- help ----------

    function learnCard() {
      const learn = kit.state.parts.learn;
      return learn ? el("section", { class: "card" },
        el("div", { class: "block-head" }, el("h2", { class: "with-icon" }, icon("steps"), "Learn the app"),
          el("a", { class: "btn small", href: "#/learn" }, icon("book"), "Lessons")),
        el("p", { text: "Short lessons on each part, and a one-minute tour of the screens." }),
        button({ class: "btn primary", onClick: () => learn.startTour() }, icon("play"), "Take the tour")) : null;
    }

    async function openHelp() {
      kit.showView("helpView");
      document.title = `${t("Help")} · Tabella`;
      const main = $("#helpMain");
      if (!main.firstChild) fill(main, loading("Loading ..."));
      let data;
      try {
        data = await api.get("/api/help");
      } catch (error) {
        fill(main, errorNote(error.message, openHelp));
        return;
      }
      fill(main,
        head("Help and support", STORE ? "Who to contact, updates, common questions, and a check of the internet connection."
          : "Who to contact, how to update, and a check of what is installed."),
        data.moved ? movedNote(data.moved) : null,
        learnCard(),
        contactCard(data.support),
        storeReports() ? el("section", { class: "card" },
          el("div", { class: "block-head" }, el("h2", { class: "with-icon" }, icon("alert"), "Something wrong?"),
            el("a", { class: "btn small ghost", href: "#/reports" }, `Problem reports (${data.reports.open} open)`)),
          el("p", { text: "Wrong information, something missing, or the app not working: report it from the screen you are on (look for “Report a problem”), or here." }),
          button({ class: "btn primary", onClick: () => report({ kind: "app" }) }, icon("plus"), "Report a problem")) : null,
        STORE ? null : friendsCard(),
        updateCard(data.setup),
        setupCard(data.setup),
        faqCard());
    }

    function friendsCard() {
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("users"), "Tabella with friends"),
        el("p", { text: "Send the app to friends by message, and collect what they think. Or tell the friend who gave it to you." }),
        el("div", { class: "form-actions" },
          el("a", { class: "btn", href: "#/share" }, icon("upload"), "Share with friends"),
          el("a", { class: "btn", href: "#/feedback" }, icon("chat"), "Send feedback")));
    }

    function contactCard(support) {
      const any = support.name || support.phone || support.email;
      const phoneLink = support.phone ? el("a", { class: "btn small", href: `tel:${support.phone.replace(/[^+0-9]/g, "")}` }, icon("phone"), support.phone) : null;
      const emailButton = support.email ? (ownDevice()
        ? button({ class: "btn small", onClick: async () => {
          try {
            const result = await api.post("/api/support/email");
            if (kit.WEB && result.mailto) location.href = result.mailto; else toast("A new email opened in Mail.", "good");
          } catch (error) { toast(error.message, "bad"); }
        } }, icon("mail"), `Email ${support.email}`)
        : el("a", { class: "btn small", href: `mailto:${support.email}` }, icon("mail"), support.email)) : null;
      if (STORE) {                             // the address it was made with (storebuild.py): nobody changes it here
        return support.email ? el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("help"), "Who to contact"),
          el("p", { text: "Questions about the app, or a mistake in it: email Tabella's makers. Questions about your medicines: ask your pharmacist or doctor." }),
          el("div", { class: "form-actions" }, emailButton),
          el("p", { class: "small-print", text: "The email includes the app's version (no personal details), to help them help you." })) : null;
      }
      return el("section", { class: "card" },
        el("div", { class: "block-head" }, el("h2", { class: "with-icon" }, icon("help"), "Who to contact"),
          button({ class: "btn small ghost", onClick: () => contactDialog(support) }, icon("edit"), any ? "Change" : "Add")),
        any ? [el("p", {}, el("strong", { dir: "auto", text: support.name || "Support" })),
          el("div", { class: "form-actions" }, phoneLink, emailButton),
          el("p", { class: "small-print", text: ownDevice() ? "The email includes the app's version and the setup check below (no personal details), to help them help you." : "" })]
          : el("p", { text: "No contact yet. The pharmacist or pharmacy that set up this app can add their name, phone and email here, so everyone knows who to ask." }));
    }

    function contactDialog(support) {
      let close = null;
      const name = input({ maxlength: "60", value: support.name || "", placeholder: "Your pharmacy or pharmacist" });
      const phone = input({ maxlength: "20", value: support.phone || "", inputmode: "tel", placeholder: "+966 5x xxx xxxx" });
      const email = input({ maxlength: "254", value: support.email || "", inputmode: "email", type: "email" });
      const problem = el("div");
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        try {
          const result = await api.post("/api/settings", { supportName: name.value.trim(), supportPhone: phone.value.trim(),
            supportEmail: email.value.trim() });
          kit.applySettings(result.settings);
          close();
          toast("Saved.", "good");
          openHelp();
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      } },
        field("Name", name), field("Phone", phone), field("Email", email),
        el("p", { class: "small-print", text: "Once pharmacist mode is set up, only a pharmacist can change these." }),
        problem,
        el("div", { class: "form-actions" }, el("button", { class: "btn primary", type: "submit" }, icon("check"), "Save"),
          button({ class: "btn ghost", onClick: () => close() }, "Cancel")));
      close = dialog("Who to contact", form);
      name.focus();
    }

    // The name the next version's zip would have, for the example (6.1 → Tabella-6.2.zip).
    function nextZip(version) {
      const parts = /^(\d+)\.(\d+)/.exec(version || "");
      return parts ? `Tabella-${parts[1]}.${Number(parts[2]) + 1}.zip` : "Tabella-6.2.zip";
    }

    function updateCard(setup) {
      if (STORE) {                             // the App Store edition: new versions come from the App Store
        return el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("refresh"), "Updating to a new version"),
          el("p", { text: "New versions come from the App Store, and the iPhone can install them by itself (automatic app updates). Your family's data stays on this iPhone." }),
          el("p", { class: "small-print", text: tf("This is version {1}.", setup.version) }));
      }
      if (kit.WEB) {                           // the iPhone edition updates itself from its website
        return el("section", { class: "card" },
          el("h2", { class: "with-icon" }, icon("refresh"), "Updating to a new version"),
          el("p", { text: "This edition updates itself from its website. When a new version is ready, a note at the top says so: " +
            "tap Restart. Your family's data stays on this phone." }),
          el("p", { class: "small-print", text: `This is version ${setup.version}. Whoever looks after the website puts each new version ` +
            "on it from the Mac (the README shows how)." }));
      }
      const zip = nextZip(setup.version);
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("refresh"), "Updating to a new version"),
        el("ol", { class: "help-steps" },
          el("li", { text: `Download the new zip file (like ${zip}) to your Downloads folder.` }),
          el("li", {}, "Unzip it to the Desktop. In Terminal: ", el("code", { class: "command", text: `unzip ~/Downloads/${zip} -d ~/Desktop` })),
          el("li", { text: "Close this version (Close app, or close its window)." }),
          el("li", { text: "Double-click “Tabella” in the new folder." })),
        el("p", {}, icon("check"), " Your family's data stays where it is and the new version finds it by itself: nothing to copy. ",
          "Your data folder: ", el("code", { text: nicePath(setup.dataFolder) })),
        el("p", { class: "small-print", text: `This is version ${setup.version}. After the new version works, you can move the old folder to the Bin.` }));
    }

    function setupCard(setup) {
      const rows = setup.parts.map((part) => el("li", { class: part.installed ? "ok" : "bad" }, icon(part.installed ? "check" : "alert"),
        el("span", {}, el("strong", { text: part.name }), " " + tf("for {1}", part.for) + (part.installed ? "" : t(": not installed")))));
      const connection = el("ul", { class: "conn-list", "aria-live": "polite" });
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("check"), "Setup check"),
        el("dl", { class: "facts plain" },
          [["Tabella", setup.version], [kit.WEB ? "Runs in" : "Computer", setup.system], STORE ? null : ["Python", setup.python],
            kit.WEB ? null : ["Disk encryption (FileVault)", { on: "On", off: "Off: see Privacy", unknown: "Unknown" }[setup.disk] || setup.disk]]
            .filter(Boolean).map(([term, value]) => el("div", { class: "fact" }, el("dt", { text: term }), el("dd", { text: value })))),
        STORE ? null : el("ul", { class: "conn-list setup-parts" }, rows),
        !STORE && setup.parts.some((part) => !part.installed) ? el("p", { class: "small-print", text: "A missing part only turns off what it is for. The AI helper's part is optional; Ask shows how to add it." }) : null,
        el("div", { class: "conn-row" }, button({ class: "btn small", onClick: async (event) => {
          const node = event.currentTarget;
          node.setAttribute("aria-busy", "true");
          fill(connection, el("li", {}, el("span", { class: "spinner" }), "Checking ..."));
          try {
            const result = await api.get("/api/connection");
            const row = (name, value) => el("li", { class: value === "ok" ? "ok" : "bad" }, icon(value === "ok" ? "check" : "alert"),
              `${t(name)}: ${t(value === "ok" ? "working" : value)}`);
            fill(connection, row("FDA medicine labels", result.fda), row("YouTube videos", result.youtube));
          } catch (error) {
            fill(connection, el("li", { class: "bad" }, icon("alert"), error.message));
          } finally {
            node.removeAttribute("aria-busy");
          }
        } }, icon("refresh"), "Check the internet connection"), connection));
    }

    function faqCard() {
      const draft = ["I see “DRAFT” on a guide or a warning",
        "It has not been checked by a pharmacist yet. A pharmacist can check and sign it under Pharmacist review."];
      const items = STORE ? [
        ["Can my data be lost?",
          "It is kept inside Tabella on this iPhone, with a backup in the app's own files. Deleting the app deletes both. " +
          "To keep a copy somewhere else too: Settings → Privacy → Save a copy, and keep the file in Files or iCloud Drive."],
        ["Moving to a new iPhone",
          "If you move everything with the iPhone's own backup or transfer, Tabella comes with it. Or: on the old iPhone, " +
          "Settings → Privacy → Save a copy, send the file to the new one, and there: Settings → Privacy → Open a copy."],
        ["The reminders don't come",
          "Check three things: Today → Reminders on this iPhone says On; the iPhone's Settings › Notifications › Tabella allows " +
          "notifications; and Tabella was opened recently: each time it opens, it sets the next reminders (Today shows until when)."],
        ["A Saudi medicine isn't found",
          "Try the name as it is written on the box, or the active ingredient. Searching the Saudi list needs the internet."],
        ["Does Tabella say whether medicines are safe together?",
          "No. It shows what the US labels say about each other, and when two medicines have the same active ingredient. " +
          "To check interactions, use a trusted checker (Interactions shows them) and ask your pharmacist."],
        ["I see “DRAFT” on a guide or a warning",
          "Tabella's pharmacist hasn't checked it yet. Read it with care, and ask your pharmacist."],
      ] : kit.WEB ? [
        ["The family is empty on this phone",
          "Each phone keeps its own data. To bring the family from the Mac: on the Mac, Privacy → Save a copy in Downloads, and AirDrop " +
          "the file to this phone. Here: Settings → Privacy → Open a copy."],
        ["Can my data be lost?",
          "It is kept in this app, on this phone only. Removing the app's Home Screen icon, or clearing Safari's website data, can delete it. " +
          "Save a copy now and then: Settings → Privacy → Save a copy."],
        ["A Saudi medicine isn't found",
          "Searching the Saudi list needs a small relay that whoever looks after the website can set up (the README shows how). " +
          "Searching by the active ingredient finds the US labels."],
        ["Where is the AI helper?",
          "Only in the Mac app: an AI key must never sit on a website."],
        draft,
      ] : [
        ["The app doesn't open when I double-click it",
          "The first time, Control-click (or right-click) “Tabella”, choose Open, then Open again. If the Mac still refuses: Apple menu → System Settings → Privacy & Security, scroll down, and click “Open Anyway”."],
        ["It says Python is missing",
          "Install Python from python.org (Downloads → macOS), then double-click Tabella again. It sets up the rest by itself."],
        ["The iPhone can't connect",
          "The iPhone must be on the same home Wi-Fi as the Mac. On the Mac, double-click “Tabella for iPhone” and scan its code again."],
        ["I forgot the pharmacist PIN",
          "Another pharmacist can unlock pharmacist mode, remove you, and add you again. If you are the only pharmacist: close the app, open the data folder (Privacy → Show the folder), delete pharmacist.json, and set up pharmacist mode again. Sign-offs already made stay."],
        ["The AI helper asks me to sign in",
          "In Terminal on the Mac, run: ant auth login. It opens the web browser. Then ask again."],
        draft,
      ];
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("help"), "Common problems"),
        items.map(([question, answer]) => el("details", { class: "faq" }, el("summary", { text: question }), el("p", { text: answer }))));
    }

    function movedNote(moved) {
      return note("ok", "Your data has its own folder now", [
        `It was copied from ${nicePath(moved.from)} on ${kit.niceDate(moved.on)}. Nothing was deleted there.`,
        "From now on, every new version of the app finds your family's data by itself.",
      ], [button({ class: "btn small", onClick: async (event) => {
        event.currentTarget.closest(".note").remove();
        try { await api.post("/api/moved/seen"); } catch (error) { /* shown again next time */ }
        if (state.start) state.start.moved = null;
      } }, icon("check"), "OK")]);
    }

    // ---------- the notes at the top of the home screen ----------

    function homeNotes(start) {
      const notes = [];
      if (start.moved) notes.push(movedNote(start.moved));
      if (start.privacy && !start.privacy.noticeCurrent) {
        notes.push(note("info", "How Tabella handles your information", [
          STORE ? "Everything stays on this iPhone. Only medicine names are looked up online. There is no account."
          : kit.WEB ? `Everything stays on ${here}. Only medicine names are looked up online. There is no account and no AI helper here.`
            : "Everything stays on this Mac. Only medicine names are looked up online, and the AI helper (if you turn it on) gets the question and the medicines, never names.",
        ], [el("a", { class: "btn small primary", href: "#/privacy" }, icon("lock"), "Read the privacy notice")]));
      }
      return notes;
    }

    // ---------- what app.js calls ----------

    function rerender() {
      const view = location.hash.replace(/^#\/?/, "").split("/")[0];
      if (view === "review") {
        if (review.num && review.data) renderSection(); else openReview(["review"]);
      }
    }

    function open(place) {
      if (place[0] === "review") return openReview(place);
      if (place[0] === "reports") return openReports();
      if (place[0] === "privacy") return openPrivacy();
      return openHelp();
    }

    kit.hooks.unlock = unlock;
    kit.hooks.report = report;
    if ($("#pharmacistPill")) $("#pharmacistPill").addEventListener("click", lock);

    return { views: ["review", "reports", "privacy", "help"], open, homeNotes, updatePill };
  };
})();
