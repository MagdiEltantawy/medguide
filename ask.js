/* Tabella: Ask, the AI helper (version 5).
 *
 *   #/ask              a general question
 *   #/ask/<person>     a question about one person's medicines
 *
 * The question goes to the Mac (server.py), which asks Claude (ai.py) with the person's medicines,
 * the interaction check and a few lines of the US labels. The person's name is never sent.
 * The chat is kept only on this screen: it is gone when the app is closed.
 *
 * Before the first question, the person reads what is sent and turns the helper on (version 5.4).
 * A monthly spending limit stops it when it is used up; a pharmacist can change the limit, or allow
 * the helper only in pharmacist mode.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.ask = function (kit) {
    const { $, el, button, fill, icon, note, loading, errorNote, api, t, tf } = kit;
    // The app's own words that can stand in an answer (a refusal, no answer, or a note that it was cut short),
    // shown in the chosen language. Claude's own words are shown as Claude wrote them.
    const OWN_WORDS = ["Claude can't answer this question. Please ask your pharmacist or doctor.",
      "Claude gave no answer. Please try again.", "(The answer was cut short. Try a shorter question.)"];
    function ownWords(text) {
      const parts = text.split("\n\n");
      const last = parts.length - 1;
      if (OWN_WORDS.includes(parts[last])) parts[last] = t(parts[last]);
      return parts.join("\n\n");
    }
    const EXAMPLES = {
      person: ["Can I take Panadol with these medicines?", "What should I do if a dose is missed?",
        "Which of these should be taken with food?", "متى أفضل وقت لأخذ هذه الأدوية؟"],
      general: ["What is the difference between paracetamol and ibuprofen?", "How should insulin pens be stored?",
        "ما هي أعراض انخفاض السكر؟"],
    };
    const chat = { person: "", turns: [], busy: false, status: null, people: [] };

    function command(text) { return el("code", { class: "command" }, text); }

    async function open(place) {
      kit.showView("askView");
      document.title = `${t("Ask")} · Tabella`;
      const person = place[1] || "";
      if (person !== chat.person && !chat.busy) {
        chat.person = person;
        chat.turns = [];
      }
      if (!chat.status) fill($("#askMain"), loading("Loading ..."));
      try {
        const [status, family] = await Promise.all([api.get("/api/ai/status"), api.get("/api/family")]);
        chat.status = status;
        chat.people = family.profiles;
      } catch (error) {
        fill($("#askMain"), errorNote(error.message, () => open(place)));
        return;
      }
      if (chat.person && !chat.people.some((item) => item.id === chat.person)) chat.person = "";
      render();
    }

    function render() {
      const status = chat.status;
      const access = status.access || { consent: null, allowed: true, who: "everyone", spending: null };
      const ready = status.installed && access.consent && access.allowed;
      const person = chat.people.find((item) => item.id === chat.person);
      const question = el("textarea", { class: "text-input ask-box", rows: "3", maxlength: "1000", dir: "auto",
        "aria-label": "Your question",
        placeholder: person ? `Ask about ${person.name}'s medicines, in Arabic or English` : "Ask about medicines, in Arabic or English" });
      const send = el("button", { class: "btn primary", type: "submit", disabled: !ready || chat.busy }, icon("chat"),
        chat.busy ? "Asking ..." : "Ask");
      question.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); ask(question.value); }
      });
      fill($("#askMain"),
        el("div", { class: "med-head" },
          el("a", { class: "back-btn", href: "#/" }, icon("arrow-left"), "Home"),
          el("div", { class: "fam-title-row" }, el("h1", { text: "Ask about medicines" }),
            el("span", { class: "badge info" }, icon("chat"), "AI helper")),
          el("p", { class: "med-sub", text: "Answers from Claude, using the medicines you saved, their US labels and the app's interaction check." })),
        statusNote(status),
        status.installed && !access.consent ? consentCard(status) : null,
        status.installed && access.consent && !access.allowed ? note("info", "Only a pharmacist can use the AI helper on this Mac", [
          "A pharmacist chose this under AI settings. Unlock pharmacist mode to ask."],
        [button({ class: "btn small primary", onClick: async () => {
          if (kit.hooks.unlock && await kit.hooks.unlock("unlock", "")) open(["ask", chat.person]);
        } }, icon("unlock"), "Unlock pharmacist mode")]) : null,
        peoplePicker(),
        el("div", { class: "chat", "aria-live": "polite" }, chat.turns.map(turnView)),
        el("form", { class: "ask-form", onSubmit: (event) => { event.preventDefault(); ask(question.value); } },
          question,
          el("div", { class: "ask-actions" }, send,
            chat.turns.length && !chat.busy ? button({ class: "btn ghost small", onClick: () => { chat.turns = []; render(); } }, icon("refresh"), "New chat") : null,
            el("span", { class: "small-print", text: kit.TOUCH ? "" : "⌘ + Enter also asks." }))),
        chat.turns.length ? null : el("div", { class: "chips", "aria-label": "Example questions" },
          (person ? EXAMPLES.person : EXAMPLES.general).map((text) =>
            button({ class: "chip", dir: "auto", onClick: () => { question.value = t(text); question.focus(); } }, text))),
        el("p", { class: "source-note" }, icon("shield"), el("span", {
          text: "Claude can make mistakes. It doesn't replace your pharmacist or doctor, and it never changes a dose. " +
            `In an emergency, call ${status.emergency || "your local emergency number"}. What is sent: the question, the chosen person's medicines ` +
            "(names, doses and times), what the interaction check found and a few lines of the US labels. " +
            "Never the person's name, your notes or the photos.",
        })));
      if (access.consent) $("#askMain").append(settingsBox(access));
      if (!chat.busy && !kit.TOUCH && ready) question.focus();
    }

    // Before the first question: what is sent, to whom, and that the answers can be wrong.
    function consentCard(status) {
      const agree = el("input", { type: "checkbox" });
      const problem = el("div");
      return el("section", { class: "card consent-card" },
        el("h2", { class: "with-icon" }, icon("shield"), "Before you use the AI helper"),
        el("ul", { class: "know-list" },
          el("li", {}, icon("info"), el("span", { text: "Your question goes to Claude, an AI made by Anthropic, a company in the USA." })),
          el("li", {}, icon("info"), el("span", { text: "With it go the chosen person's medicines (names, ingredients, doses and times), what the interaction check found, and a few lines of the US labels." })),
          el("li", {}, icon("info"), el("span", { text: "When you put a label into Arabic, only that label's text is sent." })),
          el("li", {}, icon("check"), el("span", { text: "Never anyone's name, your notes, or the photos." })),
          el("li", {}, icon("alert"), el("span", { text: "Claude can be wrong. Its answers don't replace your pharmacist or doctor, and it never changes a dose." })),
          el("li", {}, icon("alert"), el("span", { text: `Not for emergencies: call ${status.emergency || "997"}.` }))),
        el("label", { class: "check-line" }, agree,
          el("span", { text: "I read this. I understand that Claude's answers can be wrong, and I will check with a pharmacist or doctor before acting on them." })),
        problem,
        el("div", { class: "form-actions" },
          button({ class: "btn primary", onClick: async () => {
            try {
              const result = await api.post("/api/ai/consent", { allowed: true, understood: agree.checked });
              chat.status.access = result.access;
              render();
            } catch (error) {
              fill(problem, note("danger", "", error.message));
            }
          } }, icon("check"), "Turn on the AI helper"),
          el("a", { class: "btn ghost", href: "#/privacy" }, "Privacy notice")),
        el("p", { class: "small-print", text: "You can turn it off any time, under AI settings below or on the Privacy screen." }));
    }

    function money(value) {
      return value === null || value === undefined ? "" : `US$${Number(value).toFixed(2)}`;
    }

    function spendingLine(spending) {
      if (!spending) return "";
      const limit = spending.limitDollars;
      const used = spending.translated
        ? tf("This month: {1} ({2} and {3})", money(spending.spent), kit.plural(spending.questions, "answer"),
          kit.plural(spending.translated, "label text"))
        : tf("This month: {1} ({2})", money(spending.spent), kit.plural(spending.questions, "answer"));
      return limit === null ? tf("{1} (no limit).", used)
        : tf("{1} of the {2} limit. It starts again on {3}.", used, money(limit), kit.niceDate(spending.restarts));
    }

    // The AI helper's settings: the monthly limit, who may use it, and turning it off.
    function settingsBox(access) {
      const limits = [["1", "$1"], ["2", "$2"], ["5", "$5"], ["10", "$10"], ["20", "$20"], ["none", "No limit"]];
      const segmented = (label, options, value, onPick) => el("div", { class: "segmented", role: "radiogroup", "aria-label": label },
        options.map(([key, text]) => button({ role: "radio", "aria-checked": String(key === value), onClick: () => onPick(key) }, text)));
      const save = async (change) => {
        if (await kit.saveSetting(change)) open(["ask", chat.person]);
      };
      return el("details", { class: "card ai-settings" },
        el("summary", {}, icon("sliders"), " AI settings ", el("span", { class: "small-print", text: spendingLine(access.spending) })),
        el("div", { class: "field" }, el("span", { class: "field-label", text: "Monthly spending limit" }),
          segmented("Monthly spending limit", limits, access.spending ? access.spending.limit : "5", (key) => save({ aiLimit: key })),
          el("span", { class: "field-hint", text: "When this month's spending reaches the limit, the helper stops answering and translating until the 1st of next month. Billing is on your Claude Console account." })),
        el("div", { class: "field" }, el("span", { class: "field-label", text: "Who may use it" }),
          segmented("Who may use it", [["everyone", "Everyone"], ["pharmacist", "Only a pharmacist"]], access.who, (key) => save({ aiWho: key })),
          el("span", { class: "field-hint", text: "Once pharmacist mode is set up, only a pharmacist can change these settings." })),
        el("div", { class: "field" }, el("span", { class: "field-label", text: "Label text in Arabic" }),
          segmented("Label text in Arabic", [["ask", "Ask first"], ["auto", "Translate automatically"]],
            kit.state.settings.translateAuto ? "auto" : "ask", (key) => save({ translateAuto: key === "auto" })),
          el("span", { class: "field-hint", text: "In Arabic, Claude can put the US label's own words into Arabic: a machine translation, kept on this Mac so each text is paid for once. Automatically: a label's Overview, and each section you open, without asking first." })),
        el("div", { class: "form-actions" },
          button({ class: "btn small danger", onClick: async () => {
            try {
              const result = await api.post("/api/ai/consent", { allowed: false });
              chat.status.access = result.access;
              chat.turns = [];
              render();
              kit.toast("The AI helper is off.", "good");
            } catch (error) {
              kit.toast(error.message, "bad");
            }
          } }, icon("ban"), "Turn the AI helper off")));
    }

    function statusNote(status) {
      if (status.web) {                        // the iPhone edition never sends anything to Claude
        return note("info", "The AI helper is in the Mac app", [
          "The iPhone edition has no AI helper: an AI key must never sit on a public website. " +
          "Use Ask in the Mac app, or ask your pharmacist."]);
      }
      if (status.outdated) {                  // installed, but older than this version needs
        return note("warn", "The AI helper's part needs an update", [
          "This version of Tabella needs a newer anthropic part. In Terminal on your Mac:",
          el("p", {}, "1. Update it: ", command(status.install)),
          "2. Close Tabella and start it again.",
        ]);
      }
      if (!status.installed) {
        return note("warn", "The AI helper needs one more part", [
          "It uses Claude, Anthropic's AI. To turn it on, in Terminal on your Mac:",
          el("p", {}, "1. Install it: ", command(status.install)),
          el("p", {}, "2. Sign in once: ", command(status.signIn),
            " (it opens the web browser; it is a Claude Console account, separate from claude.ai)"),
          "3. Close Tabella and start it again.",
        ]);
      }
      const spending = status.access && status.access.consent ? spendingLine(status.access.spending) : "";
      return el("p", { class: "small-print ai-status" }, icon("info"), ` Uses Claude (${status.model}). `,
        status.keySet ? "An API key is set. "
          : el("span", {}, "If you haven't signed in yet, run ", command(status.signIn), " in Terminal on your Mac. "),
        "Each answer shows what it cost, usually a few US cents. ", spending);
    }

    function peoplePicker() {
      const chip = (id, text, person) => el("a", { class: "chip", href: id ? `#/ask/${id}` : "#/ask",
        "aria-current": chat.person === id ? "page" : null },
      person ? el("span", { class: `dot c-${person.color}`, "aria-hidden": "true" }) : icon("globe"), el("bdi", { text }));
      return el("div", { class: "ask-about" }, el("span", { class: "field-label", text: "About" }),
        el("div", { class: "chips" }, chip("", "A general question"),
          chat.people.map((person) => chip(person.id, `${person.name}'s medicines`, person))));
    }

    function turnView(turn) {
      return el("div", { class: "turn" },
        el("div", { class: "bubble question", dir: "auto", translate: "no", text: turn.q }),
        turn.pending ? el("div", { class: "bubble answer" }, loading("Claude is thinking. This can take up to a minute ..."))
          : el("div", { class: `bubble answer${turn.error ? " error" : ""}` },
            turn.error ? icon("alert") : null,
            turn.error ? null : el("p", { class: "ai-label" }, icon("chat"), "AI answer: it can be wrong. Check with your pharmacist before you act on it."),
            el("div", { class: "answer-text", dir: "auto", translate: turn.error ? null : "no", text: turn.a }),
            turn.error ? null : el("div", { class: "answer-meta" },
              el("span", { text: `About $${turn.cost.toFixed(3)} · ${turn.tokens[0].toLocaleString("en")} + ${turn.tokens[1].toLocaleString("en")} tokens` }),
              kit.reportButton({ kind: "ai", ref: turn.a.slice(0, 200), title: `AI answer to: ${turn.q}`.slice(0, 200) }, "Report this answer"),
              el("details", {}, el("summary", { text: "What was sent to Claude" }), el("pre", { class: "sent", translate: "no", text: turn.sent })))));
    }

    async function ask(text) {
      const question = String(text || "").trim();
      if (!question || chat.busy) return;
      const history = chat.turns.filter((turn) => turn.a && !turn.error).slice(-4).map((turn) => ({ q: turn.q, a: turn.a }));
      const turn = { q: question, a: "", pending: true };
      const about = chat.person;
      chat.turns.push(turn);
      chat.busy = true;
      render();
      try {
        const answer = await api.post("/api/ai/ask", { profile: about || undefined, question, history });
        Object.assign(turn, { a: ownWords(answer.answer.replace(/\*\*(.+?)\*\*/g, "$1")), cost: answer.cost,
          tokens: [answer.inputTokens, answer.outputTokens], sent: answer.sent });
        if (answer.spending && chat.status.access) chat.status.access.spending = answer.spending;
      } catch (error) {
        Object.assign(turn, { a: error.message, error: true });
      } finally {
        turn.pending = false;
        chat.busy = false;
        if (location.hash.startsWith("#/ask")) render();
      }
    }

    return { views: ["ask"], open };
  };
})();
