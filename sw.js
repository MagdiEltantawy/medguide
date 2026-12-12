// Medicine Guide, iPhone edition: the offline helper (a "service worker").
// It keeps the app's files on the phone, so the app opens without the internet, and fetches a new
// version when one is published. webbuild.py fills in the build number and the list of files.
const BUILD = "2ae3a09bb3";
const FILES = [
 "LICENSES.txt",
 "index.html",
 "manifest.webmanifest",
 "static/app-30e65d5ab3.zip",
 "static/app.js",
 "static/ask.js",
 "static/contents.js",
 "static/engine-worker.js",
 "static/engine.js",
 "static/family.js",
 "static/hero-dark.jpg",
 "static/hero-light.jpg",
 "static/icon-192.png",
 "static/icon-512.png",
 "static/icon.svg",
 "static/learn.js",
 "static/pyodide/pyodide-lock.json",
 "static/pyodide/pyodide.asm.mjs",
 "static/pyodide/pyodide.asm.wasm",
 "static/pyodide/pyodide.mjs",
 "static/pyodide/python_stdlib.zip",
 "static/safety.js",
 "static/scenes.js",
 "static/style.css",
 "static/touch-icon.png",
 "static/wheels/certifi-2026.4.22-py3-none-any.whl",
 "static/wheels/charset_normalizer-3.4.7-py3-none-any.whl",
 "static/wheels/idna-3.11-py3-none-any.whl",
 "static/wheels/requests-2.33.1-py3-none-any.whl",
 "static/wheels/urllib3-2.6.3-py3-none-any.whl",
 "static/zxing/es/reader/index.js",
 "static/zxing/es/share.js",
 "static/zxing/reader/zxing_reader.wasm",
 "web-build.json"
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
      return new Response("Medicine Guide is offline.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  })());
});
