// Tabella, iPhone edition: the offline helper (a "service worker").
// It keeps the app's files on the phone, so the app opens without the internet, and fetches a new
// version when one is published. webbuild.py fills in the build number and the list of files.
const BUILD = "4689ffd5a4";
const FILES = [
 "LICENSES.txt",
 "app-edb50acefd.zip",
 "app.js",
 "ar.js",
 "ask.js",
 "certifi-2026.4.22-py3-none-any.whl",
 "charset_normalizer-3.4.7-py3-none-any.whl",
 "contents.js",
 "engine-worker.js",
 "engine.js",
 "family.js",
 "hero-dark.jpg",
 "hero-light.jpg",
 "i18n.js",
 "icon-192.png",
 "icon-512.png",
 "icon.svg",
 "idna-3.11-py3-none-any.whl",
 "index.html",
 "learn.js",
 "manifest.webmanifest",
 "pyodide-lock.json",
 "pyodide.asm.mjs",
 "pyodide.asm.wasm",
 "pyodide.mjs",
 "python_stdlib.zip",
 "requests-2.33.1-py3-none-any.whl",
 "safety.js",
 "scenes.js",
 "share.js",
 "style.css",
 "supplements.js",
 "touch-icon.png",
 "urllib3-2.6.3-py3-none-any.whl",
 "web-build.json",
 "zxing-reader.js",
 "zxing-share.js",
 "zxing_reader.wasm"
];
const CACHE = `medguide-${BUILD}`;
const KEPT_FILES = "medguide-files";      // calendar files the app hands to Safari (app.js)

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // "no-cache": ask the website whether each file changed, so a file the page just downloaded isn't fetched twice.
    await cache.addAll(FILES.map((file) => new Request(file, { cache: "no-cache" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("medguide-") && name !== CACHE && name !== KEPT_FILES) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

function isPage(url) {
  const base = new URL("./", self.location.href).href;
  return url.href.split(/[?#]/)[0] === base || url.pathname.endsWith("/index.html");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;       // FDA, YouTube and the Saudi relay go straight out
  event.respondWith((async () => {
    const kept = await (await caches.open(KEPT_FILES)).match(request.url);
    if (kept) return kept;
    const cache = await caches.open(CACHE);
    if (request.mode === "navigate" && isPage(url)) {
      const page = await cache.match("index.html");
      if (page) return page;
    }
    const found = await cache.match(request, { ignoreSearch: true });
    if (found) return found;
    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === "navigate") {
        const page = await cache.match("index.html");
        if (page) return page;
      }
      return new Response("Tabella is offline.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  })());
});
