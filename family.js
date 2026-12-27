/* Tabella: the family screens (version 5).
 *
 *   #/today                                     today's doses for the whole family, with a tick for each
 *   #/family                                    the family list
 *   #/family/add                                "Add to My medicines" from a medicine's page: who is it for?
 *   #/family/<person>                           one person: medicines, calendar alerts, interactions
 *   #/family/<person>/add                       add a medicine
 *   #/family/<person>/m/<medicine>              one medicine: photos and details
 *   #/family/<person>/m/<medicine>/edit         change it
 *   #/family/<person>/check/<medicine>/<0800>   check the box (or the pill) with the camera before taking it
 *   #/family/<person>/interactions              the interaction check: what to avoid, and how
 *
 * app.js gives this file its helpers ("kit") and calls open() when the address starts with #/today or #/family.
 * Like app.js, text is always placed with textContent, never as HTML. Everything is saved on the Mac.
 */
(function () {
  "use strict";

  const parts = (window.MedGuideParts = window.MedGuideParts || {});

  parts.family = function (kit) {
    const { $, el, button, fill, icon, note, errorNote, loading, toast, api, plural, debounce, niceDate, t, tf, bidi } = kit;
    // Dates: Arabic month and day names, with the numbers 0-9 and the usual (Gregorian) calendar.
    const LOCALE = kit.ARABIC ? "ar-u-ca-gregory-nu-latn" : "en-GB";
    const ENGLISH = kit.ARABIC ? { translate: "no", lang: "en", dir: "ltr" } : {};   // the US label's own words stay in English

    const STATUS = {
      taken: ["ok", "Taken"], skipped: ["", "Skipped"], missed: ["danger", "Missed"],
      late: ["warn", "Late"], due: ["primary", "Due now"], later: ["", "Later"],
    };
    const DAY_WORDS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

    // Which days a medicine is taken: the server says it in English (daysText); in Arabic, say it from the days.
    function daysWords(med) {
      const days = med.days || {};
      if (!kit.ARABIC || !days.kind) return med.daysText;
      if (days.kind === "weekdays") {
        const full = kit.I18N.days || [];                 // Sunday first: "الأحد", "الاثنين" ...
        const chosen = Object.keys(DAY_WORDS).filter((day) => (days.days || []).includes(day))
          .map((day) => full[["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(day)] || t(DAY_WORDS[day]));
        return chosen.length === 1 ? tf("Once a week, on {1}", chosen[0]) : tf("On {1}", chosen.join("، "));
      }
      if (days.kind === "every") return Number(days.every) === 2 ? t("Every other day") : tf("Every {1} days", Number(days.every));
      return t("Every day");
    }
    const LEVEL_TONE = { avoid: "danger", duplicate: "danger", caution: "warn", space: "info", label: "" };
    const DOSE_CHIPS = ["½ tablet", "1 tablet", "2 tablets", "1 capsule", "5 ml", "10 ml", "1 puff", "2 puffs", "1 injection"];
    const TIME_PRESETS = [
      ["Once a day", ["08:00"]], ["Twice a day", ["08:00", "20:00"]], ["3 times a day", ["08:00", "14:00", "20:00"]],
      ["4 times a day", ["06:00", "12:00", "18:00", "22:00"]], ["Only when needed", []],
    ];
    const fam = { data: null, seq: 0, todayDate: "", only: "", todayData: null, todaySeen: "", timer: 0, busy: false };

    // ---------- small helpers ----------

    function here() {
      return location.hash.replace(/^#\/?/, "").split("?")[0].split("/").map((part) => {
        try { return decodeURIComponent(part); } catch (error) { return ""; }
      });
    }
    async function rerender() {                    // show the same screen again, at the same place
      const top = window.scrollY;
      await open(here());
      window.scrollTo(0, top);
    }
    const photoUrl = kit.photoUrl;     // the Mac's /photos/... address, or (web edition) the photo kept on this phone
    function only(params) {                       // leave out empty values
      const out = {};
      for (const [key, value] of Object.entries(params)) if (value) out[key] = value;
      return out;
    }
    function findPerson(id) { return ((fam.data && fam.data.profiles) || []).find((person) => person.id === id) || null; }
    function findMedicine(person, id) { return (person && person.medicines.find((med) => med.id === id)) || null; }
    async function loadFamily() { fam.data = await api.get("/api/family"); return fam.data; }

    const niceName = kit.niceName;          // "PANADOL EXTRA" -> "Panadol Extra"
    function shiftDate(text, days) {
      const [y, m, d] = text.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
    }
    function longDate(text) {
      const [y, m, d] = text.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE,
        { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    }
    function command(text) { return el("code", { class: "command" }, text); }

    function avatar(person, size) {
      const first = Array.from((person.name || "?").trim())[0] || "?";
      return el("span", { class: `avatar c-${person.color || "teal"}${size ? " " + size : ""}`, "aria-hidden": "true", text: first.toUpperCase() });
    }
    function who(person) {                        // a name with the person's colour
      return el("span", { class: "who" }, el("span", { class: `dot c-${person.color || "teal"}`, "aria-hidden": "true" }),
        el("bdi", { text: person.name || person.person || "" }));
    }
    function pillPhoto(medicine, size) {
      const name = medicine && medicine.photos && (medicine.photos.pill || medicine.photos.box);
      const cls = `pill-photo${size ? " " + size : ""}`;
      const blank = () => el("span", { class: cls + " empty", "aria-hidden": "true" }, icon("pill"));
      if (!name) return blank();
      const img = el("img", { class: cls, src: photoUrl(name), alt: `Photo of ${medicine.name}`, loading: "lazy" });
      img.addEventListener("error", () => img.replaceWith(blank()), { once: true });
      return img;
    }
    function pageHead(title, back, sub, actions, lead) {
      return el("div", { class: "med-head" },
        back ? el("a", { class: "back-btn", href: back[0] }, icon("arrow-left"), back[1]) : null,
        el("div", { class: "fam-title-row" }, lead || null, el("h1", { dir: "auto", text: title }),
          actions ? el("div", { class: "fam-actions" }, actions) : null),
        sub ? el("p", { class: "med-sub" }, sub) : null);
    }
    function segmented(label, options, value, onChange) {
      const group = el("div", { class: "segmented", role: "radiogroup", "aria-label": label });
      for (const [key, text] of options) {
        group.append(button({ role: "radio", "aria-checked": String(key === value), onClick: (event) => {
          Array.from(group.children).forEach((node) => node.setAttribute("aria-checked", String(node === event.currentTarget)));
          onChange(key);
        } }, text));
      }
      return group;
    }

    // A box over the page (closes with Escape, the X, or a click outside it).
    function dialog(title, body) {
      const last = document.activeElement;
      const onKey = (event) => { if (event.key === "Escape") close(); };
      const box = el("div", { class: "modal" },
        el("div", { class: "modal-box", role: "dialog", "aria-modal": "true", "aria-label": title },
          el("div", { class: "modal-head" }, el("h2", { text: title }),
            button({ class: "icon-btn", "aria-label": "Close", onClick: () => close() }, icon("x"))),
          el("div", { class: "modal-body" }, body)));
      function close() {
        box.remove();
        document.removeEventListener("keydown", onKey);
        if (last && last.focus) last.focus();
      }
      box.addEventListener("click", (event) => { if (event.target === box) close(); });
      document.addEventListener("keydown", onKey);
      document.body.append(box);
      return close;
    }

    function showPhoto(src, alt) {
      const onKey = (event) => { if (event.key === "Escape") close(); };
      const box = el("div", { class: "photo-view", role: "dialog", "aria-modal": "true", "aria-label": alt },
        el("img", { src, alt }), button({ class: "icon-btn photo-close", "aria-label": "Close" }, icon("x")));
      function close() { box.remove(); document.removeEventListener("keydown", onKey); }
      box.addEventListener("click", close);
      document.addEventListener("keydown", onKey);
      document.body.append(box);
      box.querySelector("button").focus();
    }

    // ---------- photos from the camera ----------

    // iPhone: opens the camera. Mac: choose a picture. The photo is made smaller, then sent as a JPEG.
    function pickPhoto(maxSide, quality) {
      return new Promise((resolve, reject) => {
        const old = document.querySelector(".file-pick");
        if (old) old.remove();
        const input = el("input", { type: "file", accept: "image/*", capture: "environment", class: "file-pick",
          tabindex: "-1", "aria-hidden": "true" });
        input.addEventListener("change", () => {
          const file = input.files && input.files[0];
          input.remove();
          if (!file) { resolve(null); return; }
          shrink(file, maxSide, quality).then(resolve, reject);
        }, { once: true });
        document.body.append(input);
        input.click();
      });
    }

    function photoBytes(dataUrl) {
      return Uint8Array.from(atob(String(dataUrl).slice(String(dataUrl).indexOf(",") + 1)), (c) => c.charCodeAt(0));
    }

    function shrink(file, maxSide, quality) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("That photo could not be read. Please try again."));
        reader.onload = () => {
          const image = new Image();
          image.onerror = () => reject(new Error("That file is not a photo the app can open. Take the photo again, or choose a JPEG or PNG picture."));
          image.onload = () => {
            const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", quality));
          };
          image.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    // ================= Today =================

    function dayLabel(data) {
      if (data.isToday) return "Today";
      if (data.date === shiftDate(data.today, -1)) return "Yesterday";
      return longDate(data.date);
    }

    async function openToday() {
      kit.showView("todayView");
      document.title = `${t("Today")} · Tabella`;
      const main = $("#todayMain");
      const seq = ++fam.seq;
      if (!fam.todayData) fill(main, loading("Loading today's medicines ..."));
      try {
        const data = await api.get("/api/today", only({ date: fam.todayDate, profile: fam.only }));
        if (seq !== fam.seq) return;
        renderToday(data);
      } catch (error) {
        if (seq !== fam.seq) return;
        fill(main, errorNote(error.message, openToday));
      }
      tick();
    }

    // "Due" becomes "late" as time goes by, so the list is checked again every minute.
    function tick() {
      clearInterval(fam.timer);
      fam.timer = setInterval(() => {
        if (!location.hash.startsWith("#/today")) { clearInterval(fam.timer); return; }
        if (document.hidden || fam.busy) return;
        api.get("/api/today", only({ date: fam.todayDate, profile: fam.only })).then((data) => {
          if (location.hash.startsWith("#/today") && !fam.busy) renderToday(data, true);
        }, () => {});
      }, 60000);
    }
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && location.hash.startsWith("#/today") && !fam.busy) openToday();
    });

    function moveDay(step) {
      const data = fam.todayData;
      if (!data) return;
      const next = step === 0 ? "" : shiftDate(data.date, step);
      fam.todayDate = next && next < data.today ? next : "";
      openToday();
    }

    function renderToday(data, quiet) {
      const seen = JSON.stringify([data.date, data.only, data.doses, data.whenNeeded, data.people, data.medicines]);
      if (quiet && seen === fam.todaySeen) return;           // nothing changed: leave the screen alone
      fam.todaySeen = seen;
      fam.todayData = data;
      fam.todayDate = data.isToday ? "" : data.date;
      const head = el("div", { class: "today-head" },
        el("div", { class: "head-text" },
          el("h1", { text: dayLabel(data) }),
          el("p", { class: "med-sub", text: data.isToday ? longDate(data.date) : "You can still tick the doses of this day." })),
        el("div", { class: "day-nav" },
          button({ class: "icon-btn", "aria-label": "The day before", title: "The day before", onClick: () => moveDay(-1) }, icon("prev")),
          data.isToday ? null : button({ class: "btn small", onClick: () => moveDay(0) }, "Back to today"),
          button({ class: "icon-btn", "aria-label": "The next day", title: "The next day", disabled: data.isToday, onClick: () => moveDay(1) }, icon("next"))));
      if (!data.people.length) {
        fill($("#todayMain"), head, el("div", { class: "empty" }, icon("users", "big-icon"),
          el("h3", { text: "Add your family first" }),
          el("p", { text: "Make a profile for each person and add their medicines with their times. Their doses will show here, ready to tick." }),
          el("a", { class: "btn primary", href: "#/family" }, icon("plus"), "Add a person")));
        return;
      }
      fill($("#todayMain"), head, peopleFilter(data), daySummary(data), reminderCard(data.today), doseGroups(data), neededList(data),
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: kit.STORE ? "“Check first” uses the camera to make sure it is the right box before it is taken."
            : "Alerts on your phone: open a person in Family and choose “Add alerts to Calendar”. " +
            "“Check first” uses the camera to make sure it is the right box before it is taken.",
        })));
    }

    // ---------- reminders: the App Store edition's notifications from the iPhone itself (native.js) ----------

    const NOTIFICATIONS_OFF = "Notifications are off for Tabella. Turn them on in the iPhone's Settings › Notifications › " +
      "Tabella, then come back.";

    // "2026-12-16T20:00" -> "today at 20:00", "tomorrow at 08:00", or "Friday, 18 December at 08:00".
    function reminderWhen(at, today) {
      const day = at.slice(0, 10), time = at.slice(11, 16);
      if (day === today) return tf("today at {1}", time);
      if (day === shiftDate(today, 1)) return tf("tomorrow at {1}", time);
      return tf("{1} at {2}", longDate(day), time);
    }

    function reminderCard(today) {
      if (!kit.STORE) return null;
      const body = el("div", { class: "rc-body" });
      fillReminders(body, today);
      return el("section", { class: "card reminder-card", "aria-live": "polite" },
        el("h3", { class: "with-icon", "aria-level": "2" }, icon("bell"), "Reminders on this iPhone"), body);
    }

    async function fillReminders(body, today) {
      const native = kit.NATIVE;
      if (!native) {
        fill(body, el("p", { class: "small-print", text: "Reminders come from the iPhone app, not from a web browser." }));
        return;
      }
      let status = null;
      try {
        status = await native.reminders.status();
      } catch (error) { /* said below */ }
      if (!body.isConnected) return;
      if (!status) {
        fill(body, el("p", { class: "small-print", text: "The reminders could not be checked. Close Tabella and open it again." }));
        return;
      }
      const again = () => fillReminders(body, today);
      if (!status.on) {
        const on = button({ class: "btn primary", onClick: async () => {
          if (on.getAttribute("aria-busy")) return;        // (not "disabled": that would take VoiceOver's place away)
          on.setAttribute("aria-busy", "true");
          try {
            const result = await native.reminders.turnOn();
            if (result.allowed === "denied") toast(NOTIFICATIONS_OFF, "bad");
            else if (result.error) toast(result.error, "bad");
            else if (result.ok) toast("Reminders are on.", "good");
          } catch (error) {
            toast(error.message, "bad");
          }
          again();
        } }, icon("bell"), "Turn on reminders");
        fill(body, el("p", { text: "Get a notification at each medicine time, even when Tabella is closed." }),
          el("div", { class: "action-row", dataset: { place: "reminders" } }, on));
        return;
      }
      const names = el("input", { type: "checkbox", checked: status.names, onChange: async () => {
        try {
          await native.reminders.showNames(names.checked);
        } catch (error) {
          toast(error.message, "bad");
        }
        again();
      } });
      const off = button({ class: "btn small", onClick: async () => {
        if (off.getAttribute("aria-busy")) return;
        off.setAttribute("aria-busy", "true");
        try {
          await native.reminders.turnOff();
          toast("Reminders are off.", "good");
        } catch (error) {
          toast(error.message, "bad");
        }
        again();
      } }, "Turn off reminders");
      let state;
      if (status.allowed !== "granted") state = note("warn", "", NOTIFICATIONS_OFF);
      else if (!status.count) state = el("p", { text: "On. No medicine times are coming up: give the medicines their times in Family." });
      else {
        state = [el("p", {}, icon("check"), " ", el("span", { text: tf("On. The next reminder: {1}.", reminderWhen(status.next, today)) })),
          el("p", { class: "small-print", text: tf("Set until {1}. Open Tabella before then to set the next ones.", reminderWhen(status.last, today)) })];
      }
      fill(body, state,
        el("label", { class: "switch" }, names, el("span", { class: "switch-ui", "aria-hidden": "true" }), "Show medicine names in the reminders"),
        el("p", { class: "small-print", text: "Off: a reminder says only whose medicines are due. Anyone who can see this iPhone's screen can read a reminder." }),
        el("div", { class: "action-row", dataset: { place: "reminders" } }, off));
    }

    function peopleFilter(data) {
      if (data.people.length < 2) return null;
      const chip = (id, text, person) => button({ class: "chip", "aria-pressed": String(fam.only === id),
        onClick: () => { fam.only = id; openToday(); } },
      person ? el("span", { class: `dot c-${person.color}`, "aria-hidden": "true" }) : icon("users"), el("bdi", { text }));
      return el("div", { class: "chips", role: "group", "aria-label": "Whose medicines" },
        chip("", "Everyone"), data.people.map((person) => chip(person.id, person.name, person)));
    }

    function daySummary(data) {
      const counts = data.counts;
      if (!counts.total) return null;
      const next = counts.next && data.medicines[counts.next.medicine];
      const nextWho = counts.next && data.people.find((person) => person.id === counts.next.profile);
      const share = Math.round((100 * counts.taken) / counts.total);
      return el("div", { class: "card today-summary" },
        el("div", { class: "ring", style: `--share:${share}`, role: "img", "aria-label": `${counts.taken} of ${counts.total} doses taken` },
          el("span", { text: `${counts.taken}/${counts.total}` })),
        el("div", { class: "ts-text" },
          el("strong", { text: counts.taken === counts.total ? "All doses taken. Well done!" : `${counts.taken} of ${plural(counts.total, "dose")} taken` }),
          next ? el("p", {}, icon("clock"), ` Next: ${counts.next.time} · `, el("bdi", { text: next.name }),
            nextWho && data.people.length > 1 && !fam.only ? ` for ${nextWho.name}` : "") : null,
          counts.late ? el("p", { class: "warn-text" }, icon("alert"), " ",
            tf(data.isToday ? "{1} late" : "{1} not ticked", plural(counts.late, "dose"))) : null));
    }

    function partOfDay(time) {
      const hour = Number(time.slice(0, 2));
      return hour < 5 ? "Night" : hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : hour < 21 ? "Evening" : "Night";
    }

    function doseGroups(data) {
      if (!data.doses.length) {
        return data.whenNeeded.length ? null : el("div", { class: "empty" },
          el("h3", { text: data.isToday ? "No medicine times today" : "No medicine times on this day" }),
          el("p", { text: "Add medicines with their times on each person's page in Family." }),
          el("a", { class: "btn", href: "#/family" }, icon("users"), "Family"));
      }
      const groups = new Map();
      for (const dose of data.doses) {
        if (!groups.has(dose.time)) groups.set(dose.time, []);
        groups.get(dose.time).push(dose);
      }
      return el("div", { class: "dose-groups" }, Array.from(groups, ([time, doses]) =>
        el("section", { class: "dose-group", "aria-label": [time, t(partOfDay(time))].join(kit.ARABIC ? "، " : ", ") },
          el("h2", { class: "dose-time" }, icon("clock"), el("span", { text: time }), el("span", { class: "dt-part", text: partOfDay(time) })),
          el("div", { class: "dose-list" }, doses.map((dose) => doseCard(dose, data))))));
    }

    function checkHref(dose) { return `#/family/${dose.profile}/check/${dose.medicine}/${dose.time.replace(":", "")}`; }

    function photoButton(med) {
      const name = med.photos && (med.photos.pill || med.photos.box);
      const picture = pillPhoto(med);
      return name ? button({ class: "photo-btn", "aria-label": `Show the photo of ${med.name}`,
        onClick: () => showPhoto(photoUrl(name), med.name) }, picture) : picture;
    }

    function doseCard(dose, data) {
      const med = data.medicines[dose.medicine] || { name: "Medicine", dose: "", photos: {} };
      const [tone, word] = STATUS[dose.status] || ["", dose.status];
      const done = dose.status === "taken" || dose.status === "skipped";
      // VoiceOver reads the buttons with the medicine and its state: "Undo, button, Metformin, Skipped".
      const key = `dose-${dose.profile}-${dose.medicine}-${dose.time.replace(":", "")}`;
      const about = { "aria-describedby": `${key}-name ${key}-state` };
      return el("article", { class: `dose s-${dose.status}` },
        photoButton(med),
        el("div", { class: "dose-body" },
          el("div", { class: "dose-top" },
            el("h3", { id: `${key}-name`, dir: "auto", text: med.name }),
            el("span", { id: `${key}-state`, class: `badge ${tone}` }, dose.status === "taken" ? icon("check") : null,
              dose.status === "taken" && dose.at ? `Taken at ${dose.at}` : word),
            dose.checked ? el("span", { class: "badge ok", title: "The box was checked with the camera" }, icon("scan"), "Box checked") : null),
          el("p", { class: "dose-what", dir: "auto" }, el("strong", { text: med.dose }),
            med.strength ? ` · ${bidi(med.strength)}` : "", med.looks ? ` · ${bidi(med.looks)}` : ""),
          el("p", { class: "dose-meta" }, data.people.length > 1 ? who(dose) : null,
            med.foodText ? el("span", { class: "meta-item" }, icon("food"), med.foodText) : null),
          el("div", { class: "dose-actions", dataset: { place: key } }, done
            ? button({ class: "btn small ghost", ...about, onClick: () => markDose(dose, "clear") }, icon("replay"), "Undo")
            : [button({ class: "btn primary", ...about, onClick: () => markDose(dose, "taken") }, icon("check"), "Taken"),
              data.isToday ? el("a", { class: "btn", ...about, href: checkHref(dose) }, icon("camera"), "Check first") : null,
              button({ class: "btn ghost small", ...about, onClick: () => markDose(dose, "skipped") }, "Skip")])));
    }

    function neededList(data) {
      if (!data.whenNeeded.length) return null;
      return el("section", { class: "block" },
        el("div", { class: "block-head" }, el("h2", { text: "When needed" }),
          el("p", { class: "block-note", text: "Medicines without set times. Tick each time one is taken." })),
        el("div", { class: "dose-list" }, data.whenNeeded.map((item) => {
          const med = data.medicines[item.medicine] || { name: "Medicine", dose: "", photos: {} };
          const last = item.taken[item.taken.length - 1];
          const key = `needed-${item.profile}-${item.medicine}`;
          const about = { "aria-describedby": `${key}-name` };
          return el("article", { class: "dose s-needed" }, photoButton(med),
            el("div", { class: "dose-body" },
              el("div", { class: "dose-top" }, el("h3", { id: `${key}-name`, dir: "auto", text: med.name }),
                item.taken.length ? el("span", { class: "badge ok" }, icon("check"), plural(item.taken.length, "dose")) : null),
              el("p", { class: "dose-what", dir: "auto" }, el("strong", { text: med.dose }), med.strength ? ` · ${bidi(med.strength)}` : ""),
              el("p", { class: "dose-meta" }, data.people.length > 1 ? who(item) : null,
                item.taken.length ? el("span", { class: "meta-item" }, icon("clock"), `Taken at ${item.taken.join(", ")}`) : null),
              el("div", { class: "dose-actions", dataset: { place: key } },
                data.isToday ? button({ class: "btn primary small", ...about, onClick: () => markDose(Object.assign({}, item, { time: "now" }), "taken") },
                  icon("plus"), "Took one now") : null,
                last ? button({ class: "btn small ghost", ...about, onClick: () => markDose(Object.assign({}, item, { time: last }), "clear") },
                  icon("replay"), `Undo ${last}`) : null)));
        })));
    }

    // dose.date: "" for today. Left out: the day the Today screen shows.
    async function markDose(dose, status, checked) {
      fam.busy = true;
      try {
        const date = "date" in dose ? dose.date : (fam.todayData && fam.todayData.date) || "";
        const data = await api.post("/api/today/mark", {
          profile: dose.profile, medicine: dose.medicine, date,
          time: dose.time, status, checked: Boolean(checked), only: fam.only,
        });
        if (location.hash.startsWith("#/today")) renderToday(data);
        else {
          fam.todayData = data;
          fam.todayDate = data.isToday ? "" : data.date;
        }
        if (status === "taken") toast(`Ticked: ${(data.medicines[dose.medicine] || {}).name || "the medicine"}.`, "good");
        return true;
      } catch (error) {
        toast(error.message, "bad");
        return false;
      } finally {
        fam.busy = false;
      }
    }

    // ================= the family list =================

    async function openFamily(place) {
      kit.showView("familyView");
      const main = $("#familyMain");
      const seq = ++fam.seq;
      if (!fam.data) fill(main, loading("Loading your family ..."));
      try {
        await loadFamily();
      } catch (error) {
        if (seq !== fam.seq) return;
        fill(main, errorNote(error.message, () => openFamily(place)));
        return;
      }
      if (seq !== fam.seq) return;
      const [, personId, what, medicineId, extra] = place;
      if (!personId) return renderFamilyList();
      if (personId === "add") return renderChooser();
      const person = findPerson(personId);
      if (!person) {
        return fill(main, pageHead("Not found", ["#/family", "Family"]), note("warn", "", "That person is not in the family list any more."));
      }
      if (!what) return renderPerson(person);
      if (what === "add") return renderForm(person, null);
      if (what === "interactions") return renderInteractions(person, seq);
      if (what === "m" || what === "check") {
        const medicine = findMedicine(person, medicineId);
        if (!medicine) {
          return fill(main, pageHead(person.name, [`#/family/${person.id}`, person.name]), note("warn", "", "That medicine is not in the list any more."));
        }
        if (what === "check") return renderCheck(person, medicine, extra || "");
        if (extra === "edit") return renderForm(person, medicine);
        return renderMedicine(person, medicine);
      }
      return renderPerson(person);
    }

    function privacyNote() {
      return el("p", { class: "source-note" }, icon("shield"), el("span", {
        text: kit.WEB
          ? "Everything you add stays on this phone, in this app's own storage. Medicine names go to the FDA (and the SFDA) " +
            "only to look them up. To keep a copy, use Privacy → Save a copy."
          : "Everything you add stays on your Mac, in the app's data folder. Medicine names go to the FDA and the SFDA " +
            "only to look them up. Ask (the AI helper) sends the question and the medicines, never the person's name.",
      }));
    }

    function renderFamilyList() {
      document.title = `${t("Family")} · Tabella`;
      const data = fam.data;
      const full = data.profiles.length >= data.limits.profiles;
      const add = full ? null : button({ class: "btn primary", onClick: () => personDialog(null) }, icon("plus"), "Add a person");
      fill($("#familyMain"),
        pageHead("Family", ["#/", "Home"], "A profile for each person: their medicines, times, photos and ticks.", add),
        data.profiles.length
          ? el("div", { class: "person-grid" }, data.profiles.map(personCard))
          : el("div", { class: "empty" }, icon("users", "big-icon"), el("h3", { text: "No one yet" }),
            el("p", { text: `Start with yourself, or the person you look after. You can add up to ${data.limits.profiles} people.` }),
            button({ class: "btn primary", onClick: () => personDialog(null) }, icon("plus"), "Add a person")),
        privacyNote());
    }

    function personCard(person) {
      const count = person.summary;
      return el("a", { class: "person-card", href: `#/family/${person.id}` }, avatar(person, "big"),
        el("span", { class: "pc-body" },
          el("span", { class: "pc-name", dir: "auto", text: person.name }),
          el("span", { class: "pc-count", text: count.medicines
            ? plural(count.medicines, "medicine") + (count.stopped ? ` · ${count.stopped} stopped` : "") : "No medicines yet" })),
        icon("next"));
    }

    function personDialog(person) {
      const colors = fam.data.colors;
      let color = person ? person.color : colors[fam.data.profiles.length % colors.length];
      const input = el("input", { class: "text-input", maxlength: "40", dir: "auto", value: person ? person.name : "",
        autocomplete: "off", placeholder: "Like Mum, Ahmed or Me" });
      const problem = el("div", {});
      const swatches = el("div", { class: "swatches", role: "radiogroup", "aria-label": "Colour" });
      for (const name of colors) {
        swatches.append(button({ class: `swatch c-${name}`, role: "radio", "aria-checked": String(name === color), "aria-label": name,
          onClick: (event) => {
            color = name;
            Array.from(swatches.children).forEach((node) => node.setAttribute("aria-checked", String(node === event.currentTarget)));
          } }));
      }
      let close = null;
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        try {
          const data = await api.post("/api/family/profile/save", { id: person ? person.id : undefined, name: input.value, color });
          fam.data = data;
          close();
          if (person) rerender();
          else location.hash = `#/family/${data.saved}`;
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      } },
      el("label", { class: "field" }, el("span", { class: "field-label", text: "Name" }), input),
      el("div", { class: "field" }, el("span", { class: "field-label", text: "Colour" }), swatches),
      problem,
      el("div", { class: "form-actions" },
        el("button", { class: "btn primary", type: "submit" }, icon("check"), person ? "Save" : "Add"),
        button({ class: "btn ghost", onClick: () => close() }, "Cancel")));
      close = dialog(person ? "Change the name or colour" : "Add a person", form);
      input.focus();
    }

    async function removePerson(person) {
      if (!window.confirm(tf("Remove {1} and all of their medicines, photos and ticks? This can't be undone.", person.name))) return;
      try {
        fam.data = await api.post("/api/family/profile/remove", { id: person.id });
        toast(`${person.name} was removed.`, "good");
        location.hash = "#/family";
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // "Add to My medicines" from a medicine's page: who is it for?
    function renderChooser() {
      document.title = `${t("Add to My medicines")} · Tabella`;
      const prefill = kit.state.prefill;
      const people = fam.data.profiles;
      fill($("#familyMain"),
        pageHead("Who is it for?", ["#/family", "Family"], prefill ? ["Adding ", el("strong", { dir: "auto", text: prefill.name }), "."] : ""),
        people.length
          ? el("div", { class: "person-grid" }, people.map((person) =>
            el("a", { class: "person-card", href: `#/family/${person.id}/add` }, avatar(person, "big"),
              el("span", { class: "pc-body" }, el("span", { class: "pc-name", dir: "auto", text: person.name }),
                el("span", { class: "pc-count", text: plural(person.summary.medicines, "medicine") })), icon("plus"))))
          : note("info", "Add a person first", "Make a profile for the person who takes this medicine."),
        fam.data.profiles.length < fam.data.limits.profiles
          ? el("div", {}, button({ class: "btn", onClick: () => personDialog(null) }, icon("plus"), "Add a person")) : null);
    }

    // ================= one person =================

    function renderPerson(person) {
      document.title = `${person.name} · Tabella`;
      const active = person.medicines.filter((med) => med.active !== false);
      const stopped = person.medicines.filter((med) => med.active === false);
      const checkSlot = el("div", {});
      const weekSlot = el("div", {});
      fill($("#familyMain"),
        pageHead(person.name, ["#/family", "Family"],
          active.length ? plural(active.length, "medicine") + (stopped.length ? ` · ${stopped.length} stopped` : "") : "No medicines yet",
          [button({ class: "btn small", onClick: () => personDialog(person) }, icon("edit"), "Edit"),
            button({ class: "btn small danger", onClick: () => removePerson(person) }, icon("trash"), "Remove")],
          avatar(person, "big")),
        el("div", { class: "action-row" },
          el("a", { class: "btn primary", href: `#/family/${person.id}/add` }, icon("plus"), "Add a medicine"),
          el("a", { class: "btn", href: `#/family/${person.id}/interactions` }, icon("link"), "Interactions"),
          calendarButton(person, active),
          el("a", { class: "btn", href: `#/ask/${person.id}` }, icon("chat"), "Ask about them")),
        checkSlot,
        active.length
          ? el("section", { class: "block" }, el("h2", { text: "Medicines" }),
            el("div", { class: "med-list" }, active.map((med) => medicineCard(person, med))))
          : el("div", { class: "empty" }, icon("pill", "big-icon"), el("h3", { text: "No medicines yet" }),
            el("p", { text: "Add each medicine with its dose and times. Find it in the Saudi (SFDA) list, and add a photo of the pill and the box." }),
            el("a", { class: "btn primary", href: `#/family/${person.id}/add` }, icon("plus"), "Add a medicine")),
        stopped.length ? el("section", { class: "block" }, el("h2", { text: "Stopped" }),
          el("div", { class: "med-list" }, stopped.map((med) => medicineCard(person, med)))) : null,
        weekSlot,
        active.some((med) => med.times.length) ? calendarNote() : null);
      const seq = fam.seq;
      if (active.length > 1) {             // a quick check without the US labels (instant); the full check reads them too
        api.get("/api/interactions", { profile: person.id, labels: "no" }).then((found) => {
          if (seq === fam.seq) fill(checkSlot, interactionTeaser(person, found));
        }, () => {});
      }
      if (active.some((med) => med.times.length)) {
        api.get("/api/week", { profile: person.id }).then((answer) => {
          if (seq === fam.seq) fill(weekSlot, weekCard(answer.days));
        }, () => {});
      }
    }

    function medicineCard(person, med) {
      return el("a", { class: `med-card${med.active === false ? " stopped" : ""}`, href: `#/family/${person.id}/m/${med.id}` },
        pillPhoto(med),
        el("span", { class: "mc-body" },
          el("span", { class: "mc-name", dir: "auto", text: med.name }),
          el("span", { class: "mc-dose", dir: "auto", text: [t(med.dose), bidi(med.strength)].filter(Boolean).join(" · ") }),
          med.contents && med.contents.items.length && !med.contents.unitMissing
            ? el("span", { class: "mc-contents", text: med.contents.text }) : null,
          el("span", { class: "mc-times" },
            med.times.length ? med.times.map((time) => el("span", { class: "time-chip", text: time }))
              : el("span", { class: "time-chip soft", text: "When needed" }),
            med.times.length && med.daysText !== "Every day" ? el("span", { class: "mc-days", text: daysWords(med) }) : null)),
        med.active === false ? el("span", { class: "badge", text: "Stopped" }) : icon("next"));
    }

    function interactionTeaser(person, found) {
      if (kit.STORE) return storeTeaser(person, found);
      const names = found.medicines || {};
      const ms = found.medscape || {};
      const watch = found.pairs.filter((pair) => pair.tone !== "ok");     // Medscape's "No interaction found" clears a pair
      const link = el("a", { class: "btn small", href: `#/family/${person.id}/interactions` }, icon("link"),
        watch.length ? "See how to avoid them" : "Full check");
      const lines = watch.slice(0, 4).map((pair) => el("p", {}, pairBadge(pair, found), " ",
        el("bdi", { text: (names[pair.a] || {}).name || "" }), " + ", el("bdi", { text: (names[pair.b] || {}).name || "" })));
      if (ms.toCheck) {
        lines.push(el("p", { class: "small-print" }, icon("shield"), " ", el("span", { text: medscapeProgress(ms) })));
      }
      if (found.unknown.length) {                                         // never "no known problems" with one left out
        return note(watch.length && watch[0].tone === "danger" ? "danger" : "warn", watch.length
          ? `${plural(watch.length, "thing")} to watch between these medicines` : "Add the active ingredient",
        [notChecked(found), ...lines], [...addButtons(person, found), link]);
      }
      if (!watch.length) {
        return note("ok", "No known problems between these medicines", lines.concat("The full check also reads each medicine's US label."), [link]);
      }
      return note(watch[0].tone === "danger" ? "danger" : "warn",
        `${plural(watch.length, "thing")} to watch between these medicines`, lines, [link]);
    }

    // The App Store edition: facts only. This quick check doesn't read the US labels: it finds the same active
    // ingredient in two medicines, and leads to the full screen (the labels' own words and the trusted checkers).
    function storeTeaser(person, found) {
      const names = found.medicines || {};
      const full = el("a", { class: "btn small", href: `#/family/${person.id}/interactions` }, icon("link"), "Interactions");
      const twice = found.pairs.filter((pair) => pair.same && pair.same.length);
      if (!twice.length && found.unknown.length) {
        return note("warn", "Add the active ingredient", [notChecked(found)], [...addButtons(person, found), full]);
      }
      if (!twice.length) {
        return note("info", "How these medicines go together",
          "See what their US labels say about each other, and check them in a trusted checker.", [full]);
      }
      return note("warn", "The same active ingredient twice", twice.slice(0, 4).map((pair) => el("p", {},
        el("bdi", { text: (names[pair.a] || {}).name || "" }), " + ", el("bdi", { text: (names[pair.b] || {}).name || "" }), ": ",
        el("span", { text: tf("both contain {1}", pair.same.join(", ")) }))).concat(found.unknown.length ? notChecked(found) : []),
      [...addButtons(person, found), full]);
    }

    // The medicines the interaction check has to leave out, and a button to add what is in each.
    const unknownNames = (found) => found.unknown.map((item) => item.name).join(", ");
    const notChecked = (found) => `Not checked, because the active ingredient is not known: ${unknownNames(found)}.`;
    const addButtons = (person, found) => found.unknown.map((item) => el("a", { class: "btn small",
      href: `#/family/${person.id}/m/${item.id}/edit` }, icon("edit"), `Add the ingredient of ${item.name}`));

    // Medscape's level when the pharmacist recorded it, otherwise the app's own.
    function pairBadge(pair, found) {
      return pair.medscape ? el("span", { class: `badge ${pair.medscape.tone}`, translate: "no",
        text: `${pair.medscape.sourceName || "Medscape"}: ${t(pair.medscape.words)}` })
        : el("span", { class: `badge ${LEVEL_TONE[pair.level] || ""}`, text: found.levels[pair.level] || "" });
    }

    function medscapeProgress(ms) {
      if (ms.toCheck === 1) return ms.allChecked ? "The pair is checked in a trusted source." : "The pair is not checked in a trusted source yet.";
      return ms.allChecked ? `All ${ms.toCheck} pairs checked in a trusted source.` : `${ms.checked} of ${ms.toCheck} pairs checked in a trusted source.`;
    }

    function weekCard(days) {
      if (!days.some((day) => day.total)) return null;
      return el("section", { class: "card week" },
        el("h3", { text: "The last 7 days" }),
        el("div", { class: "week-bars" }, days.map((day) => {
          const share = day.total ? Math.round((100 * day.taken) / day.total) : 0;
          const [y, m, d] = day.date.split("-").map(Number);
          const name = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE, { weekday: "short", timeZone: "UTC" });
          return el("div", { class: "wb", title: day.total ? `${day.taken} of ${day.total} doses ticked` : "No doses" },
            el("span", { class: "wb-bar" }, el("span", { class: `wb-fill${share === 100 ? " full" : ""}`, style: `height:${share}%` })),
            el("span", { class: "wb-day", text: name }),
            el("span", { class: "wb-count", text: day.total ? `${day.taken}/${day.total}` : "–" }));
        })));
    }

    function calendarButton(person, active) {
      if (kit.STORE || !active.some((med) => med.times.length)) return null;     // the App Store edition: Today's reminders
      if (kit.WEB) {                       // the web edition makes the calendar file on the phone itself
        return button({ class: "btn", onClick: async () => {
          try {
            const data = await api.post("/api/calendar/file", { profile: person.id });
            const how = await kit.openCalendarFile(data.file);
            if (how === "saved") toast("Saved medicines.ics. Open it from Files (or Downloads) to add the alerts to Calendar.", "good");
          } catch (error) {
            toast(error.message, "bad");
          }
        } }, icon("calendar"), "Add alerts to Calendar");
      }
      if (kit.REMOTE) {                    // on the iPhone, Safari opens the file and offers "Add All"
        return el("a", { class: "btn", href: `/calendar/${person.id}.ics?t=${encodeURIComponent(kit.TOKEN)}` },
          icon("calendar"), "Add alerts to Calendar");
      }
      return button({ class: "btn", onClick: async () => {
        try {
          await api.post("/api/calendar/open", { profile: person.id });
          toast("Calendar is opening. Choose a calendar (an iCloud one reaches your iPhone too), then click OK.", "good");
        } catch (error) {
          toast(error.message, "bad");
        }
      } }, icon("calendar"), "Add alerts to Calendar");
    }

    function calendarNote() {
      if (kit.STORE) {
        return el("p", { class: "source-note" }, icon("bell"), el("span", {
          text: "Tabella reminds you at these times when reminders are on (Today → Reminders on this iPhone)." }));
      }
      return el("p", { class: "source-note" }, icon("calendar"), el("span", {
        text: "“Add alerts to Calendar” adds each medicine time to your Calendar, with an alert at that time. " +
          (kit.REMOTE || kit.WEB ? "Safari asks to add them: tap Add All. " : "On the Mac, choose an iCloud calendar and the alerts reach your iPhone too. ") +
          "If you change the times later, delete the old events in Calendar first, then add them again.",
      }));
    }

    // ================= one medicine =================

    function renderMedicine(person, med) {
      document.title = `${med.name} · Tabella`;
      const facts = [
        ["Dose", med.dose],
        ["Times", med.times.length ? med.times.join(", ") : "When needed (no set times)"],
        med.times.length ? ["Days", daysWords(med)] : null,
        med.foodText ? ["Food", med.foodText] : null,
        med.looks ? ["Looks like", med.looks, true] : null,
        ["Started", niceDate(med.start)],
        med.end ? ["Last day", niceDate(med.end)] : null,
        med.strength ? ["Strength", med.strength] : null,
        med.form ? ["Form", kit.I18N.form(med.form)] : null,
        med.scientific ? ["Active ingredient", med.scientific] : null,
        ["Interaction check knows it as", med.ingredients.length ? med.ingredients.join(" + ") : "Not known: add the active ingredient"],
        med.notes ? ["Notes", med.notes, true] : null,
      ].filter(Boolean);
      fill($("#familyMain"),
        pageHead(med.name, [`#/family/${person.id}`, person.name],
          [who(person), med.active === false ? el("span", { class: "badge", text: "Stopped" }) : null],
          [el("a", { class: "btn small", href: `#/family/${person.id}/m/${med.id}/edit` }, icon("edit"), "Edit")]),
        el("div", { class: "photo-pair" }, photoSlot(person, med, "pill"), photoSlot(person, med, "box")),
        contentsCard(med),
        el("dl", { class: "card facts" }, facts.map(([name, value, typed]) => el("div", { class: "fact" },
          el("dt", { text: name }), el("dd", { dir: "auto", translate: typed ? "no" : null, text: value })))),
        sfdaCard(med),
        boxCodeCard(person, med),
        el("div", { class: "action-row" },
          med.active !== false ? el("a", { class: "btn", href: `#/family/${person.id}/check/${med.id}` }, icon("camera"), "Check the box") : null,
          button({ class: "btn", onClick: () => kit.go(med.usName || med.name) }, icon("book"), "Read about it"),
          button({ class: "btn", onClick: () => setActive(person, med, med.active === false) },
            med.active === false ? icon("replay") : icon("pause"), med.active === false ? "Start again" : "Stop taking it"),
          button({ class: "btn danger", onClick: () => removeMedicine(person, med) }, icon("trash"), "Remove")));
    }

    function photoSlot(person, med, kind) {
      const name = med.photos && med.photos[kind];
      const label = kind === "pill" ? "The pill" : "The box";
      return el("figure", { class: "photo-slot" },
        name ? button({ class: "photo-btn", onClick: () => showPhoto(photoUrl(name), `${label}: ${med.name}`) },
          el("img", { src: photoUrl(name), alt: `${label}: ${med.name}` }))
          : el("div", { class: "photo-empty" }, icon(kind === "pill" ? "pill" : "box"),
            el("span", { text: kind === "pill" ? "No photo of the pill yet" : "No photo of the box yet" })),
        el("figcaption", {}, el("strong", { text: label }),
          button({ class: "link-btn", onClick: () => addPhoto(person, med, kind) }, icon("camera"), name ? "Change" : "Add a photo"),
          name ? button({ class: "link-btn danger-text", onClick: () => removePhoto(person, med, kind) }, "Remove") : null));
    }

    async function addPhoto(person, med, kind) {
      try {
        const data = await pickPhoto(1200, 0.85);
        if (!data) return;
        toast("Saving the photo ...");
        await api.post("/api/family/photo", { profile: person.id, medicine: med.id, kind, data });
        toast("Photo saved.", "good");
        rerender();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function removePhoto(person, med, kind) {
      if (!window.confirm(t("Remove this photo?"))) return;
      try {
        await api.post("/api/family/photo/remove", { profile: person.id, medicine: med.id, kind });
        rerender();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // What is in it: each active ingredient with its amount, from the Saudi list (contents.js draws it).
    function contentsCard(med) {
      const extra = kit.state.parts.contents;
      if (!med.contents || !extra) return null;
      return el("section", { class: "card whats-in" },
        el("h3", { class: "with-icon" }, icon("pill"), "What's in it"),
        extra.amounts(med.contents, { big: true, source: "SFDA" }),
        el("p", { class: "dose-warning" }, icon("info"), el("span", {
          text: "This shows how much medicine is inside, not how much to take. " +
            (med.dose ? `Your dose: ${med.dose}.` : "Take the dose your doctor or pharmacist told you.") })),
        extra.glossary(),
        el("p", { class: "source", text: "From the SFDA Drugs List, saved when the medicine was added." }));
    }

    function sfdaCard(med) {
      const sfda = med.sfda || {};
      if (!sfda.reg) return null;
      const rows = [
        ["Register number", sfda.reg], ["Trade name", sfda.trade], ["Ingredient", sfda.scientific],
        ["Strength", [sfda.strength, sfda.strengthUnit].filter(Boolean).join(" ")], ["Form", kit.I18N.form(sfda.form)], ["Route", sfda.route],
        ["Legal status", sfda.legal], ["Storage", sfda.storage], ["Price", sfda.price ? `${sfda.price} SAR` : ""],
      ].filter((row) => row[1]);
      return el("section", { class: "card" },
        el("h3", { class: "with-icon" }, icon("shield"), "Registered in Saudi Arabia (SFDA)"),
        el("dl", { class: "facts plain" }, rows.map(([name, value]) => el("div", { class: "fact" }, el("dt", { text: name }), el("dd", { dir: "auto", text: value })))),
        el("p", { class: "small-print", text: "From the SFDA Drugs List on the day the medicine was added." }));
    }

    function boxCodeCard(person, med) {
      if (!med.gtin) return null;
      return el("section", { class: "card box-code" },
        el("div", {}, el("h3", { class: "with-icon" }, icon("scan"), "Box code saved"),
          el("p", { class: "small-print" }, "The camera check compares each box with this number: ", el("code", { text: med.gtin }))),
        button({ class: "btn small", onClick: async () => {
          if (!window.confirm(t("Forget this box code? The next box check will ask again."))) return;
          try {
            await api.post("/api/family/medicine/save", { profile: person.id, medicine: Object.assign({}, med, { gtin: "" }) });
            rerender();
          } catch (error) {
            toast(error.message, "bad");
          }
        } }, "Forget it"));
    }

    async function setActive(person, med, on) {
      try {
        await api.post("/api/family/medicine/save", { profile: person.id, medicine: Object.assign({}, med, { active: on }) });
        toast(on ? `${med.name} is back on the list.` : `${med.name} is stopped. Its times are no longer shown.`, "good");
        rerender();
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    async function removeMedicine(person, med) {
      if (!window.confirm(tf("Remove {1}, its photos and its ticks?", med.name))) return;
      try {
        await api.post("/api/family/medicine/remove", { profile: person.id, id: med.id });
        toast(`${med.name} was removed.`, "good");
        location.hash = `#/family/${person.id}`;
      } catch (error) {
        toast(error.message, "bad");
      }
    }

    // ================= the medicine form =================

    function renderForm(person, med) {
      const adding = !med;
      const prefill = adding ? kit.state.prefill : null;
      if (adding) kit.state.prefill = null;
      document.title = `${adding ? t("Add a medicine") : tf("Change {1}", med.name)} · Tabella`;
      const start = med || Object.assign({ name: "", scientific: "", strength: "", form: "", dose: "", looks: "", times: ["08:00"],
        days: { kind: "daily" }, food: "", start: "", end: "", notes: "", sfda: {} }, prefill || {});
      const state = { times: start.times.slice(), days: Object.assign({ kind: "daily", days: [] }, start.days),
        sfda: Object.assign({}, start.sfda || {}), photos: {}, saving: false };
      const limits = fam.data.limits;

      const input = (props) => el("input", Object.assign({ class: "text-input", autocomplete: "off" }, props));
      const nameInput = input({ maxlength: "80", dir: "auto", required: true, value: start.name, placeholder: "Like Panadol Extra" });
      const scientificInput = input({ maxlength: "200", value: start.scientific, placeholder: "Like paracetamol, caffeine" });
      const strengthInput = input({ maxlength: "40", value: start.strength, placeholder: "Like 500 mg" });
      const formInput = input({ maxlength: "60", value: start.form, placeholder: "Like tablet or inhaler" });
      const doseInput = input({ maxlength: "60", dir: "auto", required: true, value: start.dose, placeholder: "Like 1 tablet" });
      const looksInput = input({ maxlength: "80", dir: "auto", value: start.looks || "", placeholder: "Like small white round tablet" });
      const startInput = input({ type: "date", value: start.start || "" });
      const endInput = input({ type: "date", value: start.end || "" });
      const notesInput = el("textarea", { class: "text-input", maxlength: "300", rows: "2", dir: "auto",
        placeholder: `Like: for blood pressure. Notes stay on ${kit.WEB ? "this phone" : "your Mac"}.` });
      notesInput.value = start.notes || "";
      const foodSelect = el("select", { class: "text-input" },
        Object.entries(fam.data.food).map(([key, text]) => el("option", { value: key, text: text || "No advice" })));
      foodSelect.value = start.food || "";
      const problem = el("div", { "aria-live": "polite" });

      // --- the Saudi list ---
      const searchInput = input({ type: "search", maxlength: "60", value: adding ? start.name : "",
        placeholder: "Name on the box, like Panadol or Tamenib", "aria-label": "Name to search in the Saudi list" });
      const results = el("div", { class: "sfda-results", "aria-live": "polite" });
      const chosen = el("div", {});
      async function searchSaudi(by) {
        const text = searchInput.value.trim();
        if (text.length < 3) {
          fill(results, note("info", "", "Type at least 3 letters of the name printed on the box."));
          return;
        }
        fill(results, loading("Searching the SFDA list ..."));
        try {
          const found = await api.get("/api/saudi/search", { q: text, by: by || "trade" });
          if (!found.products.length) {
            fill(results, note("info", "Nothing found", [by === "scientific"
              ? tf("No product on the SFDA list has “{1}” in its ingredient name.", text)
              : tf("No product on the SFDA list has “{1}” in its trade name.", text)],
              [by === "scientific" ? null : button({ class: "btn small", onClick: () => searchSaudi("scientific") }, "Search by ingredient"),
                button({ class: "btn small ghost", onClick: () => { fill(results); nameInput.value = nameInput.value || text; nameInput.focus(); } },
                  "Type it myself")].filter(Boolean)));
            return;
          }
          fill(results, el("p", { class: "small-print", text: `${plural(found.products.length, "product")} on the SFDA list. Pick the one on your box:` }),
            el("div", { class: "sfda-list" }, found.products.map((product) => button({ class: "sfda-option", onClick: () => choose(product) },
              el("span", { class: "so-name", text: product.trade }),
              el("span", { class: "so-meta", translate: "no",
                text: [bidi(product.scientific), product.strength ? tf("strength {1}", product.strength) : "", kit.I18N.form(product.form)].filter(Boolean).join(" · ") }),
              el("span", { class: "so-price", text: product.price ? `${product.price} SAR` : "" })))));
        } catch (error) {
          fill(results, errorNote(error.message, () => searchSaudi(by)));
        }
      }
      async function choose(product) {
        state.sfda = { reg: product.reg, nid: product.nid, trade: product.trade, scientific: product.scientific,
          strength: product.strength, form: product.form, price: product.price };
        nameInput.value = niceName(product.trade);
        scientificInput.value = product.scientific;
        strengthInput.value = product.strength;
        formInput.value = product.form;
        fill(results);
        showChosen();
        suggest();
        try {                                  // the details add the strength's unit, the route and the ATC codes
          const details = (await api.get("/api/saudi/details", { reg: product.reg, nid: product.nid })).product;
          if (state.sfda.reg !== product.reg) return;
          Object.assign(state.sfda, { strengthUnit: details.strengthUnit || "", route: details.route || "", legal: details.legal || "",
            storage: details.storage || "", atc: details.atc || [], size: details.size || "", sizeUnit: details.sizeUnit || "",
            packageType: details.packageType || "" });
          if (details.strengthUnit && strengthInput.value === product.strength) {
            strengthInput.value = `${product.strength} ${details.strengthUnit}`.trim();
          }
          showChosen();
        } catch (error) { /* the details are a bonus: the medicine can be saved without them */ }
      }
      function showChosen() {
        if (!state.sfda.reg) { fill(chosen); return; }
        fill(chosen, el("div", { class: "sfda-chosen" }, icon("check"),
          el("div", {}, el("strong", { text: niceName(state.sfda.trade) }),
            el("span", { text: `SFDA register number ${state.sfda.reg}${state.sfda.legal ? " · " + state.sfda.legal : ""}` })),
          button({ class: "link-btn", onClick: () => { state.sfda = {}; showChosen(); } }, "Not this one")));
      }
      searchInput.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); searchSaudi("trade"); } });

      // --- what the app recognises, and the US label's food advice ---
      const recognised = el("div", { class: "recognised", "aria-live": "polite" });
      let suggestSeq = 0, asking = false;
      function showRecognised(found) {
        const lines = [];
        if (found.ingredients.length) {
          if (asking) { asking = false; fill(problem); }           // the question is answered
          lines.push(el("p", {}, icon("check"), " The interaction check will know it as ", el("strong", { text: found.ingredients.join(" + ") }), "."));
        } else {
          lines.push(el("p", { class: "warn-text" }, icon("alert"), found.brand
            ? ` “${nameInput.value.trim()}” may have more in it than ${found.brand}. Type every active ingredient printed on the box, with commas between them.`
            : " The app doesn't recognise the ingredient, so it can't check interactions. Add the active ingredient from the box."),
          el("p", {}, findInList()));
        }
        if (found.supplement) {
          lines.push(el("p", {}, icon("leaf"), ` A supplement: ${found.supplement.name}. Its card (Home → Vitamins and supplements) ` +
            "has the dose and the medicines it affects."));
        }
        if (found.food && foodSelect.value !== found.food.key) {
          lines.push(el("p", {}, icon("food"), ` The US label says: ${fam.data.food[found.food.key]}. `,
            button({ class: "link-btn", onClick: () => { foodSelect.value = found.food.key; showRecognised(found); } }, "Use this")));
        }
        fill(recognised, lines);
      }
      // The Saudi list knows what is in most products sold here: one tap searches it for the name typed.
      const findInList = () => button({ class: "btn small", onClick: () => {
        searchInput.value = nameInput.value.trim();
        searchInput.scrollIntoView({ block: "center", behavior: "smooth" });
        searchSaudi("trade");
      } }, icon("search"), "Find it in the Saudi list");
      const suggest = debounce(async () => {
        const seq = ++suggestSeq;
        const name = nameInput.value.trim(), scientific = scientificInput.value.trim(), form = formInput.value.trim();
        if (!name && !scientific) { fill(recognised); return; }
        try {
          const found = await api.get("/api/family/suggest", only({ name, scientific, form }));
          if (seq === suggestSeq) showRecognised(found);
        } catch (error) {
          if (seq === suggestSeq) fill(recognised);
        }
      }, 700);
      nameInput.addEventListener("input", suggest);
      scientificInput.addEventListener("input", suggest);
      formInput.addEventListener("input", suggest);         // tablets and an injection can have different labels

      // --- times and days ---
      const timeList = el("div", { class: "time-list" });
      const timeInput = input({ type: "time", value: "08:00", class: "text-input time-input", "aria-label": "Add a time" });
      const daysBox = el("div", { class: "field" });
      function drawTimes() {
        fill(timeList, state.times.length
          ? state.times.map((time) => el("span", { class: "time-chip big" }, time,
            button({ class: "chip-x", "aria-label": `Remove ${time}`, onClick: () => { state.times = state.times.filter((item) => item !== time); drawTimes(); } }, icon("x"))))
          : el("span", { class: "small-print", text: "No set times: it shows under “When needed” on the Today screen." }));
        daysBox.hidden = !state.times.length;
      }
      function addTime() {
        const value = timeInput.value;
        if (!/^\d{2}:\d{2}$/.test(value)) return;
        if (!state.times.includes(value)) {
          if (state.times.length >= limits.times) { toast(`At most ${limits.times} times a day.`, "bad"); return; }
          state.times = state.times.concat(value).sort();
        }
        drawTimes();
      }
      const dayToggles = el("div", { class: "weekdays", role: "group", "aria-label": "Days of the week" },
        fam.data.days.map((day) => button({ class: "day-toggle", "aria-pressed": String(state.days.days.includes(day)), onClick: (event) => {
          state.days.days = state.days.days.includes(day) ? state.days.days.filter((item) => item !== day) : state.days.days.concat(day);
          event.currentTarget.setAttribute("aria-pressed", String(state.days.days.includes(day)));
        } }, DAY_WORDS[day])));
      const everyInput = input({ type: "number", min: "2", max: "60", value: String(state.days.every || 2), class: "text-input small-input",
        "aria-label": "Number of days" });
      const everyRow = el("label", { class: "inline-field" }, "Every ", everyInput, " days, from the first day");
      function drawDays() {
        dayToggles.hidden = state.days.kind !== "weekdays";
        everyRow.hidden = state.days.kind !== "every";
      }
      fill(daysBox, el("span", { class: "field-label", text: "Which days" }),
        segmented("Which days", [["daily", "Every day"], ["weekdays", "Some days of the week"], ["every", "Every few days"]],
          state.days.kind, (value) => { state.days.kind = value; drawDays(); }),
        dayToggles, everyRow);

      // --- photos (saved after the medicine) ---
      const photoRow = el("div", { class: "photo-pick-row" });
      function drawPhotos() {
        fill(photoRow, ["pill", "box"].map((kind) => {
          const fresh = state.photos[kind];
          const saved = med && med.photos && med.photos[kind];
          return el("div", { class: "photo-pick" },
            fresh ? el("img", { src: fresh, alt: "" }) : saved ? el("img", { src: photoUrl(saved), alt: "" })
              : el("span", { class: "photo-empty small" }, icon(kind === "pill" ? "pill" : "box")),
            button({ class: "btn small", onClick: async () => {
              try {
                const data = await pickPhoto(1200, 0.85);
                if (data) { state.photos[kind] = data; drawPhotos(); }
              } catch (error) {
                toast(error.message, "bad");
              }
            } }, icon("camera"), kind === "pill" ? (fresh || saved ? "New photo of the pill" : "Photo of the pill") : (fresh || saved ? "New photo of the box" : "Photo of the box")));
        }));
      }

      // --- saving ---
      // A medicine the app doesn't know is asked about once, before it is saved: nothing is guessed from its name.
      const unasked = () => adding || nameInput.value.trim() !== med.name || scientificInput.value.trim() !== med.scientific;
      function askIngredients(name) {
        asking = true;
        fill(problem, note("warn", `What is in ${name}?`, ["The app doesn't know its active ingredients, so it can't check it " +
          "with the other medicines. They are printed on the box, under the name."],
          [button({ class: "btn small primary", onClick: () => { asking = false; fill(problem); scientificInput.focus(); } }, icon("edit"), "Type them"),
            findInList(),
            button({ class: "btn small ghost", onClick: () => save(null, true) }, "Save without them")]));
        problem.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      async function save(event, withoutThem) {
        if (event) event.preventDefault();
        if (state.saving) return;
        let days = { kind: "daily" };
        if (state.days.kind === "weekdays") days = { kind: "weekdays", days: state.days.days };
        if (state.days.kind === "every") days = { kind: "every", every: Number(everyInput.value), from: startInput.value || "" };
        const payload = {
          id: med ? med.id : undefined, name: nameInput.value, scientific: scientificInput.value, strength: strengthInput.value,
          form: formInput.value, sfda: state.sfda, dose: doseInput.value, looks: looksInput.value, times: state.times, days,
          food: foodSelect.value, start: startInput.value, end: endInput.value, notes: notesInput.value,
          active: med ? med.active !== false : true,
        };
        state.saving = true;
        saveButton.setAttribute("aria-busy", "true");       // (not "disabled": that would take the place away)
        fill(problem);
        try {
          const answer = await api.post("/api/family/medicine/save",
            { profile: person.id, medicine: payload, ask: !withoutThem && unasked() });
          if (answer.ask) { askIngredients(answer.name); return; }
          const saved = answer.medicine;
          for (const kind of Object.keys(state.photos)) {
            try {
              await api.post("/api/family/photo", { profile: person.id, medicine: saved.id, kind, data: state.photos[kind] });
            } catch (error) {
              toast(`The medicine was saved, but its photo was not: ${error.message}`, "bad");
            }
          }
          toast(adding ? `${saved.name} was added.` : "Saved.", "good");
          location.hash = `#/family/${person.id}/m/${saved.id}`;
        } catch (error) {
          fill(problem, note("danger", "Not saved yet", error.message));
          problem.scrollIntoView({ block: "center", behavior: "smooth" });
        } finally {
          state.saving = false;
          saveButton.removeAttribute("aria-busy");
        }
      }

      const field = (label, control, hint) => el("label", { class: "field" },
        el("span", { class: "field-label", text: label }), control, hint ? el("span", { class: "field-hint", text: hint }) : null);
      const saveButton = el("button", { class: "btn primary big", type: "submit" }, icon("check"), adding ? "Add the medicine" : "Save");

      fill($("#familyMain"),
        pageHead(adding ? "Add a medicine" : `Change ${med.name}`, adding ? [`#/family/${person.id}`, person.name]
          : [`#/family/${person.id}/m/${med.id}`, med.name], ["For ", who(person)]),
        el("form", { class: "fam-form", onSubmit: save, novalidate: true },
          el("section", { class: "card form-part" },
            el("h2", { class: "with-icon" }, icon("search"), adding ? "1. Find it in the Saudi list" : "The Saudi list (SFDA)"),
            el("p", { class: "small-print", text: "Search the SFDA Drugs List by the name on the box. It fills in the details for you. Not on the list? Just type it below." }),
            el("div", { class: "link-form" }, searchInput,
              button({ class: "btn", onClick: () => searchSaudi("trade") }, icon("search"), "Search")),
            results, chosen),
          el("section", { class: "card form-part" },
            el("h2", { text: adding ? "2. The medicine" : "The medicine" }),
            field("Name *", nameInput),
            field("Active ingredient", scientificInput, "From the box, under the name. The interaction check needs it."),
            el("div", { class: "field-row" }, field("Strength", strengthInput), field("Form", formInput)),
            recognised,
            field("Dose each time *", doseInput),
            el("div", { class: "chips" }, DOSE_CHIPS.map((text) => button({ class: "chip", onClick: () => { doseInput.value = t(text); } }, text))),
            field("What it looks like", looksInput, "Shown with each reminder, to be sure it's the right one. A photo is even better.")),
          el("section", { class: "card form-part" },
            el("h2", { text: adding ? "3. When to take it" : "When to take it" }),
            el("div", { class: "field" }, el("span", { class: "field-label", text: "Times" }), timeList,
              el("div", { class: "time-add" }, timeInput, button({ class: "btn small", onClick: addTime }, icon("plus"), "Add this time")),
              el("div", { class: "chips" }, TIME_PRESETS.map(([text, times]) =>
                button({ class: "chip", onClick: () => { state.times = times.slice(); drawTimes(); } }, text)))),
            daysBox,
            field("Food", foodSelect),
            el("div", { class: "field-row" }, field("First day", startInput, "Empty = today"), field("Last day", endInput, "Empty = no end"))),
          el("section", { class: "card form-part" },
            el("h2", { text: adding ? "4. Photos and notes" : "Photos and notes" }),
            el("p", { class: "small-print", text: "A photo of the real pill and box is shown with each reminder, so the right medicine is taken." }),
            photoRow,
            field("Notes", notesInput)),
          problem,
          el("div", { class: "form-actions sticky-actions" }, saveButton,
            el("a", { class: "btn ghost", href: adding ? `#/family/${person.id}` : `#/family/${person.id}/m/${med.id}` }, "Cancel"))));
      drawTimes();
      drawDays();
      drawPhotos();
      showChosen();
      if (start.name || start.scientific) suggest();
      if (adding && prefill && prefill.sfda && prefill.sfda.reg && !prefill.sfda.atc) choose(prefill.sfda);
      if (adding && !prefill) searchInput.focus();
    }

    // ================= the box check =================

    function renderCheck(person, med, hhmm) {
      document.title = `${tf("Check {1}", med.name)} · Tabella`;
      const time = /^\d{4}$/.test(hhmm) ? `${hhmm.slice(0, 2)}:${hhmm.slice(2)}` : "";
      const ready = fam.data.boxCheck.ready;
      // The live camera needs a secure page: the web edition (https) and the Mac itself, not phone mode over Wi-Fi.
      const liveCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext);
      const result = el("div", { "aria-live": "polite" });
      const pillResult = el("div", { "aria-live": "polite" });
      const back = time ? ["#/today", "Today"] : [`#/family/${person.id}/m/${med.id}`, med.name];

      async function takeAndMark() {
        if (!time) return;
        const ok = await markDose({ profile: person.id, medicine: med.id, time, date: "" }, "taken", true);    // a check is always for today
        if (ok) location.hash = "#/today";
      }
      const markButton = () => time ? button({ class: "btn primary big", onClick: takeAndMark }, icon("check"), "Mark it as taken") : null;

      // The web edition reads the code itself (kit.decode) and sends only what it says; the Mac reads the photo.
      async function ask(photo, codes) {
        const body = { profile: person.id, medicine: med.id };
        if (codes) body.codes = codes;
        else if (kit.decode) body.codes = await kit.decode(photoBytes(photo));
        else body.data = photo;
        return api.post("/api/check", body);
      }

      async function checkBox() {
        stopScan();
        let data;
        try {
          data = await pickPhoto(2000, 0.9);
        } catch (error) {
          fill(result, errorNote(error.message));
          return;
        }
        if (!data) return;
        fill(result, loading("Reading the code on the box ..."));
        try {
          showAnswer(await ask(data), data, checkBox);
        } catch (error) {
          fill(result, errorNote(error.message, checkBox));
        }
      }

      // ---- the live camera: looks for the code a few times a second, until it finds one ----
      let scan = null;
      function stopScan() {
        if (!scan) return;
        clearTimeout(scan.timer);
        if (scan.stream) scan.stream.getTracks().forEach((track) => track.stop());
        window.removeEventListener("hashchange", stopScan);
        document.removeEventListener("visibilitychange", whenHidden);
        scan = null;
      }
      function whenHidden() {
        if (document.visibilityState === "hidden" && scan) { stopScan(); fill(result); }
      }

      async function scanBox() {
        stopScan();
        const current = { timer: 0, stream: null, started: Date.now() };
        scan = current;
        const video = el("video", { class: "scan-video", playsinline: true, muted: true, autoplay: true, "aria-label": "Camera" });
        video.muted = true;
        const status = el("p", { class: "scan-status", "aria-live": "polite", text: "Opening the camera ..." });
        const box = el("div", { class: "scan" },
          el("div", { class: "scan-frame" }, video, el("div", { class: "scan-guide", "aria-hidden": "true" })),
          status,
          el("div", { class: "action-row" },
            button({ class: "btn", onClick: () => { stopScan(); fill(result); } }, icon("x"), "Stop"),
            button({ class: "btn ghost", onClick: checkBox }, icon("camera"), "Take a photo instead")));
        fill(result, box);
        requestAnimationFrame(() => box.scrollIntoView({ block: "center", behavior: "smooth" }));
        window.addEventListener("hashchange", stopScan);
        document.addEventListener("visibilitychange", whenHidden);
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false,
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        } catch (error) {
          if (scan !== current) return;
          stopScan();
          fill(result, note("warn", "The camera couldn't be opened",
            [error && error.name === "NotAllowedError"
              ? "The camera wasn't allowed. Allow it when the app asks, or take a photo of the box instead."
              : "Take a photo of the box instead."],
            [button({ class: "btn primary", onClick: checkBox }, icon("camera"), "Take a photo of the box")]));
          return;
        }
        if (scan !== current) { stream.getTracks().forEach((track) => track.stop()); return; }
        current.stream = stream;
        video.srcObject = stream;
        try { await video.play(); } catch (error) { /* it plays by itself once the camera starts */ }
        status.textContent = t("Hold the small square code (or the barcode) inside the frame, close up and still.");
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const look = async () => {
          if (scan !== current) return;
          if (Date.now() - current.started > 60000) {
            stopScan();
            fill(result, note("warn", "No code found yet",
              ["Hold the box closer and steadier, in good light, with the small square code inside the frame. Or take a photo."],
              [button({ class: "btn primary", onClick: scanBox }, icon("scan"), "Try again"),
                button({ class: "btn", onClick: checkBox }, icon("camera"), "Take a photo of the box")]));
            return;
          }
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (width && height) {
            const scale = Math.min(1, 1280 / Math.max(width, height));
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            try {
              let found = null;
              let photo = "";
              if (kit.decode) {
                const codes = await kit.decode(context.getImageData(0, 0, canvas.width, canvas.height));
                if (codes.length && scan === current) {
                  photo = canvas.toDataURL("image/jpeg", 0.88);
                  found = await ask(photo, codes);
                }
              } else {
                photo = canvas.toDataURL("image/jpeg", 0.85);
                found = await ask(photo);
              }
              if (found && found.status !== "nocode" && scan === current) {
                stopScan();
                if (navigator.vibrate) navigator.vibrate(60);
                showAnswer(found, photo, scanBox);
                return;
              }
            } catch (error) {
              if (scan === current) { stopScan(); fill(result, errorNote(error.message, scanBox)); }
              return;
            }
          }
          if (scan === current) current.timer = setTimeout(look, kit.decode ? 250 : 700);
        };
        current.timer = setTimeout(look, 500);
      }

      function showAnswer(answer, data, retry) {
        const again = retry === scanBox
          ? button({ class: "btn", onClick: scanBox }, icon("scan"), "Scan again")
          : button({ class: "btn", onClick: checkBox }, icon("camera"), "Take another photo");
        if (answer.status === "match") {
          fill(result, note("ok", answer.title, answer.lines, [markButton(), again].filter(Boolean)));
        } else if (answer.status === "learn") {
          fill(result, note("info", answer.title, answer.lines, [
            button({ class: "btn primary", onClick: async () => {
              try {
                const keep = !(med.photos && med.photos.box);
                await api.post("/api/check/learn", { profile: person.id, medicine: med.id, gtin: answer.gtin, data: keep ? data : "" });
                await loadFamily();
                fill(result, note("ok", "Saved: this is the box of " + med.name,
                  ["Next time the app checks the box for you." + (keep ? " The photo is saved as the box photo." : "")],
                  [markButton()].filter(Boolean)));
              } catch (error) {
                toast(error.message, "bad");
              }
            } }, icon("check"), "Yes, it's the right box"),
            button({ class: "btn", onClick: () => fill(result, note("warn", "Then don't take it", "Find the right box, then check again.", [again])) }, "No"),
          ]));
        } else if (answer.status === "nocode") {
          fill(result, note("warn", answer.title, answer.lines, [again]));
        } else {
          fill(result, note("danger", answer.title, answer.lines, [again]));
        }
        requestAnimationFrame(() => result.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      }

      async function checkPill() {
        let data;
        try {
          data = await pickPhoto(1200, 0.85);
        } catch (error) {
          fill(pillResult, errorNote(error.message));
          return;
        }
        if (!data) return;
        const saved = med.photos && med.photos.pill;
        fill(pillResult, el("div", { class: "compare" },
          el("figure", {}, saved ? el("img", { src: photoUrl(saved), alt: `Saved photo of ${med.name}` })
            : el("span", { class: "photo-empty" }, icon("pill"), el("span", { text: "No saved photo" })), el("figcaption", { text: "Saved photo" })),
          el("figure", {}, el("img", { src: data, alt: "The photo you just took" }), el("figcaption", { text: "Now" }))),
        el("p", { class: "compare-question", text: saved ? "Do they look the same: colour, shape and marks?" : "There is no saved photo of the pill to compare with." }),
        el("div", { class: "action-row" },
          saved && time ? button({ class: "btn primary", onClick: takeAndMark }, icon("check"), "Same pill: mark it as taken") : null,
          saved ? button({ class: "btn", onClick: () => fill(pillResult, note("danger", "Then don't take it",
            "Check the box and the leaflet, or ask your pharmacist.")) }, "Not the same") : null,
          !saved ? button({ class: "btn", onClick: async () => {
            try {
              await api.post("/api/family/photo", { profile: person.id, medicine: med.id, kind: "pill", data });
              await loadFamily();
              med = findMedicine(findPerson(person.id), med.id) || med;
              toast("Saved as the photo of the pill.", "good");
              fill(pillResult);
            } catch (error) {
              toast(error.message, "bad");
            }
          } }, icon("check"), "Save it as the pill photo") : null));
      }

      fill($("#familyMain"),
        pageHead(`Check before taking`, back, ["For ", who(person), time ? ` · ${time}` : ""]),
        el("div", { class: "card check-med" }, pillPhoto(med, "large"),
          el("div", {}, el("h2", { dir: "auto", text: med.name }),
            el("p", { dir: "auto" }, el("strong", { text: med.dose }), med.strength ? ` · ${bidi(med.strength)}` : "", med.looks ? ` · ${bidi(med.looks)}` : ""),
            med.foodText ? el("p", { class: "small-print" }, icon("food"), ` ${med.foodText}`) : null)),
        el("section", { class: "card form-part" },
          el("h2", { class: "with-icon" }, icon("scan"), "Check the box"),
          el("p", { text: liveCamera ? "Scan the small square code on the box (or its barcode), close up and in good light."
            : "Take a photo of the box with its small square code (or its barcode) in view, close up and in good light." }),
          ready ? el("div", { class: "action-row" },
            liveCamera ? button({ class: "btn primary big", onClick: scanBox }, icon("scan"), "Scan the box") : null,
            button({ class: liveCamera ? "btn big" : "btn primary big", onClick: checkBox }, icon("camera"),
              liveCamera ? "Take a photo instead" : "Take a photo of the box"))
            : note("warn", "The box check needs one more part on your Mac", ["In Terminal on your Mac, run:", command(fam.data.boxCheck.install),
              "Then start Tabella again."]),
          result),
        el("section", { class: "card form-part" },
          el("h2", { class: "with-icon" }, icon("pill"), "Or compare the pill"),
          el("p", { text: "Take a photo of the pill in your hand and compare it with the saved photo." }),
          el("div", {}, button({ class: "btn", onClick: checkPill }, icon("camera"), "Take a photo of the pill")),
          pillResult),
        time ? el("div", { class: "action-row" }, button({ class: "btn ghost", onClick: takeAndMark }, "Skip the check: mark it as taken")) : null,
        el("p", { class: "source-note" }, icon("info"), el("span", {
          text: `The photos are read on ${kit.WEB ? "this phone" : "your Mac"} and are not kept, except a box photo you choose to save. ` +
            "The code shows the product number and the expiry date; the app compares it with the box saved for this medicine.",
        })));
    }

    // ================= interactions =================

    async function renderInteractions(person, seq) {
      document.title = `${tf("Interactions: {1}", person.name)} · Tabella`;
      const main = $("#familyMain");
      const head = pageHead("Interactions", [`#/family/${person.id}`, person.name],
        kit.STORE ? ["The medicines of ", who(person), ": what their US labels say together, and where to check them."]
          : ["Between the medicines of ", who(person), ": what to avoid, and how."]);
      const active = person.medicines.filter((med) => med.active !== false);
      if (active.length < 2) {                 // nothing to check yet: say what to do first
        fill(main, head, medscapeStart(person, active.length));
        return;
      }
      fill(main, head, loading("Checking the medicines and reading their US labels ..."));
      let found;
      try {
        // In Arabic: the label quotes already put into Arabic, and whether the AI helper can translate the rest.
        [found] = await Promise.all([api.get("/api/interactions", kit.ARABIC ? { profile: person.id, lang: "ar" } : { profile: person.id }),
          kit.ARABIC ? kit.arabicLabel.status(true) : null]);
        kit.arabicLabel.keep(found.arabic);
        fam.arabicOn = found.arabicOn || "";
      } catch (error) {
        if (seq !== fam.seq) return;
        fill(main, head, errorNote(error.message, () => renderInteractions(person, fam.seq)));
        return;
      }
      if (seq !== fam.seq) return;
      fam.quotes = [];
      const names = found.medicines;
      const name = (id) => (names[id] || {}).name || "";
      const ms = found.medscape;
      if (kit.STORE) {
        fill(main, storeInteractions(person, found, head, name));
        return;
      }
      const parts = [head, unknownNote(person, found,
        `The app doesn't know the active ingredient of ${unknownNames(found)}, and its own rules need it. The trusted checkers can still check the name.`),
        medscapeCard(found)].filter(Boolean);
      if (!found.reviewed && !ms.allChecked) {
        parts.push(note("warn", "Draft rules", "The app's own interaction rules are a draft. Trusted checkers like Medscape and " +
          "Drugs.com are the reference: until each pair is checked in one, ask your pharmacist before changing anything."));
      }
      if (!found.pairs.length && !found.unknown.length) {
        parts.push(note("ok", "No known problems found", [`The app's own rules found nothing between these ${plural(found.checked, "medicine")}.`,
          "No check is complete: always tell your pharmacist and doctor every medicine you take, including vitamins and herbs."]));
      }
      for (const pair of found.pairs) parts.push(pairCard(person, pair, found, name));
      const shown = new Set(found.pairs.map((pair) => [pair.a, pair.b].sort().join(" ")));
      const others = ms.unchecked.filter((pair) => !shown.has([pair.a, pair.b].sort().join(" ")));
      if (others.length) {
        parts.push(el("section", { class: "block" },
          el("h2", { text: "Not checked in a trusted source yet" }),
          el("p", { class: "small-print", text: "The app's own rules found nothing between these, or can't check them. Check them in a trusted source too." }),
          el("ul", { class: "unchecked-list" }, others.map((pair) => el("li", {},
            el("span", { class: "ul-names", dir: "auto" }, el("bdi", { text: name(pair.a) }), " + ", el("bdi", { text: name(pair.b) })),
            button({ class: "btn small", onClick: () => medscapeDialog(person, { a: pair.a, b: pair.b, medscape: null }, found, name) },
              icon("plus"), "Add what it says"))))));
      }
      if (found.noLabel.length) {
        parts.push(el("p", { class: "small-print", text: `No US label was found for ${found.noLabel.map((item) => item.name).join(", ")}, so their labels were not read.` }));
      }
      if (found.errors.length) parts.push(note("warn", "The US labels could not all be read", found.errors));
      parts.push(el("p", { class: "source-note" }, icon("info"), el("span", {
        text: "Checked results are what your pharmacist found in a trusted source (Medscape, Drugs.com, WebMD, the NIH's DailyMed " +
          "and MedlinePlus, or Mayo Clinic); the app never copies their content. Each one shows for everyone in the family who " +
          "takes the same two medicines. The app's own rules come from US (FDA) labels and common pharmacy " +
          "practice. Lines in quotes are copied word for word from the US label. Products sold in Saudi Arabia can have different leaflets.",
      })));
      fill(main, parts);
    }

    // The medicines the app can't check, first on the screen: null when it knows them all.
    function unknownNote(person, found, words) {
      return found.unknown.length ? note("warn", "Add the active ingredient", [words], addButtons(person, found)) : null;
    }

    // The App Store edition: facts only (the same active ingredient twice, the US labels' own words) and the trusted
    // checkers. The app judges nothing itself, and records nothing (that is pharmacist mode, on the Mac).
    function storeInteractions(person, found, head, name) {
      const parts = [head, unknownNote(person, found,
        `The app doesn't know the active ingredient of ${unknownNames(found)}, and needs it to compare the medicines. The trusted checkers can still check the name.`),
        medscapeCard(found)].filter(Boolean);
      const unknown = new Set(found.unknown.map((item) => item.id));       // "don't mention each other" isn't known for these
      if (!found.pairs.length && !unknown.size) {
        parts.push(note("info", "The US labels don't mention each other", ["No two of these medicines have the same active " +
          "ingredient either. That doesn't mean they are safe together: check them in a checker above, and ask your pharmacist."]));
      }
      for (const pair of found.pairs) parts.push(storePairCard(person, pair, found, name));
      const shown = new Set(found.pairs.map((pair) => [pair.a, pair.b].sort().join(" ")));
      const others = found.medscape.unchecked.filter((pair) => !shown.has([pair.a, pair.b].sort().join(" ")) &&
        !unknown.has(pair.a) && !unknown.has(pair.b));
      if (others.length && (found.pairs.length || unknown.size)) {
        parts.push(el("section", { class: "block" },
          el("h2", { text: "Pairs their US labels don't mention" }),
          el("p", { class: "small-print", text: "That doesn't mean they are safe together. Check them in a checker above too." }),
          el("ul", { class: "unchecked-list" }, others.map((pair) => el("li", {},
            el("span", { class: "ul-names", dir: "auto" }, el("bdi", { text: name(pair.a) }), " + ", el("bdi", { text: name(pair.b) })))))));
      }
      if (found.noLabel.length) {
        parts.push(el("p", { class: "small-print", text: `No US label was found for ${found.noLabel.map((item) => item.name).join(", ")}, so their labels were not read.` }));
      }
      if (found.errors.length) parts.push(note("warn", "The US labels could not all be read", found.errors));
      parts.push(el("p", { class: "source-note" }, icon("info"), el("span", {
        text: "Lines in quotes are copied word for word from the US (FDA) label. Products sold in Saudi Arabia can have different " +
          "leaflets. The app does not judge interactions itself: the checkers above, and your pharmacist, do.",
      })));
      return parts;
    }

    function storePairCard(person, pair, found, name) {
      const quotes = pair.quotes.length ? quotesBlock(person, pair) : null;
      if (quotes && !pair.same.length) quotes.open = true;          // the labels' own words are all this pair has
      return el("article", { class: `card pair ${pair.tone}` },
        el("div", { class: "pair-head" }, pairBadge(pair, found),
          el("h3", { dir: "auto" }, el("bdi", { text: name(pair.a) }), " + ", el("bdi", { text: name(pair.b) }))),
        pair.same.length ? el("div", { class: "rule" },
          el("p", {}, el("strong", { text: "Both contain " + pair.same.join(", ") + "." }), " Taking both can add up to too much."),
          el("p", { class: "rule-how" }, icon("check"), " Take only one of them, unless your doctor said to take both. Ask your pharmacist.")) : null,
        quotes);
    }

    // Fewer than two medicines: how the check with trusted sources works, and what to do first.
    function medscapeStart(person, count) {
      return el("section", { class: "card medscape-card" },
        el("h2", { class: "with-icon" }, icon("shield"), "Check with trusted sources"),
        el("p", {}, count ? "Add at least one more medicine for " : "Add at least two medicines for ", who(person), ". Then:"),
        el("ol", { class: "medscape-steps" },
          el("li", { text: "Come back to Interactions. Each pair of medicines shows here." }),
          el("li", { text: "Open a trusted checker (Medscape, Drugs.com or WebMD) and type the names shown." }),
          kit.STORE ? el("li", { text: "Ask your pharmacist or doctor about anything the checker finds." })
            : el("li", { text: "On each pair, tap “Add what it says”, choose the source and what it says, and tap Save." })),
        el("p", { class: "small-print", text: "Tip: find each medicine in the Saudi (SFDA) list when you add it, so the app knows its active ingredient." }),
        el("div", { class: "action-row" },
          el("a", { class: "btn primary", href: `#/family/${person.id}/add` }, icon("plus"), "Add a medicine")));
    }

    // Trusted checkers are the reference: Medscape, Drugs.com, WebMD, the NIH's DailyMed and MedlinePlus, Mayo
    // Clinic. The app can't read them, so it opens them and lists the names to type; the pharmacist then
    // records what one of them says for each pair.
    function medscapeCard(found) {
      const ms = found.medscape;
      const typed = [];                        // each name once; a medicine's own name when its ingredient is unknown
      for (const [id, list] of Object.entries(ms.names)) {
        for (const text of list) {
          if (!typed.some((item) => item.text.toLowerCase() === text.toLowerCase())) typed.push({ text, guess: ms.byName.includes(id) });
        }
      }
      const sources = ms.sources || [{ id: "medscape", name: "Medscape", checker: ms.url, checks: true }];
      const checkers = sources.filter((source) => source.checks);           // they check two medicines together
      const readers = sources.filter((source) => !source.checks && source.id !== "dailymed");   // DailyMed is in each medicine's links
      const pages = Object.entries(ms.links || {}).filter(([, list]) => list.length);
      return el("section", { class: "card medscape-card" },
        el("h2", { class: "with-icon" }, icon("shield"), "Check with trusted sources"),
        el("p", { text: kit.STORE ? "Interaction checkers used by pharmacists are the reference. Check each pair of medicines in one of them."
          : "Interaction checkers used by pharmacists are the reference. Check each pair in one of them, then record what it says." }),
        el("ol", { class: "medscape-steps" },
          el("li", {}, el("p", { text: "Open a checker:" }),
            el("div", { class: "action-row source-buttons" }, checkers.map((source, index) =>
              button({ class: index ? "btn" : "btn primary", onClick: () => kit.openOutside(source.checker) }, icon("external"), source.name)))),
          el("li", {}, el("p", { text: "Type each of these names:" }),
            el("ul", { class: "name-chips", "aria-label": "Names to type in the checker" },
              typed.map((item) => el("li", { class: item.guess ? "guess" : null, dir: "auto", translate: "no", text: item.text }))),
            typed.some((item) => item.guess) ? el("p", { class: "small-print", text: "A dashed name is the name you typed: " +
              "the app doesn't know its active ingredient. If the checker doesn't find it, type the active ingredient from the box." }) : null),
          kit.STORE ? el("li", { text: "Ask your pharmacist or doctor about anything the checker finds." })
            : el("li", { text: "On each pair below, tap “Add what it says”, choose the source and what it says, and tap Save." })),
        pages.length ? el("details", { class: "source-pages" },
          el("summary", { text: "Or read about each medicine (Drugs.com, the label on DailyMed, MedlinePlus, Mayo Clinic)" }),
          el("ul", { class: "source-list" }, pages.map(([id, list]) => el("li", {},
            el("strong", { dir: "auto", text: (found.medicines[id] || {}).name || "" }),
            el("span", { class: "source-links" }, list.map((link) =>
              button({ class: "link-btn", onClick: () => kit.openOutside(link.url) }, link.label)))))),
          readers.length ? el("p", { class: "small-print" }, "Also: ", readers.map((source, index) => [index ? " · " : "",
            button({ class: "link-btn", onClick: () => kit.openOutside(source.checker) }, source.name)]),
            " (search the medicine there).") : null) : null,
        ms.toCheck && !kit.STORE ? el("p", { class: `medscape-progress${ms.allChecked ? " done" : ""}` },
          icon(ms.allChecked ? "check" : "info"), " ", el("span", { text: medscapeProgress(ms) })) : null);
    }

    // What a trusted source says about one pair, or a button to record it.
    function medscapeBox(person, pair, found, name) {
      const checked = pair.medscape;
      const change = () => medscapeDialog(person, pair, found, name);
      if (!checked) {
        const due = found.medscape.unchecked.some((item) => [item.a, item.b].sort().join(" ") === [pair.a, pair.b].sort().join(" "));
        return due ? el("div", { class: "medscape-box missing" },
          el("p", {}, icon("shield"), " Not checked in a trusted source yet."),
          button({ class: "btn small", onClick: change }, icon("plus"), "Add what it says")) : null;
      }
      return el("div", { class: `medscape-box ${checked.tone}` },
        checked.note ? el("p", { class: "mb-note", dir: "auto", translate: "no", text: checked.note }) : null,
        el("p", { class: "mb-meta" }, icon("shield"), " ",
          el("span", { text: `Checked on ${checked.sourceName || "Medscape"} by ${checked.checkedBy}, ${niceDate(checked.checkedOn)}.` }), " ",
          button({ class: "link-btn", onClick: change }, "Change")));
    }

    // Record what a trusted source says about two medicines. It fits everyone in the family who takes the same two.
    function medscapeDialog(person, pair, found, name) {
      const ms = found.medscape, current = pair.medscape;
      const byName = [pair.a, pair.b].filter((id) => ms.byName.includes(id)).map(name);
      const sources = ms.sources || [{ id: "medscape", name: "Medscape", levels: ms.levels }];
      let source = sources.find((item) => item.id === ((current && current.source) || "medscape")) || sources[0];
      const sourceSelect = el("select", { class: "text-input", "aria-label": "Where you checked it" },
        sources.map((item) => el("option", { value: item.id, text: item.name, selected: item.id === source.id })));
      const choices = el("div", { class: "level-choices", role: "radiogroup", "aria-label": "What it says" });
      const drawChoices = () => fill(choices, Object.entries(source.levels).map(([key, words]) => el("label", { class: `level-choice lc-${key}` },
        el("input", { type: "radio", name: "medscapeLevel", value: key,
          checked: Boolean(current && current.source === source.id && current.level === key) }),
        el("span", { text: words }))));
      drawChoices();
      const levelLabel = el("span", { class: "field-label", text: `What ${source.name} says` });
      sourceSelect.addEventListener("change", () => {
        source = sources.find((item) => item.id === sourceSelect.value) || sources[0];
        levelLabel.textContent = tf("What {1} says", source.name);
        drawChoices();
      });
      const advice = el("textarea", { class: "text-input", rows: "3", maxlength: "600", dir: "auto", "aria-label": "What to do, in your words",
        placeholder: "Like: take them 4 hours apart" }, current ? current.note : "");
      const by = el("input", { class: "text-input", maxlength: "60", dir: "auto", autocomplete: "name", "aria-label": "Checked by",
        value: current ? current.checkedBy : ms.checkedBy, placeholder: "Your name" });
      const problem = el("div", {});
      let close = null;
      const body = { profile: person.id, a: pair.a, b: pair.b };
      const form = el("form", { class: "dialog-form", onSubmit: async (event) => {
        event.preventDefault();
        const chosen = choices.querySelector("input:checked");
        try {
          await api.post("/api/medscape/save", Object.assign({ source: source.id, level: chosen ? chosen.value : "", note: advice.value,
            checkedBy: by.value }, body));
          close();
          toast("Saved. It shows for everyone in the family who takes these two.", "good");
          rerender();
        } catch (error) {
          fill(problem, note("danger", "", error.message));
        }
      } },
      el("p", { class: "small-print", text: "Find this pair in a trusted checker, then choose the source and what it says." }),
      byName.length ? el("p", { class: "small-print", text: `The app doesn't know the active ingredient of ${byName.join(" and ")}, ` +
        "so this result fits only medicines with the same name." }) : null,
      el("label", { class: "field" }, el("span", { class: "field-label", text: "Where you checked it" }), sourceSelect),
      el("div", { class: "field" }, levelLabel, choices),
      el("label", { class: "field" }, el("span", { class: "field-label", text: "What to do, in your words (optional)" }), advice,
        el("span", { class: "field-hint", text: "The family sees this, and the AI helper reads it." })),
      kit.state.pharmacist && kit.state.pharmacist.set
        ? el("p", { class: "small-print", text: "Saved in the name of the pharmacist who unlocked pharmacist mode." })
        : el("label", { class: "field" }, el("span", { class: "field-label", text: "Checked by" }), by),
      problem,
      el("div", { class: "form-actions" },
        el("button", { class: "btn primary", type: "submit" }, icon("check"), "Save"),
        current ? button({ class: "btn danger", onClick: async () => {
          try {
            await api.post("/api/medscape/remove", body);
            close();
            rerender();
          } catch (error) {
            fill(problem, note("danger", "", error.message));
          }
        } }, icon("trash"), "Remove") : null,
        button({ class: "btn ghost", onClick: () => close() }, "Cancel")));
      close = dialog(`Checked: ${name(pair.a)} + ${name(pair.b)}`, form);
      (choices.querySelector("input:checked") || choices.querySelector("input")).focus();
    }

    function pairCard(person, pair, found, name) {
      return el("article", { class: `card pair ${pair.tone}` },
        el("div", { class: "pair-head" }, pairBadge(pair, found),
          el("h3", { dir: "auto" }, el("bdi", { text: name(pair.a) }), " + ", el("bdi", { text: name(pair.b) }))),
        medscapeBox(person, pair, found, name),
        pair.same.length ? el("div", { class: "rule" },
          el("p", {}, el("strong", { text: "Both contain " + pair.same.join(", ") + "." }), " Taking both can add up to too much."),
          el("p", { class: "rule-how" }, icon("check"), " Take only one of them, unless your doctor said to take both. Ask your pharmacist.")) : null,
        pair.rules.map((rule) => el("div", { class: "rule" },
          el("p", { text: rule.what }),
          el("p", { class: "rule-how" }, icon("check"), " ", el("span", { text: rule.how })),
          rule.timing ? timingBox(person, rule) : null,
          el("p", { class: "rule-source" }, rule.reviewed ? el("span", { class: "badge ok", title: (rule.checkedBy || []).join(" ") }, icon("shield"), "Checked")
            : el("span", { class: "badge warn", text: "Draft" }), ` Source: ${rule.source}`,
            rule.reviewed && rule.checkedBy && rule.checkedBy.length ? el("span", { class: "small-print", text: ` · ${rule.checkedBy.join(" ")}` }) : null,
            " ", kit.reportButton({ kind: "rule", ref: rule.id, title: `${name(pair.a)} + ${name(pair.b)}: ${rule.what}`.slice(0, 200) }, "Report")))),
        pair.quotes.length ? quotesBlock(person, pair) : null);
    }

    // "What the US labels say": the labels' own words, in Arabic once the AI helper has translated them (on the Mac).
    function quotesBlock(person, pair) {
      const AL = kit.arabicLabel;
      const box = el("details", { class: "quotes" },
        el("summary", { text: `What the US labels say (${pair.quotes.length})` }),
        pair.quotes.map((quote) => el("blockquote", {},
          kit.ARABIC ? el("p", { class: "quote-from", translate: "no", text: tf("{1}'s US label · {2}", quote.name, quote.section) })
            : el("p", { class: "quote-from" }, el("bdi", { text: quote.name }), `'s US label · ${quote.section}`),
          AL.text(quote.id) ? el("p", Object.assign({ class: "quote-text" }, AL.AR), AL.text(quote.id))
            : el("p", Object.assign({ class: "quote-text" }, ENGLISH), markedQuote(quote)))),
        kit.ARABIC ? quotesArabic(person, pair) : null);
      if (kit.ARABIC) (fam.quotes = fam.quotes || []).push({ person, pair, box });
      return box;
    }

    function quotesArabic(person, pair) {
      const AL = kit.arabicLabel;
      const ids = pair.quotes.map((quote) => quote.id).filter(Boolean);
      const left = AL.missing(ids);
      if (!ids.length) return null;
      const parts = [];
      const block = left.length ? AL.block() : "";
      if (block) parts.push(el("p", { class: "small-print", text: AL.blocked[block] }));
      else if (left.length) {
        const cost = AL.cost(pair.translate);
        const go = button({ class: "btn small", onClick: async () => {
          go.disabled = true;
          fill(go, el("span", { class: "spinner" }), t("Translating into Arabic ..."));
          const result = await AL.request(ids, () => api.get("/api/interactions", { profile: person.id, lang: "ar" }).catch(() => null));
          if (result.on && result.on > (fam.arabicOn || "")) fam.arabicOn = result.on;
          refreshArabic();
          if (!result.ok) toast(result.error, "bad");
          else if (result.held) toast(AL.heldText(result.held), "bad");
        } }, icon("chat"), cost ? tf("Translate into Arabic ({1})", cost) : "Translate into Arabic");
        parts.push(go);
      }
      if (left.length < ids.length) {
        parts.push(el("p", { class: "small-print", text: AL.draft(fam.arabicOn) }),
          kit.reportButton({ kind: "arabic", ref: `${pair.a}+${pair.b}`.slice(0, 200),
            title: `${[...new Set(pair.quotes.map((quote) => quote.name))].join(" + ")}: US label quotes`.slice(0, 200) },
            "Report a problem with the Arabic"),
          AL.englishButton());
      }
      return el("div", { class: "quotes-ar" }, parts);
    }

    // After a translation (or "Show the English"): the quotes again, open as they were.
    function refreshArabic() {
      const blocks = fam.quotes || [];
      fam.quotes = [];
      for (const item of blocks) {
        if (!item.box.isConnected) continue;
        const fresh = quotesBlock(item.person, item.pair);       // (it adds itself to fam.quotes)
        fresh.open = item.box.open;
        kit.keepPlace(item.box.parentNode, () => item.box.replaceWith(fresh));
      }
    }

    function markedQuote(quote) {
      const pieces = [];
      let at = 0;
      for (const [start, end] of quote.marks || []) {
        if (start < at) continue;
        pieces.push(quote.text.slice(at, start), el("mark", { translate: "no", text: quote.text.slice(start, end) }));
        at = end;
      }
      pieces.push(quote.text.slice(at));
      return pieces.filter((piece) => piece !== "");
    }

    function timingBox(person, rule) {
      const timing = rule.timing;
      if (timing.ok) return el("p", { class: "timing ok" }, icon("clock"), " Your times already keep them apart.");
      return el("div", { class: "timing" },
        timing.problems.map((line) => el("p", {}, icon("clock"), " ", el("span", { text: line }))),
        timing.fix ? el("div", { class: "timing-fix" }, el("span", { text: timing.fix.text }),
          button({ class: "btn small primary", onClick: async () => {
            try {
              await api.post("/api/family/medicine/times", { profile: person.id, id: timing.fix.medicine, times: timing.fix.times });
              toast("The new times are saved. Update the alerts in Calendar too.", "good");
              rerender();
            } catch (error) {
              toast(error.message, "bad");
            }
          } }, "Use these times")) : el("p", { class: "small-print", text: "No times between 06:00 and 23:00 keep them apart: ask your pharmacist." }));
    }

    // ---------- what app.js calls ----------

    function open(place) {
      if (place[0] === "today") return openToday();
      return openFamily(place);
    }

    return { views: ["today", "family"], open, refreshArabic };
  };
})();
