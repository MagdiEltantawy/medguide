/* Tabella: share the app with friends, and collect what they think (version 6.6).
 *
 *   #/share      the message for friends (English or Arabic), with buttons for the phone's own Share sheet, Messages,
 *                WhatsApp and Copy; then Friends' feedback: paste the messages friends sent back, and see the counts
 *   #/feedback   for a friend: a few short questions that make a message to send back in the same chat
 *   Home         the block at the bottom of the first page
 *
 * There is no server in the middle: every message is sent by a person, from their own messages app. The rules for the
 * messages are in share.py. Not in the App Store edition. app.js gives this file its helpers ("kit"). What friends
 * wrote is always placed with textContent, never as HTML.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.share = function (kit) {
    const { $, el, button, fill, icon, note, errorNote, loading, api, toast, state, t, tf, ARABIC } = kit;
    const ON_MAC = !kit.WEB && !kit.REMOTE;             // the app on the Mac itself (it can open Messages and copy)
    const FOUND = [["yes", "Yes"], ["partly", "Partly"], ["no", "No"]];
    const AGAIN = [["yes", "Yes"], ["maybe", "Maybe"], ["no", "No"]];
    const WORDS = { found: { yes: "Yes", partly: "Partly", no: "No" }, again: { yes: "Yes", maybe: "Maybe", no: "No" } };
    let data = null;                                    // /api/share
    let language = ARABIC ? "ar" : "en";                // the language of the message for friends
    let written = { en: null, ar: null };               // the message as the person changed it
    let draft = { from: "", text: "" };                 // what is typed in the feedback boxes, kept while the page redraws

    // ---------- small pieces ----------

    function head(title, sub, back, backText) {
      return el("div", { class: "med-head" },
        el("a", { class: "back-btn", href: back || "#/" }, icon("arrow-left"), backText || "Home"),
        el("h1", { text: title }), sub ? el("p", { class: "med-sub", text: sub }) : null);
    }
    function field(label, control, hint) {
      return el("label", { class: "field" }, el("span", { class: "field-label", text: label }), control,
        hint ? el("span", { class: "field-hint", text: hint }) : null);
    }
    // One answer out of a few: radio buttons, side by side.
    function choices(name, label, options, change) {
      return el("div", { class: "field" }, el("span", { class: "field-label", id: `${name}-label`, text: label }),
        el("div", { class: "pick-row", role: "radiogroup", "aria-labelledby": `${name}-label` },
          options.map(([key, text]) => el("label", { class: "level-choice" },
            el("input", { type: "radio", name, value: key, onChange: () => change(key) }), el("span", { text })))));
    }

    // ---------- sending a message ----------

    async function copy(text) {
      if (ON_MAC) {                                     // the Mac's own clipboard: works in the app window too
        try {
          if ((await api.post("/api/share/open", { where: "copy", text })).copied) return true;
        } catch (error) { /* try the page's own way */ }
      }
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {                                 // no clipboard for this page: copy from a hidden box
        const box = el("textarea", { class: "visually-hidden", readonly: true, "aria-hidden": "true", tabindex: "-1" });
        box.value = text;
        document.body.append(box);
        box.select();
        box.setSelectionRange(0, text.length);
        let done = false;
        try { done = document.execCommand("copy"); } catch (problem) { done = false; }
        box.remove();
        return done;
      }
    }

    async function send(where, text) {
      if (where === "share") {
        try {
          await navigator.share({ text });
        } catch (error) {
          if (!error || error.name !== "AbortError") toast("The Share sheet did not open. Use Copy message.", "bad");
        }
        return;
      }
      if (where === "copy") {
        if (await copy(text)) toast("Copied. Open your chat and paste it.", "good");
        else toast("Copying did not work. Select the text and copy it yourself.", "bad");
        return;
      }
      if (ON_MAC) {
        try {
          await api.post("/api/share/open", { where, text });
          toast(where === "messages" ? "Messages is opening. The message is copied too: if the box is empty, press Command + V."
            : "WhatsApp is opening in your web browser. Choose the person, then press Send.", "good");
        } catch (error) {
          toast(error.message, "bad");
        }
        return;
      }
      if (where === "whatsapp") {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
      } else {                                          // iPhones and Android phones write the message part differently
        location.href = `sms:${/Android/i.test(navigator.userAgent) ? "?" : "&"}body=${encodeURIComponent(text)}`;
      }
    }

    // The ways to send it. text() gives the message as it is at that moment; null while something is missing.
    function sendButtons(text) {
      const go = (where) => () => { const message = text(); if (message) send(where, message); };
      const sheet = typeof navigator.share === "function";
      return el("div", { class: "form-actions send-row" },
        sheet ? button({ class: "btn primary", onClick: go("share") }, icon("upload"), "Share …") : null,
        button({ class: sheet ? "btn" : "btn primary", onClick: go("whatsapp") }, icon("chat"), "WhatsApp"),
        button({ class: "btn", onClick: go("messages") }, icon("chat"), "Messages"),
        button({ class: "btn", onClick: go("copy") }, icon("link"), "Copy message"));
    }

    // ---------- #/share ----------

    // On the website, friends open this same address. A Mac doesn't know the website's address: type it once.
    function ownAddress() {
      if (!kit.WEB || location.protocol !== "https:") return "";
      return location.origin + location.pathname.replace(/index\.html$/, "");
    }
    const address = () => ownAddress() || (data && data.address) || "";
    const messageText = () => (written[language] !== null ? written[language]
      : data.messages[language].replace("{address}", address() || data.noAddress[language]));

    async function openShare() {
      kit.showView("shareView");
      document.title = `${t("Share Tabella")} · Tabella`;
      const main = $("#shareMain");
      if (!main.firstChild) fill(main, loading("Loading ..."));
      try {
        data = await api.get("/api/share");
      } catch (error) {
        fill(main, errorNote(error.message, openShare));
        return;
      }
      renderShare();
    }

    function renderShare() {
      fill($("#shareMain"),
        head("Share Tabella", "Send friends a message with the app's address. They try it, and send you their answers in the same chat."),
        ownAddress() ? null : addressCard(),
        messageCard(),
        feedbackCard());
      const box = $("#shareMain .share-text");          // tall enough for the whole message
      if (box) box.style.height = `${box.scrollHeight + 4}px`;
    }

    function addressCard() {
      const box = el("input", { class: "text-input share-address", type: "text", inputmode: "url", autocapitalize: "none", autocomplete: "off", spellcheck: "false", dir: "ltr",
        maxlength: "200", value: data.address, placeholder: "https://yourname.github.io/tabella/" });
      const problem = el("div");
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("globe"), "The address friends open"),
        el("p", { text: "It is the website of your iPhone edition. Friends open it in the browser on their own phone: they install nothing, and they never see your family's data." }),
        el("form", { class: "dialog-form", onSubmit: async (event) => {
          event.preventDefault();
          let value = box.value.trim().replace(/[?#].*$/, "");
          if (value && !/^https?:/i.test(value)) value = `https://${value}`;
          try {
            const result = await api.post("/api/settings", { shareAddress: value });
            kit.applySettings(result.settings);
            data.address = result.settings.shareAddress;
            written = { en: null, ar: null };
            renderShare();
            toast("Saved.", "good");
          } catch (error) {
            fill(problem, note("danger", "", error.message));
          }
        } },
          field("Website address", box),
          problem,
          el("div", { class: "form-actions" }, el("button", { class: data.address ? "btn" : "btn primary", type: "submit" }, icon("check"), "Save"))),
        data.address ? null : el("p", { class: "small-print", text: "No website yet? The README shows how to make one, step by step: 7. Use it on your iPhone." }));
    }

    function messageCard() {
      const ready = !!address();
      const box = el("textarea", { class: "text-input share-text", rows: "8", maxlength: "2000", dir: language === "ar" ? "rtl" : "ltr",
        lang: language, "aria-label": "Your message", onInput: () => { written[language] = box.value; } });
      box.value = messageText();
      return el("section", { class: "card" },
        el("div", { class: "block-head" },
          el("h2", { class: "with-icon" }, icon("chat"), "Your message"),
          el("div", { class: "segmented", role: "radiogroup", "aria-label": "The message's language" },
            [["en", "English"], ["ar", "العربية"]].map(([key, text]) => button({ role: "radio", "aria-checked": String(language === key), lang: key,
              translate: "no", onClick: () => { language = key; renderShare(); } }, text)))),
        el("p", { class: "small-print", text: "You can change the words. Nothing is sent until you choose a person and press Send in your messages app." }),
        box,
        ready ? null : note("warn", "", "Save the website address first, so that the message has a link friends can open."),
        ready ? sendButtons(() => box.value.trim()) : null);
    }

    // ---------- Friends' feedback ----------

    function feedbackCard() {
      const sum = data.summary;
      const card = el("section", { class: "card", id: "friendsFeedback" },
        el("h2", { class: "with-icon" }, icon("users"), "Friends' feedback"),
        pasteForm(),
        sum.total ? [totals(sum), notFound(), el("div", { class: "report-list" }, data.feedback.map(feedbackItem)),
          el("div", { class: "form-actions" }, button({ class: "btn", onClick: exportAll }, icon("download"), "Save as a spreadsheet"))]
          : el("p", { class: "small-print", text: "No feedback yet. It appears here, with the totals, after you add the first message." }));
      return card;
    }

    function pasteForm() {
      const box = el("textarea", { class: "text-input", rows: "4", dir: "auto", maxlength: "20000",
        placeholder: "Paste a friend's message here. Several at once is fine.", onInput: () => { draft.text = box.value; } });
      const from = el("input", { class: "text-input", type: "text", maxlength: "60", autocomplete: "off", dir: "auto",
        onInput: () => { draft.from = from.value; } });
      box.value = draft.text;
      from.value = draft.from;
      const problem = el("div");
      return el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        try {
          const result = await api.post("/api/share/add", { text: box.value, from: from.value });
          data = Object.assign({}, data, { feedback: result.feedback, summary: result.summary });
          draft = { from: "", text: "" };
          if (state.start) state.start.feedback = data.summary.total;
          renderShare();
          toast(result.added ? tf("Added: {1}.", result.added) + (result.known ? " " + tf("You already had: {1}.", result.known) : "")
            : "You already have this feedback.", result.added ? "good" : "");
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      } },
        field("A friend's message", box, "In the chat, touch and hold the friend's answer, copy it, and paste it here."),
        field("From (optional)", from, "A first name is enough. It stays on this device."),
        problem,
        el("div", { class: "form-actions" }, el("button", { class: "btn primary", type: "submit" }, icon("plus"), "Add feedback")));
    }

    function tile(number, text, tone) {
      return el("div", { class: `tile${tone ? " " + tone : ""}` }, el("span", { class: "tile-n", text: String(number) }), el("span", { class: "tile-t", text }));
    }
    function totals(sum) {
      const answered = sum.found.yes + sum.found.partly + sum.found.no, again = sum.again.yes + sum.again.maybe + sum.again.no;
      return el("div", { class: "tiles" },
        tile(sum.total, "answers"),
        sum.stars === null ? null : tile(`${sum.stars} / 5`, "stars, on average", sum.stars >= 4 ? "ok" : sum.stars < 3 ? "danger" : "warn"),
        answered ? tile(`${sum.found.yes} / ${answered}`, "found the medicine") : null,
        again ? tile(`${sum.again.yes} / ${again}`, "would use it again") : null);
    }

    // The names friends looked for and didn't find: try each one here.
    function notFound() {
      const names = [];
      data.feedback.forEach((item) => (item.missing || "").split(/[,،;؛/\n]| and | و /).forEach((name) => {
        const tidy = name.trim().replace(/[.!؟?]+$/, "");
        if (tidy && tidy.length <= 60 && !names.some((other) => other.toLowerCase() === tidy.toLowerCase())) names.push(tidy);
      }));
      return names.length ? el("div", { class: "supp-part" },
        el("h3", { class: "with-icon" }, icon("search"), "Names friends didn't find"),
        el("div", { class: "chips" }, names.slice(0, 40).map((name) => button({ class: "chip", dir: "auto", translate: "no", onClick: () => kit.go(name) }, name)))) : null;
    }

    function stars(count) {
      return el("span", { class: "stars", role: "img", "aria-label": tf("{1} of 5 stars", count) },
        [1, 2, 3, 4, 5].map((n) => el("span", { class: n <= count ? "star on" : "star", "aria-hidden": "true" }, icon("star"))));
    }

    function feedbackItem(item) {
      const line = (label, value) => (value ? el("p", { class: "report-text" }, el("strong", { text: label }), " ", el("bdi", { translate: "no", text: value })) : null);
      const pick = (label, value) => (value ? el("p", { class: "report-text" }, el("strong", { text: label }), " ", el("span", { text: value })) : null);
      return el("article", { class: "card report-card" },
        el("div", { class: "report-head" },
          item.stars ? stars(item.stars) : null,
          item.from ? el("strong", { dir: "auto", translate: "no", text: item.from }) : null,
          el("span", { class: "small-print", text: kit.niceDate(item.at.slice(0, 10)) + (item.version ? ` · Tabella ${item.version}` : "") })),
        pick("Found the medicine:", WORDS.found[item.found]),
        line("Not found:", item.missing),
        line("Liked:", item.liked),
        line("To change:", item.change),
        pick("Would use it again:", WORDS.again[item.again]),
        line(item.stars ? "Also wrote:" : "Wrote:", item.more),
        el("div", { class: "form-actions" }, button({ class: "btn small ghost", onClick: () => removeItem(item) }, icon("trash"), "Remove")));
    }

    async function removeItem(item) {
      if (!window.confirm(t("Remove this feedback?"))) return;
      try {
        const result = await api.post("/api/share/remove", { id: item.id });
        data = Object.assign({}, data, { feedback: result.feedback, summary: result.summary });
        if (state.start) state.start.feedback = data.summary.total;
        renderShare();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function exportAll() {
      try {
        const result = await api.post("/api/share/export");
        if (result.file) {                              // the website: save or share it from the phone
          if (await kit.saveFile(result.file) === "saved") toast(`Saved: ${result.file.name}`, "good");
          return;
        }
        toast(`Saved in Downloads: ${result.saved.split("/").pop()}`, "good");
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // ---------- #/feedback: a friend's answers ----------

    function openFeedback() {
      kit.showView("feedbackView");
      document.title = `${t("Send feedback")} · Tabella`;
      const answers = {};
      const area = (label, hint, key) => {
        const box = el("textarea", { class: "text-input", rows: "2", maxlength: "400", dir: "auto", onInput: () => { answers[key] = box.value; } });
        return field(label, box, hint);
      };
      const problem = el("div");
      const rating = el("div", { class: "rate-row", role: "radiogroup", "aria-labelledby": "rate-label" },
        [1, 2, 3, 4, 5].map((n) => el("label", { class: "rate" },
          el("input", { type: "radio", name: "stars", value: String(n), class: "visually-hidden", "aria-label": tf("{1} of 5 stars", n), onChange: () => {
            answers.stars = n;
            rating.querySelectorAll(".rate").forEach((node, index) => node.classList.toggle("on", index < n));
            fill(problem);
          } }), icon("star"))));
      const done = el("div", { "aria-live": "polite" });
      fill($("#feedbackMain"),
        head("Send feedback", "Six short questions. Your answers become a message that you send back in the chat where you got Tabella."),
        el("section", { class: "card" }, el("form", { class: "dialog-form", onSubmit: async (event) => {
          event.preventDefault();
          try {
            const result = await api.post("/api/share/text", { answers, language: ARABIC ? "ar" : "en" });
            fill(problem);
            fill(done, answerCard(result.text));
            done.scrollIntoView({ behavior: "smooth", block: "start" });
          } catch (error) {
            fill(problem, note("danger", "", error.message));
          }
        } },
          el("div", { class: "field" }, el("span", { class: "field-label", id: "rate-label", text: "How do you like Tabella?" }), rating),
          choices("found", "Did you find the medicine or supplement you looked for?", FOUND, (key) => { answers.found = key; }),
          area("Which names did you not find? (optional)", "", "missing"),
          area("What did you like? (optional)", "", "liked"),
          area("What should change? (optional)", "", "change"),
          choices("again", "Would you use it again?", AGAIN, (key) => { answers.again = key; }),
          el("p", { class: "small-print", text: "Please don't write names, illnesses or other private details." }),
          problem,
          el("div", { class: "form-actions" }, el("button", { class: "btn primary", type: "submit" }, icon("check"), "Make my message")))),
        done);
    }

    function answerCard(text) {
      return el("section", { class: "card" },
        el("h2", { class: "with-icon" }, icon("check"), "Your message is ready"),
        el("p", { text: "Send it to the friend who gave you Tabella. Nothing is sent until you press Send in your messages app." }),
        el("pre", { class: "answer-text", dir: ARABIC ? "rtl" : "ltr", translate: "no", text }),
        sendButtons(() => text));
    }

    // ---------- the block on the home screen ----------

    // On the website it asks for feedback first: most people there got it from a friend. On the Mac, sharing is first.
    function fillHome(start) {
      const box = $("#friendsBlock");
      if (!box) return;
      const guest = kit.WEB, count = (start && start.feedback) || 0;
      const give = el("a", { class: guest ? "btn primary" : "btn", href: "#/feedback" }, icon("chat"), "Send feedback");
      const share = el("a", { class: guest ? "btn" : "btn primary", href: "#/share" }, icon("upload"), "Share with friends");
      fill($("#friendsText"),
        el("h2", { id: "friendsTitle", text: guest ? "What do you think of Tabella?" : "Share Tabella with friends" }),
        el("p", { class: "block-note", text: guest ? "Answer a few short questions, and send them to the friend who gave you this app."
          : "Send the app by message, then collect what your friends think." }));
      fill($("#friendsActions"), guest ? [give, share]
        : [share, count ? el("a", { class: "btn", href: "#/share" }, icon("users"), `Friends' feedback (${count})`) : null]);
      box.hidden = false;
    }

    function open(place) {
      return place[0] === "feedback" ? openFeedback() : openShare();
    }

    return { views: ["share", "feedback"], open, fillHome };
  };
})();
