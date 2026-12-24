// Tabella, iPhone edition: the app's engine.
//
// This worker runs Tabella's own Python code inside Safari, with Pyodide (Python made for web
// pages). engine.js, in the page, sends it each question from the screens and gets back the same JSON
// answer the Mac app's server would send. The family's files live in this browser's own storage on the
// phone (IndexedDB), as the folder /data. The barcode reader (zxing) also runs here, away from the page.
// Every file of the website sits next to this one (webbuild.py makes the folder without folders inside).
// The App Store edition (storebuild.py) names Pyodide's file pyodide.js instead: the iPhone app serves .js files
// as JavaScript, but doesn't know .mjs.

import { loadPyodide } from "./pyodide.mjs";

const here = (path) => new URL(path, import.meta.url).href;
const tell = (message) => postMessage(message);

let py = null;              // Pyodide, once started
let handle = null;          // medguide.webengine.handle(method, url, body, session) -> JSON text
let saving = Promise.resolve(true);
let saveTimer = 0;
let warnedSave = false;
let reader = null;          // the barcode reader, loaded the first time a box is checked

async function bytes(path) {
  const response = await fetch(here(path));
  if (!response.ok) throw new Error(`Could not load ${path} (error ${response.status}).`);
  return response.arrayBuffer();
}

function syncfs(populate) {
  return new Promise((resolve, reject) => py.FS.syncfs(populate, (error) => (error ? reject(error) : resolve())));
}

// Write the family's files to the phone's storage. One save at a time, in order.
function save() {
  clearTimeout(saveTimer);
  saving = saving.then(() => syncfs(false).then(() => true, (error) => {
    console.warn("Tabella: saving failed", error);
    if (!warnedSave) {
      warnedSave = true;
      tell({ kind: "warning", text: "Your latest change could not be saved on this phone. Free some space "
        + "(Settings › General › iPhone Storage), then try again." });
    }
    return false;
  }));
  return saving;
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 1500);
}

async function start() {
  tell({ kind: "progress", text: "Getting the app ready…" });
  const response = await fetch(here("./web-build.json"), { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load web-build.json (error ${response.status}).`);
  const build = await response.json();
  py = await loadPyodide({ indexURL: here("./"), stdout: () => {}, stderr: (line) => console.warn(line) });
  tell({ kind: "progress", text: "Opening the app's files…" });
  const site = py.runPython("import site; site.getsitepackages()[0]");
  for (const wheel of build.wheels) py.unpackArchive(await bytes(`./${wheel}`), "wheel", { extractDir: site });
  py.unpackArchive(await bytes(`./${build.app}`), "zip", { extractDir: "/app" });
  py.FS.mkdirTree("/data");
  py.FS.mount(py.FS.filesystems.IDBFS, {}, "/data");
  await syncfs(true);
  tell({ kind: "progress", text: "Opening your family's medicines…" });
  py.globals.set("_relay", String(build.relay || ""));
  // The App Store edition (storebuild.py) says so here, with the address for problem reports and the company's name
  // (for its privacy policy and terms) chosen when it was made.
  py.globals.set("_edition", String(build.edition || ""));
  py.globals.set("_support", String(build.support || ""));
  py.globals.set("_company", String(build.company || ""));
  py.globals.set("_company_ar", String(build.companyAr || ""));
  handle = py.runPython(`
import os, sys
os.environ["MEDGUIDE_DATA"] = "/data"
os.environ["MEDGUIDE_SAUDI_RELAY"] = _relay
os.environ["MEDGUIDE_EDITION"] = _edition
os.environ["MEDGUIDE_SUPPORT_EMAIL"] = _support
os.environ["MEDGUIDE_COMPANY"] = _company
os.environ["MEDGUIDE_COMPANY_AR"] = _company_ar
sys.path.insert(0, "/app")
from pathlib import Path
import urllib3.contrib.emscripten.fetch as _fetch
_fetch._SHOWN_STREAMING_WARNING = True    # whole answers (not streamed) are expected here: no console warning
from medguide import webengine
webengine.use_published(Path("/app/published"))
webengine.handle
`);
  tell({ kind: "ready", version: build.version, build: build.build });
}

// ---------- reading the code on a medicine box ----------

function zxing() {
  if (!reader) {
    reader = import("./zxing-reader.js").then((module) => {
      module.prepareZXingModule({
        overrides: {
          locateFile: (path, prefix) => (path.endsWith(".wasm") ? here("./zxing_reader.wasm") : prefix + path),
        },
      });
      return module;
    });
    reader.catch(() => { reader = null; });
  }
  return reader;
}

// A photo (JPEG bytes) or a camera frame (ImageData) -> [{text, kind}], the square 2D codes first.
async function decode(image) {
  const module = await zxing();
  const results = await module.readBarcodes(image, {
    tryHarder: true,
    formats: ["DataMatrix", "QRCode", "EAN-13", "EAN-8", "UPC-A", "UPC-E", "Code128", "DataBar", "ITF"],
    maxNumberOfSymbols: 4,
  });
  const codes = results.filter((result) => result.isValid && result.text)
    .map((result) => ({ text: String(result.text).slice(0, 200), kind: String(result.format || "") }));
  return codes.sort((a, b) => (/matrix/i.test(b.kind) ? 1 : 0) - (/matrix/i.test(a.kind) ? 1 : 0));
}

// ---------- questions from the page ----------

const ready = start();
ready.catch((error) => tell({ kind: "failed", error: String((error && error.message) || error) }));

onmessage = async (event) => {
  const message = event.data || {};
  const { id, kind } = message;
  try {
    if (kind === "request") {
      await ready;
      const text = handle(String(message.method), String(message.url), String(message.body || ""), String(message.session || ""));
      if (message.method === "GET") saveSoon(); else await save();
      tell({ id, ok: true, text });
    } else if (kind === "save") {
      await ready;
      tell({ id, ok: await save() });
    } else if (kind === "decode") {
      tell({ id, ok: true, codes: await decode(message.image) });
    } else {
      tell({ id, ok: false, error: "Unknown question." });
    }
  } catch (error) {
    tell({ id, ok: false, error: String((error && error.message) || error) });
  }
};
