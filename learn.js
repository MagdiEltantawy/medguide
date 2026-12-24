/* Tabella: learning the app (version 6.0).
 *
 *   The tour         a one-minute walk through the main parts. It starts by itself once (Settings: "tour"),
 *                    and again from Help, Settings or the Learn page.
 *   #/learn          short lessons, each with a button that goes there, and the Getting started list
 *   Home             the Getting started list until it is done or hidden; in the iPhone edition opened in
 *                    Safari, how to put the app on the Home Screen
 *
 * app.js gives this file its helpers ("kit"). Text is always placed with textContent, never as HTML.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.learn = function (kit) {
    const { $, $$, el, button, fill, icon, note, errorNote, loading, api, state, t, tf, ARABIC } = kit;

    // ---------- where things are ----------

    function shown(node) {
      if (!node || node.closest("[hidden]")) return false;
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(node).visibility !== "hidden";
    }
    function find(selectors) {
      for (const selector of selectors || []) {
        const node = $$(selector).find(shown);
        if (node) return node;
      }
      return null;
    }
    const here = kit.WEB ? "this phone" : "this Mac";
    const STORE = !!kit.STORE;          // the App Store edition: no Ask, Calendar file, Home Screen step or pharmacist mode
    function standalone() {
      return navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    }
    function apple() {
      return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    }

    // ---------- the tour ----------

    function steps() {
      return [
        { title: "Welcome to Tabella",
          text: "A one-minute tour of the main parts. You can take it again any time from Help." },
        { target: ["#searchInput"], title: "Find a medicine",
          text: "Type the name on your box, in English or Arabic, like Panadol or بنادول. Then choose the label that matches your box." },
        { target: [".tabbar [data-nav=today]", ".top-actions [data-nav=today]"], title: "Today",
          text: "Every dose of the day, for the whole family. Tap a dose when it is taken, to tick it." },
        { target: [".tabbar [data-nav=family]", ".top-actions [data-nav=family]"], title: "Family",
          text: STORE ? "Add each person and their medicines, with a photo of the real pill and box. Each medicine gets reminders, " +
            "a camera check of the box, and what the labels say about taking it with their other medicines."
            : "Add each person and their medicines, with a photo of the real pill and box. Each medicine gets reminders, " +
            "a camera check of the box and a check of the interactions with their other medicines." },
        { target: [".tabbar [data-nav=ask]", ".top-actions [data-nav=ask]"], title: "Ask",
          text: "Ask the AI helper (Claude) about one person's medicines. It never gets anyone's name, and every answer says it can be wrong." },
        { target: [".tabbar [data-nav=videos]", "#libraryLink"], title: "How-to videos",
          text: "Short videos and step-by-step pictures for inhalers, pens and other medicines used in a special way." },
        { target: ["#settingsButton"], title: "Settings",
          text: "Bigger text, dark colours, and reading each step aloud." },
        { target: [".top-actions [data-nav=help]"], title: "Help and lessons",
          text: "Who to contact, how to update, and short lessons on each part of the app." },
        { title: "You're ready", end: true,
          text: "Start with your family: add the first person, then their medicines." },
      ];
    }

    const tour = { list: [], index: 0, root: null, hole: null, card: null, target: null, before: null, frame: 0 };

    function startTour() {
      if (tour.root) return;
      if (!$("#settingsModal").hidden) $("#settingsModal").hidden = true;
      tour.list = steps().filter((step) => !step.target || find(step.target));    // a part not on this screen is left out
      tour.before = document.activeElement;
      tour.hole = el("div", { class: "tour-hole", "aria-hidden": "true" });
      tour.card = el("div", { class: "tour-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "tourTitle",
        "aria-describedby": "tourText" });
      tour.root = el("div", { class: "tour" }, tour.hole, tour.card);
      tour.root.addEventListener("keydown", keys);
      document.body.append(tour.root);
      window.addEventListener("resize", later);
      window.addEventListener("scroll", later, true);
      show(0);
    }

    function show(index) {
      tour.index = index;
      const step = tour.list[index];
      tour.target = step.target ? find(step.target) : null;
      if (tour.target && tour.target.scrollIntoView) tour.target.scrollIntoView({ block: "nearest" });
      const last = index === tour.list.length - 1;
      const people = state.start && state.start.learn ? state.start.learn.people : 0;
      const next = last
        ? button({ class: "btn primary", onClick: () => finish(people ? "#/today" : "#/family") }, icon(people ? "today" : "users"),
          people ? "Open Today" : "Add a person")
        : button({ class: "btn primary", onClick: () => show(index + 1) }, index ? "Next" : "Start the tour", icon("next"));
      fill(tour.card,
        el("p", { class: "tour-count", text: index && !last ? tf("{1} of {2}", index, tour.list.length - 2) : "Tour" }),
        el("h2", { id: "tourTitle", text: step.title }),
        el("p", { id: "tourText", dir: "auto", text: step.text }),
        el("div", { class: "tour-actions" },
          last ? button({ class: "btn ghost", onClick: () => finish("#/learn") }, icon("book"), "Lessons")
            : button({ class: "btn ghost", onClick: () => finish() }, index ? "End the tour" : "Skip"),
          el("span", { class: "tour-gap" }),
          index && !last ? button({ class: "btn", "aria-label": "Back", onClick: () => show(index - 1) }, icon("prev")) : null,
          last ? button({ class: "btn", onClick: () => finish() }, "Done") : null,
          next));
      tour.root.classList.toggle("centered", !tour.target);
      place();
      next.focus();
    }

    function later() {
      cancelAnimationFrame(tour.frame);
      tour.frame = requestAnimationFrame(place);
    }

    function place() {
      if (!tour.root) return;
      const { card, hole, target } = tour;
      if (!target || !shown(target)) {
        hole.hidden = true;
        card.style.left = card.style.top = "";
        tour.root.classList.add("centered");
        return;
      }
      const pad = 6, gap = 12, edge = 12;
      const box = target.getBoundingClientRect();
      hole.hidden = false;
      Object.assign(hole.style, { left: `${box.left - pad}px`, top: `${box.top - pad}px`,
        width: `${box.width + pad * 2}px`, height: `${box.height + pad * 2}px` });
      const width = card.offsetWidth, height = card.offsetHeight;
      let top = box.bottom + pad + gap;                                   // under it, or above it if there is no room
      if (top + height > window.innerHeight - edge) top = box.top - pad - gap - height;
      top = Math.max(edge, Math.min(top, window.innerHeight - height - edge));
      const left = Math.max(edge, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - edge));
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }

    function keys(event) {
      if (event.key === "Escape") { event.preventDefault(); finish(); return; }
      const ahead = ARABIC ? "ArrowLeft" : "ArrowRight", back = ARABIC ? "ArrowRight" : "ArrowLeft";     // right-to-left in Arabic
      if (event.key === ahead && tour.index < tour.list.length - 1) { event.preventDefault(); show(tour.index + 1); return; }
      if (event.key === back && tour.index > 0) { event.preventDefault(); show(tour.index - 1); return; }
      if (event.key !== "Tab") return;
      const focusable = $$("button", tour.card);
      const first = focusable[0], lastOne = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); lastOne.focus(); }
      else if (!event.shiftKey && document.activeElement === lastOne) { event.preventDefault(); first.focus(); }
    }

    function finish(goTo) {
      if (!tour.root) return;
      window.removeEventListener("resize", later);
      window.removeEventListener("scroll", later, true);
      cancelAnimationFrame(tour.frame);
      tour.root.remove();
      tour.root = null;
      if (state.settings.tour !== "done") kit.saveSetting({ tour: "done" });
      if (goTo) location.hash = goTo;
      else if (tour.before && tour.before.focus && document.contains(tour.before)) tour.before.focus();
    }

    // Once, on the first start (and once after updating to 6.0), on the home screen.
    function maybeTour() {
      const home = !location.hash.replace(/^#\/?/, "");
      if (state.settings.tour === "done" || !home || tour.root) return;
      setTimeout(() => { if (!location.hash.replace(/^#\/?/, "") && state.settings.tour !== "done") startTour(); }, 700);
    }

    // ---------- Getting started ----------

    function checklist(learn) {
      const person = learn.person, medicine = learn.medicine;
      return [
        { done: learn.searched, icon: "search", text: "Look up a medicine by the name on its box", action: "Try Panadol",
          run: () => kit.go("Panadol") },
        { done: learn.people > 0, icon: "users", text: "Add a person in your family", action: "Add a person", href: "#/family" },
        { done: learn.medicines > 0, icon: "pill", text: "Add their medicines, with the times to take them", action: "Add a medicine",
          href: person ? `#/family/${person}/add` : "#/family" },
        { done: learn.ticked, icon: "today", text: "Tick a dose on Today when it is taken", action: "Open Today", href: "#/today" },
        { done: learn.boxChecked, icon: "camera", text: "Check a box with the camera", action: "Check a box",
          href: person && medicine ? `#/family/${person}/check/${medicine}` : "#/family" },
      ];
    }

    function startList(learn) {
      return el("ol", { class: "start-list" }, checklist(learn).map((item) => el("li", { class: item.done ? "done" : null },
        el("span", { class: "start-mark", "aria-hidden": "true" }, icon(item.done ? "check" : item.icon)),
        el("span", { class: "start-text" }, item.text, item.done ? el("span", { class: "visually-hidden", text: " (done)" }) : null),
        item.done ? null : item.href ? el("a", { class: "btn small", href: item.href }, item.action)
          : button({ class: "btn small", onClick: item.run }, item.action))));
    }

    function hideCard(key) {
      return button({ class: "link-btn", onClick: async () => {
        if (await kit.saveSetting({ [key]: true })) kit.toast("Hidden. Help → Lessons has it again.", "good");
        fillHome(state.start);
      } }, "Hide");
    }

    // On the home screen: the Home Screen tip at the top (web edition, until it is added or hidden) and
    // Getting started under the picture (until it is done or hidden).
    function fillHome(start) {
      fill($("#homeTip"), installNote(start));
      fill($("#homeStart"), homeCards(start));
    }

    function installNote(start) {
      const settings = Object.assign({}, start && start.settings, state.settings);
      if (!kit.WEB || STORE || standalone() || settings.installHidden) return null;      // the App Store app is installed already
      return note("info", "Put Tabella on your Home Screen", [apple()
        ? "In Safari, tap the Share button, then “Add to Home Screen”. It then opens full screen with its own icon, and works without the internet."
        : "In your browser's menu, choose “Install app” or “Add to Home screen”. It then opens like an app, and works without the internet."],
      [hideCard("installHidden")]);
    }

    function homeCards(start) {
      const cards = [];
      const settings = Object.assign({}, start && start.settings, state.settings);
      const learn = start && start.learn;
      if (learn && !settings.startHidden) {
        const list = checklist(learn), done = list.filter((item) => item.done).length;
        if (done < list.length) {
          cards.push(el("section", { class: "card start-card", "aria-labelledby": "startTitle" },
            el("div", { class: "block-head" },
              el("h2", { id: "startTitle", class: "with-icon" }, icon("steps"), "Getting started"),
              el("span", { class: "start-count", text: `${done} of ${list.length} done` })),
            el("div", { class: "start-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(list.length),
              "aria-valuenow": String(done), "aria-label": "Getting started" }, el("span", { style: `width:${(done / list.length) * 100}%` })),
            startList(learn),
            el("p", { class: "start-foot" },
              button({ class: "link-btn", onClick: startTour }, "Take the 1-minute tour"), " · ",
              el("a", { class: "link-btn", href: "#/learn" }, "Lessons"), " · ", hideCard("startHidden"))));
        }
      }
      return cards;
    }

    // ---------- the Learn page ----------

    function lessons(ai) {
      const mac = !kit.WEB;
      return [
        { icon: "search", title: "Find a medicine", steps: [
          "Type the name on your box in the search bar, in English or Arabic.",
          "Choose the label that matches your box: the maker, the form and the strength.",
          "Read the Overview first. How to use, Videos and the Full label have the rest."],
        action: "Try: Panadol", run: () => kit.go("Panadol") },
        { icon: "users", title: "Add your family and their medicines", steps: [
          "Family → Add a person. Each person gets a colour.",
          "Add a medicine: its name, the dose and the times. The app finds its active ingredient, or asks you for it.",
          "Take a photo of the real pill and the box, to recognise them later."],
        action: "Open Family", href: "#/family" },
        { icon: "today", title: "Today and reminders", steps: [
          "Today lists every dose of the day, for the whole family.",
          "Tap a dose when it is taken, to tick it.",
          STORE ? "Today → Reminders on this iPhone: turn them on, and the iPhone reminds you at each medicine time, even when the app is closed."
            : `“Add alerts to Calendar” (on each person) makes ${kit.WEB ? "your iPhone" : "your Mac and iPhone"} remind you, even when the app is closed.`],
        action: "Open Today", href: "#/today" },
        { icon: "camera", title: "Check the box with the camera", steps: [
          "On a medicine, tap “Check the box”.",
          "Hold the code on the box (the small square or the barcode) inside the frame.",
          "The app says whether it is the right medicine, and when it expires."],
        action: "Open Family", href: "#/family" },
        { icon: "link", title: "Interactions", steps: STORE ? [
          "On a person, tap Interactions. It shows what the US labels say about their medicines together, and any active ingredient taken twice.",
          "Check each pair in a trusted checker (Medscape, Drugs.com or WebMD): Interactions shows the steps.",
          "Ask your pharmacist about anything the checker finds."] : [
          "On a person, tap Interactions. The pairs that need care come first, with what to do.",
          "Your pharmacist checks each pair in a trusted checker (Medscape, Drugs.com or WebMD) and records what it says.",
          "That result is shown first, for everyone in the family who takes the same two medicines."],
        action: "Open Family", href: "#/family" },
        { icon: "leaf", title: "Vitamins and supplements", steps: [
          "Search a supplement by name, like Melatonin, Magnesium glycinate or فيتامين د.",
          "Its card says what people take it for and how good the evidence is, how much to take, and the medicines it affects.",
          STORE ? "Add it to My medicines too: Interactions then lists it with their other medicines."
            : "Add it to My medicines too: the interaction check then includes it."],
        action: "Open the list", href: "#/supplements" },
        { icon: "video", title: "How-to videos and guides", steps: [
          "Videos lists the most-viewed free videos, by kind of medicine.",
          "Step-by-step guides show each step with a picture. They can play by themselves and read each step aloud."],
        action: "Open Videos", href: "#/videos" },
        mac ? { icon: "chat", title: "Ask the AI helper", steps: [
          ai && ai.installed ? "Open Ask and sign in once." : "The Ask screen shows how to install it, once.",
          "Choose a person, then ask about their medicines. It never gets names, notes or photos.",
          "Every answer can be wrong: check with your pharmacist before you act on it."],
        action: "Open Ask", href: "#/ask" } : null,
        { icon: "lock", title: "Your data and privacy", steps: [
          `Everything stays on ${here}. Only medicine names are looked up online.`,
          "Privacy → Save a copy keeps a copy of everything. Open a copy brings it back, or onto a new phone."],
        action: "Open Privacy", href: "#/privacy" },
        STORE ? null : { icon: "phone", title: kit.WEB ? "On your iPhone" : "Use it on your iPhone", steps: kit.WEB ? [
          "In Safari: Share → Add to Home Screen. It opens full screen and works without the internet.",
          "Your family's data is kept on this phone only. Save a copy now and then."] : [
          "The iPhone edition runs on the phone by itself, from a website you make once (the README shows how).",
          "Or phone mode: your iPhone opens the app on this Mac, over your home Wi-Fi."],
        action: "Help and support", href: "#/help" },
        STORE ? null : { icon: "shield", title: "For pharmacists", steps: [
          "Pharmacist mode: each pharmacist has their own PIN.",
          "Pharmacist review: sign off the app's built-in data, item by item.",
          "Problem reports: close each one with what was done."],
        action: "Pharmacist review", href: "#/review" },
      ].filter(Boolean);
    }

    async function open() {
      kit.showView("learnView");
      document.title = `${t("Lessons")} · Tabella`;
      const main = $("#learnMain");
      if (!main.firstChild) fill(main, loading("Loading ..."));
      let data;
      try {
        data = await api.get("/api/learn");
      } catch (error) {
        fill(main, errorNote(error.message, open));
        return;
      }
      const list = checklist(data.learn), done = list.filter((item) => item.done).length;
      fill(main,
        el("div", { class: "med-head" },
          el("a", { class: "back-btn", href: "#/help" }, icon("arrow-left"), "Help"),
          el("h1", { text: "Learn Tabella" }),
          el("p", { class: "med-sub", text: "Short lessons. Each one has a button that takes you there." })),
        el("section", { class: "card learn-top" },
          el("div", { class: "block-head" },
            el("h2", { class: "with-icon" }, icon("steps"), `Getting started: ${done} of ${list.length} done`),
            button({ class: "btn primary", onClick: startTour }, icon("play"), "Take the 1-minute tour")),
          startList(data.learn),
          data.settings.startHidden ? button({ class: "link-btn", onClick: async () => {
            if (await kit.saveSetting({ startHidden: false })) kit.toast("Getting started is back on the home screen.", "good");
            open();
          } }, "Show Getting started on the home screen again") : null),
        el("div", { class: "lesson-grid" }, lessons(data.ai).map((lesson) => el("section", { class: "card lesson" },
          el("h2", { class: "with-icon" }, icon(lesson.icon), lesson.title),
          el("ol", { class: "lesson-steps" }, lesson.steps.map((text) => el("li", { dir: "auto", text }))),
          lesson.href ? el("a", { class: "btn small", href: lesson.href }, lesson.action, icon("next"))
            : button({ class: "btn small", onClick: lesson.run }, lesson.action, icon("next"))))),
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: "Something not clear? Help → Report a problem, and say which lesson." })));
    }

    return { views: ["learn"], open, fillHome, maybeTour, startTour };
  };
})();
