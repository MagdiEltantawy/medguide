// Tabella, iPhone edition: starts the app's engine (engine-worker.js) and passes it the screens'
// questions. app.js finds window.MedGuideEngine and asks it instead of a server on a Mac.
// It also keeps the app working offline (sw.js) and says when a new version is ready.
// In the App Store edition (<html data-store>, storebuild.py) the app's files are inside the app itself: no
// offline helper, nothing to download, and new versions come from the App Store.
(function () {
  "use strict";

  const STORE = document.documentElement.hasAttribute("data-store");

  const splash = document.getElementById("webStart");
  const splashText = document.getElementById("webStartText");
  const waiting = new Map();
  let nextId = 1;
  let failed = "";
  const startedAt = Date.now();
  // The words people see, in this phone's language (i18n.js and ar.js load before this file).
  const t = (text) => (window.TabellaI18n && text ? window.TabellaI18n.t(text) : text);

  function say(text) {
    if (splashText && text) splashText.textContent = t(text);
  }

  function banner(text, actionLabel, action) {
    const old = document.getElementById("webBanner");
    if (old) old.remove();
    const box = document.createElement("div");
    box.id = "webBanner";
    box.className = "web-banner";
    box.setAttribute("role", "status");
    const words = document.createElement("span");
    words.textContent = t(text);
    box.append(words);
    if (actionLabel) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn small primary";
      button.textContent = t(actionLabel);
      button.addEventListener("click", action);
      box.append(button);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.className = "web-banner-close";
    close.setAttribute("aria-label", t("Close"));
    close.textContent = "×";
    close.addEventListener("click", () => box.remove());
    box.append(close);
    document.body.append(box);
  }

  function fail(error) {
    if (failed) return;
    failed = t("Tabella couldn't start on this phone. Close the app and open it again.");
    console.error("Tabella engine:", error);
    for (const [, promise] of waiting) promise.reject(new Error(failed));
    waiting.clear();
    if (!splash) return;
    splash.hidden = false;
    splash.classList.add("failed");
    say("Tabella couldn't start on this phone.");
    const help = document.createElement("p");
    help.className = "web-start-help";
    help.textContent = STORE
      ? t("Close Tabella and open it again. If it still doesn't start, update the iPhone "
        + "(Settings › General › Software Update).")
      : t("The first start needs the internet. If it still doesn't start, update the iPhone "
        + "(Settings › General › Software Update), then open the app again.");
    const detail = document.createElement("p");
    detail.className = "web-start-detail";
    detail.textContent = String(error || "");
    const again = document.createElement("button");
    again.type = "button";
    again.className = "btn primary";
    again.textContent = t("Try again");
    again.addEventListener("click", () => location.reload());
    splash.querySelector(".web-start-box").append(help, again, detail);
  }

  let worker = null;
  try {
    worker = new Worker("engine-worker.js", { type: "module" });
  } catch (error) {
    fail(error && error.message);
  }

  function ask(message, transfer) {
    if (failed || !worker) return Promise.reject(new Error(failed || t("The app's engine is not running.")));
    return new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      worker.postMessage(Object.assign({ id }, message), transfer || []);
    });
  }

  if (worker) {
    worker.onmessage = (event) => {
      const message = event.data || {};
      if (message.id) {
        const promise = waiting.get(message.id);
        if (!promise) return;
        waiting.delete(message.id);
        if (message.ok) promise.resolve(message);
        else promise.reject(new Error(message.error || "Something went wrong inside the app. Please try again."));
        return;
      }
      if (message.kind === "progress") {
        say(message.text);
      } else if (message.kind === "ready") {
        if (splash) {
          splash.classList.add("done");
          setTimeout(() => { splash.hidden = true; }, 350);
        }
        console.info(`Tabella ${message.version} started in ${Date.now() - startedAt} ms`);
      } else if (message.kind === "failed") {
        fail(message.error);
      } else if (message.kind === "warning") {
        banner(message.text);
      }
    };
    worker.onerror = (event) => fail((event && event.message) || "The app's engine could not start.");
  }

  // The first start downloads the app once; say so if it takes a while.
  setTimeout(() => {
    if (!STORE && !failed && splash && !splash.hidden && !splash.classList.contains("done")) {
      say("The first start downloads the app once (about 15 MB). Next time it opens at once, even without the internet.");
    }
  }, 6000);

  window.MedGuideEngine = {
    async request(method, url, body, session) {
      const answer = await ask({ kind: "request", method, url, body: body || "", session: session || "" });
      return JSON.parse(answer.text);
    },
    // The code on a medicine box: a photo's bytes (Uint8Array) or a camera frame (ImageData) -> [{text, kind}].
    // The pixels are handed over, not copied (the page doesn't need them again).
    async decode(image) {
      let picture = image;
      let transfer = [];
      if (image && image.data && image.width) {        // a camera frame: its pixels, as a plain object
        picture = { width: image.width, height: image.height, data: image.data };
        transfer = [image.data.buffer];
      } else if (image && image.buffer) {               // a photo's bytes
        transfer = [image.buffer];
      }
      const answer = await ask({ kind: "decode", image: picture }, transfer);
      return answer.codes || [];
    },
    save() {
      return ask({ kind: "save" }).then((answer) => answer.ok, () => false);
    },
  };

  // Save the family's files when the app goes to the background (the phone may close it there).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") window.MedGuideEngine.save();
  });
  window.addEventListener("pagehide", () => window.MedGuideEngine.save());

  // Ask Safari to keep the app's storage (a Home Screen app keeps it anyway).
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // The offline helper: keeps the app's files on the phone, and fetches new versions.
  if (!STORE && "serviceWorker" in navigator && window.isSecureContext) {
    const hadHelper = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Offline helper:", error));
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadHelper) return;          // the very first start: nothing to restart
      banner("A new version of Tabella is ready.", "Restart", async () => {
        await window.MedGuideEngine.save();
        location.reload();
      });
    });
  }
})();
