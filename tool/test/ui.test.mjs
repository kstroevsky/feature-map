// The map as people use it, in a headless Chrome: a small project set up with this copy of the tool
// (init, bind, build), served locally, with a fake database standing in for the artifact's.
// Run: node --test --test-timeout=900000 tool/test/ui.test.mjs   (each test has its own 60 s limit; on Node 22 the
// command-line limit also bounds the whole file)   (skipped when no Chrome is found; set CHROME_PATH)
// Tests wait on what the page says (FeatureBind.state(), the DOM), never on fixed delays, and run on a page clock
// they control. A failing test leaves a screenshot in tool/test/.artifacts/.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";
import { prepareOriginalPanel } from "./helpers/original-panel.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = findChrome();
const skip = !CHROME && "no Chrome or Chromium found (set CHROME_PATH)";

const BOARD = `<!doctype html><html><head><title>b1</title></head><body>
<h2>Export</h2>
<button id="go" onclick="document.getElementById('st').textContent='Exported'">Export now</button>
<p id="st">Not yet</p>
<nav aria-label="Breadcrumb">Library / Session</nav>
<button class="copy">Copy link</button>
<script>
const __boot = localStorage.getItem("acme-proto-ui");
const __ui = Object.assign({ ok: true }, JSON.parse(__boot || "{}"));
localStorage.setItem("acme-proto-ui", JSON.stringify({ board: true }));
document.body.dataset.bootStorage = String(__boot);
document.body.dataset.storageOk = String(__ui.ok && localStorage.getItem("acme-proto-ui") === '{"board":true}');
</script>
</body></html>`;
const BOARD2 = `<!doctype html><html><head><title>b2</title></head><body><h2>Share</h2><button class="share">Share</button></body></html>`;
// A big static board with the feature far from the corner: a walkthrough there must zoom to its steps.
const BOARD3 = `<!doctype html><html><head><title>b3</title><style>body{margin:0;width:3200px;height:2400px;position:relative}</style></head><body>
<h1 style="position:absolute;left:40px;top:30px">Settings sheet</h1>
<button class="open" style="position:absolute;left:2700px;top:1900px">Open settings</button>
<p class="hint" style="position:absolute;left:2700px;top:1960px">Layout is kept per person</p>
</body></html>`;

// One page with two tabs; the second is hidden until its tab is pressed.
const BOARD4 = `<!doctype html><html><head><title>b4</title><style>section{display:none}section.on{display:block}</style></head><body>
<button class="tab" data-tab="first">First</button><button class="tab" data-tab="second">Second</button>
<section id="first" class="on"><p>First tab</p></section>
<section id="second"><button class="deep">Deep setting</button></section>
<script>document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { document.querySelectorAll("section").forEach(s => s.classList.toggle("on", s.id === b.dataset.tab)); }));</script>
</body></html>`;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

let root, srv, page, LOAD, PROJ;

function fixture() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-ui-"));
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "app", url: "https://example.invalid/app" }],
    root,
    phases: ["MVP", "Later"],
    current: "MVP",
  });
  fs.mkdirSync(path.join(root, "design"));
  fs.writeFileSync(path.join(root, "design", "Board.html"), BOARD);
  fs.writeFileSync(path.join(root, "design", "Board2.html"), BOARD2);
  fs.writeFileSync(path.join(root, "design", "Board3.html"), BOARD3);
  fs.writeFileSync(path.join(root, "design", "Board4.html"), BOARD4);
  fs.mkdirSync(path.join(root, "shots"));
  fs.writeFileSync(path.join(root, "shots", "home.png"), PNG);
  fs.writeFileSync(
    path.join(root, "shots", "regions.json"),
    JSON.stringify({
      "home.png": {
        title: "Home · iPhone",
        w: 390,
        h: 844,
        regions: [{ id: "save", label: "Save", x: 20, y: 700, w: 120, h: 44 }],
      },
    }),
  );
  const cfgFile = path.join(
    root,
    JSON.parse(fs.readFileSync(path.join(root, ".feature-map.json"), "utf8"))
      .config,
  );
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases = [
    {
      id: "app",
      title: "App",
      kind: "html",
      dir: "../design",
      url: "https://example.invalid/app",
      boards: [
        { file: "Board.html", title: "B1 · Export", w: 900, h: 600 },
        { file: "Board2.html", title: "B2 · Share", w: 900, h: 600 },
        { file: "Board3.html", title: "B3 · Settings", w: 3200, h: 2400 },
        {
          file: "Board4.html",
          title: "B4 · Tabs",
          w: 900,
          h: 600,
          views: [
            { id: "second", title: "Second tab", click: '[data-tab="second"]' },
          ],
        },
      ],
    },
    { id: "ios", title: "iOS screens", kind: "images", dir: "../shots" },
  ];
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  fs.writeFileSync(
    path.join(path.dirname(cfgFile), cfg.features.file),
    JSON.stringify([
      {
        name: "Export",
        area: "Share",
        phase: "mvp",
        status: "drawn",
        desc: "Export the session.",
        src: "B1",
      },
      { name: "Breadcrumbs", area: "Nav", phase: "mvp", status: "drawn" },
      { name: "Share link", area: "Share", phase: "mvp", status: "drawn" },
      { name: "Settings", area: "Core", phase: "mvp", status: "drawn" },
      {
        name: "Fast with long sessions",
        area: "Core",
        phase: "mvp",
        quality: true,
      },
      { name: "Deep setting", area: "Core", phase: "mvp", status: "drawn" },
      {
        name: "Save on the phone",
        area: "Core",
        phase: "mvp",
        status: "drawn",
      },
    ]),
  );
  const load = () => {
    const c = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    c.__dir = path.dirname(cfgFile);
    c.__file = cfgFile;
    return c;
  };
  const projFile = path.join(path.dirname(cfgFile), "product", "project.json");
  LOAD = load;
  PROJ = projFile;
  B.bindRule(load(), "Board.html", { text: "Export now" }, ["export:1"]);
  B.bindRule(load(), "Board.html", { attr: 'id="st"' }, ["export:2"]);
  B.bindRule(load(), "Board.html", { text: "Library / Session" }, [
    "breadcrumbs",
  ]);
  B.bindRule(load(), "Board.html", { text: "Copy link" }, ["share-link"]);
  B.bindRule(load(), "Board2.html", { attr: 'class="share"' }, ["share-link"]);
  B.bindRule(load(), "Board3.html", { text: "Open settings" }, ["settings:1"]);
  B.bindRule(load(), "Board3.html", { text: "Layout is kept per person" }, [
    "settings:2",
  ]);
  B.bindRule(load(), "Board4.html", { text: "Deep setting", view: "second" }, [
    "deep-setting",
  ]);
  B.bindRule(load(), "home.png", { attr: 'data-region="save"' }, [
    "save-on-the-phone",
  ]);
  B.markVariant(load(), "share-link", {
    board: "Board.html",
    variant: "copy",
    title: "Copy a link",
  });
  B.markVariant(load(), "share-link", {
    board: "Board2.html",
    variant: "sheet",
    title: "Share sheet",
  });
  // Two platforms, and what a test run found: Export works on iOS; Breadcrumbs does not.
  const proj = JSON.parse(fs.readFileSync(projFile, "utf8"));
  fs.writeFileSync(
    projFile,
    JSON.stringify({
      ...proj,
      platforms: [
        { k: "ios", t: "iOS" },
        { k: "android", t: "Android" },
      ],
      readyText: "verified everywhere",
    }),
  );
  fs.mkdirSync(path.join(path.dirname(cfgFile), "log"), { recursive: true });
  fs.writeFileSync(
    path.join(path.dirname(cfgFile), "log", "checks.json"),
    JSON.stringify({
      runs: [],
      status: {
        export: { ios: { v: "works", build: "142", date: "2026-12-03" } },
        breadcrumbs: {
          ios: { v: "fails", build: "142", note: "Back goes to Library" },
        },
      },
    }),
  );
  fs.writeFileSync(
    path.join(path.dirname(cfgFile), "log", "issues.json"),
    JSON.stringify({
      byFeature: {
        export: [
          {
            number: 12,
            title: "Export button misaligned",
            state: "open",
            url: "https://github.com/o/r/issues/12",
          },
        ],
      },
    }),
  );
  fs.writeFileSync(
    path.join(path.dirname(cfgFile), "log", "parity.json"),
    JSON.stringify({
      byFeature: {
        breadcrumbs: {
          state: "different",
          note: "PR-24: crumbs become tabs",
          ref: "Library / Session crumbs",
        },
      },
    }),
  );
  B.build(load()); // the change log's baseline
  fs.writeFileSync(
    path.join(root, "design", "Board.html"),
    BOARD.replace('<button id="go"', '<button id="go" class="primary"'),
  );
  const r = B.build(load());
  assert.deepEqual(
    r.news && r.news.changed,
    ["export"],
    "the second build records Export as changed",
  );
  return path.join(root, "feature-map", "dist");
}

/**
 * The page's fake database. Collections answer snapshots (and keep the callback, so a test can play another
 * person's change); writes are recorded, or refused with `refuse`; `docs` seeds documents `get` answers.
 */
const FAKE_DB = (
  uid,
  can,
  refuse = "",
  docs = {},
  permissionError = false,
  role = "editor",
  includeRoleMethods = true,
  holdGets = false,
) => `(() => {
  window.__writes = []; window.__failedWrites = []; window.__deletes = []; window.__cbs = {}; window.__docs = ${JSON.stringify(docs)};
  window.__subscriptionStops = []; const subscriptionStops = window.__subscriptionStops;
  window.__holdWrites = false; window.__heldWrites = []; window.__failNextWriteCode = null; window.__failWriteCodes = []; window.__failNextDeleteCode = null;
  window.__failGetCount = 0; window.__failGetCode = "unavailable"; window.__holdGets = ${JSON.stringify(holdGets)}; window.__heldGets = [];
  window.__docGetMetadata = { fromCache: false, hasPendingWrites: false };
  window.__releaseNextGet = (code) => { const release = window.__heldGets.shift(); if (release) release(code); };
  window.__releaseWrites = () => window.__heldWrites.splice(0).forEach(release => release());
  window.__releaseNextWrite = (code) => { const release = window.__heldWrites.shift(); if (release) release(code); };
  const mergeFields = (current, patch) => {
    const result = { ...current };
    for (const [field, value] of Object.entries(patch)) {
      result[field] = value && typeof value === "object" && !Array.isArray(value)
        ? mergeFields(result[field] || {}, value) : value;
    }
    return result;
  };
  const db = { collection(name) { return {
    async get() { return { docs: Object.entries(window.__docs[name] || {}).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: false, hasPendingWrites: false } }; },
    onSnapshot(cb) { (window.__cbs[name] = window.__cbs[name] || []).push(cb); setTimeout(() => cb({ docs: Object.entries(window.__docs[name] || {}).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: false, hasPendingWrites: false } }), 5); return () => subscriptionStops.push(name); },
    doc(id) {
      function writeDocument(method, v, apply) {
        window.__writes.push({ name, id, v, method });
        const refusal = ${JSON.stringify(refuse)};
        const error = refusal === "audit-unavailable" ? (name === "pmLog" ? "unavailable" : "") : refusal;
        const fail = code => {
          window.__failedWrites.push({ name, id, v, method, code });
          return Promise.reject({ code });
        };
        if (window.__failWriteCodes.length) return fail(window.__failWriteCodes.shift());
        if (window.__failNextWriteCode) {
          const code = window.__failNextWriteCode;
          window.__failNextWriteCode = null;
          return fail(code);
        }
        if (error === "unavailable_once" && name === "pmFeatures" && id === "export" && window.__writes.filter(w => w.name === name && w.id === id).length === 1) {
          return fail("unavailable");
        }
        if (window.__holdWrites && name !== "pmLog") return new Promise((resolve, reject) => window.__heldWrites.push(code => {
          if (code) fail(code).then(resolve, reject);
          else applyWrite().then(resolve, reject);
        }));
        if (error && error !== "unavailable_once") return fail(error);
        return applyWrite();
        function applyWrite() {
          try { apply(); return Promise.resolve(); }
          catch (e) { return fail(e.code || "invalid_argument"); }
        }
      }
      return {
      set(v) { return writeDocument("set", v, () => { (window.__docs[name] = window.__docs[name] || {})[id] = v; }); },
      update(v) { return writeDocument("update", v, () => {
        if (!Object.hasOwn(window.__docs[name] || {}, id)) throw { code: "invalid_argument" };
        window.__docs[name][id] = mergeFields(window.__docs[name][id], v);
      }); },
      delete() {
        window.__deletes.push({ name, id });
        const refusal = ${JSON.stringify(refuse)} === "audit-unavailable" ? "" : ${JSON.stringify(refuse)};
        const error = window.__failNextDeleteCode || refusal;
        window.__failNextDeleteCode = null;
        if (error) {
          window.__failedWrites.push({ name, id, code: error, deleted: true });
          return Promise.reject({ code: error });
        }
        if (window.__docs[name]) delete window.__docs[name][id];
        return Promise.resolve();
      },
      get() {
        const d = (window.__docs[name] || {})[id];
        const snapshot = { exists: !!d, data: () => d, metadata: window.__docGetMetadata };
        if (window.__failGetCount) {
          window.__failGetCount--;
          return Promise.reject({ code: window.__failGetCode });
        }
        if (window.__holdGets) return new Promise((resolve, reject) => window.__heldGets.push(code => {
          if (code) reject({ code }); else resolve(snapshot);
        }));
        return Promise.resolve(snapshot);
      }
    }; }
  }; } };
  const user = { id: async () => ${JSON.stringify(uid)}, can: async () => {
    if (${JSON.stringify(permissionError)}) throw { code: "permission_unavailable" };
    return ${JSON.stringify(can)};
  }, profiles: async () => ({ u9: { name: "Anna" } }) };
  if (${JSON.stringify(includeRoleMethods)}) {
    user.isOwner = async () => ${JSON.stringify(role)} === "owner";
    user.canEdit = async () => ${JSON.stringify(role)} === "owner" || ${JSON.stringify(role)} === "editor";
  }
  return window.FeatureMapPanel.connectWith(db, user);
})()`;

const CONNECTION_DB_SETUP = `(() => {
  window.__makeConnectionDb = function (collections = {}) {
    const callbacks = {};
    const unsubscribed = [];
    return {
      callbacks,
      unsubscribed,
      collection(name) {
        return {
          onSnapshot(callback) {
            callbacks[name] = callback;
            queueMicrotask(() => callback({
              docs: Object.entries(collections[name] || {}).map(([id, value]) => ({
                id,
                exists: true,
                data: () => value,
              })),
              metadata: { fromCache: false, hasPendingWrites: false },
            }));
            return () => unsubscribed.push(name);
          },
          doc() {
            return {
              get: async () => ({ exists: false, data: () => undefined }),
              set: async () => {},
              update: async () => {},
              delete: async () => {},
            };
          },
        };
      },
    };
  };
})()`;
/** Plays a snapshot of one collection into the page, as if someone else had changed it. */
const PUSH = (
  name,
  docs,
  fromCache = false,
  hasPendingWrites = false,
) => `(() => {
  const data = ${JSON.stringify(docs)};
  if (!${JSON.stringify(fromCache)} && !${JSON.stringify(hasPendingWrites)}) window.__docs[${JSON.stringify(name)}] = data;
  window.__cbs[${JSON.stringify(name)}].forEach(cb => cb({ docs: Object.entries(data).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: ${JSON.stringify(fromCache)}, hasPendingWrites: ${JSON.stringify(hasPendingWrites)} } }));
})()`;

async function until(fn, ms = 8000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
}
// Most tests read the table; the overview (the Features view's default) has tests of its own. A query string per open
// makes every open a real page load, even when only the hash would differ.
let loads = 0;
async function open(query = "", hash = "table") {
  await page.goto(`${srv.url}/index.html${query || "?l=" + ++loads}#${hash}`);
  await until(() =>
    page.eval("!!document.getElementById('count').textContent"),
  );
}
async function trackViewerMessageListeners() {
  await page.eval(`(() => {
    const listeners = new Set();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    window.addEventListener = (type, listener, options) => {
      if (type === 'message') listeners.add(listener);
      return add(type, listener, options);
    };
    window.removeEventListener = (type, listener, options) => {
      if (type === 'message') listeners.delete(listener);
      return remove(type, listener, options);
    };
    window.__fbMessageListeners = listeners;
  })()`);
}
async function holdViewerFetches() {
  await page.eval(`(() => {
    const nativeFetch = window.fetch.bind(window);
    const pending = [];
    window.__fbPendingFetches = pending;
    window.__fbFetchBodiesRead = 0;
    window.__fbExpectedFetchBodies = 0;
    window.__fbReleaseFetches = async () => {
      const requests = pending.splice(0);
      window.__fbExpectedFetchBodies = requests.length;
      await Promise.all(requests.map(async request => {
        try {
          const response = await nativeFetch(...request.args);
          ['json', 'text'].forEach(method => {
            const read = response[method].bind(response);
            response[method] = async (...args) => {
              const body = await read(...args);
              window.__fbFetchBodiesRead++;
              return body;
            };
          });
          request.resolve(response);
        } catch (error) {
          request.reject(error);
        }
      }));
    };
    window.fetch = (...args) => new Promise((resolve, reject) => {
      pending.push({ args, resolve, reject });
    });
  })()`);
}
async function releaseViewerFetches() {
  await page.eval("window.__fbReleaseFetches()");
  const expected = await page.eval("window.__fbExpectedFetchBodies");
  assert.ok(expected > 0, "at least one viewer fetch was held");
  assert.equal(
    await until(() => page.eval(`window.__fbFetchBodiesRead === ${expected}`)),
    true,
    "all held viewer responses were consumed",
  );
}
const text = (sel) =>
  page.eval(
    `(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ""`,
  );
/** Evaluates an expression inside every child iframe (including opaque-origin OOPIF targets) via CDP. */
async function evalChildFrames(expression) {
  const { frameTree } = await page.send("Page.getFrameTree");
  const mainFrameId = frameTree.frame.id;
  const values = [];

  // 1. Out-of-process sandboxed iframes (Chrome OOPIF targets).
  const { targetInfos } = await page.send("Target.getTargets");
  const oopifs = (targetInfos || []).filter(
    (t) =>
      t.type === "iframe" &&
      (t.parentFrameId === mainFrameId || t.parentId === mainFrameId),
  );
  for (const target of oopifs) {
    let sessionId = null;
    try {
      const attached = await page.send("Target.attachToTarget", {
        targetId: target.targetId,
        flatten: true,
      });
      sessionId = attached.sessionId;
      const res = await page.send(
        "Runtime.evaluate",
        {
          expression: `(() => (${expression}))()`,
          returnByValue: true,
        },
        sessionId,
      );
      if (!res.exceptionDetails) values.push(res.result.value);
    } catch {
      /* frame detached during inspection */
    } finally {
      if (sessionId) {
        try {
          await page.send("Target.detachFromTarget", { sessionId });
        } catch {
          /* already detached */
        }
      }
    }
  }

  // 2. Same-process child frames, if any.
  const ids = [];
  const walk = (node) => {
    for (const child of node.childFrames || []) {
      ids.push(child.frame.id);
      walk(child);
    }
  };
  walk(frameTree);
  for (const frameId of ids) {
    try {
      const { executionContextId } = await page.send(
        "Page.createIsolatedWorld",
        {
          frameId,
          worldName: "feature-map-test-inspect",
        },
      );
      const res = await page.send("Runtime.evaluate", {
        contextId: executionContextId,
        expression: `(() => (${expression}))()`,
        returnByValue: true,
      });
      if (!res.exceptionDetails) values.push(res.result.value);
    } catch {
      /* frame detached during inspection */
    }
  }
  return values;
}
// The status reads "Saved" after a write, then "Decisions saved" once every collection has loaded. A slow machine can
// show the second before a test looks, so both count as saved. "Not saved" must not match.
const syncText = () => page.eval("document.getElementById('sync').textContent");
const pickPriority = (name) =>
  page.eval(
    `(() => { const s = document.querySelector('select[aria-label="Priority for ${name}"]'); s.value = [...s.options].map(o => o.value).find(Boolean); s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );
const disableDocumentReadsForWrites = () =>
  page.eval(`(() => {
    const db = FeatureMapPanel.pm.db;
    const collection = db.collection.bind(db);
    db.collection = name => {
      const result = collection(name);
      const document = result.doc.bind(result);
      result.doc = id => {
        const reference = document(id);
        if (name === "pmFeatures" && id === "export") delete reference.get;
        return reference;
      };
      return result;
    };
  })()`);

/** A test with a fresh clock, no errors left over, and a screenshot when it fails. */
function uiTest(name, body) {
  test(name, { skip, timeout: 60000 }, async () => {
    page.errors.length = 0;
    await page.clockOffset(0);
    try {
      await body();
      assert.deepEqual(page.errors, [], "no errors in the page");
    } catch (e) {
      try {
        await page.screenshot(
          path.join(
            here,
            ".artifacts",
            name.replace(/[^a-z0-9]+/gi, "-").slice(0, 80) + ".png",
          ),
        );
      } catch {
        /* best effort */
      }
      throw e;
    }
  });
}

// The workspace draws with G6 5.1.1. Tests use a local copy, fetched once and checked against the hash pinned by
// the panel's source script, so they run offline and on exactly the file viewers get.
const G6_URL = "https://cdn.jsdelivr.net/npm/@antv/g6@5.1.1/dist/g6.min.js";
let G6_OK = false;
async function g6Copy(dist) {
  const cache = path.join(here, ".cache", "g6-5.1.1.min.js");
  const loaderSource = fs.readFileSync(
    path.join(
      here,
      "..",
      "..",
      "apps",
      "panel",
      "src",
      "state",
      "workspace-graph-library-loader.ts",
    ),
    "utf8",
  );
  const sri = (/\bG6_SRI\s*=\s*"(sha384-[^"]+)"/.exec(loaderSource) || [])[1];
  if (!sri)
    throw new Error(
      "the graph library loader does not declare a pinned G6 SHA-384 hash",
    );
  if (!fs.existsSync(cache)) {
    try {
      const r = await fetch(G6_URL);
      if (r.ok) {
        fs.mkdirSync(path.dirname(cache), { recursive: true });
        fs.writeFileSync(cache, Buffer.from(await r.arrayBuffer()));
      }
    } catch {
      /* offline */
    }
  }
  if (!fs.existsSync(cache)) return false;
  const crypto = await import("node:crypto");
  const got =
    "sha384-" +
    crypto.createHash("sha384").update(fs.readFileSync(cache)).digest("base64");
  if (got !== sri) {
    fs.rmSync(cache);
    throw new Error("the cached G6 does not match the pinned hash");
  }
  fs.copyFileSync(cache, path.join(dist, "g6.min.js"));
  return true;
}

before(async () => {
  if (skip) return;
  const dist = fixture();
  await prepareOriginalPanel(LOAD(), dist);
  G6_OK = await g6Copy(dist);
  srv = await serve(dist);
  page = await launch(CHROME);
  await page.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
});
after(async () => {
  if (page) await page.close();
  if (srv) srv.close();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

uiTest("on its own, the page loads with the right counts", async () => {
  await open();
  assert.equal(await text("#count"), "7 of 7 features");
  assert.match(await syncText(), /Not connected/);
  const q = await page.eval(
    `document.querySelector('tr.fr[data-id="fast-with-long-sessions"]').innerText`,
  );
  assert.match(q, /Quality/);
  assert.match(q, /Not a screen/);
  assert.equal(
    await text('[data-fkey="rc:undesigned"] b'),
    "0",
    "a quality is not counted as not designed",
  );
});

uiTest(
  "the production page loads React islands before the legacy panel",
  async () => {
    await open();
    const loaded = await page.eval(`(() => {
    const scripts = [...document.scripts].map((script) => script.src);
    return {
      islands: typeof window.FeatureMapIslands,
      workspace: typeof window.FeatureMapIslands?.mountFeatureWorkspace,
      panel: typeof window.FeatureMapPanel,
      islandIndex: scripts.findIndex((src) => src.includes("/app/fm-islands.")),
      panelIndex: scripts.findIndex((src) => src.includes("/app/fm-panel.")),
    };
  })()`);
    assert.equal(
      loaded.islands,
      "object",
      "the IIFE exposes its browser global",
    );
    assert.equal(
      loaded.workspace,
      "function",
      "the production bundle includes the Workspace island",
    );
    assert.equal(loaded.panel, "object", "the legacy panel still initializes");
    assert.ok(
      loaded.islandIndex >= 0 && loaded.panelIndex > loaded.islandIndex,
      "the island bundle executes before the legacy panel",
    );
  },
);

uiTest("the React shell owns the global panel keyboard map", async () => {
  await open();
  assert.equal(
    await until(() =>
      page.eval("!!document.querySelector('[data-react-panel-topbar]')"),
    ),
    true,
    "the React topbar is mounted",
  );
  const pressPanelKey = (key) =>
    page.eval(
      "document.dispatchEvent(new KeyboardEvent('keydown', { key: " +
        JSON.stringify(key) +
        ", bubbles: true, cancelable: true }))",
    );

  await pressPanelKey("2");
  assert.equal(
    await until(() =>
      page.eval(
        "location.hash === '#roadmap' && !document.getElementById('v-work').hidden",
      ),
    ),
    true,
    "the view shortcut navigates through the React shell",
  );

  await pressPanelKey("5");
  assert.equal(
    await until(() =>
      page.eval(
        "location.hash === '#boards' && !document.getElementById('v-boards').hidden",
      ),
    ),
    true,
    "the view shortcut opens Boards",
  );

  await pressPanelKey("?");
  assert.equal(
    await page.eval("!document.getElementById('keysPop').hidden"),
    true,
    "the help shortcut opens the keyboard map",
  );
  await pressPanelKey("Escape");
  assert.equal(
    await page.eval("document.getElementById('keysPop').hidden"),
    true,
    "Escape closes the keyboard map",
  );

  await pressPanelKey("/");
  assert.equal(
    await page.eval("document.activeElement.id"),
    "q",
    "the search shortcut focuses the search field",
  );
  await page.eval("document.activeElement.blur()");

  await pressPanelKey("1");
  assert.equal(
    await until(() => page.eval("location.hash === '#features'")),
    true,
    "the view shortcut returns to Features",
  );
  await pressPanelKey("j");
  assert.ok(
    await page.eval("FeatureMapPanel.state.sel"),
    "j selects a feature",
  );
  await pressPanelKey("Enter");
  assert.equal(
    await until(() => page.eval("!document.getElementById('drawer').hidden")),
    true,
    "Enter opens the selected feature",
  );
  await pressPanelKey("Escape");
  assert.equal(
    await until(() => page.eval("document.getElementById('drawer').hidden")),
    true,
    "Escape closes the feature drawer",
  );
});

uiTest(
  "the React shell keeps responsive facets and the header offset in sync",
  async () => {
    await page.viewport(1440, 900);
    try {
      await open();
      assert.equal(
        await page.eval(
          "!!document.querySelector('[data-react-panel-topbar]')",
        ),
        true,
        "the React topbar is mounted",
      );
      const layout = () =>
        page.eval(`(() => ({
        facetsOpen: document.getElementById('side').open,
        headerHeight: document.querySelector('.top').offsetHeight,
        topOffset: Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h'))
      }))()`);

      const desktop = await layout();
      assert.equal(desktop.facetsOpen, true, "facets start open on desktop");
      assert.ok(Math.abs(desktop.topOffset - desktop.headerHeight) <= 1);

      await page.viewport(400, 820);
      assert.equal(
        await until(() => page.eval("!document.getElementById('side').open")),
        true,
        "facets fold on a narrow viewport",
      );
      const mobile = await layout();
      assert.ok(Math.abs(mobile.topOffset - mobile.headerHeight) <= 1);

      await page.viewport(1440, 900);
      assert.equal(
        await until(() => page.eval("document.getElementById('side').open")),
        true,
        "facets reopen on desktop",
      );
    } finally {
      await page.viewport(1440, 900);
    }
  },
);

uiTest(
  "the React shell search shortcut filters and opens the first matching feature",
  async () => {
    await open();
    assert.equal(
      await until(() =>
        page.eval("!!document.querySelector('[data-react-panel-topbar]')"),
      ),
      true,
      "the React topbar is mounted",
    );

    const pressPanelKey = (key) =>
      page.eval(
        "document.dispatchEvent(new KeyboardEvent('keydown', { key: " +
          JSON.stringify(key) +
          ", bubbles: true, cancelable: true }))",
      );
    await pressPanelKey("/");
    assert.equal(await page.eval("document.activeElement.id"), "q");
    await page.eval(`(() => {
      const input = document.getElementById('q');
      const setValue = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set;
      setValue.call(input, 'Export');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.state.q === 'export'")),
      true,
      "typing in the React search box filters the visible feature list",
    );
    await page.key("Enter");
    assert.equal(
      await until(() => page.eval("!document.getElementById('drawer').hidden")),
      true,
      "pressing Enter in search opens the first matching feature",
    );
  },
);

uiTest(
  "facet counts honor search, PM notes and other selected facets while ignoring their own selection",
  async () => {
    try {
      await open();
      await page.eval(
        FAKE_DB("u1", true, "", {
          pmFeatures: { export: { note: "needle in the PM note" } },
        }),
      );
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.feat.export?.note === 'needle in the PM note'",
        ),
      );

      const featureFilters = await page.eval(
        `(() => { const feature = FeatureMapPanel.exportBaseline().features.find(row => row.id === 'export'); return { phase: 'f:phase:' + feature.phase, status: 'f:status:' + feature.status }; })()`,
      );
      const phaseKey = await page.eval(
        `document.querySelector('[data-fkey="${featureFilters.phase}"]')?.dataset.fkey`,
      );
      const statusKey = await page.eval(
        `document.querySelector('[data-fkey="${featureFilters.status}"]')?.dataset.fkey`,
      );
      assert.ok(phaseKey, "the MVP facet is available");
      assert.ok(statusKey, "the drawn-status facet is available");
      await page.eval(
        `document.querySelector('[data-fkey="${phaseKey}"]').click()`,
      );
      await page.eval(
        `document.querySelector('[data-fkey="${statusKey}"]').click()`,
      );
      await page.eval(
        `(q => { q.value = 'needle'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
      );
      await page.eval(
        `document.querySelector('[data-fkey="fh:area"]').click()`,
      );

      const shareCount = () =>
        page.eval(
          `document.querySelector('[data-fkey="f:area:Share"]')?.closest('label')?.querySelector('.n')?.textContent`,
        );
      assert.equal(await until(shareCount), "1");

      await page.eval(
        `document.querySelector('[data-fkey="f:area:Core"]').click()`,
      );
      assert.equal(
        await until(() =>
          page.eval("document.querySelectorAll('tr.fr').length === 0"),
        ),
        true,
        "the selected area filters the feature table",
      );
      assert.equal(
        await shareCount(),
        "1",
        "the area facet count ignores its own selected value",
      );
      const filterStore = await page.eval(`(() => {
        const store = FeatureMapPanel.stores.find(candidate => {
          const state = candidate.getState?.();
          return state && Object.hasOwn(state, "f") && Object.hasOwn(state, "only");
        });
        return store ? { area: [...store.getState().f.area], only: store.getState().only } : null;
      })()`);
      assert.deepEqual(filterStore, { area: ["Core"], only: null });
    } finally {
      await page.eval(`document.getElementById("clearAll")?.click()`);
    }
  },
);

uiTest(
  "the design facet offers every design state and filters to the features it counts",
  async () => {
    try {
      await open();
      const readOptions = () =>
        page.eval(`(() => {
          const inputs = [...document.querySelectorAll('#facets [data-fkey^="f:design:"]')];
          return inputs.length ? inputs.map(input => ({
            key: input.dataset.fkey.slice("f:design:".length),
            label: input.closest("label").querySelector("span:not(.n)")?.textContent.trim(),
            count: Number(input.closest("label").querySelector(".n")?.textContent),
          })) : null;
        })()`);
      if (!(await readOptions()))
        await page.eval(
          `document.querySelector('[data-fkey="fh:design"]').click()`,
        );
      const options = await until(readOptions);
      const total = await page.eval(
        "FeatureMapPanel.exportBaseline().features.length",
      );
      assert.deepEqual(
        options.map((option) => [option.key, option.label]),
        [
          ["walk", "Walkthrough"],
          ["outlined", "Outlined only"],
          ["unbound", "Not on the design"],
          ["quality", "A quality, not a screen"],
        ],
      );
      assert.equal(
        options.reduce((sum, option) => sum + option.count, 0),
        total,
        "every feature is counted under exactly one design state",
      );
      const present = options.filter((option) => option.count > 0);
      assert.deepEqual(
        present.map((option) => option.key),
        ["walk", "outlined", "quality"],
        "the fixture covers these design states",
      );
      for (const { key, count } of present) {
        const input = `document.querySelector('[data-fkey="f:design:${key}"]')`;
        await page.eval(`${input}.click()`);
        assert.ok(
          await until(() =>
            page.eval(
              `${input}.checked && document.querySelectorAll("tr.fr").length === ${count}`,
            ),
          ),
          `${key} filters the table to its ${count} features`,
        );
        await page.eval(`${input}.click()`);
        await until(() => page.eval(`!${input}.checked`));
      }
    } finally {
      await page.eval(`document.getElementById("clearAll")?.click()`);
    }
  },
);

uiTest(
  "binding-derived design status follows project vocabulary settings",
  async () => {
    const original = fs.readFileSync(PROJ, "utf8");
    const project = JSON.parse(original);
    const status = () =>
      page.eval(
        `document.querySelector('tr.fr[data-id="export"] .st')?.textContent.trim() || ""`,
      );

    async function rebuild(patch) {
      fs.writeFileSync(PROJ, JSON.stringify({ ...project, ...patch }, null, 1));
      B.build(LOAD());
      await open();
      return status();
    }

    try {
      assert.equal(await rebuild({ designStatus: "bindings" }), "Clickable");
      assert.equal(await rebuild({ designStatus: "list" }), "Drawn");
      assert.equal(
        await rebuild({
          designStatus: "bindings",
          statuses: [
            { k: "drawn", t: "Drawn", s: "Drawn, not clickable" },
            {
              k: "clickable",
              t: "Clickable",
              s: "Working buttons on the design",
            },
            { k: "live", t: "Live", s: "Works in a live build of the design" },
            { k: "none", t: "Not drawn", s: "Described only" },
          ],
        }),
        "Drawn",
      );
    } finally {
      fs.writeFileSync(PROJ, original);
      B.build(LOAD());
    }
  },
);

// Reuse exactly the same PM and UI inputs in both historical and modern pages.
const BASELINE_OVERRIDES = `(() => {
    const { state, pm } = FeatureMapPanel;
    pm.feat.export = { phase: "later", priority: "high", cond: "approved", rank: 1,
      note: "Review this", links: [{ to: "settings", kind: "needs" }] };
    pm.feat.settings = { rank: 2, priority: "medium" };
    pm.list.review = { title: "Review", ids: ["settings", "export"] };
    pm.list["smart:phase"] = { order: ["settings", "export"] };
    pm.ver++;
    state.q = "export";
  })()`;

const BASELINE_COMPLEX = `(() => {
    const { state, pm, wsView } = FeatureMapPanel;
    pm.feat.export = { phase: "later", priority: "must", cond: "approved", rank: 4,
      links: [{ to: "settings", kind: "needs" }] };
    pm.feat.settings = { priority: "should", confirmed: true, rank: 2,
      links: [{ to: "share-link", kind: "related" }] };
    pm.feat["share-link"] = { priority: "could", cond: "refine", rank: 1 };
    pm.vari["share-link"] = { chosen: "copy", rejected: ["sheet"], why: "Better flow" };
    pm.list.review = { title: "Review", ids: ["settings", "share-link", "export"] };
    pm.list["smart:approved"] = { order: ["settings", "export"] };
    pm.ver++;
    state.f.area = ["Share"];
    state.f.prio = ["must"];
    state.q = "Export";
    wsView.layout = "grid";
    wsView.apos = { Share: { x: 42, y: 64 } };
    wsView.mpos = { export: { x: 12, y: 20 } };
  })()`;

uiTest(
  "legacy derived state matches committed migration golden files",
  async () => {
    await open();
    async function check(name) {
      const snapshot = await page.eval("FeatureMapPanel.exportBaseline()");
      const file = path.join(here, "fixtures", `baseline-${name}.json`);
      if (process.env.FEATURE_MAP_UPDATE_GOLDENS === "1") {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(snapshot, null, 2) + "\n");
      }
      const expected = JSON.parse(fs.readFileSync(file, "utf8"));
      assert.deepEqual(snapshot, expected, `derived state changed for ${name}`);
    }
    await check("local");
    await page.eval(BASELINE_OVERRIDES);
    await check("overrides");
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "high",
    );
    await page.eval(`(() => {
      FeatureMapPanel.state.q = "";
      document.querySelector("#ft thead button[data-s]").click();
    })()`);
    await until(() =>
      page.eval(`(() => {
        const priority = id => document.querySelector('tr.fr[data-id="' + id + '"] .prio-t')?.textContent.trim();
        return priority("export") === "high" && priority("settings") === "medium";
      })()`),
    );
    assert.equal(await text('tr.fr[data-id="export"] .prio-t'), "high");
    assert.equal(await text('tr.fr[data-id="settings"] .prio-t'), "medium");
  },
);

uiTest("direct Roadmap navigation preserves 0.11.0 card order", async () => {
  const cards = () =>
    page.eval(
      "Array.from(document.querySelectorAll('#rm .rc[data-id]'), (card) => card.dataset.id)",
    );
  await page.goto(`${srv.url}/original-v011/index.html?l=${++loads}#roadmap`);
  const original = await cards();
  assert.ok(
    original.length > 1,
    "the historical roadmap renders multiple cards",
  );
  await page.goto(`${srv.url}/index.html?l=${++loads}#roadmap`);
  assert.deepEqual(await cards(), original);
});

uiTest("Roadmap cards keep the short design count of 0.11.0", async () => {
  const labels = () =>
    page.eval(
      "Array.from(document.querySelectorAll('#rm .rc .dbtn'), (button) => button.textContent.trim())",
    );
  await page.goto(`${srv.url}/original-v011/index.html?l=${++loads}#roadmap`);
  const original = await labels();
  assert.ok(original.length > 1, "the historical cards show design buttons");
  await page.goto(`${srv.url}/index.html?l=${++loads}#roadmap`);
  assert.deepEqual(await labels(), original);
});

uiTest("Graph lines between areas keep the curves of 0.11.0", async () => {
  const curves = async (file) => {
    await page.goto(`${srv.url}/${file}?l=${++loads}#graph`);
    // The sample has no line between areas until features of two areas are linked.
    await page.eval(FAKE_DB("u1", true));
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    await page.eval(PD('.g-n[data-id="settings"]', { shiftKey: true }));
    await page.eval(PD('.g-n[data-id="export"]', { shiftKey: true }));
    await page.eval(KEY("c"));
    await until(() => page.eval("!!document.querySelector('.g-menu button')"));
    await page.eval("document.querySelector('.g-menu button').click()");
    await until(() => page.eval("!!document.querySelector('.g-b')"));
    return page.eval(
      "Array.from(document.querySelectorAll('.g-b'), (line) => line.getAttribute('d'))",
    );
  };
  const original = await curves("original-v011/index.html");
  assert.ok(original.length > 0, "the historical graph joins some areas");
  assert.deepEqual(await curves("index.html"), original);
});

uiTest(
  "Roadmap columns use shared ordered grouping and retain empty phases",
  async () => {
    await open();
    await page.eval(`(() => {
      const original = window.FMCore;
      window.__roadmapGroupingCalls = [];
      window.FMCore = Object.assign({}, original, {
        groupRowsByOrder(rows, order, groupKey, includeEmpty) {
          window.__roadmapGroupingCalls.push({ order: [...order], includeEmpty });
          return original.groupRowsByOrder(rows, order, groupKey, includeEmpty);
        },
      });
    })()`);
    await page.eval("location.hash = '#roadmap'");
    assert.equal(
      await until(() =>
        page.eval(
          "window.__roadmapGroupingCalls.some(call => call.includeEmpty === true)",
        ),
      ),
      true,
    );

    await page.eval(
      `(q => { q.value = '__no_roadmap_rows__'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
    );
    assert.equal(
      await until(() =>
        page.eval(
          "document.querySelectorAll('#rm .col-empty').length === document.querySelectorAll('#rm .col').length",
        ),
      ),
      true,
      "all configured phases remain visible when the filters leave no rows",
    );

    const result = await page.eval(`({
    call: window.__roadmapGroupingCalls.filter(call => call.includeEmpty === true).at(-1),
    columns: document.querySelectorAll('#rm .col').length,
    emptyColumns: document.querySelectorAll('#rm .col-empty').length,
  })`);
    assert.equal(result.call.includeEmpty, true);
    assert.equal(result.call.order.length, result.columns);
    assert.equal(result.emptyColumns, result.columns);
  },
);

uiTest("0.11.0 independently reproduces core migration goldens", async () => {
  for (const [file, mutation] of [
    ["local", null],
    ["overrides", BASELINE_OVERRIDES],
    ["complex", BASELINE_COMPLEX],
  ]) {
    await open();
    if (mutation) await page.eval(mutation);
    const modern = await page.eval("FeatureMapPanel.exportBaseline()");

    await page.goto(`${srv.url}/original-v011/index.html?l=${++loads}#table`);
    assert.ok(
      await until(() =>
        page.eval("!!document.getElementById('count').textContent"),
      ),
    );
    if (mutation) await page.eval(mutation);
    const original = await page.eval("FeatureMapPanel.exportBaseline()");
    if (file !== "complex") {
      const expected = JSON.parse(
        fs.readFileSync(
          path.join(here, "fixtures", `baseline-${file}.json`),
          "utf8",
        ),
      );
      assert.deepEqual(
        original,
        expected,
        `0.11.0 diverges from committed ${file} golden`,
      );
    } else {
      assert.ok(
        original.relations.links.length > 0,
        "complex case exercises relationship links",
      );
      assert.ok(
        original.lists.some((list) => list.id === "review"),
        "complex case exercises manual lists",
      );
      assert.equal(
        original.variants[0].choice.chosen,
        "copy",
        "complex case exercises variant selection",
      );
      assert.equal(
        original.workspace.layout,
        "grid",
        "complex case exercises workspace layout",
      );
    }
    assert.deepEqual(
      modern,
      original,
      `shared-core calculation differs from 0.11.0 for ${file}`,
    );
  }
});

uiTest(
  "0.11.0 and shared core resolve playable, drawn and missing flow steps identically",
  async () => {
    const planDir = path.resolve(LOAD().__dir, LOAD().plan);
    const files = ["flows.json", "screens.json"].map((name) =>
      path.join(planDir, name),
    );
    const originals = files.map((name) => fs.readFileSync(name));
    const flowDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-flow-parity-"),
    );
    let flowServer;
    try {
      fs.writeFileSync(
        files[0],
        JSON.stringify([
          {
            id: "share-session",
            title: "Share a session",
            persona: "Editor",
            goal: "Export and share",
            steps: [
              {
                title: "Export",
                screen: "export",
                features: ["export", "breadcrumbs"],
                play: ["export:1", "breadcrumbs:1"],
              },
              {
                title: "Share",
                screen: "export",
                features: ["share-link", "export"],
                play: ["share-link:1"],
              },
              {
                title: "Unbuilt",
                screen: "missing",
                features: ["settings"],
                play: ["missing:1"],
              },
            ],
          },
        ]),
      );
      fs.writeFileSync(
        files[1],
        JSON.stringify({ export: ["auto-app-board-html", "Export screen"] }),
      );
      B.build(LOAD(), { out: flowDir, dry: true });
      await prepareOriginalPanel(LOAD(), flowDir);
      flowServer = await serve(flowDir);

      const snapshot = async (name) => {
        await page.goto(`${flowServer.url}/${name}#table`);
        assert.ok(
          await until(() =>
            page.eval("!!document.getElementById('count').textContent"),
          ),
        );
        return page.eval("FeatureMapPanel.exportBaseline()");
      };
      const modern = await snapshot("index.html");
      const original = await snapshot("original-v011/index.html");
      assert.equal(
        original.flows.length,
        1,
        "the fixture exercises a real flow",
      );
      assert.deepEqual(
        original.flows[0].steps.map((step) => step.state),
        ["play", "drawn", "none"],
      );
      assert.ok(
        original.relations.flows.length,
        "the fixture exercises flow relationships",
      );
      assert.deepEqual(
        modern,
        original,
        "flow resolution and downstream selectors changed from 0.11.0",
      );
    } finally {
      flowServer?.close();
      files.forEach((name, i) => fs.writeFileSync(name, originals[i]));
      fs.rmSync(flowDir, { recursive: true, force: true });
    }
  },
);

uiTest(
  "drafts without a features list open every view without errors",
  async () => {
    // The plan schemas make "features" optional; the panel must read a missing list as empty.
    const planDir = path.resolve(LOAD().__dir, LOAD().plan);
    const drafts = {
      "suggestions.json": [
        { id: "no-feat-sugg", kind: "improve", title: "Sharper export" },
      ],
      "decisions.json": [{ id: "no-feat-dec", question: "Which format?" }],
      "conflicts.json": [{ id: "no-feat-conf", title: "Two share buttons" }],
      "flows.json": [
        {
          id: "no-feat-flow",
          title: "Export without features",
          steps: [{ title: "Open the board", screen: "export" }],
        },
      ],
      "screens.json": { export: ["auto-app-board-html", "Export screen"] },
    };
    const files = Object.keys(drafts).map((name) => path.join(planDir, name));
    const originals = files.map((file) =>
      fs.existsSync(file) ? fs.readFileSync(file) : null,
    );
    const outDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-no-features-"),
    );
    let draftServer;
    try {
      Object.entries(drafts).forEach(([name, value]) =>
        fs.writeFileSync(path.join(planDir, name), JSON.stringify(value)),
      );
      B.build(LOAD(), { out: outDir, dry: true });
      draftServer = await serve(outDir);
      const views = {
        table: "v-work",
        decisions: "v-decisions",
        flows: "v-flows",
        "f-export": "v-work",
      };
      for (const [hash, view] of Object.entries(views)) {
        await page.goto(`${draftServer.url}/index.html?l=${++loads}#${hash}`);
        assert.ok(
          await until(() =>
            page.eval(
              `!!(document.getElementById(${JSON.stringify(view)}) || {}).hidden === false`,
            ),
          ),
          `the page shows ${view} at #${hash}`,
        );
        assert.deepEqual(page.errors, [], `no errors at #${hash}`);
      }
      const stateKey = "fmap-ui-acme-v2";
      await page.goto(`${draftServer.url}/index.html?l=${++loads}#table`);
      assert.equal(
        await until(() => page.eval("!!document.getElementById('showSugg')")),
        true,
        "the suggestion visibility control is available",
      );
      await page.eval("document.getElementById('showSugg').click()");
      assert.equal(
        await until(() => page.eval("FeatureMapPanel.state.sugg")),
        true,
        "the visibility control updates the feature-filter store",
      );
      assert.equal(
        await page.eval(
          `JSON.parse(localStorage.getItem(${JSON.stringify(stateKey)})).sugg`,
        ),
        true,
        "the visibility control persists its state",
      );
      await page.goto(`${draftServer.url}/index.html?l=${++loads}#decisions`);
      await until(() =>
        page.eval("document.body.textContent.includes('Which format?')"),
      );
      const shown = await page.eval(`(() => {
        const t = document.body.textContent;
        return ["Which format?", "Two share buttons"].filter((s) => t.includes(s));
      })()`);
      assert.deepEqual(shown, ["Which format?", "Two share buttons"]);
      const decisionTiles = await page.eval(
        "Array.from(document.querySelectorAll('#dtiles .kpi')).map((tile) => ({ label: tile.querySelector('.k')?.textContent, count: tile.querySelector('b')?.textContent }))",
      );
      assert.deepEqual(
        decisionTiles.filter(({ label }) =>
          [
            "Suggestions to triage",
            "Open questions",
            "Open conflicts",
          ].includes(label),
        ),
        [
          { label: "Suggestions to triage", count: "1" },
          { label: "Open questions", count: "1" },
          { label: "Open conflicts", count: "1" },
        ],
        "decision summary tiles display the core pending-work counts",
      );
      await page.eval(
        `document.querySelector('[data-fkey="sf:accepted"]').click()`,
      );
      assert.equal(
        await until(() => page.eval("FeatureMapPanel.state.sugFilter")),
        "accepted",
        "the suggestion status control updates the feature-filter store",
      );
      await page.eval(`document.querySelector('[data-fkey="sf:all"]').click()`);
      assert.equal(
        await until(() =>
          page.eval("FeatureMapPanel.state.sugFilter === 'all'"),
        ),
        true,
        "the all-suggestions filter is selectable",
      );
      assert.deepEqual(
        await page.eval(
          `(({ sugg, sugFilter }) => ({ sugg, sugFilter }))(JSON.parse(localStorage.getItem(${JSON.stringify(stateKey)})))`,
        ),
        { sugg: true, sugFilter: "all" },
        "both suggestion controls persist their values",
      );
      await page.goto(`${draftServer.url}/index.html?l=${++loads}#decisions`);
      assert.deepEqual(
        await until(() =>
          page.eval(
            `({ sugg: FeatureMapPanel.state.sugg, sugFilter: FeatureMapPanel.state.sugFilter })`,
          ),
        ),
        { sugg: true, sugFilter: "all" },
        "both suggestion settings restore after a page reload",
      );
      await connectDb();
      const historyBefore = await seedWorkspaceHistory();
      await page.eval(
        "document.querySelector('[data-fkey=\"ds:no-feat-dec:decided\"]').click()",
      );
      assert.equal(
        await until(() =>
          page.eval('FeatureMapPanel.pm.dec["no-feat-dec"]?.status'),
        ),
        "decided",
      );
      await page.eval(
        "document.querySelector('[data-fkey=\"st:no-feat-sugg:accepted\"]').click()",
      );
      assert.equal(
        await until(() =>
          page.eval('FeatureMapPanel.pm.sugg["no-feat-sugg"]?.status'),
        ),
        "accepted",
      );
      await until(() =>
        page.eval(`FeatureMapPanel.pm.pending === 0 &&
          window.__docs.pmDecisions?.["no-feat-dec"]?.status === "decided" &&
          window.__docs.pmSuggestions?.["no-feat-sugg"]?.status === "accepted"`),
      );
      assert.deepEqual(
        await page.eval(`({
          decision: window.__docs.pmDecisions["no-feat-dec"].status,
          suggestion: window.__docs.pmSuggestions["no-feat-sugg"].status,
        })`),
        { decision: "decided", suggestion: "accepted" },
        "decision and suggestion updates persist",
      );
      const historyAfter = await readWorkspaceHistory();
      assert.deepEqual(
        historyAfter.undo.slice(0, historyBefore.undo.length),
        historyBefore.undo,
        "review updates outside Workspace preserve earlier undo entries",
      );
      assert.deepEqual(
        historyAfter.undo
          .slice(historyBefore.undo.length)
          .map((entry) => entry.label),
        [
          "Update status of “Which format?”",
          "Set suggestion “Sharper export” to accepted",
        ],
        "review updates outside Workspace append to the shared history",
      );
      assert.deepEqual(
        historyAfter.redo,
        [],
        "a new review command clears the previous redo stack",
      );
    } finally {
      draftServer?.close();
      files.forEach((file, i) =>
        originals[i] === null
          ? fs.rmSync(file, { force: true })
          : fs.writeFileSync(file, originals[i]),
      );
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  },
);

uiTest(
  "0.11.0 and modernized panel restore the same saved browser state",
  async () => {
    await open();
    const key = "fmap-ui-acme-v2";
    const saved =
      await page.eval(`({ main: localStorage.getItem(${JSON.stringify(key)}),
    workspace: localStorage.getItem(${JSON.stringify(key + "-ws")}) })`);
    const seed = `(() => {
    localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({
      group: "phase", sort: "name", f: { area: ["Share"], prio: [] },
      collapsed: { Nav: true }, fold: { flow: 1, area: 1 }, flowsOff: { archived: 1 },
      ovColor: "ready", ovNames: true,
      layers: { flows: false, decisions: true, screens: true, links: false }, qOpen: false
    }));
    localStorage.setItem(${JSON.stringify(key + "-ws")}, JSON.stringify({
      layout: "hierarchy", rail: false, apos: { Share: [150, 200] },
      mpos: { export: [125, 180] }, screenLines: true
    }));
  })()`;
    try {
      const restored = async (filename) => {
        await page.eval(seed);
        await page.goto(`${srv.url}/${filename}?l=${++loads}#table`);
        assert.ok(
          await until(() =>
            page.eval("!!document.getElementById('count').textContent"),
          ),
        );
        return page.eval(`(() => {
        const { state, wsView } = FeatureMapPanel;
        return { group: state.group, sort: state.sort, areas: state.f.area,
          collapsed: state.collapsed.Nav, fold: state.fold, flowsOff: state.flowsOff,
          ovColor: state.ovColor, ovNames: state.ovNames, layers: state.layers, qOpen: state.qOpen,
          layout: wsView.layout, rail: wsView.rail,
          apos: wsView.apos.Share, mpos: wsView.mpos.export,
          screenLines: wsView.screenLines, visible: FeatureMapPanel.exportBaseline().filtered };
      })()`);
      };
      const modern = await restored("index.html");
      const original = await restored("original-v011/index.html");
      assert.deepEqual(original, {
        group: "phase",
        sort: "name",
        areas: ["Share"],
        collapsed: true,
        fold: { flow: 1, area: 1 },
        flowsOff: { archived: 1 },
        ovColor: "ready",
        ovNames: true,
        layers: { flows: false, decisions: true, screens: true, links: false },
        qOpen: false,
        layout: "hierarchy",
        rail: false,
        apos: [150, 200],
        mpos: [125, 180],
        screenLines: true,
        visible: ["export", "share-link"],
      });
      assert.deepEqual(
        modern,
        original,
        "saved 0.11.0 browser state changed during migration",
      );
    } finally {
      await page.eval(`(() => {
      for (const [k, value] of [[${JSON.stringify(key)}, ${JSON.stringify(saved.main)}],
        [${JSON.stringify(key + "-ws")}, ${JSON.stringify(saved.workspace)}]]) {
        if (value === null) localStorage.removeItem(k);
        else localStorage.setItem(k, value);
      }
    })()`);
    }
  },
);

uiTest(
  "old browser storage keys restore filters and workspace positions",
  async () => {
    await open();
    const key = "fmap-ui-acme-v2";
    try {
      await page.eval(`(() => {
      const key = ${JSON.stringify(key)};
      localStorage.setItem(key, JSON.stringify({ group: "phase", sort: "name",
        f: { area: ["Share"], prio: [] }, collapsed: { Nav: true },
        fold: { flow: 1, area: 1 }, flowsOff: { archived: 1 } }));
      localStorage.setItem(key + "-ws", JSON.stringify({ layout: "hierarchy", rail: false,
        apos: { Share: [150, 200] }, mpos: { export: [125, 180] }, screenLines: true }));
    })()`);
      await open();
      const restored = await page.eval(`(() => {
      const { state, wsView } = FeatureMapPanel;
      return { group: state.group, sort: state.sort, areas: state.f.area,
        collapsed: state.collapsed.Nav, fold: state.fold, flowsOff: state.flowsOff,
        layout: wsView.layout, rail: wsView.rail,
        apos: wsView.apos.Share, mpos: wsView.mpos.export, screenLines: wsView.screenLines };
    })()`);
      assert.deepEqual(restored, {
        group: "phase",
        sort: "name",
        areas: ["Share"],
        collapsed: true,
        fold: { flow: 1, area: 1 },
        flowsOff: { archived: 1 },
        layout: "hierarchy",
        rail: false,
        apos: [150, 200],
        mpos: [125, 180],
        screenLines: true,
      });
    } finally {
      await page.eval(`(() => { localStorage.removeItem(${JSON.stringify(key)});
      localStorage.removeItem(${JSON.stringify(key + "-ws")}); })()`);
    }
  },
);

uiTest("each status says where it comes from", async () => {
  await open();
  assert.match(
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .st').title`,
    ),
    /from a walkthrough on B1 · Export/,
  );
  assert.match(
    await page.eval(
      `document.querySelector('tr.fr[data-id="breadcrumbs"] .st').title`,
    ),
    /from the feature list, and the designs agree \(elements outlined on B1 · Export\)/,
  );
});

uiTest("a walkthrough presses the design's own button", async () => {
  await open();
  await page.eval("FeatureBind.open('export')");
  await until(() => page.eval("(FeatureBind.state() || {}).ready"));
  assert.deepEqual(
    await page.eval(
      "[...document.querySelectorAll('.fb-board iframe')].map(f => ({ sandbox: f.getAttribute('sandbox'), sameOriginDoc: f.contentDocument !== null }))",
    ),
    [{ sandbox: "allow-scripts", sameOriginDoc: false }],
    "viewer iframe runs in an opaque-origin sandbox",
  );
  await page.eval(
    "[...document.querySelectorAll('button')].find(b => /Play walkthrough/.test(b.textContent)).click()",
  );
  const done = await until(async () => {
    const texts = await evalChildFrames(
      "document.getElementById('st')?.textContent || ''",
    );
    return texts.includes("Exported");
  }, 10000);
  assert.equal(done, true);
});

uiTest(
  "sandboxed design previews isolate parent DOM, host globals, and storage while letting boards use ephemeral storage",
  async () => {
    await open();
    await page.eval(
      `localStorage.setItem("acme-proto-ui", JSON.stringify({ fromParent: true }))`,
    );
    try {
      await page.eval("FeatureBind.open('export')");
      await until(() => page.eval("(FeatureBind.state() || {}).ready"));

      // 1. From parent: iframe is strictly sandbox="allow-scripts" with inaccessible contentDocument.
      assert.deepEqual(
        await page.eval(
          "[...document.querySelectorAll('.fb-board iframe')].map(f => ({ sandbox: f.getAttribute('sandbox'), doc: f.contentDocument }))",
        ),
        [{ sandbox: "allow-scripts", doc: null }],
      );

      // 2. Inside the opaque-origin frame: origin is "null", parent access throws SecurityError,
      // and the board's boot-time localStorage read/write runs against a fresh ephemeral store.
      const probes = await evalChildFrames(`(() => {
        const probe = (fn) => {
          try { fn(); return "allowed"; } catch (e) { return e && e.name ? e.name : "error"; }
        };
        return {
          origin: window.origin,
          parentDoc: probe(() => window.parent.document),
          parentPanel: probe(() => window.parent.FeatureMapPanel),
          parentClaude: probe(() => window.parent.claude),
          parentStorage: probe(() => window.parent.localStorage),
          bootStorage: document.body.dataset.bootStorage,
          storageOk: document.body.dataset.storageOk,
        };
      })()`);
      assert.equal(probes.length, 1);
      assert.deepEqual(probes[0], {
        origin: "null",
        parentDoc: "SecurityError",
        parentPanel: "SecurityError",
        parentClaude: "SecurityError",
        parentStorage: "SecurityError",
        bootStorage: "null",
        storageOk: "true",
      });

      // Parent storage is untouched by the board's setItem().
      assert.equal(
        await page.eval(`localStorage.getItem("acme-proto-ui")`),
        JSON.stringify({ fromParent: true }),
      );

      // 3. Messages with a wrong nonce or from an unrelated source (parent window) are ignored.
      const boxesBefore = await page.eval(
        "document.querySelectorAll('.fb-board .fb-ov .fb-box').length",
      );
      assert.ok(
        boxesBefore > 0,
        "bound elements are outlined before spoof probe",
      );
      await evalChildFrames(`(() => {
        window.parent.postMessage({ channel: "fb-preview", nonce: "wrong-nonce", type: "navigate", href: "Board2.html" }, "*");
        window.parent.postMessage({ channel: "fb-preview", nonce: "wrong-nonce", type: "measure", ready: true, rects: {} }, "*");
        return true;
      })()`);
      await page.eval(
        `window.postMessage({ channel: "fb-preview", nonce: "wrong-nonce", type: "navigate", href: "Board2.html" }, "*")`,
      );
      await new Promise((r) => setTimeout(r, 150));
      assert.equal(await page.eval("FeatureBind.state()?.board"), "Board.html");
      assert.equal(
        await page.eval(
          "document.querySelectorAll('.fb-board .fb-ov .fb-box').length",
        ),
        boxesBefore,
        "unauthenticated bridge messages leave board and highlight boxes intact",
      );
      await page.eval("FeatureBind.close()");
    } finally {
      await page.eval(`localStorage.removeItem("acme-proto-ui")`);
    }
  },
);

uiTest("on a big board, a walkthrough zooms to each step", async () => {
  await open();
  await page.eval("FeatureBind.open('settings')");
  await until(() => page.eval("(FeatureBind.state() || {}).ready"));
  const whole = await page.eval("FeatureBind.state().scale");
  await page.eval(
    "[...document.querySelectorAll('button')].find(b => /Play walkthrough/.test(b.textContent)).click()",
  );
  const st = await until(() =>
    page.eval("(s => s && s.zoomed && s.step === 0 && s)(FeatureBind.state())"),
  );
  assert.ok(
    st && st.scale > whole * 2,
    `zoomed from ${whole} to ${st && st.scale}`,
  );
});

uiTest("two ways of drawing a feature show side by side", async () => {
  await open();
  await page.eval("FeatureBind.open('share-link', { compare: true })");
  const rendered = await until(async () => {
    const panes = await page.eval(`(() => {
      const panes = [...document.querySelectorAll('.fb-pane')];
      if (panes.length !== 2) return null;
      return panes.map(pane => {
        const frame = pane.querySelector('iframe');
        const board = pane.querySelector('.fb-board');
        return {
          title: pane.querySelector('.fb-phead b')?.textContent || '',
          sandbox: frame?.getAttribute('sandbox') || '',
          docNull: frame ? frame.contentDocument === null : false,
          outlined: !!pane.querySelector('.fb-ov .fb-box'),
          transform: board?.style.transform || '',
        };
      });
    })()`);
    if (
      !panes ||
      !panes.every(
        (x) =>
          x.sandbox === "allow-scripts" &&
          x.docNull &&
          x.outlined &&
          x.transform,
      )
    ) {
      return null;
    }
    const contents = await evalChildFrames("document.body?.textContent || ''");
    if (
      contents.length < 2 ||
      !contents.some((c) => /Copy link/.test(c)) ||
      !contents.some((c) => /Share/.test(c))
    ) {
      return null;
    }
    return { panes, contents };
  });
  assert.ok(
    rendered,
    "both design frames loaded and their bound elements were outlined",
  );
  assert.deepEqual(
    rendered.panes.map((pane) => pane.title),
    ["Copy a link", "Share sheet"],
  );
  assert.ok(rendered.contents.some((c) => /Copy link/.test(c)));
  assert.ok(rendered.contents.some((c) => /Share/.test(c)));

  await page.eval("document.querySelector('.fb-zoom button').click()");
  await until(() =>
    page.eval(
      "document.querySelector('.fb-zoom button').getAttribute('aria-pressed') === 'true'",
    ),
  );
  const wholeScales = await page.eval(`
    [...document.querySelectorAll('.fb-pane .fb-board')].map(board =>
      Number(board.style.transform.match(/scale\\(([^)]+)\\)/)[1]))
  `);
  assert.ok(wholeScales.every(Number.isFinite));
  assert.ok(Math.abs(wholeScales[0] - wholeScales[1]) < 0.001);

  await page.eval(
    "document.querySelector('.fb-zoom button:last-child').click()",
  );
  await until(() =>
    page.eval(
      "document.querySelector('.fb-zoom button:last-child').getAttribute('aria-pressed') === 'true'",
    ),
  );
  const featureScales = await page.eval(`
    [...document.querySelectorAll('.fb-pane .fb-board')].map(board =>
      Number(board.style.transform.match(/scale\\(([^)]+)\\)/)[1]))
  `);
  assert.ok(featureScales.every((scale, i) => scale > wholeScales[i]));

  const beforePan = await page.eval(
    "[...document.querySelectorAll('.fb-pane .fb-board')].map(board => board.style.transform)",
  );
  await page.eval(`document.querySelectorAll('.fb-panlayer')[0].dispatchEvent(
    new WheelEvent('wheel', { deltaX: 32, bubbles: true, cancelable: true }))`);
  const afterFirstPan = await page.eval(
    "[...document.querySelectorAll('.fb-pane .fb-board')].map(board => board.style.transform)",
  );
  assert.notEqual(afterFirstPan[0], beforePan[0]);
  assert.equal(afterFirstPan[1], beforePan[1]);

  await page.eval(`document.querySelectorAll('.fb-panlayer')[1].dispatchEvent(
    new WheelEvent('wheel', { deltaX: 32, bubbles: true, cancelable: true }))`);
  const afterSecondPan = await page.eval(
    "[...document.querySelectorAll('.fb-pane .fb-board')].map(board => board.style.transform)",
  );
  assert.equal(afterSecondPan[0], afterFirstPan[0]);
  assert.notEqual(afterSecondPan[1], afterFirstPan[1]);

  await page.key("0");
  await until(() =>
    page.eval(
      "document.querySelector('.fb-zoom button').getAttribute('aria-pressed') === 'true'",
    ),
  );
  await page.key("f");
  await until(() =>
    page.eval(
      "document.querySelector('.fb-zoom button:last-child').getAttribute('aria-pressed') === 'true'",
    ),
  );
});

uiTest(
  "comparison switches variants, exits cleanly and restores the host hash",
  async () => {
    await open();
    await trackViewerMessageListeners();
    await holdViewerFetches();
    await page.eval(
      "FeatureBind.open('share-link', { compare: ['copy', 'missing'] })",
    );
    assert.equal(
      await until(() =>
        page.eval("document.querySelectorAll('.fb-pane').length === 2"),
      ),
      true,
      "an invalid requested pair falls back to the feature's available variants",
    );
    assert.equal(
      await page.eval(`(() => {
        window.__fbCompareFrames = [...document.querySelectorAll('.fb-pane iframe')];
        return window.__fbCompareFrames.length;
      })()`),
      2,
    );
    assert.equal(await page.eval("window.__fbMessageListeners.size"), 2);
    assert.ok(
      await until(() => page.eval("window.__fbPendingFetches.length > 0")),
      "comparison board data is waiting on the controlled fetch",
    );

    await page.eval(
      "document.querySelectorAll('.fb-pane .fb-ghost')[1].click()",
    );
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureBind.state()?.board === 'Board2.html' && !FeatureBind.state()?.compare",
        ),
      ),
      true,
      "Play this one opens the selected variant in the regular viewer",
    );
    assert.equal(
      await page.eval("window.__fbMessageListeners.size"),
      1,
      "only the new regular viewer retains a message listener",
    );
    await releaseViewerFetches();
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureBind.state()?.ready && !FeatureBind.state()?.compare",
        ),
      ),
      true,
    );
    assert.equal(
      await page.eval("window.__fbMessageListeners.size"),
      1,
      "the active sandboxed board retains exactly one bridge message listener while open",
    );
    assert.equal(
      await page.eval(
        "window.__fbCompareFrames.every(frame => !frame.getAttribute('srcdoc'))",
      ),
      true,
      "switching variants cancels the two in-flight comparison board loads",
    );
    assert.match(
      await page.eval(
        "document.querySelector('.fb-vchip[aria-pressed=true]').textContent",
      ),
      /^Share sheet/,
    );

    await page.eval("document.querySelector('.fb-cmp').click()");
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureBind.state()?.compare && document.querySelectorAll('.fb-pane').length === 2",
        ),
      ),
      true,
    );
    await page.eval("document.querySelector('.fb-cmp').click()");
    assert.equal(
      await until(() =>
        page.eval(
          "!FeatureBind.state()?.compare && FeatureBind.state()?.board === 'Board.html' && FeatureBind.state()?.ready",
        ),
      ),
      true,
      "Show one returns to the first comparison variant",
    );

    await page.key("Escape");
    assert.equal(
      await until(() =>
        page.eval(
          "document.querySelector('.fb').hidden && location.hash === '#table'",
        ),
      ),
      true,
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.fb iframe').length"),
      0,
    );
    assert.equal(
      await page.eval("window.__fbMessageListeners.size"),
      0,
      "closing the viewer removes all bridge message listeners",
    );
  },
);

uiTest("closing an in-flight comparison cancels both board loads", async () => {
  await open();
  await trackViewerMessageListeners();
  await holdViewerFetches();
  await page.eval("FeatureBind.open('share-link', { compare: true })");
  assert.ok(
    await until(() => page.eval("window.__fbPendingFetches.length > 0")),
    "comparison board data is waiting on the controlled fetch",
  );
  assert.equal(await page.eval("window.__fbMessageListeners.size"), 2);
  await page.eval(
    "window.__fbFrames = [...document.querySelectorAll('.fb-pane iframe')]",
  );
  await page.eval("FeatureBind.close()");
  assert.equal(await page.eval("window.__fbMessageListeners.size"), 0);
  assert.equal(
    await page.eval("document.querySelectorAll('.fb iframe').length"),
    0,
  );
  assert.equal(
    await page.eval("document.querySelectorAll('.fb-panlayer').length"),
    0,
  );
  assert.equal(
    await page.eval("document.querySelectorAll('.fb-pane').length"),
    0,
  );

  await releaseViewerFetches();
  assert.equal(
    await page.eval(
      "window.__fbFrames.every(frame => !frame.getAttribute('srcdoc'))",
    ),
    true,
    "a late fetch cannot start a frame after the comparison has closed",
  );
});

uiTest(
  "navigating away while a comparison is loading cancels both board loads",
  async () => {
    await open();
    await trackViewerMessageListeners();
    await holdViewerFetches();
    await page.eval("FeatureBind.open('share-link', { compare: true })");
    assert.ok(
      await until(() => page.eval("window.__fbPendingFetches.length > 0")),
      "comparison board data is waiting on the controlled fetch",
    );
    assert.equal(await page.eval("window.__fbMessageListeners.size"), 2);
    await page.eval(
      "window.__fbFrames = [...document.querySelectorAll('.fb-pane iframe')]",
    );

    await page.eval("location.hash = '#roadmap'");
    assert.equal(
      await until(() =>
        page.eval(
          "document.querySelector('.fb').hidden && location.hash === '#roadmap'",
        ),
      ),
      true,
    );
    assert.equal(await page.eval("window.__fbMessageListeners.size"), 0);
    assert.equal(
      await page.eval("document.querySelectorAll('.fb iframe').length"),
      0,
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.fb-panlayer').length"),
      0,
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.fb-pane').length"),
      0,
    );

    await releaseViewerFetches();
    assert.equal(
      await page.eval(
        "window.__fbFrames.every(frame => !frame.getAttribute('srcdoc'))",
      ),
      true,
      "a late fetch cannot start a frame after host navigation",
    );
  },
);

uiTest(
  "comparison panes switch from columns to rows on narrow screens",
  async () => {
    await page.viewport(1440, 900);
    await open();
    await page.eval("FeatureBind.open('share-link', { compare: true })");
    await until(() =>
      page.eval("document.querySelectorAll('.fb-pane').length === 2"),
    );
    const desktop = await page.eval(`
    [...document.querySelectorAll('.fb-pane')].map(pane => {
      const r = pane.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    })
  `);
    assert.ok(desktop[0].right <= desktop[1].left);

    await page.viewport(390, 844);
    const mobile = await until(() =>
      page.eval(`
    (() => {
      const panes = [...document.querySelectorAll('.fb-pane')];
      if (panes.length !== 2) return null;
      const rects = panes.map(pane => pane.getBoundingClientRect());
      return rects[0].bottom <= rects[1].top + 1 ? rects.map(r => ({ top: r.top, bottom: r.bottom })) : null;
    })()
  `),
    );
    assert.ok(
      mobile,
      "the two panes are vertically stacked on a narrow viewport",
    );
    await page.viewport(1280, 800);
  },
);

uiTest(
  "a call is saved with who and when, and the change trail keeps what it replaced",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const w = await until(() =>
      page.eval(
        "window.__writes.find(x => x.name === 'pmFeatures' && x.id === 'export')",
      ),
    );
    assert.ok(
      w && w.v.priority && w.v.by === "u1" && !Number.isNaN(Date.parse(w.v.at)),
    );
    assert.equal(w.method, "set", "the first write creates an absent document");
    const log = await until(() =>
      page.eval("window.__writes.find(x => x.name === 'pmLog')"),
    );
    assert.equal(log.v.kind, "feat");
    assert.equal(log.v.id, "export");
    assert.equal(log.v.prev, null);
    assert.ok(log.v.patch.priority);
    assert.match(
      await until(() =>
        page.eval(
          "/saved/i.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
        ),
      ),
      /saved/i,
    );
  },
);

uiTest(
  "an unavailable write retries its original payload and logs one operation",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true, "unavailable_once"));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const attempts = await until(
      () =>
        page.eval(`(() => {
    const writes = window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export");
    return writes.length === 2 ? writes : null;
  })()`),
      5000,
    );
    assert.ok(attempts, "the transient failure was retried");
    assert.deepEqual(
      attempts[1].v,
      attempts[0].v,
      "the retry reuses every field and the original timestamp",
    );
    assert.ok(attempts[0].v.operationId, "the write has a stable operation ID");
    const logs = await page.eval(
      `window.__writes.filter(w => w.name === "pmLog" && w.v.id === "export")`,
    );
    assert.equal(logs.length, 1, "one user action has one change-log record");
    assert.equal(
      logs[0].id,
      "op-" + attempts[0].v.operationId,
      "the audit document is keyed by operation ID",
    );
    assert.equal(
      logs[0].v.operationId,
      attempts[0].v.operationId,
      "the audit record identifies the original operation",
    );
    assert.equal(logs[0].v.patch.priority, attempts[0].v.priority);
    assert.match(
      await until(() =>
        page.eval(
          "/Saved|Decisions saved/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
        ),
      ),
      /Saved|Decisions saved/,
    );
  },
);

uiTest("a field update preserves a remote edit to another field", async () => {
  await open();
  const initial = {
    priority: "could",
    note: "original",
    by: "u0",
    operationId: "initial",
  };
  await page.eval(FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }));
  await until(() =>
    page.eval(
      `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
    ),
  );
  await page.eval("window.__holdWrites = true");
  await pickPriority("Export");
  const attempted = await until(() =>
    page.eval(`(() => {
    const write = window.__writes.find(w => w.name === "pmFeatures" && w.id === "export");
    return write && window.__heldWrites.length === 1 ? write : null;
  })()`),
  );
  assert.equal(attempted.method, "update");
  assert.equal(
    attempted.v.note,
    undefined,
    "the field patch omits unrelated data",
  );

  await page.eval(`window.__docs.pmFeatures.export.note = "remote note"`);
  await page.eval("window.__releaseNextWrite()");
  assert.ok(
    await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.note === "remote note"`,
      ),
    ),
  );
  assert.equal(
    await page.eval("window.__docs.pmFeatures.export.note"),
    "remote note",
  );
  assert.equal(
    await page.eval("window.__docs.pmFeatures.export.priority"),
    attempted.v.priority,
  );
  const log = await until(() =>
    page.eval(
      `window.__writes.find(w => w.name === "pmLog" && w.v.id === "export")`,
    ),
  );
  assert.deepEqual(log.v.prev, initial);
  assert.deepEqual(log.v.patch, { priority: attempted.v.priority });
});

uiTest("an unavailable field update retries its exact patch once", async () => {
  await open();
  const initial = {
    priority: "could",
    note: "preserved",
    operationId: "initial",
  };
  await page.eval(
    FAKE_DB("u1", true, "unavailable_once", {
      pmFeatures: { export: initial },
    }),
  );
  await until(() =>
    page.eval(
      `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
    ),
  );
  await pickPriority("Export");
  const writes = await until(() =>
    page.eval(`(() => {
    const writes = window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export");
    return writes.length === 2 && FeatureMapPanel.pm.pending === 0 ? writes : null;
  })()`),
  );
  assert.deepEqual(
    writes.map((w) => w.method),
    ["update", "update"],
  );
  assert.deepEqual(writes[1].v, writes[0].v);
  assert.equal(
    await page.eval("window.__docs.pmFeatures.export.note"),
    "preserved",
  );
  assert.equal(
    await page.eval(
      `window.__writes.filter(w => w.name === "pmLog" && w.v.id === "export").length`,
    ),
    1,
  );
});

uiTest(
  "queued field updates preserve independent edits and remote fields",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "original",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    const phase = await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    const nextPhase = [...select.options].map(option => option.value).find(value => value && value !== select.value);
    select.value = nextPhase;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return nextPhase;
  })()`);
    assert.ok(phase);
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.phase"),
      phase,
      "the phase command applies its optimistic update immediately",
    );
    assert.ok(
      await until(() =>
        page.eval(
          `document.getElementById('dr-phase')?.value === ${JSON.stringify(phase)}`,
        ),
      ),
      "the controlled select reflects the updated phase after the scheduled render",
    );
    await page.eval(`window.__docs.pmFeatures.export.note = "teammate note"`);
    await page.eval("window.__releaseNextWrite()");
    const writes = await until(() =>
      page.eval(`(() => {
    const writes = window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export");
    return writes.length === 2 && window.__heldWrites.length === 1 ? writes : null;
  })()`),
    );
    assert.equal(writes[0].method, "update");
    assert.equal(writes[1].method, "update");
    assert.equal(writes[1].v.priority, undefined);
    assert.equal(writes[1].v.note, undefined);
    assert.equal(writes[1].v.phase, phase);
    await page.eval("window.__releaseNextWrite()");
    assert.ok(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.note === "teammate note"`,
        ),
      ),
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      writes[0].v.priority,
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.phase"),
      phase,
    );
    assert.equal(
      await page.eval(
        `window.__writes.filter(w => w.name === "pmLog" && w.v.id === "export").length`,
      ),
      2,
    );
  },
);

uiTest(
  "a field update keeps explicit nulls when clearing a decision",
  async () => {
    await open();
    const initial = {
      confirmed: true,
      confirmedBy: "u0",
      confirmedAt: "2026-12-06T10:00:00.000Z",
      note: "keep this note",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval("FeatureMapPanel.pm.feat.export?.confirmed === true"),
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    assert.ok(
      await until(() =>
        page.eval(`!!document.querySelector('[data-fkey="unconfirm:export"]')`),
      ),
    );
    await page.eval(
      `document.querySelector('[data-fkey="unconfirm:export"]').click()`,
    );
    assert.ok(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && window.__docs.pmFeatures.export.confirmed === false`,
        ),
      ),
    );
    const saved = await page.eval("window.__docs.pmFeatures.export");
    const write = await page.eval(
      `window.__writes.find(w => w.name === "pmFeatures" && w.id === "export")`,
    );
    assert.equal(write.method, "update");
    assert.equal(write.v.confirmedBy, null);
    assert.equal(write.v.confirmedAt, null);
    assert.equal(saved.confirmedBy, null);
    assert.equal(saved.confirmedAt, null);
    assert.equal(saved.note, "keep this note");
  },
);

uiTest(
  "a deleted record rejects queued updates without being recreated",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    select.value = [...select.options].map(option => option.value).find(value => value && value !== select.value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
    await page.eval("delete window.__docs.pmFeatures.export");
    await page.eval("window.__releaseNextWrite()");
    assert.ok(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && !FeatureMapPanel.pm.feat.export`,
        ),
      ),
    );
    assert.equal(await page.eval("FeatureMapPanel.pm.canWrite"), true);
    assert.equal(
      await page.eval(
        `window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export").length`,
      ),
      1,
    );
    assert.equal(
      await page.eval(
        `window.__failedWrites.some(w => w.name === "pmFeatures" && w.code === "invalid_argument")`,
      ),
      true,
    );
    assert.equal(
      await page.eval(
        `window.__writes.filter(w => w.name === "pmLog" && w.v.id === "export").length`,
      ),
      0,
    );
  },
);

uiTest(
  "an invalid update preserves queued edits when the document still exists",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    const phase = await page.eval(`(() => {
      const select = document.getElementById('dr-phase');
      const nextPhase = [...select.options].map(option => option.value).find(value => value && value !== select.value);
      select.value = nextPhase;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return nextPhase;
    })()`);

    await page.eval("window.__holdWrites = false");
    await page.eval("window.__releaseNextWrite('invalid_argument')");
    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.phase === ${JSON.stringify(phase)}`,
        ),
      ),
      true,
      "the queued phase change is rebased and saved",
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.phase"),
      phase,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "could",
      "the failed priority edit is rolled back to the confirmed value",
    );
    assert.match(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && document.getElementById("sync").textContent`,
        ),
      ),
      /Not saved/,
      "a later write to another field does not hide the failed priority edit",
    );
    assert.equal(
      await page.eval(
        `window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export").length`,
      ),
      2,
    );
  },
);

uiTest(
  "a later successful write supersedes an earlier failed field update",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));
    await page.eval(`(() => {
      const select = document.querySelector('select[aria-label="Priority for Export"]');
      select.value = "should";
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await page.eval("FeatureMapPanel.pm.pending"), 2);

    await page.eval("window.__releaseNextWrite('quota_exceeded')");
    const writes = await until(() =>
      page.eval(`(() => {
        const rows = window.__writes.filter(write => write.name === 'pmFeatures' && write.id === 'export');
        return rows.length === 2 && window.__heldWrites.length === 1 ? rows : null;
      })()`),
    );
    assert.equal(writes[0].v.priority, "must");
    assert.equal(writes[1].v.priority, "should");

    await page.eval("window.__releaseNextWrite()");
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.pm.pending === 0")),
      true,
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      "should",
    );
    assert.match(await syncText(), /Saved|Decisions saved/);
  },
);

uiTest(
  "a later document edit supersedes an earlier failed deletion",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );

    await page.eval("window.__failNextDeleteCode = 'quota_exceeded'");
    await page.eval(`FeatureMapPanel.writeForTest("feat", "export", {}, true)`);
    await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && /Storage is full/.test(document.getElementById("sync").textContent)`,
      ),
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.operationId"),
      "initial",
      "the failed deletion leaves the saved document in place",
    );

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));

    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      "must",
    );
    assert.match(
      await syncText(),
      /Saved|Decisions saved/,
      "the successful edit supersedes the obsolete deletion failure",
    );
  },
);

uiTest(
  "successive successful field writes clear a multi-field failure independently",
  async () => {
    await open();
    const initial = {
      priority: "could",
      phase: "mvp",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await disableDocumentReadsForWrites();
    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must", phase: "phase-from-failed-write" })`,
    );

    const failedStatus = await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 ? document.getElementById("sync").textContent : ""`,
      ),
    );
    assert.match(failedStatus, /Storage is full/);
    assert.deepEqual(
      await page.eval(
        `FeatureMapPanel.documentWriteFailures.getState().getDocumentFailures("feat/export").map(({ patch, deleted, message }) => ({ patch, deleted, message }))`,
      ),
      [
        {
          patch: {
            priority: "must",
            phase: "phase-from-failed-write",
          },
          deleted: false,
          message: "Storage is full",
        },
      ],
      "the per-document store owns the unresolved failed operation",
    );

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "should" })`,
    );
    const prioritySavedStatus = await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 ? document.getElementById("sync").textContent : ""`,
      ),
    );
    assert.match(
      prioritySavedStatus,
      /Storage is full/,
      "the unresolved phase field keeps the original failure visible",
    );
    assert.deepEqual(
      await page.eval(
        `FeatureMapPanel.documentWriteFailures.getState().getDocumentFailures("feat/export").map(({ patch }) => patch)`,
      ),
      [{ phase: "phase-from-failed-write" }],
      "a successful priority write removes only the superseded field",
    );

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { phase: "phase-after-failure" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.match(await syncText(), /Saved|Decisions saved/);
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.documentWriteFailures.getState().documentKeys()",
      ),
      [],
      "the final successful write removes the document from the failure store",
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.phase"),
      "phase-after-failure",
    );
    const writes = await page.eval(
      `window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export")`,
    );
    assert.equal(writes.length, 3);
    assert.equal(writes[0].v.phase, "phase-from-failed-write");
  },
);

uiTest(
  "three failed writes supersede only overlapping fields from older failures",
  async () => {
    await open();
    const initial = {
      priority: "could",
      phase: "mvp",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await disableDocumentReadsForWrites();

    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must", phase: "phase-from-first-failure" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.match(await syncText(), /Storage is full/);

    await page.eval(
      "window.__failWriteCodes = ['unavailable', 'unavailable', 'unavailable', 'unavailable']",
    );
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "should" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.equal(
      await page.eval(
        "window.__failedWrites.filter(write => write.name === 'pmFeatures' && write.id === 'export' && write.code === 'unavailable').length",
      ),
      4,
      "the transient write error is exhausted through the configured retry limit",
    );
    assert.match(
      await syncText(),
      /Not saved/,
      "the newer priority failure becomes the visible error",
    );

    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.match(
      await syncText(),
      /Storage is full/,
      "a third failure on the same field supersedes the second failure",
    );

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { phase: "phase-after-failure" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.match(
      await syncText(),
      /Storage is full/,
      "saving the phase field leaves the newest priority failure visible",
    );

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.match(await syncText(), /Saved|Decisions saved/);
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      "must",
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.phase"),
      "phase-after-failure",
    );
  },
);

uiTest(
  "a canonical snapshot can confirm individual fields of a failed operation",
  async () => {
    await open();
    const initial = {
      priority: "could",
      phase: "mvp",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await disableDocumentReadsForWrites();
    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must", phase: "phase-from-failed-write" })`,
    );
    assert.match(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 ? document.getElementById("sync").textContent : ""`,
        ),
      ),
      /Storage is full/,
    );

    const remote = {
      ...initial,
      phase: "phase-from-failed-write",
      by: "u9",
      at: new Date(Date.now() + 60_000).toISOString(),
      operationId: "remote-phase-confirmation",
    };
    await page.eval(PUSH("pmFeatures", { export: remote }));
    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.feat.export.phase === "phase-from-failed-write" && /Storage is full/.test(document.getElementById("sync").textContent)`,
        ),
      ),
      true,
      "the confirmed phase field is cleared while the failed priority remains",
    );

    const nextRemote = {
      ...remote,
      priority: "must",
      by: "u8",
      at: new Date(Date.now() + 120_000).toISOString(),
      operationId: "remote-priority-confirmation",
    };
    await page.eval(PUSH("pmFeatures", { export: nextRemote }));
    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && document.getElementById("sync").textContent === "Decisions saved" ? document.getElementById("sync").textContent : ""`,
        ),
      ),
      "Decisions saved",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "must",
    );
  },
);

uiTest(
  "a collection snapshot with pending writes cannot confirm a failed field",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await disableDocumentReadsForWrites();
    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must" })`,
    );
    await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && /Storage is full/.test(document.getElementById("sync").textContent)`,
      ),
    );

    await page.eval("window.__holdWrites = true");
    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "breadcrumbs", { priority: "should" })`,
    );
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));

    const remote = {
      ...initial,
      priority: "must",
      by: "u9",
      at: new Date(Date.now() + 60_000).toISOString(),
      operationId: "remote-export-confirmation",
    };
    await page.eval(PUSH("pmFeatures", { export: remote }, false, true));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "must",
    );

    await page.eval("window.__releaseNextWrite()");
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.match(
      await syncText(),
      /Storage is full/,
      "a snapshot with pending writes cannot clear the failed field",
    );

    await page.eval(PUSH("pmFeatures", { export: remote }));
    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && document.getElementById("sync").textContent === "Decisions saved" ? document.getElementById("sync").textContent : ""`,
        ),
      ),
      "Decisions saved",
      "a later server-confirmed snapshot clears the field failure",
    );
  },
);

uiTest(
  "recreating a deleted document keeps its newer values against a delayed snapshot",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "original",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "must" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    const earlierWrite = await page.eval(
      "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
    );

    await page.eval(`FeatureMapPanel.writeForTest("feat", "export", {}, true)`);
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    assert.equal(await page.eval("FeatureMapPanel.pm.feat.export"), undefined);
    assert.equal(await page.eval("window.__docs.pmFeatures.export"), undefined);

    await page.eval(
      `FeatureMapPanel.writeForTest("feat", "export", { priority: "should", note: "recreated" })`,
    );
    await until(() => page.eval("FeatureMapPanel.pm.pending === 0"));
    const recreated = await page.eval(
      "window.__writes.filter(write => write.name === 'pmFeatures' && write.id === 'export').at(-1)",
    );
    assert.notEqual(recreated.v.operationId, earlierWrite.v.operationId);
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.note"),
      "recreated",
    );

    await page.eval(PUSH("pmFeatures", { export: earlierWrite.v }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "should",
      "a delayed pre-deletion write cannot replace the recreated document",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.note"),
      "recreated",
    );
  },
);

uiTest(
  "a remote deletion during an update is confirmed without disabling writes",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );

    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));

    await page.eval(PUSH("pmFeatures", {}));
    await page.eval("window.__releaseNextWrite()");
    await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && !FeatureMapPanel.pm.feat.export && /Not saved/.test(document.getElementById("sync").textContent)`,
      ),
    );

    assert.equal(
      await page.eval("window.__docs.pmFeatures.export"),
      undefined,
      "the failed update cannot recreate a remotely deleted document",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.canWrite"),
      true,
      "an invalid update caused by deletion does not revoke edit access",
    );
  },
);

uiTest(
  "queued edits survive an unavailable refresh after a concurrent remote change",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `document.querySelector('select[aria-label="Priority for Export"]')?.value === "could"`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    const phase = await page.eval(`(() => {
      const select = document.getElementById('dr-phase');
      const nextPhase = [...select.options].map(option => option.value).find(value => value && value !== select.value);
      select.value = nextPhase;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return nextPhase;
    })()`);
    const remote = {
      ...initial,
      note: "remote update",
      by: "u9",
      operationId: "remote-operation",
    };
    await page.eval(PUSH("pmFeatures", { export: remote }));
    await page.eval(
      `(() => { window.__failGetCount = 4; window.__failGetCode = "unavailable"; window.__holdWrites = false; })()`,
    );
    await page.eval("window.__releaseNextWrite('quota_exceeded')");

    assert.equal(
      await until(
        () =>
          page.eval(
            `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.phase === ${JSON.stringify(phase)} && FeatureMapPanel.pm.feat.export.note === "remote update"`,
          ),
        12000,
      ),
      true,
      "the queued edit is rebased against the last confirmed remote document",
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.phase"),
      phase,
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.note"),
      "remote update",
    );
    assert.equal(
      await page.eval(
        `window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export").length`,
      ),
      2,
    );
  },
);

uiTest(
  "same-millisecond writes keep distinct operation and audit IDs",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    const selected = await page.eval(`(() => {
    Date.prototype.toISOString = function () { return "2026-12-04T20:00:00.000Z"; };
    const select = document.querySelector('select[aria-label="Priority for Export"]');
    const values = Array.from(select.options).map(option => option.value).filter(Boolean);
    values.slice(0, 2).forEach(value => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    return values.slice(0, 2);
  })()`);
    assert.equal(
      selected.length,
      2,
      "the fixture exposes at least two priority choices",
    );
    const writes = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
    return rows.length === 2 ? rows : null;
  })()`),
    );
    const logs = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmLog" && write.v.id === "export");
    return rows.length === 2 ? rows : null;
  })()`),
    );
    assert.equal(
      writes[0].v.at,
      writes[1].v.at,
      "both operations deliberately share one timestamp",
    );
    assert.notEqual(writes[0].v.operationId, writes[1].v.operationId);
    assert.notEqual(
      logs[0].id,
      logs[1].id,
      "the second log record cannot overwrite the first",
    );
    assert.deepEqual(
      logs.map((log) => log.v.operationId).sort(),
      writes.map((write) => write.v.operationId).sort(),
    );
  },
);

uiTest("a pending local write survives a stale database snapshot", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true, "unavailable_once"));
  await until(() =>
    page.eval(
      `!!document.querySelector('select[aria-label="Priority for Export"]')`,
    ),
  );
  await pickPriority("Export");
  const first = await until(() =>
    page.eval(
      `window.__writes.find(w => w.name === "pmFeatures" && w.id === "export")`,
    ),
  );
  assert.ok(first, "the first write reached the fake database");
  await page.eval(
    PUSH("pmFeatures", {
      export: { priority: "could", by: "u9", at: "2026-12-04T00:00:00.000Z" },
    }),
  );
  assert.equal(
    await page.eval("FeatureMapPanel.pm.feat.export.priority"),
    first.v.priority,
    "an incoming snapshot must not overwrite an in-flight edit",
  );
  assert.match(
    await until(() =>
      page.eval(
        "/Saved|Decisions saved/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
      ),
    ),
    /Saved|Decisions saved/,
  );
});

uiTest(
  "a remote committed write during a local pending write is reconciled after acknowledgement",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    const local = await until(() =>
      page.eval(
        "window.__writes.find(w => w.name === 'pmFeatures' && w.id === 'export')",
      ),
    );
    assert.ok(local);

    const remote = {
      ...local.v,
      priority: "could",
      by: "u9",
      at: new Date(Date.parse(local.v.at) - 5000).toISOString(),
      operationId: "00000000000000000000000000000000-remote",
    };
    await page.eval(
      `window.__docs.pmFeatures = { export: ${JSON.stringify(remote)} }`,
    );
    await page.eval(PUSH("pmFeatures", { export: remote }, false, true));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      local.v.priority,
      "the optimistic local value remains visible while its write is pending",
    );

    await page.eval(`(() => {
    window.__releaseWrites();
    window.__docs.pmFeatures.export = ${JSON.stringify(remote)};
  })()`);
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.priority === 'could'",
        ),
      ),
      true,
      "the document read after acknowledgement applies the latest committed remote value",
    );
    assert.match(await syncText(), /saved/i);
  },
);

uiTest(
  "a committed remote snapshot supersedes a local write despite client clock skew",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const saved = await until(() =>
      page.eval(
        "window.__writes.find(w => w.name === 'pmFeatures' && w.id === 'export')",
      ),
    );
    assert.ok(saved);
    await until(() =>
      page.eval(
        "/Saved|Decisions saved/.test(document.getElementById('sync').textContent)",
      ),
    );
    const cached = {
      ...saved.v,
      priority: "could",
      by: "u9",
      at: new Date(Date.parse(saved.v.at) + 5000).toISOString(),
      operationId: "cached-operation",
    };
    await page.eval(PUSH("pmFeatures", { export: cached }, true));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      saved.v.priority,
      "a cache snapshot cannot supersede a confirmed local write",
    );
    const remotePending = {
      ...saved.v,
      priority: "should",
      by: "u9",
      at: new Date(Date.parse(saved.v.at) - 5000).toISOString(),
      operationId: "remote-session-1",
    };
    await page.eval(PUSH("pmFeatures", { export: remotePending }, false, true));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      saved.v.priority,
      "a snapshot containing pending local database writes is not treated as server-confirmed",
    );
    await page.eval(PUSH("pmFeatures", { export: remotePending }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "should",
      "the committed server snapshot supersedes the local watermark even when its writer's clock is behind",
    );
    const later = {
      ...remotePending,
      priority: "must",
      at: new Date(Date.parse(remotePending.at) - 1000).toISOString(),
      operationId: "remote-session-2",
    };
    await page.eval(PUSH("pmFeatures", { export: later }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "must",
      "the ordered server snapshot stream converges clients across sessions",
    );
  },
);

uiTest(
  "same-millisecond snapshots cannot roll back a later local operation",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    const values = await page.eval(`(() => {
    Date.prototype.toISOString = function () { return "2026-12-04T20:00:00.000Z"; };
    return Array.from(document.querySelector('select[aria-label="Priority for Export"]').options).map(option => option.value).filter(Boolean).slice(0, 2);
  })()`);
    assert.equal(values.length, 2);
    for (const value of values) {
      await page.eval(`(() => {
      const select = document.querySelector('select[aria-label="Priority for Export"]');
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    }
    const writes = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
    return rows.length === 2 && FeatureMapPanel.pm.pending === 0 ? rows : null;
  })()`),
    );
    assert.equal(writes[0].v.at, writes[1].v.at);
    assert.notEqual(writes[0].v.operationId, writes[1].v.operationId);
    await page.eval(PUSH("pmFeatures", { export: writes[1].v }));
    await page.eval(PUSH("pmFeatures", { export: writes[0].v }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      values[1],
      "the earlier operation's delayed acknowledgement cannot replace the later local edit",
    );
  },
);

uiTest(
  "multiple local edits to one document are serialized and audited separately",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    const values = await page.eval(
      `Array.from(document.querySelector('select[aria-label="Priority for Export"]').options).map(option => option.value).filter(Boolean).slice(0, 2)`,
    );
    assert.equal(values.length, 2);
    await page.eval("window.__holdWrites = true");
    for (const value of values) {
      await page.eval(`(() => {
      const select = document.querySelector('select[aria-label="Priority for Export"]');
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    }
    const first = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
    return rows.length === 1 && window.__heldWrites.length === 1 ? rows[0] : null;
  })()`),
    );
    assert.equal(await page.eval("FeatureMapPanel.pm.pending"), 2);
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      values[1],
    );
    await page.eval("window.__releaseNextWrite()");
    const writes = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
    return rows.length === 2 && window.__heldWrites.length === 1 ? rows : null;
  })()`),
    );
    assert.equal(writes[0].v.operationId, first.v.operationId);
    assert.equal(writes[0].v.priority, values[0]);
    assert.equal(writes[1].v.priority, values[1]);
    assert.notEqual(writes[0].v.operationId, writes[1].v.operationId);
    await page.eval("window.__releaseNextWrite()");
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.pm.pending === 0")),
      true,
    );
    const logs = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmLog" && write.v.id === "export");
    return rows.length === 2 ? rows : null;
  })()`),
    );
    assert.deepEqual(
      logs.map((log) => log.v.operationId),
      writes.map((write) => write.v.operationId),
    );
    assert.equal(logs[1].v.prev.priority, values[0]);
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      values[1],
    );
    assert.match(await syncText(), /saved/i);
  },
);

uiTest("a queued write excludes fields from a failed predecessor", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true));
  await until(() =>
    page.eval(
      `!!document.querySelector('select[aria-label="Priority for Export"]')`,
    ),
  );
  await page.eval("window.__holdWrites = true");
  await pickPriority("Export");
  assert.ok(await until(() => page.eval("window.__heldWrites.length === 1")));

  await page.eval(
    `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
  );
  assert.ok(
    await until(() => page.eval("!!document.getElementById('dr-phase')")),
  );
  const phase = await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    const choice = [...select.options].find(option => option.value !== select.value && option.value);
    select.value = choice.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return choice.value;
  })()`);
  assert.equal(await page.eval("FeatureMapPanel.pm.pending"), 2);

  await page.eval("window.__releaseNextWrite('quota_exceeded')");
  const writes = await until(() =>
    page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === 'pmFeatures' && write.id === 'export');
    return rows.length === 2 && window.__heldWrites.length === 1 ? rows : null;
  })()`),
  );
  assert.ok(
    writes[0].v.priority,
    "the rejected operation contained the priority edit",
  );
  assert.equal(
    writes[1].v.priority,
    undefined,
    "the succeeding operation must exclude the rejected priority edit",
  );
  assert.equal(writes[1].v.phase, phase);
  assert.notEqual(writes[0].v.operationId, writes[1].v.operationId);

  await page.eval("window.__releaseNextWrite()");
  assert.ok(await until(() => page.eval("FeatureMapPanel.pm.pending === 0")));
  const logs = await until(() =>
    page.eval(`(() => {
    const entries = window.__writes.filter(write => write.name === 'pmLog' && write.v.id === 'export');
    return entries.length === 1 ? entries : null;
  })()`),
  );
  assert.equal(logs[0].v.operationId, writes[1].v.operationId);
  assert.equal(
    logs[0].v.prev,
    null,
    "the audit reflects the last persisted document",
  );
  assert.equal(await page.eval("FeatureMapPanel.pm.feat.export.phase"), phase);
  assert.equal(
    await page.eval("FeatureMapPanel.pm.feat.export.priority"),
    undefined,
  );
  assert.match(
    await syncText(),
    /Storage is full/,
    "the rejected first edit remains visible as an error",
  );
});

uiTest(
  "a queued write rebases on the newest remote commit after its predecessor fails",
  async () => {
    await open();
    const initial = {
      priority: "could",
      by: "u0",
      at: "2026-12-06T10:00:00.000Z",
      operationId: "initial-export",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    const first = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
    return rows.length === 1 && window.__heldWrites.length === 1 ? rows[0] : null;
  })()`),
    );

    const remoteFirst = {
      ...initial,
      priority: "should",
      remoteMarker: "first",
      by: "u9",
      at: "2026-12-06T10:00:01.000Z",
      operationId: "remote-export-1",
    };
    await page.eval(
      `window.__docs.pmFeatures.export = ${JSON.stringify(remoteFirst)}`,
    );
    await page.eval(PUSH("pmFeatures", { export: remoteFirst }, false, true));

    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    const phase = await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    const choice = [...select.options].find(option => option.value !== select.value && option.value);
    select.value = choice.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return choice.value;
  })()`);
    assert.ok(phase);
    assert.equal(await page.eval("FeatureMapPanel.pm.pending"), 2);

    await page.eval(
      "(() => { window.__holdGets = true; window.__failGetCount = 1; })()",
    );
    await page.eval("window.__releaseNextWrite('quota_exceeded')");
    assert.equal(
      await until(() => page.eval("window.__heldGets.length === 1")),
      true,
      "the failed predecessor starts a canonical read after a transient read failure",
    );
    await page.eval("window.__docGetMetadata.fromCache = true");

    const remoteLatest = {
      ...remoteFirst,
      priority: "wont",
      remoteMarker: "latest",
      by: "u9",
      at: "2026-12-06T10:00:02.000Z",
      operationId: "remote-export-2",
    };
    await page.eval(
      `window.__docs.pmFeatures.export = ${JSON.stringify(remoteLatest)}`,
    );
    await page.eval(PUSH("pmFeatures", { export: remoteLatest }));
    await page.eval("window.__releaseNextGet()");
    assert.equal(
      await until(() => page.eval("window.__heldGets.length === 1")),
      true,
      "a cache-only document read is rejected and retried",
    );
    await page.eval(
      "(() => { window.__docGetMetadata.fromCache = false; window.__holdGets = false; window.__releaseNextGet(); })()",
    );

    const writes = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
    return rows.length === 2 && window.__heldWrites.length === 1 ? rows : null;
  })()`),
    );
    assert.notEqual(first.v.priority, remoteLatest.priority);
    assert.equal(writes[1].method, "update");
    assert.equal(writes[1].v.priority, undefined);
    assert.equal(writes[1].v.remoteMarker, undefined);
    assert.equal(writes[1].v.phase, phase);

    await page.eval("window.__releaseNextWrite()");
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.pm.pending === 0")),
      true,
    );
    const logs = await until(() =>
      page.eval(`(() => {
    const rows = window.__writes.filter(write => write.name === "pmLog" && write.v.id === "export");
    return rows.length === 1 ? rows : null;
  })()`),
    );
    assert.deepEqual(
      logs[0].v.prev,
      remoteLatest,
      "the audit records the actual persisted predecessor after the refresh race",
    );
    assert.deepEqual(logs[0].v.patch, { phase });
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      remoteLatest.priority,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.remoteMarker"),
      "latest",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.phase"),
      phase,
    );
  },
);

uiTest(
  "a later successful refresh clears an earlier in-flight refresh failure",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial-export",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        "!!document.querySelector('select[aria-label=\"Priority for Export\"]')",
      ),
    );

    await page.eval("window.__holdGets = true");
    await pickPriority("Export");
    assert.equal(
      await until(() => page.eval("window.__heldGets.length === 1")),
      true,
      "the first successful write starts a held canonical refresh",
    );

    await page.eval(
      'document.querySelector("tr.fr[data-id=export] .fname").click()',
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    const phase = await page.eval(
      "(() => { const select = document.getElementById('dr-phase'); const choice = [...select.options].find(option => option.value && option.value !== select.value); select.value = choice.value; select.dispatchEvent(new Event('change', { bubbles: true })); return choice.value; })()",
    );
    assert.ok(phase);
    assert.equal(
      await until(() =>
        page.eval(
          'window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export").length === 2 && FeatureMapPanel.pm.pending === 1',
        ),
      ),
      true,
      "the second successful write requests another refresh while the first is in flight",
    );
    const priority = await page.eval(
      "(() => { const select = document.querySelector('select[aria-label=\"Priority for Export\"]'); const choice = [...select.options].find(option => option.value && option.value !== select.value); select.value = choice.value; select.dispatchEvent(new Event('change', { bubbles: true })); return choice.value; })()",
    );
    assert.ok(priority);
    assert.equal(
      await until(() =>
        page.eval(
          'window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export").length === 3 && FeatureMapPanel.pm.pending === 1',
        ),
      ),
      true,
      "a third successful write coalesces into the same pending refresh",
    );
    assert.equal(
      await page.eval("window.__heldGets.length"),
      1,
      "the second write joins the existing refresh instead of starting another read",
    );

    await page.eval("window.__releaseNextGet('unavailable')");
    assert.equal(
      await until(() => page.eval("window.__heldGets.length === 1")),
      true,
      "the requested follow-up refresh starts after the first read fails",
    );
    await page.eval(
      "(() => { window.__holdGets = false; window.__releaseNextGet(); })()",
    );

    const settled = await until(() =>
      page.eval(
        "FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.phase === " +
          JSON.stringify(phase) +
          ' && document.getElementById("sync").dataset.s === "live"',
      ),
    );
    const refreshState = await page.eval(
      'JSON.stringify({ pending: FeatureMapPanel.pm.pending, sync: document.getElementById("sync").dataset.s, text: document.getElementById("sync").textContent, heldGets: window.__heldGets.length, saved: window.__docs.pmFeatures.export, current: FeatureMapPanel.pm.feat.export })',
    );
    assert.equal(
      settled,
      true,
      "the successful follow-up refresh leaves the document current and sync status saved: " +
        refreshState,
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.phase"),
      phase,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      priority,
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      priority,
    );
  },
);

uiTest(
  "a write that completes during a refresh forces a fresh canonical read",
  async () => {
    await open();
    const initial = {
      priority: "could",
      note: "saved",
      operationId: "initial-export",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        "!!document.querySelector('select[aria-label=\"Priority for Export\"]')",
      ),
    );
    // Before the saved record arrives, a change has nothing to be read again after it.
    await until(() =>
      page.eval("FeatureMapPanel.pm.feat.export?.note === 'saved'"),
    );
    await page.eval("window.__holdGets = true");
    await pickPriority("Export");
    const firstWrite = await until(() =>
      page.eval(`(() => {
        const writes = window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export");
        return writes.length === 1 && window.__heldGets.length === 1 ? writes[0] : null;
      })()`),
    );
    assert.equal(firstWrite.method, "update");
    const firstPriority = await page.eval(
      "FeatureMapPanel.pm.feat.export.priority",
    );
    await page.eval(`(() => {
      const database = FeatureMapPanel.pm.db;
      const collection = database.collection;
      database.collection = function (name) {
        const reference = collection.call(this, name);
        if (name !== "pmFeatures") return reference;
        const document = reference.doc.bind(reference);
        reference.doc = id => {
          const result = document(id);
          delete result.update;
          return result;
        };
        return reference;
      };
    })()`);

    const latestPriority = await page.eval(`(() => {
      const firstPriority = ${JSON.stringify(firstPriority)};
      const select = document.querySelector('select[aria-label="Priority for Export"]');
      const choice = [...select.options].find(option => option.value && option.value !== firstPriority);
      if (!choice) throw new Error("No priority option differs from the first write");
      select.value = choice.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return choice.value;
    })()`);
    assert.ok(latestPriority);
    assert.notEqual(latestPriority, firstPriority);
    assert.equal(
      await until(() =>
        page.eval(
          `window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export").length === 2 && FeatureMapPanel.pm.pending === 1`,
        ),
      ),
      true,
      "the second set completes while the first canonical read remains pending",
    );
    const writes = await page.eval(
      'window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export")',
    );
    assert.equal(writes[1].method, "set");
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      latestPriority,
    );
    const latestDocument = await page.eval("window.__docs.pmFeatures.export");
    await page.eval(PUSH("pmFeatures", { export: initial }));
    await page.eval(
      `window.__docs.pmFeatures.export = ${JSON.stringify(latestDocument)}`,
    );

    await page.eval("window.__releaseNextGet()");
    assert.equal(
      await until(() => page.eval("window.__heldGets.length === 1"), 1500),
      true,
      "the older read is discarded and followed by a fresh canonical read",
    );
    await page.eval(
      "(() => { window.__holdGets = false; window.__releaseNextGet(); })()",
    );

    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.priority === ${JSON.stringify(latestPriority)} && document.getElementById("sync").dataset.s === "live"`,
        ),
      ),
      true,
    );
    assert.equal(
      await page.eval("window.__docs.pmFeatures.export.priority"),
      latestPriority,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      latestPriority,
    );
  },
);

uiTest(
  "a queued write is discarded when its canonical refresh keeps failing, then the saved value recovers",
  async () => {
    await open();
    const initial = {
      priority: "could",
      by: "u0",
      at: "2026-12-06T10:00:00.000Z",
      operationId: "initial-export",
    };
    await page.eval(
      FAKE_DB("u1", true, "", { pmFeatures: { export: initial } }),
    );
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    assert.equal(
      await until(() => page.eval("window.__heldWrites.length === 1")),
      true,
    );

    const remote = {
      ...initial,
      priority: "should",
      remoteMarker: "committed",
      by: "u9",
      at: "2026-12-06T10:00:01.000Z",
      operationId: "remote-export",
    };
    await page.eval(
      `window.__docs.pmFeatures.export = ${JSON.stringify(remote)}`,
    );
    await page.eval(PUSH("pmFeatures", { export: remote }, false, true));
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    const phase = await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    const choice = [...select.options].find(option => option.value !== select.value && option.value);
    select.value = choice.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return choice.value;
  })()`);
    assert.ok(phase);

    await page.eval(
      "(() => { window.__failGetCount = 4; window.__releaseNextWrite('quota_exceeded'); })()",
    );
    assert.equal(
      await until(
        () =>
          page.eval(`FeatureMapPanel.pm.pending === 0 &&
    FeatureMapPanel.pm.feat.export.remoteMarker === "committed"`),
        10000,
      ),
      true,
      "after bounded refresh failures, a later read restores the committed document",
    );
    assert.equal(
      await page.eval(
        "window.__writes.filter(write => write.name === 'pmFeatures' && write.id === 'export').length",
      ),
      1,
      "the queued edit is never sent with a stale document base",
    );
    assert.equal(
      await page.eval(
        "window.__writes.filter(write => write.name === 'pmLog' && write.v.id === 'export').length",
      ),
      0,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      remote.priority,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.phase"),
      undefined,
    );
    assert.match(await syncText(), /Storage is full/);
  },
);

uiTest(
  "an audit-log failure does not invalidate a successful PM write",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true, "audit-unavailable"));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const saved = await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && /Saved|Decisions saved/.test(document.getElementById("sync").textContent)`,
      ),
    );
    assert.equal(saved, true);
    assert.ok(
      await page.eval(
        "window.__writes.some(write => write.name === 'pmFeatures' && write.id === 'export')",
      ),
    );
    assert.ok(
      await page.eval(
        "window.__failedWrites.some(write => write.name === 'pmLog' && write.code === 'unavailable')",
      ),
    );
    assert.match(await syncText(), /saved/i);
    assert.equal(await page.eval("FeatureMapPanel.pm.canWrite"), true);
  },
);

uiTest(
  "a successful write to another document does not hide an unsaved failure",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]') && !!document.querySelector('select[aria-label="Priority for Breadcrumbs"]')`,
      ),
    );
    const firstValue = await page.eval(
      `Array.from(document.querySelector('select[aria-label="Priority for Export"]').options).map(option => option.value).find(Boolean)`,
    );
    const secondValue = await page.eval(
      `Array.from(document.querySelector('select[aria-label="Priority for Breadcrumbs"]').options).map(option => option.value).find(Boolean)`,
    );
    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await page.eval(`(() => {
    const select = document.querySelector('select[aria-label="Priority for Export"]');
    select.value = ${JSON.stringify(firstValue)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
    await page.eval(`(() => {
    const select = document.querySelector('select[aria-label="Priority for Breadcrumbs"]');
    select.value = ${JSON.stringify(secondValue)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.pending === 0 && /Storage is full/.test(document.getElementById('sync').textContent)",
        ),
      ),
      true,
    );
    assert.equal(await page.eval("FeatureMapPanel.pm.feat.export"), undefined);
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.breadcrumbs.priority"),
      secondValue,
    );
    assert.equal(await page.eval("FeatureMapPanel.pm.pending"), 0);
  },
);

uiTest(
  "a new successful user write to the same document clears its prior failure",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await page.eval("window.__failNextWriteCode = 'quota_exceeded'");
    await pickPriority("Export");
    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && /Storage is full/.test(document.getElementById("sync").textContent)`,
        ),
      ),
      true,
      "the first failed action remains visible",
    );

    await pickPriority("Export");
    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && /Saved|Decisions saved/.test(document.getElementById("sync").textContent) && window.__writes.filter(write => write.name === "pmFeatures" && write.id === "export").length === 2`,
        ),
      ),
      true,
      "a later independent successful action clears the old failure",
    );
  },
);

uiTest(
  "a canonical refresh clears a failed write when the server confirms its operation",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    const local = await until(() =>
      page.eval(
        "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
      ),
    );
    const remote = {
      priority: "could",
      by: "u9",
      at: new Date(Date.parse(local.v.at) + 60000).toISOString(),
      operationId: "remote-export",
    };
    await page.eval(
      `window.__docs.pmFeatures = { export: ${JSON.stringify(remote)} }`,
    );
    await page.eval(PUSH("pmFeatures", { export: remote }));
    await page.eval(
      `window.__docs.pmFeatures.export = ${JSON.stringify(local.v)}`,
    );
    await page.eval("window.__releaseNextWrite('quota_exceeded')");

    assert.equal(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.operationId === ${JSON.stringify(local.v.operationId)} && /Saved|Decisions saved/.test(document.getElementById("sync").textContent)`,
        ),
      ),
      true,
      "the canonical read confirms the attempted operation and clears its failure",
    );
  },
);

uiTest("a cached document read cannot clear a failed write", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true));
  await until(() =>
    page.eval(
      `!!document.querySelector('select[aria-label="Priority for Export"]')`,
    ),
  );
  await page.eval("window.__holdWrites = true");
  await pickPriority("Export");
  const local = await until(() =>
    page.eval(
      "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
    ),
  );
  const remote = {
    priority: "could",
    by: "u9",
    at: new Date(Date.parse(local.v.at) + 60000).toISOString(),
    operationId: "remote-export",
  };
  await page.eval(
    `window.__docs.pmFeatures = { export: ${JSON.stringify(remote)} }`,
  );
  await page.eval(PUSH("pmFeatures", { export: remote }));
  await page.eval(`(() => {
      window.__docs.pmFeatures.export = ${JSON.stringify(local.v)};
      window.__docGetMetadata.hasPendingWrites = true;
    })()`);
  await page.eval("window.__releaseNextWrite('quota_exceeded')");

  assert.equal(
    await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.operationId === ${JSON.stringify(remote.operationId)}`,
      ),
    ),
    true,
    "a document read with pending local writes cannot replace the last server-confirmed value",
  );

  await page.eval("window.__docGetMetadata.hasPendingWrites = false");
  await page.eval(PUSH("pmFeatures", { export: local.v }));
  assert.equal(
    await page.eval(
      `FeatureMapPanel.pm.feat.export.operationId === ${JSON.stringify(local.v.operationId)}`,
    ),
    true,
    "the server-confirmed snapshot replaces the stale optimistic document",
  );
  await until(() =>
    page.eval(
      `!!document.querySelector('select[aria-label="Priority for Breadcrumbs"]')`,
    ),
  );
  await page.eval("window.__holdWrites = false");
  const secondValue = await page.eval(`(() => {
      const select = document.querySelector('select[aria-label="Priority for Breadcrumbs"]');
      const choice = [...select.options].find(option => option.value && option.value !== select.value);
      select.value = choice.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return choice.value;
    })()`);
  assert.ok(secondValue);
  assert.equal(
    await until(() =>
      page.eval(
        `FeatureMapPanel.pm.pending === 0 && window.__writes.some(write => write.name === "pmFeatures" && write.id === "breadcrumbs")`,
      ),
    ),
    true,
    "a later successful write observes that the confirmed failure was cleared",
  );
  assert.match(await syncText(), /saved/i);
});

uiTest(
  "same-timestamp writes from different sessions follow committed snapshot order",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const local = await until(() =>
      page.eval(`(() => {
    const write = window.__writes.find(entry => entry.name === "pmFeatures" && entry.id === "export");
    return write && FeatureMapPanel.pm.pending === 0 ? write : null;
  })()`),
    );
    const older = {
      priority: "could",
      by: "u9",
      at: local.v.at,
      operationId: "00000000000000000000000000000000-remote",
    };
    await page.eval(PUSH("pmFeatures", { export: older }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "could",
      "a later committed snapshot wins even when its operation ID sorts before the local ID",
    );
    const newer = {
      priority: "must",
      by: "u9",
      at: local.v.at,
      operationId: "zzzz-remote",
    };
    await page.eval(PUSH("pmFeatures", { export: newer }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "must",
      "the next committed snapshot wins even when its operation ID sorts after the previous remote ID",
    );
  },
);

uiTest(
  "agent task handoff uses the destination description for non-Claude providers",
  async () => {
    await open("", "f-export");
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        "Object.keys(FeatureMapPanel.pm.loaded).length === window.FMState.PM_COLLECTION_KINDS.length",
      ),
    );
    await page.eval(`(() => {
      window.__submittedAgentTask = null;
      FeatureMapPanel.pm.agentTasks = {
        label: "Local task log",
        description: "Requests are recorded in the local task log.",
        availability: async () => null,
        submit: async request => {
          window.__submittedAgentTask = request;
          return { id: request.id };
        }
      };
      document.querySelector('.dr-tabs [data-fkey="dt:work"]').click();
    })()`);
    assert.equal(
      await until(() =>
        page.eval(
          `!!document.querySelector('section[aria-labelledby="ws-hand"] [data-fkey="ws-send"]:not(:disabled)')`,
        ),
      ),
      true,
      "the task destination becomes available",
    );
    await page.eval(`(() => {
      const section = document.querySelector('section[aria-labelledby="ws-hand"]');
      section.querySelector("textarea").value = "Check this task";
      section.querySelector('[data-fkey="ws-send"]').click();
    })()`);
    const sent = await until(() =>
      page.eval(
        `!!window.__submittedAgentTask && [...document.querySelectorAll('section[aria-labelledby="ws-hand"] .who')].some(node => node.textContent === "Requests are recorded in the local task log.") && [...document.querySelectorAll('section[aria-labelledby="ws-hand"] .who')].some(node => node.textContent.startsWith("#" + window.__submittedAgentTask.id + " · Local task log ·"))`,
      ),
    );
    const observed = await page.eval(`({
      submitted: window.__submittedAgentTask,
      state: FeatureMapPanel.state.ws.export,
      messages: [...document.querySelectorAll('section[aria-labelledby="ws-hand"] .who')].map(node => node.textContent)
    })`);
    assert.equal(
      sent,
      true,
      `the success message names the configured destination: ${JSON.stringify(observed)}`,
    );
    const result = await page.eval(`({
      id: window.__submittedAgentTask.id,
      submittedText: window.__submittedAgentTask.text,
      messages: [...document.querySelectorAll('section[aria-labelledby="ws-hand"] .who')].map(node => node.textContent)
    })`);
    assert.equal(
      result.submittedText,
      "Feature: Export (export)\n#f-export\n\nCheck this task",
    );
    assert.ok(
      result.messages.includes("Requests are recorded in the local task log."),
      "the destination description remains visible",
    );
    assert.ok(
      result.messages.includes(`Task ${result.id} saved.`),
      "the durable task ID is acknowledged",
    );
    assert.ok(
      result.messages.some((message) =>
        message.startsWith(`#${result.id} · Local task log ·`),
      ),
      "the task history identifies its destination",
    );
    const sentLabel = await until(() =>
      page.eval(
        `document.querySelector('section[aria-labelledby="ws-ideas"] .ideas .ik-sent')?.textContent || ""`,
      ),
    );
    assert.equal(sentLabel, "Sent request");
  },
);

uiTest(
  "a task reaches Claude although saving it redraws the feature title",
  async () => {
    await open("", "f-export");
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        "Object.keys(FeatureMapPanel.pm.loaded).length === window.FMState.PM_COLLECTION_KINDS.length",
      ),
    );
    await page.eval(`(async () => {
      window.__sentToClaude = [];
      const before = window.claude;
      window.claude = { use: async name => name === "comments" ? {
        canSendToClaude: async () => "available",
        // Claude refuses an element that is no longer on the page.
        anchorFor: async element => {
          if (!element.isConnected) throw { code: "invalid", message: "The element is not on the page" };
          return { path: element.className };
        },
        sendToClaude: async request => { window.__sentToClaude.push(request); return { threadId: "t1", commentId: "c1" }; }
      } : null };
      FeatureMapPanel.pm.agentTasks = await FMHost.detect().agentTasks();
      window.claude = before;
      document.querySelector('.dr-tabs [data-fkey="dt:work"]').click();
    })()`);
    assert.equal(
      await until(() =>
        page.eval(
          `!!document.querySelector('[data-fkey="ws-send"]:not(:disabled)')`,
        ),
      ),
      true,
      "Claude is available",
    );
    await page.eval(`(() => {
      window.__titleAtSend = document.querySelector(".dr-title");
      window.__holdWrites = true;
      document.querySelector('section[aria-labelledby="ws-hand"] textarea').value = "Check this task";
      document.querySelector('[data-fkey="ws-send"]').click();
    })()`);
    assert.equal(
      await until(() =>
        page.eval(
          "window.__heldWrites.length > 0 && !window.__titleAtSend.isConnected",
        ),
      ),
      true,
      "saving the task replaces the title before the write is confirmed",
    );
    await page.eval(
      "(() => { window.__holdWrites = false; window.__releaseWrites(); })()",
    );
    const status = await until(() =>
      page.eval(
        `(Object.values(FeatureMapPanel.pm.task).find(task => task.status !== "pending") || {}).status`,
      ),
    );
    assert.equal(status, "accepted");
    const sent = await page.eval("window.__sentToClaude");
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].anchor, { path: "dr-title" });
    assert.match(sent[0].text, /Check this task/);
  },
);

uiTest(
  "Claude inference receives read-only query page tools backed by live panel state",
  async () => {
    const planDir = path.resolve(LOAD().__dir, LOAD().plan);
    const seededPlan = {
      "decisions.json": [
        {
          id: "dec-export-fmt",
          question: "Which export format is default?",
          features: ["export"],
        },
      ],
      "conflicts.json": [
        {
          id: "conf-export-btn",
          title: "Duplicate export button",
          resolution: "Keep header action",
          features: ["export"],
        },
      ],
      "suggestions.json": [
        {
          id: "sugg-export-add",
          kind: "add",
          title: "Scheduled export",
          phase: 2,
        },
      ],
      "flows.json": [
        {
          id: "flow-export",
          title: "Export flow",
          persona: "PM",
          goal: "Download report",
          steps: [
            {
              title: "Click export",
              does: "Opens export modal",
              screen: "export",
              features: ["export"],
            },
          ],
        },
      ],
    };
    const files = Object.keys(seededPlan).map((name) =>
      path.join(planDir, name),
    );
    const originals = files.map((file) =>
      fs.existsSync(file) ? fs.readFileSync(file) : null,
    );
    const outDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-query-tools-"),
    );
    let queryServer;
    try {
      Object.entries(seededPlan).forEach(([name, value]) =>
        fs.writeFileSync(path.join(planDir, name), JSON.stringify(value)),
      );
      B.build(LOAD(), { out: outDir, dry: true });
      queryServer = await serve(outDir);
      await page.goto(`${queryServer.url}/index.html?l=${++loads}#f-export`);
      assert.ok(
        await until(() =>
          page.eval(
            "!!window.FeatureMapPanel && !!document.querySelector('.dr-tabs')",
          ),
        ),
        "seeded query-tools panel loads",
      );
      await page.eval(FAKE_DB("u1", true));
      await until(() =>
        page.eval(
          "Object.keys(FeatureMapPanel.pm.loaded).length === window.FMState.PM_COLLECTION_KINDS.length",
        ),
      );
      await page.eval(`(() => {
        // Mark another feature as Won't (blockersOf === null) and record live PM decision
        // and conflict text to verify live tools never crash and reflect live PM state.
        FeatureMapPanel.pm.feat.settings = { priority: "wont" };
        FeatureMapPanel.pm.dec["dec-export-fmt"] = {
          status: "decided",
          text: "CSV is default",
        };
        FeatureMapPanel.pm.dec["conf-export-btn"] = {
          status: "resolved",
          text: "PM kept toolbar button",
        };
        window.__capturedSampleCalls = [];
        FeatureMapPanel.pm.sample = async (_messages, options) => {
          window.__capturedSampleCalls.push(options || {});
          return { text: "Checked with live page tools." };
        };
        document.querySelector('.dr-tabs [data-fkey="dt:work"]').click();
      })()`);
      assert.equal(
        await until(() =>
          page.eval(
            `!!document.querySelector('section[aria-labelledby="ws-think"] [data-fkey="ws-ask"]')`,
          ),
        ),
        true,
        "the Claude workspace question control renders",
      );
      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="ws:ask:export"]');
        const setter = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          "value",
        ).set;
        setter.call(input, "Summarize export readiness");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector('[data-fkey="ws-ask"]').click();
      })()`);
      const toolInspection = await until(() =>
        page.eval(`(() => {
          const tools = window.__capturedSampleCalls?.[0]?.tools;
          if (!Array.isArray(tools) || !tools.length) return null;
          const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
          const rawBindingCountBefore = (window.FEATURE_BIND?.bindings?.export || []).length;
          const featureBefore = byName.get_feature.execute({ featureId: "export" });
          // Mutate returned arrays/objects and verify live panel state + next read are unaffected.
          featureBefore.bindings.push({ canvas: "fake", board: "fake", label: "injected" });
          featureBefore.feature.blockers.push("injected-blocker");
          const rawBindingCountAfter = (window.FEATURE_BIND?.bindings?.export || []).length;
          const featureAfterMutation = byName.get_feature.execute({ featureId: "export" });
          // Now update live PM state and verify subsequent reads reflect the update.
          FeatureMapPanel.pm.feat.export = { ...(FeatureMapPanel.pm.feat.export || {}), note: "Live PM note" };
          const featureAfterLiveUpdate = byName.get_feature.execute({ featureId: "export" });
          return {
            names: tools.map((tool) => tool.name),
            allReadOnly: tools.every((tool) => tool.readOnly === true),
            projectContext: byName.get_project_context.execute({}),
            featureBefore,
            bindingsUnmutated:
              rawBindingCountBefore === rawBindingCountAfter &&
              featureAfterMutation.bindings.length === rawBindingCountBefore,
            blockersUnmutated: !featureAfterMutation.feature.blockers.includes("injected-blocker"),
            featureAfterLiveUpdate,
            excludedFeature: byName.get_feature.execute({ featureId: "settings" }),
            suggestedSearch: byName.search_features.execute({
              includeSuggestions: true,
              phase: "2",
            }),
            search: byName.search_features.execute({ query: "export" }),
            relationships: byName.get_relationships.execute({ featureId: "export" }),
            flows: byName.get_user_flows.execute({ flowId: "flow-export" }),
            badFlowFilter: byName.get_user_flows.execute({ flowId: 42 }),
            unknownFlowFeature: byName.get_user_flows.execute({ featureId: "no-such-feature" }),
            decisions: byName.get_decisions.execute({ featureId: "export" }),
            evidence: byName.get_design_evidence.execute({ featureId: "export" }),
          };
        })()`),
      );
      assert.deepEqual(toolInspection.names, [
        "get_project_context",
        "get_feature",
        "search_features",
        "get_relationships",
        "get_user_flows",
        "get_decisions",
        "get_design_evidence",
      ]);
      assert.equal(toolInspection.allReadOnly, true);
      assert.equal(toolInspection.badFlowFilter.ok, false);
      assert.equal(toolInspection.unknownFlowFeature.found, false);
      assert.equal(toolInspection.featureBefore.found, true);
      assert.equal(toolInspection.featureBefore.feature.id, "export");
      assert.equal(toolInspection.bindingsUnmutated, true);
      assert.equal(toolInspection.blockersUnmutated, true);
      assert.equal(
        toolInspection.featureAfterLiveUpdate.feature.pmNote,
        "Live PM note",
      );
      assert.equal(toolInspection.excludedFeature.found, true);
      assert.equal(toolInspection.excludedFeature.feature.ready, false);
      assert.equal(toolInspection.excludedFeature.feature.excluded, true);
      assert.equal(toolInspection.suggestedSearch.total, 1);
      assert.equal(
        toolInspection.suggestedSearch.features[0].id,
        "sugg-export-add",
      );
      assert.equal(
        toolInspection.suggestedSearch.features[0].excluded,
        undefined,
      );
      assert.ok(toolInspection.search.total >= 1);
      assert.equal(toolInspection.relationships.found, true);
      assert.equal(toolInspection.flows.total, 1);
      assert.equal(toolInspection.flows.flows[0].persona, "PM");
      assert.equal(toolInspection.flows.flows[0].goal, "Download report");
      assert.equal(
        toolInspection.flows.flows[0].steps[0].does,
        "Opens export modal",
      );
      assert.equal(toolInspection.decisions.decisions.length, 1);
      assert.equal(
        toolInspection.decisions.decisions[0].decision,
        "CSV is default",
      );
      assert.equal(toolInspection.decisions.conflicts.length, 1);
      assert.equal(
        toolInspection.decisions.conflicts[0].decision,
        "PM kept toolbar button",
      );
      assert.equal(toolInspection.evidence.found, true);
      assert.ok(toolInspection.projectContext.totals.features >= 1);

      // Graceful fallback when host rejects options.tools with invalid_request.
      await page.eval(`(() => {
        window.__fallbackCalls = [];
        FeatureMapPanel.pm.sample = async (_messages, options) => {
          window.__fallbackCalls.push({ hasTools: Array.isArray(options?.tools) });
          if (options?.tools) {
            throw Object.assign(new Error("Unsupported tools"), { code: "invalid_request" });
          }
          return { text: "Answered without page tools." };
        };
        document.querySelector('[data-fkey="ws-ask"]').click();
      })()`);
      const fallbackResult = await until(() =>
        page.eval(`(() => {
          const answer = document.querySelector("#drawer .answer")?.textContent || "";
          return answer === "Answered without page tools."
            ? { answer, calls: window.__fallbackCalls }
            : null;
        })()`),
      );
      assert.deepEqual(fallbackResult.calls, [
        { hasTools: true },
        { hasTools: false },
      ]);

      // Fallback when createPanelQueryTools is unavailable on FeatureMapIslands.
      await page.eval(`(() => {
        window.__savedQueryTools = window.FeatureMapIslands.createPanelQueryTools;
        window.FeatureMapIslands = Object.assign({}, window.FeatureMapIslands, {
          createPanelQueryTools: undefined,
        });
        window.__noToolsCalls = [];
        FeatureMapPanel.pm.sample = async (_messages, options) => {
          window.__noToolsCalls.push({ hasTools: options?.tools !== undefined });
          return { text: "Answered without query tools export." };
        };
        document.querySelector('[data-fkey="ws-ask"]').click();
      })()`);
      const noToolsResult = await until(() =>
        page.eval(`(() => {
          const answer = document.querySelector("#drawer .answer")?.textContent || "";
          return answer === "Answered without query tools export."
            ? { answer, calls: window.__noToolsCalls }
            : null;
        })()`),
      );
      await page.eval(`(() => {
        window.FeatureMapIslands = Object.assign({}, window.FeatureMapIslands, {
          createPanelQueryTools: window.__savedQueryTools,
        });
      })()`);
      assert.deepEqual(noToolsResult.calls, [{ hasTools: false }]);
    } finally {
      if (queryServer) queryServer.close();
      fs.rmSync(outDir, { recursive: true, force: true });
      files.forEach((file, index) => {
        if (originals[index] === null) fs.rmSync(file, { force: true });
        else fs.writeFileSync(file, originals[index]);
      });
    }
  },
);

uiTest(
  "idea deletions roll back on failure and ignore delayed same-session snapshots",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        "Object.keys(FeatureMapPanel.pm.loaded).length === window.FMState.PM_COLLECTION_KINDS.length",
      ),
    );
    const note = {
      f: "export",
      kind: "idea",
      text: "Keep the export flow simple",
      by: "u1",
      at: new Date().toISOString(),
    };
    await page.eval(PUSH("pmIdeas", { note1: note }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.idea.note1.text"),
      note.text,
      "the note snapshot is loaded",
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await page.eval(
      `document.querySelector('.dr-tabs [data-fkey="dt:work"]').click()`,
    );
    assert.equal(
      await until(() =>
        page.eval(
          `document.querySelector('.dr-tabs [data-fkey="dt:work"]')?.getAttribute('aria-selected') === 'true'`,
        ),
      ),
      true,
      "the feature drawer switches to Workspace",
    );
    assert.equal(
      await until(() =>
        page.eval(`!!document.querySelector('.ideas .idea .linkbtn.danger')`),
      ),
      true,
      "the loaded idea exposes its delete control in Workspace",
    );
    await page.eval(
      "document.querySelector('.ideas .idea .iact .linkbtn:not(.danger)').click()",
    );
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.idea.note1.done === true",
        ),
      ),
      true,
      "an earlier local edit gives the delayed snapshot a same-session operation ID",
    );
    const earlierWrite = await page.eval(
      "window.__writes.find(entry => entry.name === 'pmIdeas' && entry.id === 'note1')",
    );
    assert.ok(earlierWrite);
    await page.eval("window.__failNextDeleteCode = 'quota_exceeded'");
    await page.eval(
      "document.querySelector('.ideas .idea .linkbtn.danger').click()",
    );
    await page.eval(
      "document.querySelector('.ideas .idea .linkbtn.danger').click()",
    );
    assert.equal(
      await until(() =>
        page.eval(`FeatureMapPanel.pm.pending === 0 &&
    /Storage is full/.test(document.getElementById("sync").textContent)`),
      ),
      true,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.idea.note1.text"),
      note.text,
      "a rejected delete restores the last server-confirmed note",
    );
    assert.equal(await page.eval("window.__deletes.length"), 1);
    assert.equal(
      await until(() =>
        page.eval(
          `document.querySelector('.ideas .idea .linkbtn.danger')?.textContent === "Delete"`,
        ),
      ),
      true,
      "the failed delete resets its confirmation control before retry",
    );

    await page.eval(
      "document.querySelector('.ideas .idea .linkbtn.danger').click()",
    );
    await page.eval(
      "document.querySelector('.ideas .idea .linkbtn.danger').click()",
    );
    assert.equal(
      await until(() =>
        page.eval(`FeatureMapPanel.pm.pending === 0 &&
    /Saved|Decisions saved/.test(document.getElementById("sync").textContent)`),
      ),
      true,
    );
    assert.equal(await page.eval("FeatureMapPanel.pm.idea.note1"), undefined);
    assert.equal(await page.eval("window.__deletes.length"), 2);
    const deletionLog = await until(() =>
      page.eval(`window.__writes.find(entry =>
    entry.name === "pmLog" && entry.v.id === "note1" && entry.v.patch.deleted)`),
    );
    assert.equal(deletionLog.v.prev.text, note.text);
    assert.equal(
      earlierWrite.v.operationId.split("-")[0],
      deletionLog.v.operationId.split("-")[0],
      "the delayed write and delete belong to the same writing session",
    );
    assert.ok(
      earlierWrite.v.operationId < deletionLog.v.operationId,
      "the delayed write precedes the delete within that session",
    );

    await page.eval(PUSH("pmIdeas", { note1: earlierWrite.v }));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.idea.note1"),
      undefined,
      "a delayed earlier operation from the same session cannot resurrect a deleted note",
    );
    await page.eval(
      PUSH("pmIdeas", {
        note1: Object.assign({}, note, {
          text: "Restored by a newer session",
          by: "u9",
          at: new Date(Date.now() - 60000).toISOString(),
          operationId: "newer-session-write",
        }),
      }),
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.idea.note1.text"),
      "Restored by a newer session",
      "a later committed remote snapshot supersedes the local deletion even when its client clock is behind",
    );
  },
);

uiTest(
  "concurrent editors reconcile the same document and keep unrelated collection changes",
  async () => {
    const secondPage = await launch(CHROME);
    try {
      await open();
      await secondPage.goto(`${srv.url}/index.html?multi=${++loads}#table`);
      await until(() =>
        secondPage.eval("!!document.getElementById('count').textContent"),
      );

      const initial = {
        priority: "could",
        by: "u0",
        at: "2026-12-06T10:00:00.000Z",
        operationId: "initial-export",
      };
      const initialSettings = {
        priority: "must",
        by: "u0",
        at: "2026-12-06T10:00:00.000Z",
        operationId: "initial-settings",
      };
      const seed = {
        pmFeatures: { export: initial, settings: initialSettings },
      };
      await page.eval(FAKE_DB("u1", true, "", seed));
      await secondPage.eval(FAKE_DB("u2", true, "", seed));
      await until(() =>
        page.eval(
          `!!document.querySelector('select[aria-label="Priority for Export"]')`,
        ),
      );
      await until(() =>
        secondPage.eval(
          `!!document.querySelector('select[aria-label="Priority for Export"]')`,
        ),
      );
      await page.eval("window.__holdWrites = true");
      await secondPage.eval("window.__holdWrites = true");

      const firstValue = await page.eval(`(() => {
      const select = document.querySelector('select[aria-label="Priority for Export"]');
      const value = [...select.options].map(option => option.value).find(value => value && value !== select.value);
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return value;
    })()`);
      const secondValue = await secondPage.eval(`(() => {
      const select = document.querySelector('select[aria-label="Priority for Export"]');
      const value = [...select.options].map(option => option.value).find(value => value && value !== select.value && value !== ${JSON.stringify(firstValue)});
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return value;
    })()`);
      assert.ok(
        firstValue && secondValue && firstValue !== secondValue,
        "both editors submit different values",
      );

      const localFirst = await until(() =>
        page.eval(
          "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
        ),
      );
      const localSecond = await until(() =>
        secondPage.eval(
          "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
        ),
      );
      const winner = localSecond.v;
      const remoteSettings = {
        priority: "should",
        by: "u3",
        at: "2026-12-06T10:00:01.000Z",
        operationId: "remote-settings",
      };

      for (const target of [page, secondPage]) {
        await target.eval(`(() => {
        window.__docs.pmFeatures.export = ${JSON.stringify(winner)};
        window.__docs.pmFeatures.settings = ${JSON.stringify(remoteSettings)};
      })()`);
        await target.eval(
          PUSH(
            "pmFeatures",
            { export: winner, settings: remoteSettings },
            false,
            true,
          ),
        );
      }
      assert.equal(
        await page.eval("FeatureMapPanel.pm.feat.export.priority"),
        localFirst.v.priority,
        "the first editor keeps its own optimistic value while the write is pending",
      );
      assert.equal(
        await secondPage.eval("FeatureMapPanel.pm.feat.export.priority"),
        localSecond.v.priority,
        "the second editor keeps its own optimistic value while the write is pending",
      );
      assert.equal(
        await page.eval("FeatureMapPanel.pm.feat.settings.priority"),
        "should",
        "a collection-level pending flag does not hide a different document's committed change",
      );
      assert.equal(
        await secondPage.eval("FeatureMapPanel.pm.feat.settings.priority"),
        "should",
      );

      for (const target of [page, secondPage]) {
        await target.eval(`(() => {
        window.__releaseWrites();
        window.__docs.pmFeatures.export = ${JSON.stringify(winner)};
      })()`);
      }
      const winnerOperation = JSON.stringify(winner.operationId);
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.operationId === ${winnerOperation}`,
        ),
      );
      await until(() =>
        secondPage.eval(
          `FeatureMapPanel.pm.pending === 0 && FeatureMapPanel.pm.feat.export.operationId === ${winnerOperation}`,
        ),
      );
      assert.equal(
        await page.eval("FeatureMapPanel.pm.feat.export.priority"),
        winner.priority,
      );
      assert.equal(
        await secondPage.eval("FeatureMapPanel.pm.feat.export.priority"),
        winner.priority,
      );
      assert.deepEqual(
        secondPage.errors,
        [],
        "the second editor has no browser errors",
      );
    } finally {
      await secondPage.close();
    }
  },
);

uiTest(
  "a remote snapshot received during a pending write does not report a conflict",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await page.eval("window.__holdWrites = true");
    await pickPriority("Export");
    const local = await until(() =>
      page.eval(
        "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
      ),
    );
    const remote = {
      priority: "could",
      by: "u9",
      at: new Date(Date.parse(local.v.at) + 1000).toISOString(),
      operationId: "remote-operation",
    };
    await page.eval(PUSH("pmFeatures", { export: remote }, false, true));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      local.v.priority,
      "the optimistic document remains visible while its write is pending",
    );
    assert.equal(
      await page.eval(
        "[...document.querySelectorAll('.toast')].some(node => /changed/.test(node.textContent))",
      ),
      false,
      "a remote snapshot cannot report an overwrite while the local write is still pending",
    );
    await page.eval(
      "(() => { window.__holdWrites = false; window.__releaseWrites(); })()",
    );
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.pm.pending === 0")),
      true,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      local.v.priority,
    );
  },
);

uiTest(
  "a remote change received during a failed write is reported after rollback",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true, "unavailable"));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const local = await until(() =>
      page.eval(
        "window.__writes.find(write => write.name === 'pmFeatures' && write.id === 'export')",
      ),
    );
    const remote = {
      priority: "could",
      by: "u9",
      at: new Date(Date.parse(local.v.at) + 60000).toISOString(),
      operationId: "remote-operation",
    };
    await page.eval(
      `window.__docs.pmFeatures = { export: ${JSON.stringify(remote)} }`,
    );
    await page.eval(PUSH("pmFeatures", { export: remote }, false, true));
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      local.v.priority,
    );
    assert.equal(
      await page.eval(
        "[...document.querySelectorAll('.toast')].some(node => /changed/.test(node.textContent))",
      ),
      false,
    );
    assert.equal(
      await until(
        () =>
          page.eval(
            `FeatureMapPanel.pm.pending === 0 && /Not saved/.test(document.getElementById("sync").textContent)`,
          ),
        7000,
      ),
      true,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.priority"),
      "could",
    );
    assert.match(
      await until(() =>
        page.eval(
          "[...document.querySelectorAll('.toast')].map(node => node.textContent).find(text => /changed/.test(text)) || ''",
        ),
      ),
      /changed/,
    );
  },
);

uiTest(
  "exhausted retries roll back the unsaved value and leave no misleading log entry",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true, "unavailable"));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const failed = await until(
      () =>
        page.eval(`FeatureMapPanel.pm.pending === 0 &&
    /Not saved/.test(document.getElementById("sync").textContent)`),
      7000,
    );
    assert.equal(failed, true);
    assert.equal(await page.eval("FeatureMapPanel.pm.feat.export"), undefined);
    assert.equal(
      await page.eval("window.__writes.filter(w => w.name === 'pmLog').length"),
      0,
    );
  },
);

uiTest(
  "repeated unavailability stops retrying and resolves pending state",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true, "unavailable"));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    const result = await until(
      () =>
        page.eval(`(() => {
    const writes = window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export");
    return writes.length === 4 && FeatureMapPanel.pm.pending === 0 &&
      /Not saved/.test(document.getElementById("sync").textContent) ? writes : null;
  })()`),
      7000,
    );
    assert.ok(result, "four unsuccessful attempts resolve to an error");
    assert.deepEqual(
      result.map((write) => write.v),
      Array(4).fill(result[0].v),
      "all retries use the exact same document",
    );
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal(
      await page.eval(
        `window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export").length`,
      ),
      4,
      "a failed operation must not retry forever",
    );
  },
);

uiTest("a revoked write immediately becomes read-only", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true, "revoked"));
  await page.eval(
    `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
  );
  await until(() => page.eval("!!document.getElementById('dr-phase')"));
  const initialPhase = await page.eval(
    "document.getElementById('dr-phase').value",
  );
  const nextPhase = await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    return [...select.options].find(option => option.value && option.value !== select.value).value;
  })()`);
  await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    select.value = ${JSON.stringify(nextPhase)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  assert.match(
    await until(() =>
      page.eval(
        "/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
      ),
    ),
    /View only/,
  );
  assert.equal(await page.eval("FeatureMapPanel.pm.canWrite"), false);
  assert.equal(
    await until(() =>
      page.eval("document.getElementById('dr-phase').disabled"),
    ),
    true,
  );
  assert.equal(
    await page.eval("document.getElementById('dr-phase').value"),
    initialPhase,
    "the rejected phase edit is rolled back in the open drawer",
  );
  assert.equal(await page.eval("FeatureMapPanel.pm.feat.export"), undefined);
  assert.equal(
    await page.eval(
      `window.__writes.filter(w => w.name === "pmFeatures" && w.id === "export").length`,
    ),
    1,
  );
});

uiTest(
  "a long name in the drawer wraps, so nothing is cut off at its edge",
  async () => {
    await open();
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!document.getElementById('drawer').hidden"));
    const size = await page.eval(`(() => {
      const drawer = document.getElementById("drawer");
      const row = document.createElement("p");
      row.className = "evrow";
      const link = document.createElement("a");
      link.className = "tag";
      link.textContent = "Check a recording bar by bar and save a passage of it for practice, ".repeat(3);
      row.append(link);
      drawer.append(row);
      drawer.querySelector(".dr-crumb").textContent = "Projects and export, ".repeat(6);
      const size = {
        shown: drawer.clientWidth,
        needed: drawer.scrollWidth,
        lines: link.getBoundingClientRect().height,
      };
      row.remove();
      return size;
    })()`);
    assert.ok(size.shown > 0);
    assert.ok(
      size.needed <= size.shown,
      `the drawer needs ${size.needed}px and shows ${size.shown}px`,
    );
    assert.ok(size.lines > 30, "the name takes more than one line");
  },
);

uiTest(
  "drawer priority controls use the feature command and preserve the selected value",
  async () => {
    await open();
    await page.eval(
      FAKE_DB("u1", true, "", {
        pmFeatures: { export: { priority: "could" } },
      }),
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() =>
      page.eval(
        "!!document.querySelector('#drawer [data-fkey^=\"dr-prio:\"]')",
      ),
    );
    const choice = await page.eval(`(() => {
      const button = [...document.querySelectorAll('#drawer [data-fkey^="dr-prio:"]')]
        .find(candidate => candidate.getAttribute('aria-pressed') !== 'true');
      return button ? { key: button.dataset.fkey, value: button.dataset.fkey.slice('dr-prio:'.length) } : null;
    })()`);
    assert.ok(choice, "the drawer exposes an unselected priority choice");
    await page.eval("window.__holdWrites = true");
    await page.eval(
      `document.querySelector('[data-fkey=${JSON.stringify(choice.key)}]').click()`,
    );
    const write = await until(() =>
      page.eval(
        `window.__writes.find(w => w.name === "pmFeatures" && w.id === "export")`,
      ),
    );
    assert.equal(write.method, "update");
    assert.equal(write.v.priority, choice.value);
    assert.equal(
      await until(() =>
        page.eval(
          `document.querySelector('[data-fkey=${JSON.stringify(choice.key)}]')?.getAttribute('aria-pressed') === 'true' ? 'true' : null`,
        ),
      ),
      "true",
    );
    await page.eval("window.__releaseNextWrite()");
    assert.ok(
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && window.__docs.pmFeatures.export.priority === ${JSON.stringify(choice.value)}`,
        ),
      ),
    );
  },
);

uiTest(
  "when someone else changes what you just changed, the page says so",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    await until(() =>
      page.eval("window.__writes.some(x => x.name === 'pmFeatures')"),
    );
    await page.eval(
      PUSH("pmFeatures", {
        export: {
          priority: "could",
          by: "u9",
          at: new Date(Date.now() - 60000).toISOString(),
          operationId: "remote-session-1",
        },
      }),
    );
    assert.match(
      await until(() =>
        page.eval(
          "[...document.querySelectorAll('.toast, [role=status]')].map(e => e.textContent).find(t => /while your edit was recent/.test(t)) || ''",
        ),
      ),
      /“Export” while your edit was recent/,
    );
  },
);

uiTest(
  "a feature reads as Claude's draft until someone confirms it",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await page.eval("FeatureMapPanel.state && 0");
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    assert.match(
      await until(() =>
        page.eval("(document.querySelector('.prov') || {}).textContent || ''"),
      ),
      /Drafted by Claude from B1/,
    );
    await page.eval(
      `document.querySelector('[data-fkey="confirm:export"]').click()`,
    );
    const w = await until(() =>
      page.eval(
        "window.__writes.find(x => x.name === 'pmFeatures' && x.v.confirmed)",
      ),
    );
    assert.equal(w.v.confirmedBy, "u1");
    assert.match(
      await until(() =>
        page.eval(
          "(t => /Confirmed/.test(t) && t)((document.querySelector('.prov') || {}).textContent || '')",
        ),
      ),
      /Confirmed/,
    );
  },
);

uiTest(
  "without edit access nothing can be changed; a refused save turns the page view-only",
  async () => {
    await open();
    await page.eval(FAKE_DB("u2", false));
    assert.match(
      await until(() =>
        page.eval(
          "/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
        ),
      ),
      /View only/,
    );
    assert.equal(
      await page.eval(
        `!!document.querySelector('select[aria-label^="Priority for"]')`,
      ),
      false,
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!!document.getElementById('dr-phase')"));
    assert.equal(
      await page.eval("document.getElementById('dr-phase').disabled"),
      true,
    );
    await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    select.value = [...select.options].find(option => option.value && option.value !== select.value).value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
    assert.equal(
      await page.eval(
        "window.__writes.filter(write => write.name === 'pmFeatures').length",
      ),
      0,
      "a disabled phase control cannot enqueue a write",
    );
    await open();
    await page.eval(FAKE_DB("u3", true, "invalid_argument"));
    await until(() =>
      page.eval(
        `!!document.querySelector('select[aria-label="Priority for Export"]')`,
      ),
    );
    await pickPriority("Export");
    assert.match(
      await until(() =>
        page.eval(
          "/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
        ),
      ),
      /View only/,
    );
  },
);

uiTest(
  "only owners and editors get write controls before their first edit",
  async () => {
    for (const [role, grant] of [
      ["owner", true],
      ["editor", true],
      ["editor", null],
    ]) {
      await open();
      await page.eval(FAKE_DB("u-" + role, grant, "", {}, false, role));
      assert.equal(
        await page.eval("FeatureMapPanel.pm.canWrite"),
        true,
        `${role} can write`,
      );
      await until(() =>
        page.eval(
          `!!document.querySelector('select[aria-label="Priority for Export"]')`,
        ),
      );
      await page.eval(
        `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
      );
      await until(() => page.eval("!!document.getElementById('dr-phase')"));
      assert.equal(
        await page.eval("document.getElementById('dr-phase').disabled"),
        false,
        `${role} receives an enabled phase control`,
      );
    }

    for (const [role, grant] of [
      ["commenter", true],
      ["viewer", true],
      ["commenter", null],
      ["viewer", null],
      ["editor", false],
    ]) {
      await open();
      await page.eval(FAKE_DB("u-" + role, grant, "", {}, false, role));
      assert.match(
        await until(() =>
          page.eval(
            "/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
          ),
        ),
        /View only/,
      );
      assert.equal(
        await page.eval("FeatureMapPanel.pm.canWrite"),
        false,
        `${role} stays read-only`,
      );
      await page.eval(
        `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
      );
      await until(() => page.eval("!!document.getElementById('dr-phase')"));
      assert.equal(
        await page.eval("document.getElementById('dr-phase').disabled"),
        true,
        `${role} never sees an enabled phase control`,
      );
      assert.equal(
        await page.eval(
          "window.__writes.filter(write => write.name === 'pmFeatures').length",
        ),
        0,
      );
    }

    await open();
    await page.eval(FAKE_DB("u-no-role", true, "", {}, false, "editor", false));
    assert.match(
      await until(() =>
        page.eval(
          "/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
        ),
      ),
      /View only/,
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.canWrite"),
      false,
      "missing role methods fail closed even when the generic write capability is true",
    );
  },
);

uiTest(
  "an invited editor sees remote changes without a subscription event",
  async () => {
    await open();
    await page.eval(FAKE_DB("u-guest-editor", null));
    assert.equal(await until(syncText), "Decisions saved");
    await page.eval(
      `window.__docs.pmFeatures = { export: { priority: "must", by: "u-owner", at: "2026-12-06T10:00:00Z" } }`,
    );
    assert.equal(
      await until(() =>
        page.eval("FeatureMapPanel.pm.feat.export?.priority === 'must'"),
      ),
      true,
    );
    assert.equal(
      await page.eval(
        "window.__writes.filter(write => write.name === 'pmFeatures').length",
      ),
      0,
    );
  },
);

uiTest("a failed permission lookup keeps the panel read-only", async () => {
  await open();
  await page.eval(FAKE_DB("u4", true, "", {}, true));
  assert.match(
    await until(() =>
      page.eval(
        "/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent",
      ),
    ),
    /View only/,
  );
  assert.equal(
    await page.eval("FeatureMapPanel.pm.canWrite"),
    false,
    "an unavailable permission result must not grant write access",
  );
  await page.eval(
    `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
  );
  await until(() => page.eval("!!document.getElementById('dr-phase')"));
  assert.equal(
    await page.eval("document.getElementById('dr-phase').disabled"),
    true,
  );
  await page.eval(`(() => {
    const select = document.getElementById('dr-phase');
    select.value = [...select.options].find(option => option.value && option.value !== select.value).value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  assert.equal(
    await page.eval(
      "window.__writes.filter(write => write.name === 'pmFeatures').length",
    ),
    0,
  );
});

uiTest(
  "a superseded host cannot replace the active database or optional capabilities",
  async () => {
    await open();
    await page.eval(CONNECTION_DB_SETUP);
    await page.eval(`(() => {
      const deferred = () => {
        let resolve;
        let requested = false;
        let settled = false;
        const pending = new Promise(done => { resolve = done; });
        return {
          value: {
            then(onFulfilled, onRejected) {
              requested = true;
              return pending.then(value => {
                settled = true;
                return onFulfilled(value);
              }, onRejected);
            },
          },
          resolve,
          get requested() { return requested; },
          get settled() { return settled; },
        };
      };
      const oldDb = deferred();
      const oldSample = deferred();
      const oldAgentTasks = deferred();
      const oldUser = {
        id: async () => { window.__oldIdentityWasRead = true; return "old-user"; },
        can: async () => true,
        isOwner: async () => true,
        canEdit: async () => true,
        profiles: async () => ({}),
      };
      window.__connectionRace = { oldDb, oldSample, oldAgentTasks };
      window.__connectionRace.connection = FeatureMapPanel.connectWith(
        oldDb.value,
        oldUser,
        { sample: oldSample.value, agentTasks: oldAgentTasks.value },
      );
    })()`);
    assert.equal(
      await until(() =>
        page.eval(`window.__connectionRace.oldDb.requested &&
          window.__connectionRace.oldSample.requested &&
          window.__connectionRace.oldAgentTasks.requested`),
      ),
      true,
      "the first host has entered all asynchronous service lookups",
    );

    await page.eval(`(() => {
      const db = window.__makeConnectionDb({
        pmFeatures: { current: { name: "Current host record" } },
      });
      const sample = async () => ({ text: "current inference" });
      const agentTasks = {
        label: "Current task host",
        description: "Current task host description",
        availability: async () => null,
        submit: async () => ({}),
      };
      const user = {
        id: async () => "current-user",
        can: async () => true,
        isOwner: async () => true,
        canEdit: async () => true,
        profiles: async () => ({}),
      };
      window.__currentHost = { db, sample, agentTasks };
      window.__currentConnection = FeatureMapPanel.connectWith(db, user, {
        sample,
        agentTasks,
      });
    })()`);
    assert.equal(
      await until(() =>
        page.eval(`FeatureMapPanel.pm.uid === "current-user" &&
          FeatureMapPanel.pm.canWrite &&
          Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length &&
          FeatureMapPanel.pm.feat.current?.name === "Current host record" &&
          FeatureMapPanel.pm.sample === window.__currentHost.sample &&
          FeatureMapPanel.pm.agentTasks === window.__currentHost.agentTasks`),
      ),
      true,
      "the newer host has fully connected",
    );

    await page.eval(`(() => {
      const staleDb = window.__makeConnectionDb({
        pmFeatures: { stale: { name: "Stale host record" } },
      });
      window.__connectionRace.staleDb = staleDb;
      window.__connectionRace.oldDb.resolve(staleDb);
      window.__connectionRace.oldSample.resolve(async () => ({ text: "stale" }));
      window.__connectionRace.oldAgentTasks.resolve({
        label: "Stale task host",
        description: "Stale task host description",
        availability: async () => null,
        submit: async () => ({}),
      });
    })()`);
    await page.eval("window.__connectionRace.connection.then(() => true)");
    assert.equal(
      await until(() =>
        page.eval(`window.__connectionRace.oldDb.settled &&
          window.__connectionRace.oldSample.settled &&
          window.__connectionRace.oldAgentTasks.settled`),
      ),
      true,
      "all delayed results from the superseded host have settled",
    );

    assert.deepEqual(
      await page.eval(`({
        uid: FeatureMapPanel.pm.uid,
        canWrite: FeatureMapPanel.pm.canWrite,
        currentRecord: FeatureMapPanel.pm.feat.current?.name,
        staleRecord: !!FeatureMapPanel.pm.feat.stale,
        currentInference: FeatureMapPanel.pm.sample === window.__currentHost.sample,
        currentTasks: FeatureMapPanel.pm.agentTasks === window.__currentHost.agentTasks,
        staleSubscriptions: Object.keys(window.__connectionRace.staleDb.callbacks).length,
        oldIdentityWasRead: !!window.__oldIdentityWasRead,
      })`),
      {
        uid: "current-user",
        canWrite: true,
        currentRecord: "Current host record",
        staleRecord: false,
        currentInference: true,
        currentTasks: true,
        staleSubscriptions: 0,
        oldIdentityWasRead: false,
      },
    );
  },
);

uiTest("a superseded permission check cannot grant write access", async () => {
  await open();
  await page.eval(CONNECTION_DB_SETUP);
  await page.eval(`(() => {
    let resolvePermission;
    const permission = new Promise(resolve => { resolvePermission = resolve; });
    const user = {
      id: async () => "old-user",
      can: () => {
        window.__oldPermissionStarted = true;
        return permission;
      },
      isOwner: async () => {
        window.__oldRoleCheckStarted = true;
        return true;
      },
      canEdit: async () => true,
      profiles: async () => ({}),
    };
    window.__permissionRace = {
      resolvePermission,
      connection: FeatureMapPanel.connectWith(window.__makeConnectionDb(), user),
    };
  })()`);
  assert.equal(
    await until(() => page.eval("!!window.__oldPermissionStarted")),
    true,
    "the old connection is waiting on its permission check",
  );

  await page.eval(`(() => {
    const db = window.__makeConnectionDb({
      pmFeatures: { current: { name: "Current read-only record" } },
    });
    const user = {
      id: async () => "current-user",
      can: async () => false,
      isOwner: async () => false,
      canEdit: async () => false,
      profiles: async () => ({}),
    };
    window.__currentConnection = FeatureMapPanel.connectWith(db, user);
  })()`);
  assert.equal(
    await until(() =>
      page.eval(`FeatureMapPanel.pm.uid === "current-user" &&
        !FeatureMapPanel.pm.canWrite &&
        Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length &&
        FeatureMapPanel.pm.feat.current?.name === "Current read-only record"`),
    ),
    true,
    "the newer read-only host has connected",
  );

  await page.eval("window.__permissionRace.resolvePermission(true)");
  await page.eval("window.__permissionRace.connection.then(() => true)");
  assert.deepEqual(
    await page.eval(`({
      uid: FeatureMapPanel.pm.uid,
      canWrite: FeatureMapPanel.pm.canWrite,
      record: FeatureMapPanel.pm.feat.current?.name,
      oldRoleCheckStarted: !!window.__oldRoleCheckStarted,
    })`),
    {
      uid: "current-user",
      canWrite: false,
      record: "Current read-only record",
      oldRoleCheckStarted: false,
    },
  );
});

uiTest(
  "a superseded connection ignores late snapshots, profile names and seen reads",
  async () => {
    await open();
    const oldSeen = {
      base: "stale-connection-base",
      entryBase: "stale-connection-entry",
      shown: "",
      active: Date.now() + 24 * 60 * 60 * 1000,
    };
    await page.eval(
      FAKE_DB(
        "old-user",
        true,
        "",
        { "data/users/old-user": { seen: oldSeen } },
        false,
        "owner",
        true,
        true,
      ),
    );
    assert.equal(
      await until(() =>
        page.eval(`FeatureMapPanel.pm.uid === "old-user" &&
          Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length &&
          window.__heldGets.length === 1`),
      ),
      true,
      "the old connection has loaded and its cross-device seen read is pending",
    );

    await page.eval(`(() => {
      window.__oldCallbacks = window.__cbs;
      window.__oldSeenRead = window.__heldGets[0];
      window.__oldSubscriptionStops = window.__subscriptionStops;
      FeatureMapPanel.pm.user.profiles = () => new Promise(resolve => {
        window.__resolveOldProfiles = resolve;
      });
      window.__oldCallbacks.pmFeatures[0]({
        docs: [{
          id: "old-feature",
          exists: true,
          data: () => ({ name: "Old feature", by: "stale-author" }),
        }],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      window.__seenKey = Object.keys(localStorage).find(key => key.endsWith("-seen"));
      window.__seenBefore = localStorage.getItem(window.__seenKey);
    })()`);
    assert.equal(
      await until(() =>
        page.eval("typeof window.__resolveOldProfiles === 'function'"),
      ),
      true,
      "the old connection has a pending profile-name lookup",
    );
    const seenBefore = await page.eval("window.__seenBefore");
    assert.ok(seenBefore, "the page has a persisted seen state");

    await page.eval(
      FAKE_DB("current-user", true, "", {
        pmFeatures: { current: { name: "Current feature" } },
      }),
    );
    assert.equal(
      await until(() =>
        page.eval(`FeatureMapPanel.pm.uid === "current-user" &&
          Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length &&
          FeatureMapPanel.pm.feat.current?.name === "Current feature"`),
      ),
      true,
      "the newer connection has replaced the old state",
    );

    await page.eval(`(() => {
      window.__resolveOldProfiles({ "stale-author": { name: "Stale Author" } });
      window.__oldSeenRead(null);
      window.__oldCallbacks.pmFeatures[0]({
        docs: [{
          id: "late-old-feature",
          exists: true,
          data: () => ({ name: "Late old feature" }),
        }],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
    })()`);

    assert.deepEqual(
      await page.eval(`({
        uid: FeatureMapPanel.pm.uid,
        featureIds: Object.keys(FeatureMapPanel.pm.feat).sort(),
        staleName: FeatureMapPanel.pm.names["stale-author"] || null,
        seenBefore: window.__seenBefore,
        seenAfter: localStorage.getItem(window.__seenKey),
        stoppedSubscriptions: window.__oldSubscriptionStops.slice().sort(),
      })`),
      {
        uid: "current-user",
        featureIds: ["current"],
        staleName: null,
        seenBefore,
        seenAfter: seenBefore,
        stoppedSubscriptions: [
          "pmDecisions",
          "pmFeatures",
          "pmFlows",
          "pmHeal",
          "pmIdeas",
          "pmLists",
          "pmSuggestions",
          "pmTasks",
          "pmVariants",
        ],
      },
    );
  },
);

uiTest(
  "what changed since the last visit shows until marked as seen; a reload in the same half hour keeps it",
  async () => {
    await open();
    const key = await page.eval(
      "Object.keys(localStorage).find(k => k.endsWith('-seen'))",
    );
    assert.ok(key, "the visit is remembered");
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      true,
      "a first visit has nothing new",
    );
    await page.eval(
      `localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({ base: '2000-01-01T00:00:00.000Z', entryBase: '', shown: '', active: Date.now() - 3600e3 }))`,
    );
    await open();
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      false,
    );
    assert.match(
      await page.eval("document.getElementById('news').innerText"),
      /1 feature changed/,
    );
    assert.match(
      await page.eval(
        `document.querySelector('tr.fr[data-id="export"]').innerText`,
      ),
      /New/,
    );
    await page.clockOffset(10 * 60000); // ten minutes later: the same visit
    await open();
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      false,
      "still new within the half hour",
    );
    await page.eval(
      `document.querySelector('[data-fkey="news-seen"]').click()`,
    );
    assert.equal(
      await until(() => page.eval("document.getElementById('news').hidden")),
      true,
    );
    await page.clockOffset(60 * 60000); // an hour later: a new visit, nothing new since
    await open();
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      true,
      "still seen after a new visit",
    );
  },
);

uiTest(
  "another device's last visit counts: the person's own record in the map's database",
  async () => {
    await open();
    await page.eval("localStorage.clear()");
    await open(); // a first visit in this browser: nothing new on its own
    await page.eval(
      FAKE_DB("u1", true, "", {
        "data/users/u1": {
          seen: {
            base: "2000-01-01T00:00:00.000Z",
            entryBase: "",
            shown: "",
            active: Date.now() - 3600e3,
          },
        },
      }),
    );
    assert.equal(
      await until(() => page.eval("!document.getElementById('news').hidden")),
      true,
      "the visit elsewhere an hour ago is the baseline",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "window.__writes.some(x => x.name === 'data/users/u1' && x.id === 'seen')",
        ),
      ),
      "the record is kept up to date",
    );
  },
);

uiTest(
  "marking news as seen while the remote visit is loading keeps the newer local baseline",
  async () => {
    await open();
    const key = await page.eval(
      "Object.keys(localStorage).find(k => k.endsWith('-seen'))",
    );
    assert.ok(key, "the visit is remembered locally");
    await page.eval(
      `localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({ base: '2000-01-01T00:00:00.000Z', entryBase: '', shown: '', active: Date.now() - 3600e3 }))`,
    );
    await open();
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      false,
    );

    await page.eval(
      FAKE_DB(
        "u1",
        true,
        "",
        {
          "data/users/u1": {
            seen: {
              base: "2000-01-01T00:00:00.000Z",
              entryBase: "",
              shown: "",
              active: Date.now() - 40 * 60000,
            },
          },
        },
        false,
        "editor",
        true,
        true,
      ),
    );
    assert.equal(
      await until(() => page.eval("window.__heldGets.length === 1")),
      true,
      "the remote last-visit read should remain pending",
    );

    await page.eval(
      `document.querySelector('[data-fkey="news-seen"]').click()`,
    );
    assert.equal(
      await until(() => page.eval("document.getElementById('news').hidden")),
      true,
      "marking the current changes as seen should hide the news",
    );
    const marked = await page.eval(
      `JSON.parse(localStorage.getItem(${JSON.stringify(key)}))`,
    );

    await page.eval("window.__releaseNextGet()");
    assert.equal(
      await until(() =>
        page.eval(
          "window.__writes.filter(x => x.name === 'data/users/u1' && x.id === 'seen').length >= 2",
        ),
      ),
      true,
      "the resolved remote read should persist the merged local state",
    );
    assert.equal(
      await until(() => page.eval("document.getElementById('news').hidden")),
      true,
      "a late remote response must not restore changes the viewer has marked as seen",
    );
    const final = await page.eval(`({
    seen: JSON.parse(localStorage.getItem(${JSON.stringify(key)})),
    remote: window.__docs['data/users/u1'].seen
  })`);
    assert.equal(final.seen.base, marked.base);
    assert.equal(final.seen.entryBase, marked.entryBase);
    assert.equal(final.seen.shown, marked.shown);
    assert.equal(final.remote.base, marked.base);
    assert.equal(final.remote.entryBase, marked.entryBase);
    assert.equal(final.remote.shown, marked.shown);
  },
);

uiTest(
  "marking news as seen before remote history loads keeps the newer local baseline",
  async () => {
    await open();
    const key = await page.eval(
      "Object.keys(localStorage).find(k => k.endsWith('-seen'))",
    );
    assert.ok(key, "the visit is remembered locally");
    await page.eval(
      `localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({ base: '2000-01-01T00:00:00.000Z', entryBase: '', shown: '', active: Date.now() - 3600e3 }))`,
    );
    await open();
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      false,
    );

    await page.eval(
      `document.querySelector('[data-fkey="news-seen"]').click()`,
    );
    assert.equal(
      await until(() => page.eval("document.getElementById('news').hidden")),
      true,
      "marking the current changes as seen should hide the news",
    );
    const marked = await page.eval(
      `JSON.parse(localStorage.getItem(${JSON.stringify(key)}))`,
    );

    await page.eval(
      FAKE_DB("u1", true, "", {
        "data/users/u1": {
          seen: {
            base: "2000-01-01T00:00:00.000Z",
            entryBase: "",
            shown: "",
            active: Date.now() - 40 * 60000,
          },
        },
      }),
    );
    assert.equal(
      await until(() =>
        page.eval(
          "window.__writes.some(x => x.name === 'data/users/u1' && x.id === 'seen')",
        ),
      ),
      true,
      "the connected page should persist the local seen baseline",
    );
    const final = await page.eval(`({
    seen: JSON.parse(localStorage.getItem(${JSON.stringify(key)})),
    remote: window.__docs['data/users/u1'].seen
  })`);
    assert.equal(final.seen.base, marked.base);
    assert.equal(final.seen.entryBase, marked.entryBase);
    assert.equal(final.seen.shown, marked.shown);
    assert.equal(final.seen.active, marked.active);
    assert.equal(final.remote.base, marked.base);
    assert.equal(final.remote.entryBase, marked.entryBase);
    assert.equal(final.remote.shown, marked.shown);
    assert.equal(final.remote.active, marked.active);
    assert.equal(
      await page.eval("document.getElementById('news').hidden"),
      true,
    );
  },
);

uiTest(
  "at phone width the page never scrolls sideways, as a table or as the overview",
  async () => {
    await page.viewport(400, 820);
    try {
      for (const hash of ["table", "overview", "graph"]) {
        await open("", hash);
        // The overview's matrix scrolls inside its own box; nothing else may reach past the screen.
        const wide = await page.eval(
          "[document.documentElement.scrollWidth, [...document.querySelectorAll('body *')].filter(e => !e.closest('.ov-scroll, .g-scroll') && e.getBoundingClientRect().right > 401 && getComputedStyle(e).position !== 'fixed').slice(0, 4).map(e => e.tagName + '.' + e.className)]",
        );
        assert.ok(
          wide[0] <= 400,
          hash + ": no horizontal scroll at 400px: " + JSON.stringify(wide),
        );
      }
    } finally {
      await page.viewport(1440, 900);
    }
  },
);

// ---------- the overview ----------
const tiles = (sel = ".ot") =>
  page.eval(
    `[...document.querySelectorAll(${JSON.stringify(sel)})].map(t => t.dataset.id)`,
  );
const keys = () =>
  page.eval(
    "[...document.querySelectorAll('.ov-key[data-fkey]')].map(k => ({ k: k.dataset.fkey.slice(4), n: +k.querySelector('b').textContent, on: k.getAttribute('aria-pressed') === 'true' }))",
  );

uiTest(
  "the overview: one square per feature, in its area's row and its phase's column",
  async () => {
    await open("", "overview");
    assert.equal(
      await page.eval("document.getElementById('ovView').hidden"),
      false,
    );
    assert.equal(
      await page.eval("document.getElementById('workGrid').hidden"),
      true,
      "the table waits behind its switch",
    );
    assert.equal(
      await page.eval(
        "document.querySelector('#fhead [data-mode=map]').getAttribute('aria-pressed')",
      ),
      "true",
    );
    assert.equal((await tiles()).length, 7);
    assert.match(await text(".ov-sub"), /7 features/);
    assert.match(
      await text(".ov-title"),
      /^7 features in 3 areas, across 2 phases$/,
    );
    // Export sits in the Share row, under MVP.
    const where = await page.eval(
      `(() => { const t = document.querySelector('.ot[data-id="export"]'); return [t.closest('.ov-row').getAttribute('aria-label'), t.closest('.ov-cell').getAttribute('aria-label')]; })()`,
    );
    assert.equal(where[0], "Share");
    assert.match(where[1], /^Share · MVP: 2 features$/);
    // The legend is the totals: its counts add up to every feature, and the quality is its own answer.
    const k = await keys();
    assert.equal(
      k.reduce((a, x) => a + x.n, 0),
      7,
    );
    assert.equal(k.find((x) => x.k === "quality").n, 1);
    assert.equal(
      await page.eval(
        `document.querySelector('.ot[data-id="fast-with-long-sessions"]').classList.contains('sw-quality')`,
      ),
      true,
    );
  },
);

uiTest(
  "on the overview a key lights up its features, and Show them in the table lists exactly those",
  async () => {
    await open("", "overview");
    const k = (await keys()).find((x) => x.n > 0 && x.n < 7);
    await page.eval(
      `document.querySelector('[data-fkey="ovk:${k.k}"]').click()`,
    );
    assert.equal((await tiles(".ot:not(.dim)")).length, k.n);
    assert.match(await text(".ov-note"), new RegExp(`^${k.n} of 7 match`));
    const lit = (await tiles(".ot:not(.dim)")).sort();
    await page.eval(
      `document.querySelector('[data-fkey="ov-totable"]').click()`,
    );
    assert.equal(
      await until(() =>
        page.eval(
          "location.hash === '#table' && !document.getElementById('workGrid').hidden",
        ),
      ),
      true,
    );
    assert.equal(await text("#count"), `${k.n} of 7 features`);
    assert.deepEqual(
      (
        await page.eval(
          "[...document.querySelectorAll('tr.fr')].map(t => t.dataset.id)",
        )
      ).sort(),
      lit,
    );
    assert.match(await text("#active"), /Picked on the overview/);
    const onlyIds = await page.eval(`(() => {
      const store = FeatureMapPanel.stores.find(candidate => {
        const state = candidate.getState?.();
        return state && Object.hasOwn(state, "f") && Object.hasOwn(state, "only");
      });
      return store?.getState().only?.ids ?? null;
    })()`);
    assert.deepEqual(onlyIds.sort(), lit);
  },
);

uiTest(
  "on the overview a search or a filter lights up what matches instead of hiding the rest",
  async () => {
    await open("", "overview");
    await page.eval(
      `(q => { q.value = 'export'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
    );
    assert.deepEqual(
      await until(() =>
        tiles(".ot:not(.dim)").then((x) => x.length === 1 && x),
      ),
      ["export"],
    );
    assert.equal((await tiles()).length, 7, "nothing is hidden");
    assert.equal(
      await page.eval("location.hash"),
      "#overview",
      "a search on the overview stays on it",
    );
  },
);

uiTest(
  "a square opens its feature; closing goes back to the overview, and the table returns to the table",
  async () => {
    await open("", "overview");
    await page.eval(`document.querySelector('.ot[data-id="export"]').click()`);
    assert.equal(
      await until(() =>
        page.eval("!document.getElementById('drawer').hidden && location.hash"),
      ),
      "#f-export",
    );
    await page.eval(
      `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
    );
    assert.equal(
      await until(() =>
        page.eval("document.getElementById('drawer').hidden && location.hash"),
      ),
      "#overview",
    );
    assert.equal(
      await page.eval(
        "document.activeElement && document.activeElement.dataset.id",
      ),
      "export",
      "focus returns to the square",
    );
    await page.eval(
      `document.querySelector('#fhead [data-mode=table]').click()`,
    );
    assert.equal(
      await until(() =>
        page.eval(
          "location.hash === '#table' && !!document.querySelector('tr.fr')",
        ),
      ),
      true,
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    await until(() => page.eval("!document.getElementById('drawer').hidden"));
    await page.eval(
      `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
    );
    assert.equal(
      await until(() =>
        page.eval("document.getElementById('drawer').hidden && location.hash"),
      ),
      "#table",
    );
  },
);

uiTest(
  "on the overview the arrows move between squares, with one stop in the tab order",
  async () => {
    await open("", "overview");
    assert.equal(
      await page.eval(
        "document.querySelectorAll('.ot[tabindex=\"0\"]').length",
      ),
      1,
    );
    const ids = await tiles();
    await page.eval("document.querySelector('.ot[tabindex=\"0\"]').focus()");
    const first = await page.eval("document.activeElement.dataset.id");
    await page.eval(
      "document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))",
    );
    assert.equal(
      await page.eval("document.activeElement.dataset.id"),
      ids[ids.indexOf(first) + 1],
    );
    await page.eval(
      "document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))",
    );
    assert.notEqual(
      await page.eval(
        "document.activeElement.closest('.ov-row').getAttribute('aria-label')",
      ),
      await page.eval(
        `document.querySelector('.ot[data-id="${ids[ids.indexOf(first) + 1]}"]').closest('.ov-row').getAttribute('aria-label')`,
      ),
      "down goes to the next row",
    );
    // A headless page without window focus gets no focus events, so the card is checked through the pointer.
    const name = await page.eval(
      "(t => { t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); t.dispatchEvent(new MouseEvent('mouseenter')); return document.querySelector(`.ot[data-id='${t.dataset.id}']`).getAttribute('aria-label').split(' · ')[0]; })(document.activeElement)",
    );
    assert.equal(
      await until(() =>
        page.eval(
          "(t => t && !t.hidden && t.querySelector('b').textContent)(document.querySelector('.ov-tip'))",
        ),
      ),
      name,
      "the square under the pointer says what it is",
    );
  },
);

uiTest("with platforms, the overview colors by test runs too", async () => {
  await open("", "overview");
  await page.eval(`document.querySelector('[data-fkey="ovc:checks"]').click()`);
  assert.equal(
    await page.eval(
      `document.querySelector('.ot[data-id="breadcrumbs"]').classList.contains('sw-bad')`,
    ),
    true,
    "fails on iOS",
  );
  assert.equal(
    await page.eval(
      `document.querySelector('.ot[data-id="export"]').classList.contains('sw-gray')`,
    ),
    true,
    "works on iOS, not checked on Android",
  );
  await open("", "overview");
  assert.equal(
    await page.eval(
      `document.querySelector('[data-fkey="ovc:checks"]').getAttribute('aria-pressed')`,
    ),
    "true",
    "the choice is remembered",
  );
  await page.eval(`document.querySelector('[data-fkey="ovc:design"]').click()`);
});

uiTest(
  "each feature shows what the test runs found on each platform, and readiness needs every platform",
  async () => {
    await open();
    const exp = await page.eval(
      `[...document.querySelectorAll('tr.fr[data-id="export"] .plat')].map(e => e.textContent + "|" + e.title)`,
    );
    assert.deepEqual(
      exp.map((x) => x.split("|")[0]),
      ["iOS ✓", "Android —"],
    );
    assert.match(exp[0], /iOS: works · build 142 · 2026-12-03/);
    const bc = await page.eval(
      `document.querySelector('tr.fr[data-id="breadcrumbs"] .plat').title`,
    );
    assert.match(bc, /iOS: does not work · build 142 · Back goes to Library/);
    assert.match(
      await page.eval("document.getElementById('kpis').innerText"),
      /verified everywhere/,
    );
    assert.match(
      await page.eval("document.getElementById('kpis').innerText"),
      /not working everywhere yet/,
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="breadcrumbs"] .fname').click()`,
    );
    assert.match(
      await until(() =>
        page.eval(
          "(document.querySelector('.plat-list') || {}).innerText || ''",
        ),
      ),
      /does not work · build 142/,
    );
  },
);

uiTest(
  "phase readiness counts eligible features and refreshes after a priority change",
  async () => {
    const config = LOAD();
    const featuresPath = path.join(
      path.dirname(config.__file),
      config.features.file,
    );
    const checksPath = path.join(
      path.dirname(config.__file),
      "log",
      "checks.json",
    );
    const originalFeatures = fs.readFileSync(featuresPath);
    const originalProject = fs.readFileSync(PROJ);
    const originalChecks = fs.readFileSync(checksPath);

    try {
      const rows = JSON.parse(originalFeatures);
      const fastFeature = rows.find(
        (row) => row.name === "Fast with long sessions",
      );
      const retiredFeature = rows.find(
        (row) => row.name === "Save on the phone",
      );
      assert.ok(fastFeature && retiredFeature);
      fastFeature.phase = "later";
      fastFeature.quality = false;
      fastFeature.status = "none";
      retiredFeature.retired = "Retired";

      const project = JSON.parse(originalProject);
      project.phases.push({
        k: "empty",
        t: "Empty",
        s: "No eligible features",
      });

      const checks = JSON.parse(originalChecks);
      checks.status.export.android = {
        v: "works",
        build: "142",
        date: "2026-12-03",
      };

      fs.writeFileSync(featuresPath, JSON.stringify(rows, null, 1));
      fs.writeFileSync(PROJ, JSON.stringify(project, null, 1));
      fs.writeFileSync(checksPath, JSON.stringify(checks, null, 1));
      B.build(LOAD());

      await open();
      await page.eval("localStorage.clear()");
      await open();
      assert.match(await text("#kpis"), /0 of 5 verified everywhere/);
      assert.equal(await text('[data-fkey="rc:noprio"] b'), "5");
      assert.equal(await text('[data-fkey="rc:unverified"] b'), "4");
      assert.equal(await text('[data-fkey="rc:variant"] b'), "1");

      await page.eval(
        `document.querySelector('[data-fkey="rp:later"]').click()`,
      );
      assert.match(await text("#kpis"), /0 of 1 verified everywhere/);
      assert.equal(await text('[data-fkey="rc:undesigned"] b'), "1");
      assert.equal(await text('[data-fkey="rc:unverified"] b'), "1");

      await page.eval(
        `document.querySelector('[data-fkey="rp:empty"]').click()`,
      );
      assert.match(await text("#kpis"), /0 of 0 verified everywhere/);
      assert.equal(
        await page.eval("document.querySelector('.rd-bar i').style.width"),
        "0%",
      );

      await page.eval(`document.querySelector('[data-fkey="rp:mvp"]').click()`);
      await page.eval(FAKE_DB("u1", true));
      await until(() =>
        page.eval(
          `!!document.querySelector('select[aria-label="Priority for Export"]')`,
        ),
      );
      await pickPriority("Export");
      assert.equal(
        await until(() =>
          page.eval(
            "document.querySelector('.rd-num').textContent.includes('1 of 5')",
          ),
        ),
        true,
        "the phase summary updates when a feature becomes ready",
      );
      await page.eval(
        `document.querySelector('[data-fkey="rd-main"]').click()`,
      );
      assert.equal(
        await page.eval(
          `document.querySelector('[data-fkey="rd-main"]').getAttribute('aria-pressed')`,
        ),
        "true",
        "the ready summary remains an interactive filter",
      );
      await page.eval(
        `document.querySelector('[data-fkey="rd-main"]').click()`,
      );
      assert.equal(
        await page.eval(
          `document.querySelector('[data-fkey="rd-main"]').getAttribute('aria-pressed')`,
        ),
        "false",
        "the test leaves the readiness filter cleared for the next page load",
      );
    } finally {
      fs.writeFileSync(featuresPath, originalFeatures);
      fs.writeFileSync(PROJ, originalProject);
      fs.writeFileSync(checksPath, originalChecks);
      B.build(LOAD());
      try {
        await page.eval("localStorage.clear()");
      } catch {
        // A failed page navigation must not hide the test failure.
      }
    }
  },
);

uiTest(
  "feature issue flags and row badges delegate issue counts to core",
  async () => {
    await open();
    await page.eval(`(() => {
      const original = window.FMCore;
      window.FMCore = Object.assign({}, original, {
        countOpenFeatureIssues: () => 0,
      });
    })()`);
    await page.eval(
      `document.getElementById('q').dispatchEvent(new Event('input', { bubbles: true }))`,
    );

    const state = await page.eval(`(() => ({
      facetCount: document.querySelector('[data-fkey="f:flags:issues"]')?.parentElement?.querySelector('.n')?.textContent,
      issueBadge: !!document.querySelector('tr.fr[data-id="export"] .flags [aria-label="1 open issue"]'),
    }))()`);
    assert.equal(
      state.facetCount,
      "0",
      "the flags facet uses the core issue count",
    );
    assert.equal(
      state.issueBadge,
      false,
      "the feature row uses the core issue count",
    );
  },
);

uiTest(
  "application presence and removal assessment delegate state rules to core",
  async () => {
    await open();
    await page.eval(`(() => {
      const original = window.FMCore;
      window.__appAssessmentFacts = [];
      window.__appPresenceStates = [];
      window.__assessmentExclusionInputs = [];
      window.FMCore = Object.assign({}, original, {
        resolveAppFeatureState: () => "removed",
        isAppFeaturePresent: (state) => {
          window.__appPresenceStates.push(state);
          return true;
        },
        isAssessmentExcluded: (alreadyExcluded, state) => {
          window.__assessmentExclusionInputs.push({ alreadyExcluded, state });
          return original.isAssessmentExcluded(alreadyExcluded, state);
        },
        blockersOf: (row, facts) => {
          window.__appAssessmentFacts.push({ id: row.id, excluded: facts.excluded, inApp: facts.inApp });
          return original.blockersOf(row, facts);
        },
      });
    })()`);
    await page.eval(
      `document.getElementById('q').dispatchEvent(new Event('input', { bubbles: true }))`,
    );

    const state = await page.eval(`(() => ({
      facts: window.__appAssessmentFacts.filter((item) => item.id === "export"),
      presenceStates: window.__appPresenceStates,
      assessmentExclusionInputs: window.__assessmentExclusionInputs,
    }))()`);
    assert.ok(
      state.presenceStates.includes("removed"),
      "the panel delegates app-presence classification to core",
    );
    assert.ok(
      state.assessmentExclusionInputs.some(
        (input) => input.state === "removed",
      ),
      "the panel delegates app-removal exclusion to core",
    );
    assert.ok(
      state.facts.some((facts) => facts.excluded && facts.inApp),
      "the resolved app state and presence result reach assessment facts",
    );
  },
);

uiTest(
  "open issues and parity with the original show on the feature",
  async () => {
    await open();
    assert.match(
      await page.eval(
        `document.querySelector('tr.fr[data-id="export"] .flags').innerText`,
      ),
      /1/,
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    assert.equal(
      await until(() =>
        page.eval(
          `(a => a && a.href)(document.querySelector('.plat-list a[href^="https://github.com"]'))`,
        ),
      ),
      "https://github.com/o/r/issues/12",
    );
    await page.eval(
      `document.querySelector('tr.fr[data-id="breadcrumbs"] .fname').click()`,
    );
    assert.match(
      await until(() =>
        page.eval(
          "[...document.querySelectorAll('.note-box')].map(n => n.innerText).find(t => /original/.test(t)) || ''",
        ),
      ),
      /Intentionally different from the original\. PR-24: crumbs become tabs The original: Library \/ Session crumbs/,
    );
  },
);

uiTest(
  "an element on a hidden tab: the board's view is opened before it is shown",
  async () => {
    await open();
    await page.eval("FeatureBind.open('deep-setting')");
    const shown = await until(async () => {
      const displays = await evalChildFrames(
        "(() => { const el = document.getElementById('second'); return el ? window.getComputedStyle(el).display : ''; })()",
      );
      return displays.includes("block");
    });
    assert.equal(shown, true, "the second tab was pressed inside the board");
  },
);

uiTest(
  "a screenshot is a board: its region is outlined over the image",
  async () => {
    await open();
    await page.eval("FeatureBind.open('save-on-the-phone')");
    const r = await until(async () => {
      const frames = await evalChildFrames(`(() => {
        if (!document.querySelector('[data-region="save"]')) return null;
        const img = document.querySelector('img');
        return img && img.complete && img.naturalWidth > 0 ? { keyed: !!document.querySelector('[data-region="save"][data-fb-key]') } : null;
      })()`);
      return frames.find(Boolean) || null;
    });
    assert.deepEqual(r, { keyed: true });
  },
);

// ---------- the graph ----------
const PD = (sel, o = {}) =>
  `(() => { const n = document.querySelector(${JSON.stringify(sel)}); const r = n.getBoundingClientRect(); const e = Object.assign({ bubbles: true, button: 0, pointerId: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, ${JSON.stringify(o)}); n.dispatchEvent(new PointerEvent('pointerdown', e)); n.dispatchEvent(new PointerEvent('pointerup', e)); })()`;
const KEY = (key, o = {}) =>
  `document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: ${JSON.stringify(key)}, bubbles: true, cancelable: true }, ${JSON.stringify(o)})))`;
const gsel = () => page.eval("FeatureMapPanel.state.gsel.slice().sort()");

uiTest(
  "the graph: a bubble per area, a dot per feature, each condition counted",
  async () => {
    await open("", "graph");
    assert.equal(
      await page.eval("document.getElementById('gView').hidden"),
      false,
    );
    assert.equal(
      await page.eval(
        "document.querySelector('#fhead [data-mode=graph]').getAttribute('aria-pressed')",
      ),
      "true",
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.g-n').length"),
      7,
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.g-area').length"),
      3,
      "Share, Nav and Core",
    );
    const keys = await page.eval(
      "[...document.querySelectorAll('.g-legend .ov-key')].map(k => [k.dataset.fkey.slice(3), +k.querySelector('b').textContent])",
    );
    assert.equal(
      keys.reduce((a, k) => a + k[1], 0),
      7,
    );
    assert.deepEqual(
      keys.find((k) => k[0] === "decision"),
      ["decision", 1],
      "Share link waits for a way to be chosen",
    );
    assert.equal(
      await page.eval(
        `document.querySelector('.g-n[data-id="share-link"]').classList.contains('c-decision')`,
      ),
      true,
    );
    // The ring of an area fills with the share designed and decided.
    assert.match(
      await page.eval(
        `document.querySelector('.g-alab[data-area="Share"]').getAttribute('aria-label')`,
      ),
      /^Share: 1 of 2 designed and decided/,
    );
  },
);

uiTest(
  "a click opens a card beside the feature; Enter opens the drawer, which shows how it looks",
  async () => {
    await open("", "graph");
    await page.eval(PD('.g-n[data-id="export"]'));
    assert.equal(
      await until(() =>
        page.eval(
          "(c => c && c.querySelector('.g-pk-t').textContent)(document.querySelector('.g-peek'))",
        ),
      ),
      "Export",
    );
    assert.equal(
      await page.eval("document.getElementById('drawer').hidden"),
      true,
      "the graph stays in view",
    );
    await page.eval(KEY("Enter"));
    assert.equal(
      await until(() =>
        page.eval("!document.getElementById('drawer').hidden && location.hash"),
      ),
      "#f-export",
    );
    // The preview loads the board, zooms to the feature and outlines its elements.
    assert.ok(
      await until(
        () =>
          page.eval(
            "(p => p && p.querySelector('.fb-prev.is-ready') && p.querySelectorAll('.fb-prev-box').length)(document.querySelector('.dr-prev'))",
          ),
        12000,
      ),
      "the preview outlines the feature",
    );
    assert.deepEqual(
      await page.eval(
        "[...document.querySelectorAll('.dr-prev iframe')].map(f => ({ sandbox: f.getAttribute('sandbox'), doc: f.contentDocument }))",
      ),
      [{ sandbox: "allow-scripts", doc: null }],
      "the drawer still preview runs in an opaque-origin sandbox",
    );
    await page.eval(KEY("Escape"));
    assert.equal(
      await until(() =>
        page.eval("document.getElementById('drawer').hidden && location.hash"),
      ),
      "#graph",
    );
  },
);

uiTest(
  "variant decisions outside Workspace do not enter its undo history",
  async () => {
    await open("", "graph");
    await connectDb();
    const historyBefore = await seedWorkspaceHistory();
    await page.eval(PD('.g-n[data-id="share-link"]'));
    assert.equal(
      await until(() =>
        page.eval(
          "(card => card && card.querySelector('.g-pk-t').textContent)(document.querySelector('.g-peek'))",
        ),
      ),
      "Share link",
    );
    await page.eval(KEY("Enter"));
    assert.equal(
      await until(() =>
        page.eval("!document.getElementById('drawer').hidden && location.hash"),
      ),
      "#f-share-link",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"drvc:share-link:copy\"]').click()",
    );
    assert.ok(
      await until(() =>
        page.eval("FeatureMapPanel.pm.vari['share-link']?.chosen === 'copy'"),
      ),
    );
    await until(() =>
      page.eval(
        'FeatureMapPanel.pm.pending === 0 && window.__docs.pmVariants?.["share-link"]?.chosen === "copy"',
      ),
    );
    assert.deepEqual(
      await readWorkspaceHistory(),
      historyBefore,
      "variant decisions outside Workspace preserve both history stacks",
    );
  },
);

uiTest(
  "connections are layers: each key switches one; a feature's own lines show when it is in focus",
  async () => {
    await open("", "graph");
    await page.eval(`(() => {
      const store = FeatureMapPanel.stores.find(candidate => {
        const state = candidate.getState?.();
        return state && Object.hasOwn(state, "layers") && Object.hasOwn(state, "ovColor");
      });
      if (!store) throw new Error("panel view state store is unavailable");
      store.setLayerEnabled("screens", false);
    })()`);
    await page.eval(KEY("w"));
    assert.equal(
      await page.eval(
        "document.querySelector('[data-fkey=\"gl:screens\"]').getAttribute('aria-pressed')",
      ),
      "true",
    );
    // Export, Breadcrumbs and Share link are on one board: two lines join them, and Share and Nav get one bundle.
    assert.equal(
      await page.eval("document.querySelectorAll('.g-e.l-screens').length"),
      2,
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.g-b.l-screens').length"),
      1,
    );
    await page.eval(PD('.g-n[data-id="breadcrumbs"]'));
    assert.ok(
      await until(() =>
        page.eval("document.querySelectorAll('.g-e.l-screens.on').length >= 1"),
      ),
      "the open feature's own lines are lit",
    );
    await page.eval(KEY("Escape"));
    await page.eval(KEY("w"));
    assert.equal(
      await page.eval("document.querySelectorAll('.g-e.l-screens').length"),
      0,
    );
  },
);

uiTest(
  "graph decision groups preserve question, conflict and suggestion review states",
  async () => {
    const planDir = path.resolve(LOAD().__dir, LOAD().plan);
    const drafts = {
      "decisions.json": [
        {
          id: "question",
          question: "Which format?",
          features: ["export", "breadcrumbs"],
        },
      ],
      "conflicts.json": [
        {
          id: "conflict",
          title: "Button variants",
          features: ["export", "share-link"],
        },
      ],
      "suggestions.json": [
        {
          id: "suggestion",
          kind: "improve",
          title: "Add an export shortcut",
          features: ["export", "breadcrumbs", "share-link"],
        },
      ],
    };
    const files = Object.keys(drafts).map((name) => path.join(planDir, name));
    const originals = files.map((file) =>
      fs.existsSync(file) ? fs.readFileSync(file) : null,
    );
    const outDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-decision-groups-"),
    );
    let draftServer;

    try {
      Object.entries(drafts).forEach(([name, value]) =>
        fs.writeFileSync(path.join(planDir, name), JSON.stringify(value)),
      );
      B.build(LOAD(), { out: outDir, dry: true });
      draftServer = await serve(outDir);
      await page.goto(`${draftServer.url}/index.html?l=${++loads}#graph`);
      await until(() =>
        page.eval("!!document.getElementById('count').textContent"),
      );
      await page.eval(FAKE_DB("u1", true));
      await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
      const initialBadge = await until(() =>
        page.eval(`(() => {
          const count = Number(document.getElementById('nb-decisions').textContent);
          return count >= 3 ? count : null;
        })()`),
      );
      await page.eval(PD('.g-n[data-id="export"]'));

      const initial = await until(() =>
        page.eval(`(() => {
          const value = document.querySelector('.g-peek .g-conn')?.textContent || '';
          return ['Open question', 'Conflict between boards', 'Suggestion to triage'].every(
            label => value.includes(label),
          ) ? value : '';
        })()`),
      );
      assert.match(initial, /Open question/);
      assert.match(initial, /Conflict between boards/);
      assert.match(initial, /Suggestion to triage/);

      await page.eval(
        PUSH("pmDecisions", {
          question: { status: "decided" },
          conflict: { status: "resolved" },
        }),
      );
      await page.eval(
        PUSH("pmSuggestions", { suggestion: { status: "accepted" } }),
      );
      const updated = await until(() =>
        page.eval(`(() => {
          const value = document.querySelector('.g-peek .g-conn')?.textContent || '';
          return ['Decided question', 'Resolved conflict', 'Suggestion · accepted'].every(
            label => value.includes(label),
          ) ? value : '';
        })()`),
      );
      assert.match(updated, /Decided question/);
      assert.match(updated, /Resolved conflict/);
      assert.match(updated, /Suggestion · accepted/);

      const updatedBadge = await until(() =>
        page.eval(`(() => {
          const count = Number(document.getElementById('nb-decisions').textContent || 0);
          return count <= ${initialBadge - 3} ? count : null;
        })()`),
      );
      assert.equal(initialBadge - updatedBadge, 3);

      await page.eval("location.hash = 'decisions'");
      const cardStates = await until(() =>
        page.eval(`(() => {
          const question = document.querySelector('#d-question .sts')?.textContent?.trim();
          const conflict = document.querySelector('#d-conflict .sts')?.textContent?.trim();
          return question === 'Decided' && conflict === 'Resolved'
            ? { question, conflict }
            : null;
        })()`),
      );
      assert.deepEqual(cardStates, {
        question: "Decided",
        conflict: "Resolved",
      });
    } finally {
      draftServer?.close();
      files.forEach((file, index) =>
        originals[index] === null
          ? fs.rmSync(file, { force: true })
          : fs.writeFileSync(file, originals[index]),
      );
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  },
);

uiTest(
  "several selected: to the top of the queue, approved, a priority and a new list, all saved",
  async () => {
    await open("", "graph");
    await page.eval(FAKE_DB("u1", true));
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    await page.eval(PD('.g-n[data-id="export"]', { shiftKey: true }));
    await page.eval(PD('.g-n[data-id="breadcrumbs"]', { shiftKey: true }));
    assert.deepEqual(await gsel(), ["breadcrumbs", "export"]);
    assert.match(await text(".g-bar"), /2 selected/);
    await page.eval(KEY("t"));
    const ranks = await until(() =>
      page.eval(
        "(w => w.length === 2 && w)(window.__writes.filter(x => x.name === 'pmFeatures' && typeof x.v.rank === 'number'))",
      ),
    );
    assert.ok(ranks, "both got a rank");
    assert.deepEqual(
      await until(() =>
        page.eval(
          "(l => l.length === 2 && l)([...document.querySelectorAll('.g-q li')].map(li => li.dataset.id))",
        ),
      ),
      ["export", "breadcrumbs"],
      "in the graph's order",
    );
    await page.eval(KEY("a"));
    assert.ok(
      await until(() =>
        page.eval(
          "window.__writes.filter(x => x.name === 'pmFeatures' && x.v.cond === 'approved').length === 2",
        ),
      ),
    );
    assert.equal(
      await until(() =>
        page.eval(
          `document.querySelector('.g-n[data-id="export"]').classList.contains('c-approved')`,
        ),
      ),
      true,
    );
    await page.eval(KEY("!", { code: "Digit1", shiftKey: true }));
    assert.ok(
      await until(() =>
        page.eval(
          "window.__writes.filter(x => x.name === 'pmFeatures' && x.v.priority === 'must').length === 2",
        ),
      ),
    );
    await page.eval(KEY("n"));
    await until(() =>
      page.eval("!!document.querySelector('[data-fkey=\"gl-new\"]')"),
    );
    await page.eval(
      `(i => { i.value = 'Ship first'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })(document.querySelector('[data-fkey="gl-new"]'))`,
    );
    const list = await until(() =>
      page.eval("window.__writes.find(x => x.name === 'pmLists')"),
    );
    assert.equal(list.v.title, "Ship first");
    assert.deepEqual(list.v.ids.slice().sort(), ["breadcrumbs", "export"]);
    // The list is offered back: picking it selects its features.
    await page.eval(KEY("Escape"));
    await page.eval(KEY("l"));
    await until(() =>
      page.eval(`!!document.querySelector('[data-fkey="gl:${list.id}"]')`),
    );
    await page.eval(
      `document.querySelector('[data-fkey="gl:${list.id}"]').click()`,
    );
    assert.deepEqual(
      await until(() => gsel().then((x) => x.length === 2 && x)),
      ["breadcrumbs", "export"],
    );
  },
);

uiTest(
  "the queue is an exact order: Alt and the arrows move one feature, and a click on the queue opens it",
  async () => {
    await open("", "graph");
    await page.eval(FAKE_DB("u1", true));
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    for (const id of ["export", "breadcrumbs", "settings"])
      await page.eval(PD(`.g-n[data-id="${id}"]`, { shiftKey: true }));
    await page.eval(KEY("t"));
    await page.eval(KEY("Escape"));
    const order = () =>
      page.eval(
        "[...document.querySelectorAll('.g-q li')].map(li => li.dataset.id)",
      );
    assert.deepEqual(
      await until(() => order().then((x) => x.length === 3 && x)),
      ["export", "breadcrumbs", "settings"],
    );
    await page.eval(PD('.g-n[data-id="settings"]'));
    await page.eval(KEY("ArrowUp", { altKey: true }));
    assert.deepEqual(
      await until(() => order().then((x) => x[1] === "settings" && x)),
      ["export", "settings", "breadcrumbs"],
    );
    await page.eval(
      `document.querySelector('[data-fkey="q:breadcrumbs"]').click()`,
    );
    assert.equal(
      await until(() =>
        page.eval(
          "(c => c && c.dataset.id)(document.querySelector('.g-peek'))",
        ),
      ),
      "breadcrumbs",
    );
    assert.match(await text(".g-peek"), /#3 in your queue/);
  },
);

uiTest(
  "a drag over the graph selects what it covers; a link between two features is drawn on its layer",
  async () => {
    await open("", "graph");
    await page.eval(FAKE_DB("u1", true));
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    await page.eval(`(() => { const s = document.querySelector('.g-svg'), r = s.getBoundingClientRect(), o = (x, y) => ({ bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y });
    s.dispatchEvent(new PointerEvent('pointerdown', o(r.left + 2, r.top + 2))); s.dispatchEvent(new PointerEvent('pointermove', o(r.right - 2, r.bottom - 2))); s.dispatchEvent(new PointerEvent('pointerup', o(r.right - 2, r.bottom - 2))); })()`);
    assert.equal(
      (await until(() => gsel().then((x) => x.length === 7 && x))).length,
      7,
    );
    await page.eval(KEY("Escape"));
    await page.eval(PD('.g-n[data-id="settings"]', { shiftKey: true }));
    await page.eval(PD('.g-n[data-id="deep-setting"]', { shiftKey: true }));
    await page.eval(KEY("c"));
    await until(() => page.eval("!!document.querySelector('.g-menu button')"));
    await page.eval("document.querySelector('.g-menu button').click()");
    const w = await until(() =>
      page.eval(
        "window.__writes.find(x => x.name === 'pmFeatures' && x.v.links)",
      ),
    );
    assert.deepEqual(w.v.links, [{ to: "deep-setting", kind: "needs" }]);
    assert.equal(
      await until(() =>
        page.eval("document.querySelectorAll('.g-e.l-links').length"),
      ),
      1,
    );
  },
);

uiTest(
  "on the graph, filters and search dim what does not match, and the filters wait behind their button",
  async () => {
    await open("", "graph");
    assert.equal(
      await page.eval("!!document.querySelector('.g-pop')"),
      false,
      "closed at first",
    );
    await page.eval(
      `(q => { q.value = 'export'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
    );
    assert.equal(
      await until(() =>
        page.eval("document.querySelectorAll('.g-n:not(.dim)').length"),
      ),
      1,
    );
    assert.equal(await page.eval("location.hash"), "#graph");
    await page.eval(
      `(q => { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
    );
    await page.eval(KEY("."));
    assert.equal(
      await until(() =>
        page.eval("!!document.querySelector('.g-pop [data-fkey^=\"f:\"]')"),
      ),
      true,
    );
  },
);

uiTest("regular graph arrow navigation delegates to shared core", async () => {
  await open("", "graph");
  const scenario = await until(() =>
    page.eval(`(() => {
        const nodes = [...document.querySelectorAll(".g-n")].map(node => {
          const matrix = node.transform.baseVal.consolidate().matrix;
          return { id: node.dataset.id, x: matrix.e, y: matrix.f };
        });
        for (const current of nodes) {
          const expected = window.FMCore.findDirectionalTarget(
            current,
            nodes,
            "ArrowRight",
          );
          if (expected) return { current: current.id, expected };
        }
        return null;
      })()`),
  );
  assert.ok(scenario, "the fixture has a feature with a right-hand neighbor");

  await page.eval(`(() => {
      const original = window.FMCore;
      window.__directionalTargetCalls = 0;
      window.FMCore = Object.assign({}, original, {
        findDirectionalTarget(current, candidates, direction) {
          window.__directionalTargetCalls++;
          return original.findDirectionalTarget(current, candidates, direction);
        },
      });
    })()`);
  await page.eval(`(() => {
      [...document.querySelectorAll(".g-n")]
        .find(node => node.dataset.id === ${JSON.stringify(scenario.current)})
        .focus();
    })()`);
  await page.key("ArrowRight");

  assert.equal(
    await until(() =>
      page.eval(
        `document.activeElement.dataset.id === ${JSON.stringify(scenario.expected)}`,
      ),
    ),
    true,
    "the focused feature follows the shared directional target",
  );
  assert.equal(await page.eval("window.__directionalTargetCalls"), 1);
});

// ---------- the workspace (G6) ----------
const wsTest = (name, body) =>
  test(name, { skip, timeout: 60000 }, async (t) => {
    if (!G6_OK) {
      t.skip("no copy of G6 5.1.1 (offline on the first run)");
      return;
    }
    page.errors.length = 0;
    try {
      await body();
      assert.deepEqual(
        page.errors.filter((e) => !/ResizeObserver/.test(e)),
        [],
        "no errors in the page",
      );
    } catch (e) {
      try {
        await page.screenshot(
          path.join(
            here,
            ".artifacts",
            name.replace(/[^a-z0-9]+/gi, "-").slice(0, 80) + ".png",
          ),
        );
      } catch {
        /* best effort */
      }
      throw e;
    }
  });
const settled = () =>
  until(
    () => page.eval("(w => w.drawn && !w.busy)(FeatureMapPanel.ws)"),
    15000,
  );
async function wsOpen(hash = "workspace", fresh = false) {
  if (fresh) {
    await open("?g6=local&l=" + ++loads, "table");
    await page.eval("localStorage.clear()");
  }
  await open("?g6=local&l=" + ++loads, hash);
  const graphReady = await settled();
  if (!graphReady) {
    console.log(
      "workspace init diagnostics",
      JSON.stringify(
        await page.eval(`(() => ({
          lib: FeatureMapPanel.ws.lib,
          graph: !!FeatureMapPanel.wsGraph(),
          busy: FeatureMapPanel.ws.busy,
          level: FeatureMapPanel.ws.level,
          g6: !!window.G6,
          g6Graph: !!window.G6?.Graph,
          scripts: [...document.scripts].map(s => ({ src: s.src, integrity: s.integrity })),
          resources: performance.getEntriesByType('resource').filter(r => /g6|min\.js/.test(r.name)).map(r => ({ name: r.name, duration: r.duration, size: r.transferSize, state: r.responseStatus })),
          stateText: document.getElementById('wsState')?.textContent,
        }))()`),
        null,
        2,
      ),
      "page errors",
      JSON.stringify(page.errors, null, 2),
    );
  }
  assert.ok(graphReady, "the graph is drawn");
}
async function wsOpenWithSystemTheme() {
  // The builder pins generated pages to dark. Remove that override before the Workspace graph is created.
  await open("?g6=local&l=" + ++loads, "table");
  await page.eval("localStorage.clear()");
  await page.eval("document.documentElement.removeAttribute('data-theme')");
  await page.eval("location.hash = '#workspace'");
  assert.ok(await settled(), "the graph is drawn");
  assert.equal(
    await page.eval("document.documentElement.hasAttribute('data-theme')"),
    false,
    "system theme is not overridden by the published-page default",
  );
}
const nodes = () =>
  page.eval("FeatureMapPanel.wsGraph().getNodes().map(n => n.id).sort()");
const at = (gid) =>
  page.eval(
    `(() => { const g = FeatureMapPanel.wsGraph(); const c = g.canvasToClient(g.getElementPosition(${JSON.stringify(gid)})); return [c[0], c[1]]; })()`,
  );
const wsState = (k) =>
  page.eval(`JSON.parse(JSON.stringify(FeatureMapPanel.ws.${k}))`);
// Brings the feature to the middle first, as a person scrolls to what they click (panels such as the key overlay the edges).
async function clickNode(gid, mods = []) {
  await page.eval(
    `FeatureMapPanel.wsGraph().focusElement(${JSON.stringify(gid)}, { animate: false })`,
  );
  const p = await at(gid);
  await page.click(p[0], p[1], mods);
  await until(() => page.eval("!FeatureMapPanel.ws.busy"));
}
const press = async (key, o) => {
  await page.key(key, o);
  await until(() => page.eval("!FeatureMapPanel.ws.busy"));
};

const zoomOut = async () => {
  await page.eval("FeatureMapPanel.wsGraph().zoomTo(0.35, { animate: false })");
  await until(() => page.eval("FeatureMapPanel.ws.level === 'macro'"));
  await until(() => page.eval("!FeatureMapPanel.ws.busy"));
};
const vis = (gid) =>
  page.eval(
    `FeatureMapPanel.wsGraph().getElementVisibility(${JSON.stringify(gid)})`,
  );
const states = (gid) =>
  page.eval(
    `FeatureMapPanel.wsGraph().getElementStates(${JSON.stringify(gid)})`,
  );
const connectDb = async () => {
  await page.eval(FAKE_DB("u1", true));
  await until(() =>
    page.eval(
      "FeatureMapPanel.pm.canWrite && Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length",
    ),
  );
};
const seedWorkspaceHistory = async () =>
  page.eval(`(() => {
    const step = (label, from, to) => ({
      label,
      rec: [{
        kind: "feat", id: "history-sentinel",
        before: { priority: from }, after: { priority: to },
        beforeExists: true, afterExists: true,
      }],
    });
    const history = {
      undo: [step("Earlier workspace change", 0, 1)],
      redo: [step("Undone workspace change", 1, 2)],
    };
    FeatureMapPanel.workspaceHistory.getState().replaceHistory(history);
    return history;
  })()`);
const readWorkspaceHistory = () =>
  page.eval(`(() => {
    const { undo, redo } = FeatureMapPanel.workspaceHistory.getState();
    return { undo, redo };
  })()`);

wsTest(
  "Features opens on the workspace; zoomed out it shows areas, a click on an area flies in to its features",
  async () => {
    await wsOpen("features", true);
    assert.equal(
      await page.eval(
        "document.querySelector('#fhead [data-mode=ws]').getAttribute('aria-pressed')",
      ),
      "true",
    );
    await zoomOut();
    assert.equal(await vis("a:Share"), "visible", "the area's glyph shows");
    assert.equal(
      await vis("f:export"),
      "hidden",
      "features wait until zoomed in",
    );
    assert.equal(
      await page.eval(
        "document.querySelectorAll('#wsTerr > .ws-territory').length",
      ),
      0,
      "area backgrounds are hidden in the overview",
    );
    const mix = await page.eval(
      "FeatureMapPanel.wsGraph().getNode('a:Share').data.mix",
    );
    assert.equal(
      Object.values(mix).reduce((x, y) => x + y, 0),
      2,
      "Share holds Export and Share link",
    );
    assert.deepEqual(
      await page.eval(
        "[...document.querySelectorAll('.ws-area-mix[data-area=Share] .ws-feature-mark')].map(n => n.classList[1]).sort()",
      ),
      ["k-dec", "k-ok"],
      "the overview shows one status mark per feature",
    );
    const dot = await page.eval(
      "(r => [r.x + r.width / 2, r.y + r.height / 2])(document.querySelector('.ws-feature-mark[data-feature-id=export]').getBoundingClientRect())",
    );
    await page.mouse("move", dot[0], dot[1]);
    assert.equal(
      await until(() =>
        page.eval(
          "document.querySelector('.ov-tip:not([hidden]) b')?.textContent",
        ),
      ),
      "Export",
      "overview dot identifies its feature",
    );
    await page.click(dot[0], dot[1]);
    assert.equal(
      await until(() => text(".ws-peek .g-pk-t")),
      "Export",
      "overview dot opens the feature card",
    );
    assert.equal(
      await wsState("level"),
      "macro",
      "inspecting a dot keeps the overview scale",
    );
    await press("Escape");
    const [progress, circumference] = await page.eval(
      "document.querySelector('.ws-area-mix[data-area=Share] .k-arc').getAttribute('stroke-dasharray').split(' ').map(Number)",
    );
    assert.equal(
      progress / circumference,
      0.5,
      "one of the two features is ready",
    );
    // A click anywhere on the territory is a click on the area.
    const box = await page.eval(
      "(b => { const g = FeatureMapPanel.wsGraph(); const c = g.canvasToClient([b.x1 + 14, b.y2 - 14]); return [c[0], c[1]]; })(FeatureMapPanel.ws.boxes.find(b => b.a === 'Share'))",
    );
    await page.click(box[0], box[1]);
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureMapPanel.ws.level === 'micro' && FeatureMapPanel.ws.level",
        ),
      ),
      "micro",
    );
    assert.equal(
      await until(() => vis("f:export").then((v) => v === "visible" && v)),
      "visible",
    );
    assert.equal(
      await vis("a:Share"),
      "hidden",
      "zoomed in, the area is the background",
    );
    assert.equal(
      await page.eval("document.querySelectorAll('.ws-area-mix').length"),
      0,
      "overview marks give way to feature nodes",
    );
    assert.ok(
      await page.eval(
        "document.querySelector('#wsTerr > path.ws-territory')?.getAttribute('d').includes(' C ')",
      ),
      "area backgrounds use curved contours around feature nodes",
    );
    const core = await page.eval(
      "FeatureMapPanel.ws.boxes.find(b => b.a === 'Core').features.map(f => FeatureMapPanel.ws.pos[f.id])",
    );
    assert.equal(core.length, 4);
    assert.equal(
      new Set(core.map(([, y]) => y)).size,
      4,
      "the four-feature ring avoids grid rows",
    );
    assert.ok(
      core[0].every(
        (v, axis) =>
          Math.abs(v + core[2][axis] - core[1][axis] - core[3][axis]) < 1,
      ),
      "opposite pairs share a center",
    );
    const label = await page.eval(
      "(g => { const s = g.inspect.getElementStyle('f:export'); return [s.labelWordWrap, s.labelMaxWidth, s.labelMaxLines]; })(FeatureMapPanel.wsGraph())",
    );
    assert.deepEqual(
      label,
      [true, 84, 3],
      "feature labels use a narrow, three-line wrap",
    );
    await page.eval(
      "FeatureMapPanel.wsGraph().zoomTo(0.70, { animate: false })",
    );
    assert.ok(
      await until(() => wsState("level").then((level) => level === "macro")),
      "70% stays on the Areas scale",
    );
    await page.eval(
      "FeatureMapPanel.wsGraph().zoomTo(0.76, { animate: false })",
    );
    assert.ok(
      await until(() => wsState("level").then((level) => level === "micro")),
      "76% switches to Features",
    );
  },
);

wsTest(
  "workspace arrow navigation selects the nearest node in the requested direction",
  async () => {
    await wsOpen("workspace", true);
    await page.eval(
      "FeatureMapPanel.wsGraph().zoomTo(0.9, { animate: false })",
    );
    assert.ok(
      await until(() => page.eval("FeatureMapPanel.ws.level === 'micro'")),
      "the workspace is showing feature nodes",
    );
    await settled();

    const scenario = await page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      const positions = graph.getNodes()
        .map(node => node.id)
        .filter(id => id.startsWith('f:'))
        .map(id => {
          const [x, y] = graph.getElementPosition(id);
          return { id, x, y };
        });
      for (const current of positions) {
        const expected = window.FMCore.findWorkspaceDirectionalTarget(
          current,
          positions,
          'ArrowRight',
        );
        if (expected) return { current: current.id, expected };
      }
      return null;
    })()`);
    assert.ok(scenario, "the fixture has a feature with a right-hand neighbor");

    await clickNode(scenario.current);
    await press("ArrowRight");
    assert.equal(
      await wsState("focus"),
      scenario.expected.slice(2),
      "the panel moves focus to the core-selected feature",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.state.sel"),
      scenario.expected.slice(2),
      "the selected feature follows keyboard focus",
    );
  },
);

wsTest(
  "workspace retains nodes across layer changes and updates visibility, selection and layout",
  async () => {
    await wsOpen("workspace", true);
    await zoomOut();
    const startingPosition = await page.eval(`(() => {
    const graph = FeatureMapPanel.wsGraph();
    window.__retainedWorkspaceNode = graph.getNode('f:export');
    return graph.getElementPosition('f:export');
  })()`);
    const isRetained = () =>
      page.eval(
        "FeatureMapPanel.wsGraph().getNode('f:export') === window.__retainedWorkspaceNode",
      );
    const isSettled = () =>
      until(() =>
        page.eval("!FeatureMapPanel.ws.busy && !FeatureMapPanel.ws.lod"),
      );

    await press("1");
    await press("1");
    assert.ok(
      await isRetained(),
      "a layer round trip keeps the rendered feature instance",
    );
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.wsGraph().getElementPosition('f:export')",
      ),
      startingPosition,
      "layer switches preserve manual and calculated placement",
    );
    assert.equal(await vis("f:export"), "hidden");
    assert.equal(await vis("a:Share"), "visible");

    await page.eval(
      "FeatureMapPanel.wsGraph().zoomTo(0.9, { animate: false })",
    );
    assert.ok(
      await until(() => page.eval("FeatureMapPanel.ws.level === 'micro'")),
    );
    assert.ok(await isSettled());
    assert.equal(await vis("f:export"), "visible");
    assert.equal(await vis("a:Share"), "hidden");

    await clickNode("f:export", ["shift"]);
    assert.ok(
      await until(() =>
        states("f:export").then((value) => value.includes("selected")),
      ),
    );
    await press("1");
    assert.ok(await isRetained());
    assert.ok(
      (await states("f:export")).includes("selected"),
      "selection survives a layer update",
    );
    assert.equal(
      await vis("f:export"),
      "visible",
      "existing features keep their zoom-level visibility",
    );

    await press("h");
    assert.ok(await isSettled());
    assert.ok(
      await isRetained(),
      "changing layout updates the existing feature instance",
    );
    assert.ok(
      (
        await page.eval(
          "FeatureMapPanel.wsGraph().getElementPosition('f:export')",
        )
      ).every(Number.isFinite),
    );

    await zoomOut();
    assert.ok(await isSettled());
    await press("1");
    assert.equal(
      await vis("f:export"),
      "hidden",
      "zooming out after a layer redraw hides feature shapes",
    );
    assert.equal(
      await vis("a:Share"),
      "visible",
      "zooming out restores area glyphs",
    );
    assert.ok(await isRetained());
  },
);

wsTest(
  "workspace positions persist dragged features per layout and reset independently",
  async () => {
    await wsOpen("workspace", true);

    const setLayout = async (layout) => {
      await page.eval(
        `document.querySelector('[data-fkey="wly:${layout}"]').click()`,
      );
      assert.ok(
        await until(() =>
          page.eval(
            `FeatureMapPanel.wsView.layout === ${JSON.stringify(layout)} && !FeatureMapPanel.ws.busy`,
          ),
        ),
        `the ${layout} layout is active`,
      );
    };

    const dragFeature = async (layout) => {
      await page.eval(
        "FeatureMapPanel.wsGraph().zoomTo(0.9, { animate: false })",
      );
      assert.ok(
        await until(() => page.eval("FeatureMapPanel.ws.level === 'micro'")),
        "feature nodes are available for dragging",
      );
      await page.eval(
        "FeatureMapPanel.wsGraph().focusElement('f:export', { animate: false })",
      );
      const before = await page.eval(
        "FeatureMapPanel.wsGraph().getElementPosition('f:export').slice(0, 2).map(Math.round)",
      );
      const point = await at("f:export");
      const clickStateBefore = await page.eval(`({
        peek: FeatureMapPanel.ws.peek,
        selected: FeatureMapPanel.state.sel,
      })`);
      await page.drag([
        point,
        [point[0] + 5, point[1] + 5],
        [point[0] + 10, point[1] + 10],
        [point[0] + 15, point[1] + 15],
      ]);
      assert.deepEqual(
        await page.eval(`({
          peek: FeatureMapPanel.ws.peek,
          selected: FeatureMapPanel.state.sel,
        })`),
        clickStateBefore,
        "finishing a drag does not trigger a node click",
      );

      const saved = await page.eval(`(() => {
          const value = JSON.parse(localStorage.getItem('fmap-ui-acme-v2-ws'));
          return value?.mpos?.[${JSON.stringify(layout)}]?.['f:export'] || null;
        })()`);
      assert.ok(saved, `the ${layout} drag is persisted`);
      assert.notDeepEqual(
        saved,
        before,
        `the ${layout} drag changes the saved position`,
      );
      assert.deepEqual(
        saved,
        await page.eval(
          "FeatureMapPanel.wsGraph().getElementPosition('f:export').slice(0, 2).map(Math.round)",
        ),
        `the ${layout} map records the graph's final feature position`,
      );
      return saved;
    };

    const forcePosition = await dragFeature("force");
    const forceLayoutCache = await page.eval(
      "JSON.parse(JSON.stringify(FeatureMapPanel.ws.forceLayout))",
    );
    assert.ok(
      forceLayoutCache?.key &&
        Object.keys(forceLayoutCache.positions).length > 0 &&
        forceLayoutCache.boxes.length > 0,
      "the legacy workspace state exposes the populated force-layout cache",
    );
    assert.equal(
      await page.eval(
        "Object.prototype.propertyIsEnumerable.call(FeatureMapPanel.ws, 'forceLayout')",
      ),
      true,
      "the legacy forceLayout property remains enumerable",
    );
    await page.eval("FeatureMapPanel.ws.forceLayout = null");
    assert.equal(
      await page.eval("FeatureMapPanel.ws.forceLayout"),
      null,
      "the legacy forceLayout setter clears the owned cache",
    );
    await page.eval(
      `FeatureMapPanel.ws.forceLayout = ${JSON.stringify(forceLayoutCache)}`,
    );
    assert.deepEqual(
      await page.eval(
        "JSON.parse(JSON.stringify(FeatureMapPanel.ws.forceLayout))",
      ),
      forceLayoutCache,
      "the legacy forceLayout setter restores the cached value",
    );

    await setLayout("hierarchy");
    assert.deepEqual(
      await page.eval(
        "JSON.parse(JSON.stringify(FeatureMapPanel.ws.forceLayout))",
      ),
      forceLayoutCache,
      "switching to hierarchy leaves the force-layout cache intact",
    );
    const hierarchyPosition = await dragFeature("hierarchy");

    await open("?g6=local&l=" + ++loads, "workspace");
    assert.ok(
      await settled(),
      "the workspace restores after saving both layouts",
    );
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.wsGraph().getElementPosition('f:export').slice(0, 2).map(Math.round)",
      ),
      hierarchyPosition,
      "the hierarchy position survives a full reload",
    );

    await setLayout("force");
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.wsGraph().getElementPosition('f:export').slice(0, 2).map(Math.round)",
      ),
      forcePosition,
      "the force position survives the same reload independently",
    );
    const forceAreaPositions = await page.eval(
      "JSON.parse(JSON.stringify(FeatureMapPanel.workspacePositions.getState().apos.force))",
    );

    await setLayout("hierarchy");
    await page.eval("document.querySelector('[data-fkey=\"wre\"]').click()");
    assert.ok(
      await until(() => page.eval("!FeatureMapPanel.ws.busy")),
      "the hierarchy layout is rearranged",
    );
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.workspacePositions.getState().mpos.hierarchy",
      ),
      {},
      "Re-arrange clears manual positions for the active layout",
    );
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.workspacePositions.getState().mpos.force['f:export']",
      ),
      forcePosition,
      "Re-arrange preserves manual positions for the other layout",
    );
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.workspacePositions.getState().apos.force",
      ),
      forceAreaPositions,
      "Re-arrange preserves area positions for the other layout",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.ws.forceLayout"),
      null,
      "Re-arrange invalidates the force-layout cache even from hierarchy",
    );

    await setLayout("force");
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.wsGraph().getElementPosition('f:export').slice(0, 2).map(Math.round)",
      ),
      forcePosition,
      "the preserved force position remains active after the reset",
    );

    await open("?g6=local&l=" + ++loads, "workspace");
    assert.ok(await settled(), "the workspace restores after reload");
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.wsGraph().getElementPosition('f:export').slice(0, 2).map(Math.round)",
      ),
      forcePosition,
      "the force position survives a full reload",
    );
    assert.deepEqual(
      await page.eval("FeatureMapPanel.wsView.mpos.force['f:export']"),
      forcePosition,
      "the legacy workspace facade exposes the restored position map",
    );
    assert.deepEqual(
      await page.eval(
        "FeatureMapPanel.workspacePositions.getState().mpos.hierarchy",
      ),
      {},
      "the hierarchy reset survives a full reload",
    );
  },
);

wsTest(
  "workspace colors follow system theme changes without losing its graph",
  async () => {
    const media = (value) =>
      page.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value }],
      });
    const labels = () =>
      page.eval(`(() => {
    const graph = FeatureMapPanel.wsGraph();
    const shape = (id) => {
      const fill = graph.inspect.getShapeAttribute(id, 'label', 'fill');
      const text = graph.inspect.getShapeAttribute(id, 'label', 'text');
      return fill === undefined && text === undefined ? undefined : { fill, text };
    };
    const featureStates = graph.getElementStates('f:export');
    const edge = graph.getEdges().find((item) => item.data.kind === 'rel' && item.data.label);
    const territory = document.querySelector('#wsTerr text');
    return {
      areaExpected: graph.inspect.getElementStyle('a:Share')?.labelFill,
      area: shape('a:Share'),
      featureExpected: featureStates.includes('near')
        ? graph.inspect.getStateStyle('f:export', 'near')?.labelFill
        : graph.inspect.getElementStyle('f:export')?.labelFill,
      feature: shape('f:export'),
      edgeExpected: edge && graph.inspect.getElementStyle(edge.id)?.labelFill,
      edge: edge && shape(edge.id),
      territoryFill: territory && getComputedStyle(territory).fill,
    };
  })()`);
    await media("light");
    try {
      await wsOpenWithSystemTheme();
      assert.ok(
        await page.eval(
          "FeatureMapPanel.wsGraph().inspect.getShapeAttribute('a:Share', 'label', 'text') !== undefined",
        ),
        "area labels are rendered by G6",
      );
      const areaLabel = () =>
        page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      return {
        expected: graph.inspect.getElementStyle('a:Share')?.labelFill,
        rendered: graph.inspect.getShapeAttribute('a:Share', 'label', 'fill'),
      };
    })()`);
      const areaLight = await areaLabel();
      assert.equal(
        areaLight.rendered,
        areaLight.expected,
        "area label uses the light-theme color",
      );
      await page.screenshot("/tmp/feature-map-theme-area-light.png");
      await media("dark");
      assert.ok(
        await until(() =>
          areaLabel().then(
            (value) =>
              value.expected !== areaLight.expected &&
              value.rendered === value.expected,
          ),
        ),
        "visible area label follows the dark theme",
      );
      await page.screenshot("/tmp/feature-map-theme-area-dark.png");
      await media("light");
      assert.ok(
        await until(() =>
          areaLabel().then(
            (value) =>
              value.expected === areaLight.expected &&
              value.rendered === value.expected,
          ),
        ),
        "visible area label returns to the light theme",
      );

      await page.eval(
        "FeatureMapPanel.wsGraph().zoomTo(0.9, { animate: false })",
      );
      assert.ok(
        await until(() =>
          page.eval(
            "FeatureMapPanel.ws.level === 'micro' && !!document.querySelector('#wsTerr text')",
          ),
        ),
        "feature and territory labels are visible at the detail zoom",
      );
      const baseFeatureLabel = await page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      return {
        expected: graph.inspect.getElementStyle('f:export')?.labelFill,
        rendered: graph.inspect.getShapeAttribute('f:export', 'label', 'fill'),
      };
    })()`);
      assert.equal(
        baseFeatureLabel.rendered,
        baseFeatureLabel.expected,
        "unselected feature label uses the base node style",
      );
      await press("3");
      await page.eval(
        "document.querySelector('[data-fkey=\"wsw:screenLines\"]').click()",
      );
      assert.ok(
        await until(() =>
          page.eval(
            "FeatureMapPanel.wsGraph().getEdges().some(e => e.data.kind === 'rel' && e.data.label)",
          ),
        ),
        "the fixture renders a labelled relationship edge",
      );
      await clickNode("f:export", ["shift"]);
      assert.ok(
        await until(() =>
          page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      const edge = graph.getEdges().find((item) => item.data.kind === 'rel' && item.data.label);
      return edge && graph.getElementStates(edge.id).includes('shown');
    })()`),
        ),
        "selecting a feature exposes its relationship label",
      );

      const before = await labels();
      assert.equal(
        before.area.fill,
        before.areaExpected,
        "area label uses the light-theme color",
      );
      assert.equal(
        before.feature.fill,
        before.featureExpected,
        "feature label uses the light-theme color",
      );
      assert.equal(
        before.edge.fill,
        before.edgeExpected,
        "relationship label uses the light-theme color",
      );
      assert.ok(
        before.territoryFill,
        "territory label has a computed SVG fill",
      );
      await page.screenshot("/tmp/feature-map-theme-features-light.png");

      await media("dark");
      const dark = await until(() =>
        labels().then(
          (value) =>
            value.area.fill === value.areaExpected &&
            value.feature.fill === value.featureExpected &&
            value.edge.fill === value.edgeExpected &&
            value.territoryFill !== before.territoryFill &&
            value.areaExpected !== before.areaExpected &&
            value.featureExpected !== before.featureExpected &&
            value.edgeExpected !== before.edgeExpected,
        ),
      );
      assert.ok(
        dark,
        "G6 node and edge labels plus SVG territory labels follow the dark theme",
      );
      await page.screenshot("/tmp/feature-map-theme-features-dark.png");

      await media("light");
      assert.ok(
        await until(() =>
          labels().then(
            (value) =>
              value.area.fill === value.areaExpected &&
              value.feature.fill === value.featureExpected &&
              value.edge.fill === value.edgeExpected &&
              value.territoryFill === before.territoryFill,
          ),
        ),
        "all rendered workspace labels return to the light theme",
      );
    } finally {
      await page.send("Emulation.setEmulatedMedia", { features: [] });
    }
  },
);

wsTest(
  "workspace applies deferred and overlapping system theme changes",
  async () => {
    const media = (value) =>
      page.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value }],
      });
    const colors = () =>
      page.eval(`(() => {
    const graph = FeatureMapPanel.wsGraph();
    return {
      expected: graph.inspect.getElementStyle('f:export')?.fill,
      rendered: graph.inspect.getShapeAttribute('f:export', 'key', 'fill'),
      labelExpected: graph.inspect.getElementStyle('f:export')?.labelFill,
      labelRendered: graph.inspect.getShapeAttribute('f:export', 'label', 'fill'),
    };
  })()`);
    await media("light");
    try {
      await wsOpenWithSystemTheme();
      const initial = await colors();
      assert.equal(
        initial.labelRendered,
        initial.labelExpected,
        "the initial feature label uses the light-theme color",
      );
      const camera = await page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      window.__themeGraph = graph;
      window.__themeNode = graph.getNode('f:export');
      return { zoom: graph.getCamera().zoom, position: graph.getElementPosition('f:export') };
    })()`);

      await page.eval("location.hash = '#roadmap'");
      assert.ok(
        await until(() =>
          page.eval("document.getElementById('wsView').hidden"),
        ),
      );
      await media("dark");
      assert.ok(
        await until(() => page.eval("FeatureMapPanel.ws.themeDirty === true")),
      );
      assert.equal(
        (await colors()).rendered,
        initial.rendered,
        "hidden Workspace defers its G6 redraw",
      );

      await page.eval("location.hash = '#workspace'");
      assert.ok(
        await until(() =>
          colors().then(
            (c) =>
              c.expected !== initial.expected &&
              c.rendered === c.expected &&
              c.labelExpected !== initial.labelExpected &&
              c.labelRendered === c.labelExpected,
          ),
        ),
        "returning to Workspace applies the deferred theme",
      );

      // Keep a genuine scene redraw pending while a new system theme arrives.
      await page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      const updateScene = graph.updateScene.bind(graph);
      let holdNextScene = true;
      graph.updateScene = function (...args) {
        const drawing = updateScene(...args);
        if (!holdNextScene) return drawing;
        holdNextScene = false;
        return drawing.then(() => new Promise((resolve) => {
          window.__releaseWorkspaceDraw = resolve;
        }));
      };
    })()`);
      await page.key("2");
      assert.ok(
        await until(() =>
          page.eval(
            "!!FeatureMapPanel.ws.busy && typeof window.__releaseWorkspaceDraw === 'function'",
          ),
        ),
        "a relationship-layer redraw remains pending",
      );
      await media("light");
      assert.ok(
        await until(() => page.eval("FeatureMapPanel.ws.themeDirty === true")),
        "theme change is queued behind the scene draw",
      );
      await page.eval("window.__releaseWorkspaceDraw()");
      assert.ok(
        await until(() =>
          colors().then(
            (c) =>
              c.rendered === initial.rendered &&
              c.expected === c.rendered &&
              c.labelRendered === initial.labelRendered &&
              c.labelExpected === c.labelRendered,
          ),
        ),
        "queued theme refresh finishes after the scene draw",
      );

      await media("dark");
      await media("light");
      await media("dark");
      assert.ok(
        await until(() =>
          colors().then(
            (c) =>
              c.rendered === c.expected &&
              c.expected !== initial.expected &&
              c.labelRendered === c.labelExpected &&
              c.labelExpected !== initial.labelExpected,
          ),
        ),
        "rapid changes settle on the most recent system theme",
      );
      assert.ok(
        await until(() =>
          page.eval(
            "!FeatureMapPanel.ws.busy && !FeatureMapPanel.ws.themeDirty",
          ),
        ),
      );
      assert.deepEqual(
        await page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      return { zoom: graph.getCamera().zoom, position: graph.getElementPosition('f:export') };
    })()`),
        camera,
        "theme changes preserve camera and node position",
      );
      assert.ok(
        await page.eval(
          "FeatureMapPanel.wsGraph() === window.__themeGraph && FeatureMapPanel.wsGraph().getNode('f:export') === window.__themeNode",
        ),
        "theme changes preserve the graph and node instances",
      );

      await page.eval(
        "FeatureMapPanel.wsGraph().zoomTo(0.9, { animate: false })",
      );
      assert.ok(
        await until(() => page.eval("FeatureMapPanel.ws.level === 'micro'")),
      );
      await clickNode("f:export", ["shift"]);
      await clickNode("f:settings");
      const selectedHalo = () =>
        page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      return {
        expected: graph.inspect.getStateStyle('f:export', 'selected')?.haloStroke,
        rendered: graph.inspect.getShapeAttribute('f:export', 'halo', 'stroke'),
        labelExpected: graph.getElementStates('f:export').includes('near')
          ? graph.inspect.getStateStyle('f:export', 'near')?.labelFill
          : graph.inspect.getElementStyle('f:export')?.labelFill,
        labelRendered: graph.inspect.getShapeAttribute('f:export', 'label', 'fill'),
        selected: graph.getElementStates('f:export').includes('selected'),
        focused: graph.getElementStates('f:settings').includes('kfocus'),
      };
    })()`);
      const darkHalo = await selectedHalo();
      assert.equal(
        darkHalo.selected && darkHalo.focused,
        true,
        "selected and focused node states survive theme changes",
      );
      assert.equal(
        darkHalo.rendered,
        darkHalo.expected,
        "selected halo uses the current theme's color",
      );
      assert.equal(
        darkHalo.labelRendered,
        darkHalo.labelExpected,
        "selected feature label uses the current theme's color",
      );
      await media("light");
      assert.ok(
        await until(() =>
          selectedHalo().then(
            (halo) =>
              halo.rendered === halo.expected &&
              halo.expected !== darkHalo.expected &&
              halo.labelRendered === halo.labelExpected &&
              halo.labelExpected !== darkHalo.labelExpected,
          ),
        ),
        "selected halo and feature label are repainted when the theme changes",
      );
    } finally {
      await page.eval("window.__releaseWorkspaceDraw?.()");
      await page.send("Emulation.setEmulatedMedia", { features: [] });
    }
  },
);

wsTest(
  "a plain click reads a feature and never selects; Shift, ⌘ or Ctrl with a click selects",
  async () => {
    await wsOpen("workspace", true);
    await page.eval(
      "(() => { window.__workspaceSelectionEvents = []; window.__unsubscribeWorkspaceSelection = FeatureMapPanel.workspaceSelection.subscribe(s => window.__workspaceSelectionEvents.push([...s.selectedIds])); })()",
    );
    await clickNode("f:export");
    assert.equal(
      await until(() =>
        page.eval(
          "(c => c && c.querySelector('.g-pk-t').textContent)(document.querySelector('.ws-peek'))",
        ),
      ),
      "Export",
    );
    assert.deepEqual(
      await wsState("sel"),
      [],
      "no selection from a plain click",
    );
    assert.equal(
      await page.eval("!!document.querySelector('.ws-bar')"),
      false,
      "no selection bar",
    );
    await clickNode("f:settings", ["shift"]);
    await clickNode("f:breadcrumbs", ["meta"]);
    assert.deepEqual((await wsState("sel")).sort(), [
      "breadcrumbs",
      "settings",
    ]);
    await clickNode("f:settings", ["ctrl"]);
    assert.deepEqual(
      await wsState("sel"),
      ["breadcrumbs"],
      "a modifier click again takes it out",
    );
    assert.deepEqual(
      await page.eval("window.__workspaceSelectionEvents"),
      [["settings"], ["settings", "breadcrumbs"], ["breadcrumbs"]],
      "Zustand observes the three user selections in order",
    );
    assert.equal(
      await page.eval(
        "FeatureMapPanel.workspaceSelection.getState().selectedIds === FeatureMapPanel.ws.sel && Object.isFrozen(FeatureMapPanel.ws.sel)",
      ),
      true,
      "legacy selection is exactly the canonical immutable store value",
    );
    await page.eval("window.__unsubscribeWorkspaceSelection()");
    await press("Enter");
    assert.equal(
      await until(() =>
        page.eval(
          "!document.getElementById('drawer').hidden && document.getElementById('wsView').classList.contains('docked')",
        ),
      ),
      true,
      "Enter docks the details",
    );
    await press("Escape");
    assert.equal(
      await until(() =>
        page.eval("document.getElementById('drawer').hidden && location.hash"),
      ),
      "#workspace",
    );
  },
);

wsTest(
  "focus: pointing fades what is unrelated, opening all but hides it; related features and the areas stay",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await page.eval(
      PUSH("pmFeatures", {
        settings: { links: [{ kind: "needs", to: "deep-setting" }] },
        "deep-setting": { links: [{ kind: "needs", to: "breadcrumbs" }] },
      }),
    );
    const primary = "e:needs:settings>deep-setting",
      preview = "e:needs:deep-setting>breadcrumbs";
    assert.ok(
      await until(() =>
        page.eval(
          "!FeatureMapPanel.ws.busy && FeatureMapPanel.wsGraph().getEdges().filter(e => e.data.layer === 'needs').length === 2",
        ),
      ),
    );
    await page.eval(
      "FeatureMapPanel.wsGraph().focusElement('f:settings', { animate: false })",
    );
    const p = await at("f:settings");
    await page.mouse("move", p[0], p[1]);
    assert.ok(
      await until(() => states("f:export").then((x) => x.includes("dim"))),
      "pointing: unrelated fade",
    );
    assert.equal(
      (await states("f:deep-setting")).includes("near"),
      true,
      "the linked feature stays",
    );
    await page.click(p[0], p[1]);
    const corner = await page.eval(
      "(b => [b.left + 4, b.top + 4])(document.getElementById('wsStage').getBoundingClientRect())",
    );
    await page.mouse("move", corner[0], corner[1]); // the pointer leaves for empty space: the opened feature keeps the focus
    assert.ok(
      await until(() => states("f:export").then((x) => x.includes("ghost"))),
      "opened: unrelated all but hidden",
    );
    await page.eval(
      "FeatureMapPanel.wsGraph().focusElement('f:export', { animate: false })",
    );
    const unrelated = await at("f:export");
    await page.mouse("move", unrelated[0], unrelated[1]);
    assert.equal(
      await page.eval("!!document.querySelector('.ov-tip:not([hidden])')"),
      false,
      "an unrelated node does not show a tooltip",
    );
    await page.eval(
      "FeatureMapPanel.wsGraph().focusElement('f:deep-setting', { animate: false })",
    );
    const related = await at("f:deep-setting");
    await page.mouse("move", related[0], related[1]);
    assert.equal(
      await until(() =>
        page.eval(
          "document.querySelector('.ov-tip:not([hidden]) b')?.textContent",
        ),
      ),
      "Deep setting",
      "a related node still shows its tooltip",
    );
    assert.ok(
      await until(() => states(preview).then((s) => s.includes("preview"))),
      "hovering a neighbor previews its own connections",
    );
    assert.equal(
      await wsState("peek"),
      "settings",
      "hovering does not replace the open feature",
    );
    assert.ok(
      (await states(primary)).includes("shown"),
      "the original connection remains visible",
    );
    await page.mouse("move", corner[0], corner[1]);
    assert.ok(
      await until(() => states(preview).then((s) => !s.includes("preview"))),
      "the preview clears on pointer leave",
    );
    assert.ok(
      (await states(primary)).includes("shown"),
      "the selected feature keeps its connections",
    );
    assert.equal(
      await page.eval(
        "FeatureMapPanel.wsGraph().getNodes().some(n => n.id.startsWith('t:') && FeatureMapPanel.wsGraph().getElementStates(n.id).length)",
      ),
      false,
      "areas are left as they are",
    );
  },
);

wsTest(
  "several selected (Shift-click, lasso): a bulk status change, and undo and redo put it back and forth",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await page.eval(
      "(() => { window.__historyEvents = []; window.__unsubscribeHistory = FeatureMapPanel.workspaceHistory.subscribe(s => window.__historyEvents.push([s.undo.length, s.redo.length])); })()",
    );
    await clickNode("f:export", ["shift"]);
    await clickNode("f:settings", ["shift"]);
    assert.deepEqual((await wsState("sel")).sort(), ["export", "settings"]);
    assert.match(await text(".ws-bar"), /2 selected/);
    await press("a");
    assert.ok(
      await until(() =>
        page.eval(
          "window.__writes.filter(x => x.name === 'pmFeatures' && x.v.cond === 'approved').length === 2",
        ),
      ),
    );
    assert.equal(
      await page.eval("FeatureMapPanel.wsGraph().getNode('f:export').data.by"),
      true,
      "marked as set by you",
    );
    await press("z", { mods: ["meta"] });
    assert.ok(
      await until(() =>
        page.eval(
          "['export','settings'].every(id => (FeatureMapPanel.pm.feat[id] || {}).cond == null)",
        ),
      ),
      "undo writes back what it replaced",
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.ok(
      await until(() =>
        page.eval(
          "['export','settings'].every(id => (FeatureMapPanel.pm.feat[id] || {}).cond === 'approved')",
        ),
      ),
      "redo",
    );
    assert.deepEqual(
      await page.eval("window.__historyEvents"),
      [
        [1, 0],
        [0, 1],
        [1, 0],
      ],
      "a command, undo and redo each publish one atomic history update",
    );
    assert.equal(
      await page.eval(
        "FeatureMapPanel.workspaceHistory.getState().undo === FeatureMapPanel.ws.undo && FeatureMapPanel.workspaceHistory.getState().redo === FeatureMapPanel.ws.redo",
      ),
      true,
      "legacy command stacks are owned by Zustand",
    );
    await page.eval("window.__unsubscribeHistory()");
    await press("Escape");
    // The preceding node clicks focus the camera on individual features. Fit the full graph before
    // testing a viewport-wide lasso so every expected feature is actually inside the polygon.
    await page.eval(
      "FeatureMapPanel.wsGraph().fitBoxes([], 0, { animate: false })",
    );
    const r = await page.eval(
      "(b => [b.left, b.top, b.right, b.bottom])(document.getElementById('wsStage').getBoundingClientRect())",
    );
    await page.drag(
      [
        [r[0] + 6, r[1] + 6],
        [r[2] - 6, r[1] + 6],
        [r[2] - 6, r[3] - 6],
        [r[0] + 6, r[3] - 6],
        [r[0] + 8, r[1] + 8],
      ],
      ["shift"],
    );
    const lassoSelection = await until(() =>
      wsState("sel").then((x) => x.length === 7 && x),
    );
    assert.equal(
      lassoSelection?.length,
      7,
      `the lasso takes every feature inside it (actual selection: ${JSON.stringify(await wsState("sel"))})`,
    );
  },
);

wsTest(
  "variant decisions in Workspace are commands with toolbar and keyboard undo/redo",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:share-link");
    await press("Enter");
    assert.equal(
      await until(() =>
        page.eval("!document.getElementById('drawer').hidden && location.hash"),
      ),
      "#f-share-link",
    );

    const choose = (name) =>
      page.eval(
        `document.querySelector('[data-fkey="drvc:share-link:${name}"]').click()`,
      );
    const chosen = () =>
      page.eval("FeatureMapPanel.pm.vari['share-link']?.chosen || ''");

    await choose("copy");
    assert.equal(
      await until(() => chosen().then((value) => value || null)),
      "copy",
    );
    await choose("sheet");
    assert.equal(
      await until(() => chosen().then((value) => value || null)),
      "sheet",
    );
    assert.equal(
      await page.eval(
        "FeatureMapPanel.workspaceHistory.getState().undo.length",
      ),
      2,
      "each variant decision is one workspace command",
    );

    await page.eval(
      "document.querySelector('[data-fkey=\"wt:undo\"]').click()",
    );
    assert.equal(
      await until(() => chosen().then((value) => value || null)),
      "copy",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:redo\"]').click()",
    );
    assert.equal(
      await until(() => chosen().then((value) => value || null)),
      "sheet",
    );

    await press("z", { mods: ["meta"] });
    assert.equal(
      await until(() => chosen().then((value) => value || null)),
      "copy",
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.equal(
      await until(() => chosen().then((value) => value || null)),
      "sheet",
    );
  },
);

wsTest(
  "variant rejection, clearing and rationale changes undo, redo and persist",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:share-link");
    await press("Enter");
    assert.equal(
      await until(() =>
        page.eval("!document.getElementById('drawer').hidden && location.hash"),
      ),
      "#f-share-link",
    );

    const state = () =>
      page.eval(
        "(() => { const choice = FeatureMapPanel.pm.vari['share-link']; return { chosen: choice?.chosen || '', rejected: choice?.rejected || [], why: choice?.why || '' }; })()",
      );
    const historyLength = () =>
      page.eval("FeatureMapPanel.workspaceHistory.getState().undo.length");

    await page.eval(
      "document.querySelector('[data-fkey=\"drvr:share-link:copy\"]').click()",
    );
    assert.deepEqual(await until(() => state()), {
      chosen: "",
      rejected: ["copy"],
      why: "",
    });
    assert.equal(await historyLength(), 1);

    await page.eval(
      "document.querySelector('[data-fkey=\"drvr:share-link:copy\"]').click()",
    );
    assert.deepEqual(await until(() => state()), {
      chosen: "",
      rejected: [],
      why: "",
    });
    assert.equal(await historyLength(), 2);

    await page.eval(
      "document.querySelector('[data-fkey=\"drvc:share-link:copy\"]').click()",
    );
    assert.deepEqual(await until(() => state()), {
      chosen: "copy",
      rejected: [],
      why: "",
    });
    assert.equal(
      await until(() =>
        page.eval(
          "!![...document.querySelectorAll('#drawer button')].find(button => button.textContent.trim() === 'Clear the choice')",
        ),
      ),
      true,
      "the drawer reflects the saved choice before its action is used",
    );
    assert.equal(await historyLength(), 3);

    await page.eval(
      "[...document.querySelectorAll('#drawer button')].find(button => button.textContent.trim() === 'Clear the choice').click()",
    );
    assert.deepEqual(await until(() => state()), {
      chosen: "",
      rejected: [],
      why: "",
    });
    assert.equal(await historyLength(), 4);

    await page.eval(
      "document.querySelector('[data-fkey=\"wt:undo\"]').click()",
    );
    assert.equal((await until(() => state())).chosen, "copy");
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:redo\"]').click()",
    );
    assert.equal((await until(() => state())).chosen, "");

    await page.eval(
      "document.querySelector('[data-fkey=\"an:vari:share-link\"]')?.click()",
    );
    await page.eval(
      "(() => { const field = document.querySelector('[data-fkey=\"ta:vari:share-link\"]'); field.value = 'Keep the copy flow simple'; field.dispatchEvent(new Event('input', { bubbles: true })); field.blur(); })()",
    );
    assert.equal(
      await until(() =>
        page.eval("FeatureMapPanel.pm.vari['share-link']?.why"),
      ),
      "Keep the copy flow simple",
    );
    assert.equal(await historyLength(), 5);

    await page.eval(
      "document.querySelector('[data-fkey=\"wt:undo\"]').click()",
    );
    assert.equal(
      await until(() =>
        page.eval("FeatureMapPanel.pm.vari['share-link']?.why == null"),
      ),
      true,
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:redo\"]').click()",
    );
    assert.equal(
      await until(() =>
        page.eval("FeatureMapPanel.pm.vari['share-link']?.why"),
      ),
      "Keep the copy flow simple",
    );

    await until(() =>
      page.eval(
        "FeatureMapPanel.pm.pending === 0 && window.__docs.pmVariants?.['share-link']?.why === 'Keep the copy flow simple'",
      ),
    );
    const savedDocuments = await page.eval(
      "JSON.parse(JSON.stringify(window.__docs))",
    );

    await wsOpen("workspace");
    await page.eval(FAKE_DB("u1", true, "", savedDocuments));
    await until(() =>
      page.eval(
        "FeatureMapPanel.pm.canWrite && Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length",
      ),
    );
    assert.deepEqual(await state(), {
      chosen: "",
      rejected: [],
      why: "Keep the copy flow simple",
    });
    assert.equal(
      await historyLength(),
      0,
      "history is scoped to the page session",
    );
  },
);

wsTest(
  "review commands from decisions and flows support undo, redo and reload persistence",
  async () => {
    const planDir = path.resolve(LOAD().__dir, LOAD().plan);
    const drafts = {
      "suggestions.json": [
        {
          id: "review-suggestion",
          kind: "improve",
          title: "Add a quick export",
          problem: "Export takes too many steps.",
          proposal: "Add a shortcut.",
          area: "Share",
          phase: "mvp",
          features: ["export"],
        },
      ],
      "decisions.json": [
        {
          id: "review-question",
          question: "Which export format should be the default?",
          features: ["export"],
        },
      ],
      "conflicts.json": [
        {
          id: "review-conflict",
          title: "Two export actions overlap",
          where: "Export screen",
          features: ["export"],
        },
      ],
      "flows.json": [
        {
          id: "review-flow",
          title: "Export a session",
          persona: "Editor",
          goal: "Save a session as a file.",
          steps: [
            {
              title: "Open export",
              screen: "export",
              features: ["export"],
              play: ["export:1"],
            },
          ],
        },
      ],
    };
    const files = Object.keys(drafts).map((name) => path.join(planDir, name));
    const originals = files.map((file) =>
      fs.existsSync(file) ? fs.readFileSync(file) : null,
    );
    const outDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-review-commands-"),
    );
    let draftServer;

    try {
      Object.entries(drafts).forEach(([name, value]) =>
        fs.writeFileSync(path.join(planDir, name), JSON.stringify(value)),
      );
      B.build(LOAD(), { out: outDir, dry: true });
      assert.ok(await g6Copy(outDir), "the pinned G6 library is available");
      draftServer = await serve(outDir);
      await page.goto(
        `${draftServer.url}/index.html?g6=local&l=${++loads}#workspace`,
      );
      assert.ok(await settled(), "the Workspace graph is ready");
      await connectDb();

      const gotoView = async (view) => {
        await page.eval(`location.hash = ${JSON.stringify(view)}`);
        assert.ok(
          await until(() =>
            page.eval(
              `!document.getElementById(${JSON.stringify("v-" + view)}).hidden`,
            ),
          ),
          `the ${view} view is visible`,
        );
      };
      const expectValue = async (expression, expected, message) => {
        const result = await until(async () => {
          const value = await page.eval(expression);
          return Object.is(value, expected) ? { value } : null;
        });
        assert.deepEqual(result, { value: expected }, message);
      };
      const undoRedo = async (view, expression, before, after, label) => {
        await page.eval("location.hash = 'workspace'");
        assert.ok(await settled(), "Workspace is ready for history replay");
        await until(() =>
          page.eval(
            "!document.querySelector('[data-fkey=\\\"wt:undo\\\"]').disabled",
          ),
        );
        const historyBeforeUndo = await page.eval(`(() => ({
          value: ${expression},
          undo: FeatureMapPanel.workspaceHistory.getState().undo.map(command => command.label),
          redo: FeatureMapPanel.workspaceHistory.getState().redo.map(command => command.label),
          canWrite: FeatureMapPanel.pm.canWrite,
          pending: FeatureMapPanel.pm.pending,
          toast: document.querySelector(".toast")?.textContent || "",
        }))()`);
        await page.eval(
          "document.querySelector('[data-fkey=\\\"wt:undo\\\"]').click()",
        );
        const historyAfterUndo = await page.eval(`(() => ({
          value: ${expression},
          undo: FeatureMapPanel.workspaceHistory.getState().undo.map(command => command.label),
          redo: FeatureMapPanel.workspaceHistory.getState().redo.map(command => command.label),
          canWrite: FeatureMapPanel.pm.canWrite,
          pending: FeatureMapPanel.pm.pending,
          toast: document.querySelector(".toast")?.textContent || "",
        }))()`);
        console.log(
          label,
          "history before undo",
          JSON.stringify(historyBeforeUndo),
        );
        console.log(
          label,
          "history after undo",
          JSON.stringify(historyAfterUndo),
        );
        await expectValue(expression, before, `${label} can be undone`);
        await until(() =>
          page.eval(
            "!document.querySelector('[data-fkey=\\\"wt:redo\\\"]').disabled",
          ),
        );
        await page.eval(
          "document.querySelector('[data-fkey=\\\"wt:redo\\\"]').click()",
        );
        await expectValue(expression, after, `${label} can be redone`);
        await gotoView(view);
      };
      const setNote = async (key, value) => {
        const addSelector = `[data-fkey="an:${key}"]`;
        const fieldSelector = `[data-fkey="ta:${key}"]`;
        await page.eval(`(() => {
          const add = document.querySelector(${JSON.stringify(addSelector)});
          if (add) add.click();
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              `!!document.querySelector(${JSON.stringify(fieldSelector)})`,
            ),
          ),
          `note field ${key} appears after opening it`,
        );
        await page.eval(`(() => {
          const field = document.querySelector(${JSON.stringify(fieldSelector)});
          if (!field) throw new Error("Missing note field ${key}");
          const valueSetter = Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value",
          ).set;
          valueSetter.call(field, ${JSON.stringify(value)});
          field.dispatchEvent(new Event("input", { bubbles: true }));
          field.blur();
        })()`);
      };

      await gotoView("decisions");
      await page.eval(
        "document.querySelector('[data-fkey=\"st:review-suggestion:accepted\"]').click()",
      );
      const suggestionStatus =
        "FeatureMapPanel.pm.sugg['review-suggestion']?.status || ''";
      await expectValue(suggestionStatus, "accepted", "suggestion accepted");
      await undoRedo(
        "decisions",
        suggestionStatus,
        "",
        "accepted",
        "suggestion triage",
      );

      await page.eval(
        "document.querySelector('[data-fkey=\"ds:review-question:decided\"]').click()",
      );
      const questionStatus =
        "FeatureMapPanel.pm.dec['review-question']?.status || 'open'";
      await expectValue(questionStatus, "decided", "question marked decided");
      await undoRedo(
        "decisions",
        questionStatus,
        "open",
        "decided",
        "question status",
      );

      await page.eval(
        "document.querySelector('[data-fkey=\"ds:review-conflict:resolved\"]').click()",
      );
      const conflictStatus =
        "FeatureMapPanel.pm.dec['review-conflict']?.status || 'open'";
      await expectValue(conflictStatus, "resolved", "conflict resolved");
      await undoRedo(
        "decisions",
        conflictStatus,
        "open",
        "resolved",
        "conflict status",
      );

      await setNote("dec:review-question", "Use CSV by default.");
      const decisionText =
        "FeatureMapPanel.pm.dec['review-question']?.text || ''";
      await expectValue(
        decisionText,
        "Use CSV by default.",
        "decision text saved",
      );
      await undoRedo(
        "decisions",
        decisionText,
        "",
        "Use CSV by default.",
        "decision text",
      );

      await gotoView("flows");
      await page.eval(
        "document.querySelector('[data-fkey=\"fs:review-flow:agreed\"]').click()",
      );
      const flowStatus =
        "window.FMCore.resolveFlowReviewStatus(FeatureMapPanel.pm.flow['review-flow']?.status)";
      await expectValue(flowStatus, "agreed", "flow marked agreed");
      await undoRedo("flows", flowStatus, "proposed", "agreed", "flow status");

      await setNote("flow:review-flow", "The export step is clear.");
      const flowNote = "FeatureMapPanel.pm.flow['review-flow']?.note || ''";
      await expectValue(
        flowNote,
        "The export step is clear.",
        "flow note saved",
      );
      await undoRedo(
        "flows",
        flowNote,
        "",
        "The export step is clear.",
        "flow note",
      );

      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.pending === 0 && window.__docs.pmSuggestions?.['review-suggestion']?.status === 'accepted' && window.__docs.pmDecisions?.['review-question']?.text === 'Use CSV by default.' && window.__docs.pmFlows?.['review-flow']?.note === 'The export step is clear.'",
        ),
      );
      const savedDocuments = await page.eval(
        "JSON.parse(JSON.stringify(window.__docs))",
      );

      await page.goto(
        `${draftServer.url}/index.html?g6=local&l=${++loads}#decisions`,
      );
      await until(() =>
        page.eval("!!document.getElementById('count').textContent"),
      );
      await page.eval(FAKE_DB("u1", true, "", savedDocuments));
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.canWrite && Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length",
        ),
      );
      assert.equal(await page.eval(suggestionStatus), "accepted");
      assert.equal(await page.eval(questionStatus), "decided");
      assert.equal(await page.eval(conflictStatus), "resolved");
      assert.equal(await page.eval(decisionText), "Use CSV by default.");
      await gotoView("flows");
      assert.equal(await page.eval(flowStatus), "agreed");
      assert.equal(await page.eval(flowNote), "The export step is clear.");
    } finally {
      draftServer?.close();
      files.forEach((file, index) =>
        originals[index] === null
          ? fs.rmSync(file, { force: true })
          : fs.writeFileSync(file, originals[index]),
      );
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  },
);

wsTest(
  "accepting a recovered design match supports undo, redo and reload persistence",
  async () => {
    const config = LOAD();
    const bindingsFile = path.resolve(
      config.__dir,
      config.rules || "bindings/bindings.json",
    );
    const boardFile = path.resolve(
      config.__dir,
      config.canvases[0].dir,
      "Board.html",
    );
    const originalBoard = fs.readFileSync(boardFile);
    const originalBindings = fs.readFileSync(bindingsFile);
    const outDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-design-match-review-"),
    );
    let draftServer;

    try {
      const changedBoard = originalBoard
        .toString()
        .replace(">Export now</button>", ">Export</button>");
      assert.notEqual(changedBoard, originalBoard.toString());
      fs.writeFileSync(boardFile, changedBoard);
      const bindings = JSON.parse(originalBindings.toString("utf8"));
      const exportRule = bindings.rules.find(
        (rule) => rule.feature === "export:1",
      );
      assert.ok(exportRule, "the fixture has an export binding to recover");
      exportRule.feature = "export:1 settings:2~compact";
      exportRule.find = {
        tag: "button",
        text: "Export now",
        nth: 1,
        of: 1,
      };
      fs.writeFileSync(bindingsFile, JSON.stringify(bindings, null, 1) + "\n");
      const build = B.build(LOAD(), { out: outDir, dry: true });
      const proposal = build.heal.find(
        (item) => item.feature === exportRule.feature,
      );
      assert.ok(proposal, "the changed design produces a recoverable binding");
      assert.ok(await g6Copy(outDir), "the pinned G6 library is available");
      draftServer = await serve(outDir);
      await page.goto(
        `${draftServer.url}/index.html?g6=local&l=${++loads}#workspace`,
      );
      assert.ok(await settled(), "the Workspace graph is ready");
      await connectDb();
      await clickNode("f:export");
      await press("Enter");
      assert.equal(
        await until(() =>
          page.eval(
            "!document.getElementById('drawer').hidden && location.hash",
          ),
        ),
        "#f-export",
      );
      const selector = `[data-fkey="heal:${proposal.key}"]`;
      await until(() =>
        page.eval(`!!document.querySelector(${JSON.stringify(selector)})`),
      );
      await page.eval(
        `document.querySelector(${JSON.stringify(selector)}).click()`,
      );
      const accepted = `FeatureMapPanel.pm.heal[${JSON.stringify(proposal.key)}]?.accepted === true`;
      assert.equal(await until(() => page.eval(accepted)), true);
      assert.equal(
        await page.eval(
          "FeatureMapPanel.workspaceHistory.getState().undo.length",
        ),
        1,
      );

      await page.eval(
        "document.querySelector('[data-fkey=\\\"wt:undo\\\"]').click()",
      );
      assert.equal(
        await until(() =>
          page.eval(
            `FeatureMapPanel.pm.heal[${JSON.stringify(proposal.key)}]?.accepted !== true`,
          ),
        ),
        true,
      );
      await page.eval(
        "document.querySelector('[data-fkey=\\\"wt:redo\\\"]').click()",
      );
      assert.equal(await until(() => page.eval(accepted)), true);
      await until(() =>
        page.eval(
          `FeatureMapPanel.pm.pending === 0 && window.__docs.pmHeal?.[${JSON.stringify(proposal.key)}]?.accepted === true`,
        ),
      );
      const savedDocuments = await page.eval(
        "JSON.parse(JSON.stringify(window.__docs))",
      );

      await page.goto(
        `${draftServer.url}/index.html?g6=local&l=${++loads}#workspace`,
      );
      assert.ok(await settled(), "the Workspace graph reloads");
      await page.eval(FAKE_DB("u1", true, "", savedDocuments));
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.canWrite && Object.keys(FeatureMapPanel.pm.loaded).length >= window.FMState.PM_COLLECTION_KINDS.length",
        ),
      );
      assert.equal(await page.eval(accepted), true);
    } finally {
      draftServer?.close();
      fs.writeFileSync(boardFile, originalBoard);
      fs.writeFileSync(bindingsFile, originalBindings);
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  },
);

wsTest(
  "workspace note commands append, persist and replay without duplicating text",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:export", ["shift"]);
    const append = async (value) => {
      await press("n");
      assert.ok(
        await until(() =>
          page.eval(
            "!!document.querySelector('#wsView [data-fkey=\"wm-text\"]')",
          ),
        ),
      );
      await page.eval(
        `(ta => { ta.value = ${JSON.stringify(value)}; })(document.querySelector('#wsView [data-fkey="wm-text"]'))`,
      );
      await page.eval(
        "document.querySelector('#wsView .g-pop button.btn').click()",
      );
    };
    await append("First observation");
    assert.ok(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.feat.export?.note === 'First observation'",
        ),
      ),
    );
    await append("Follow-up");
    assert.ok(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.feat.export?.note === 'First observation\\nFollow-up'",
        ),
      ),
    );
    await press("z", { mods: ["meta"] });
    assert.ok(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.feat.export?.note === 'First observation'",
        ),
      ),
      "undo reverts only the appended note",
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.ok(
      await until(() =>
        page.eval(
          "FeatureMapPanel.pm.feat.export?.note === 'First observation\\nFollow-up'",
        ),
      ),
      "redo restores the exact note",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "window.__writes.filter(x => x.name === 'pmFeatures' && x.v.note === 'First observation\\nFollow-up').length >= 2",
        ),
      ),
      "the appended note was persisted and replayed",
    );
  },
);

wsTest(
  "workspace relationship commands persist, replay and remove a directed link",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:settings", ["shift"]);
    await clickNode("f:deep-setting", ["shift"]);
    await press("x");
    assert.ok(
      await until(() =>
        page.eval("!!document.querySelector('#wsView .g-menu button')"),
      ),
    );
    await page.eval("document.querySelector('#wsView .g-menu button').click()");
    const links = () =>
      page.eval("FeatureMapPanel.pm.feat.settings?.links || []");
    assert.deepEqual(
      await until(() => links().then((items) => items.length === 1 && items)),
      [{ to: "deep-setting", kind: "needs" }],
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(
      await until(() => links().then((items) => items.length === 0 && items)),
      [],
      "undo clears the directed link",
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.deepEqual(
      await until(() => links().then((items) => items.length === 1 && items)),
      [{ to: "deep-setting", kind: "needs" }],
      "redo restores the link",
    );
    await clickNode("f:settings");
    assert.ok(
      await until(() =>
        page.eval(
          '!!document.querySelector(".ws-peek [data-fkey=\\"wpk-details\\"]")',
        ),
      ),
    );
    await page.eval(
      'document.querySelector(".ws-peek [data-fkey=\\"wpk-details\\"]").click()',
    );
    assert.ok(
      await until(() =>
        page.eval(
          '!document.getElementById("drawer").hidden && !!document.querySelector("#drawer .g-conn button[aria-label=\\"Remove this link\\"]")',
        ),
      ),
    );
    await page.eval(
      'document.querySelector("#drawer .g-conn button[aria-label=\\"Remove this link\\"]").click()',
    );
    assert.deepEqual(
      await until(() => links().then((items) => items.length === 0 && items)),
      [],
      "removing the relationship clears the directed link",
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(
      await until(() => links().then((items) => items.length === 1 && items)),
      [{ to: "deep-setting", kind: "needs" }],
      "undo restores the removed link",
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.deepEqual(
      await until(() => links().then((items) => items.length === 0 && items)),
      [],
      "redo removes the relationship again",
    );
  },
);

wsTest(
  "the automatic status label reads the saved condition without rewriting the record",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await page.eval(
      PUSH("pmFeatures", {
        export: {
          cond: "experimental",
          by: "u1",
          at: new Date().toISOString(),
        },
      }),
    );
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.pm.feat.export?.cond")),
      "experimental",
    );
    await page.eval(`(() => {
    const features = FeatureMapPanel.pm.feat;
    const original = features.export;
    let replacements = 0;
    Object.defineProperty(features, "export", {
      configurable: true,
      get: () => original,
      set: () => { replacements++; },
    });
    window.__statusReplacements = () => replacements;
  })()`);
    await clickNode("f:export");
    assert.match(
      await text('.ws-peek select[data-fkey="wpk-st"] option'),
      /From the map/,
    );
    assert.equal(
      await page.eval("window.__statusReplacements()"),
      0,
      "status projection never replaces PM records",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.cond"),
      "experimental",
    );
  },
);

wsTest(
  "undo keeps the command and avoids overwriting a newer remote decision",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:export", ["shift"]);
    await press("a");
    const saved = await until(() =>
      page.eval(`(() => {
    const write = window.__writes.find(w => w.name === 'pmFeatures' && w.id === 'export' && w.v.cond === 'approved');
    return write && FeatureMapPanel.pm.pending === 0 ? write : null;
  })()`),
    );
    assert.ok(
      saved,
      "approved decision is saved before another viewer edits it",
    );
    const remote = {
      cond: "decision",
      by: "u9",
      at: new Date(Date.parse(saved.v.at) + 60000).toISOString(),
      operationId: "remote-change",
    };
    await page.eval(PUSH("pmFeatures", { export: remote }));
    assert.equal(
      await until(() => page.eval("FeatureMapPanel.pm.feat.export?.cond")),
      "decision",
    );
    const writes = await page.eval(
      "window.__writes.filter(w => w.name === 'pmFeatures').length",
    );
    const before = await wsState("undo");
    await page.eval(
      "(() => { window.__conflictHistoryUpdates = 0; window.__unsubscribeConflict = FeatureMapPanel.workspaceHistory.subscribe(() => window.__conflictHistoryUpdates++); })()",
    );
    await press("z", { mods: ["meta"] });
    assert.equal(
      await page.eval(
        "window.__writes.filter(w => w.name === 'pmFeatures').length",
      ),
      writes,
      "conflict emits no stale write",
    );
    assert.deepEqual(
      await wsState("undo"),
      before,
      "undo remains available for review",
    );
    assert.equal(
      await page.eval("window.__conflictHistoryUpdates"),
      0,
      "conflicted undo leaves the canonical history untouched",
    );
    await page.eval("window.__unsubscribeConflict()");
    assert.equal(
      await page.eval("FeatureMapPanel.pm.feat.export.cond"),
      "decision",
    );
    assert.match(
      await until(() =>
        page.eval(
          "[...document.querySelectorAll('.toast')].map(e => e.textContent).find(t => /Can't undo/.test(t)) || ''",
        ),
      ),
      /Export.*changed/,
    );
  },
);

wsTest(
  "lists: a new list from the selection, then an exact order: move to a position, one place down, undo",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    for (const id of ["export", "breadcrumbs", "settings"])
      await clickNode("f:" + id, ["shift"]);
    await press("l");
    await until(() =>
      page.eval("!!document.querySelector('[data-fkey=\"wm-new\"]')"),
    );
    await page.eval(
      `(i => { i.focus(); i.value = 'Ship first'; })(document.querySelector('[data-fkey="wm-new"]'))`,
    );
    await press("Enter");
    const made = await until(() =>
      page.eval(
        "window.__writes.find(x => x.name === 'pmLists' && x.v.title === 'Ship first')",
      ),
    );
    assert.deepEqual(
      made.v.ids.slice().sort(),
      ["breadcrumbs", "export", "settings"],
      "the list holds the selection",
    );
    assert.equal(
      await wsState("list"),
      made.id,
      "the new list is the focused one",
    );
    const order = () =>
      page.eval(
        "[...document.querySelectorAll('.ws-order li')].map(li => li.dataset.id)",
      );
    const first = await until(() => order().then((o) => o.length === 3 && o));
    await press("Escape");
    await clickNode("f:" + first[2]);
    await press("p");
    await until(() =>
      page.eval("!!document.querySelector('[data-fkey=\"wm-pos\"]')"),
    );
    await page.eval(
      `(i => { i.focus(); i.value = '1'; })(document.querySelector('[data-fkey="wm-pos"]'))`,
    );
    await press("Enter");
    assert.deepEqual(
      await until(() => order().then((o) => o[0] === first[2] && o)),
      [first[2], first[0], first[1]],
    );
    await press("ArrowDown", { mods: ["alt"] });
    assert.deepEqual(
      await until(() => order().then((o) => o[1] === first[2] && o)),
      [first[0], first[2], first[1]],
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(
      await until(() => order().then((o) => o[0] === first[2] && o)),
      [first[2], first[0], first[1]],
      "undo restores the order before",
    );
    await until(() =>
      page.eval(`FeatureMapPanel.pm.pending === 0 &&
        !FeatureMapPanel.ws.busy && !FeatureMapPanel.ws.again &&
        !FeatureMapPanel.ws.themeDirty`),
    );
    await page.eval(
      "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
    );
    await settled();
    await page.eval(`(() => {
      const graph = FeatureMapPanel.wsGraph();
      window.__listRedraws = 0;
      ["updateScene", "updateNodeStyles"].forEach((method) => {
        const update = graph[method].bind(graph);
        graph[method] = (...args) => {
          window.__listRedraws++;
          return update(...args);
        };
      });
    })()`);
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:lists\"]').click()",
    );
    await page.eval(
      "(q => { q.value = 'Ship'; q.dispatchEvent(new Event('input')); })(document.querySelector('[data-fkey=wl-query]'))",
    );
    assert.equal(
      await page.eval(
        "document.querySelectorAll('#wsView .g-pop li:not([hidden]) button.pick').length",
      ),
      1,
      "search narrows the chooser",
    );
    assert.equal(
      await page.eval("window.__listRedraws"),
      0,
      "opening and searching the list picker does not redraw the graph",
    );
    await press("Enter");
    assert.deepEqual(
      (await wsState("sel")).sort(),
      ["breadcrumbs", "export", "settings"],
      "choosing a list selects its members",
    );
    assert.ok(
      await until(() =>
        page.eval("!!document.querySelector('[data-fkey=\"wb:Phase…\"]')"),
      ),
      "the bulk phase action renders for the selected list",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wb:Phase…\"]').click()",
    );
    await page.eval(
      "[...document.querySelectorAll('#wsView .g-menu button')].find(x => x.textContent === 'Later').click()",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "['export','breadcrumbs','settings'].every(id => FeatureMapPanel.pm.feat[id].phase === 'later')",
        ),
      ),
      "phase applies to the whole selection",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:lists\"]').click()",
    );
    await page.eval(
      "document.querySelector('#wsView .g-pop button[title=\"Delete the list\"]').click()",
    );
    assert.equal(
      await page.eval(
        "Object.values(FeatureMapPanel.pm.list).some(l => l.deleted)",
      ),
      false,
      "deletion takes confirmation",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:rail\"]').click()",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "!!document.querySelector('#wsView .g-pop button[data-confirm]')",
        ),
      ),
      "confirmation survives a workspace redraw",
    );
    await page.eval(
      "document.querySelector('#wsView .g-pop button[data-confirm]').click()",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "Object.values(FeatureMapPanel.pm.list).some(l => l.title === 'Ship first' && l.deleted)",
        ),
      ),
      "the list is deleted",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:undo\"]').click()",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "Object.values(FeatureMapPanel.pm.list).some(l => l.title === 'Ship first' && !l.deleted)",
        ),
      ),
      "undo restores the manual list",
    );
  },
);

wsTest(
  "workspace list membership persists manual and queue changes with undo and redo",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:export", ["shift"]);
    await clickNode("f:settings", ["shift"]);
    await press("l");
    assert.ok(
      await until(() =>
        page.eval("!!document.querySelector('[data-fkey=\"wm-new\"]')"),
      ),
    );
    await page.eval(
      "(i => { i.value = 'Team focus'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })(document.querySelector('[data-fkey=\"wm-new\"]'))",
    );
    const made = await until(() =>
      page.eval(
        "window.__writes.find(x => x.name === 'pmLists' && x.v.title === 'Team focus')",
      ),
    );
    assert.deepEqual(made.v.ids, ["export", "settings"]);
    await clickNode("f:breadcrumbs", ["shift"]);
    const chooseList = async (label) => {
      await press("l");
      assert.ok(
        await until(() =>
          page.eval(
            `!![...document.querySelectorAll('#wsView .g-menu button')].find(b => b.textContent.includes(${JSON.stringify(label)}))`,
          ),
        ),
      );
      await page.eval(
        `([...document.querySelectorAll('#wsView .g-menu button')].find(b => b.textContent.includes(${JSON.stringify(label)}))).click()`,
      );
    };
    const members = () =>
      page.eval(`FeatureMapPanel.pm.list[${JSON.stringify(made.id)}]?.ids`);
    await chooseList("Team focus");
    assert.deepEqual(
      await until(() => members().then((ids) => ids.length === 3 && ids)),
      ["export", "settings", "breadcrumbs"],
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(
      await until(() => members().then((ids) => ids.length === 2 && ids)),
      ["export", "settings"],
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.deepEqual(
      await until(() => members().then((ids) => ids.length === 3 && ids)),
      ["export", "settings", "breadcrumbs"],
    );

    await chooseList("Your queue");
    assert.ok(
      await until(() =>
        page.eval(
          "['export','settings','breadcrumbs'].every(id => Number.isFinite(FeatureMapPanel.pm.feat[id]?.rank))",
        ),
      ),
    );
    await press("z", { mods: ["meta"] });
    assert.ok(
      await until(() =>
        page.eval(
          "['export','settings','breadcrumbs'].every(id => FeatureMapPanel.pm.feat[id]?.rank == null)",
        ),
      ),
      "undo clears each new queue rank",
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.ok(
      await until(() =>
        page.eval(
          "['export','settings','breadcrumbs'].every(id => Number.isFinite(FeatureMapPanel.pm.feat[id]?.rank))",
        ),
      ),
      "redo restores the queue members",
    );

    await page.eval(
      "[...document.querySelectorAll('.ws-bar button')].find(b => b.textContent.includes('Remove from “Team focus”')).click()",
    );
    assert.deepEqual(
      await until(() => members().then((ids) => ids.length === 0 && ids)),
      [],
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(
      await until(() => members().then((ids) => ids.length === 3 && ids)),
      ["export", "settings", "breadcrumbs"],
    );
  },
);

wsTest(
  "workspace queue ordering persists rank changes and replays the original order",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    for (const id of ["export", "breadcrumbs", "settings"])
      await clickNode("f:" + id, ["shift"]);
    await press("l");
    assert.ok(
      await until(() =>
        page.eval(
          "!![...document.querySelectorAll('#wsView .g-menu button')].find(b => b.textContent.includes('Your queue'))",
        ),
      ),
    );
    await page.eval(
      "[...document.querySelectorAll('#wsView .g-menu button')].find(b => b.textContent.includes('Your queue')).click()",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "['export','breadcrumbs','settings'].every(id => Number.isFinite(FeatureMapPanel.pm.feat[id]?.rank))",
        ),
      ),
    );
    const rail = '[data-fkey="wl:smart:queue"]';
    if (
      !(await page.eval(`!!document.querySelector(${JSON.stringify(rail)})`))
    ) {
      await page.eval(
        "document.querySelector('[data-fkey=\"wt:rail\"]').click()",
      );
    }
    await page.eval(`document.querySelector(${JSON.stringify(rail)}).click()`);
    const order = () =>
      page.eval(
        "[...document.querySelectorAll('.ws-order li')].map(li => li.dataset.id)",
      );
    const initial = await until(() =>
      order().then((ids) => ids.length === 3 && ids),
    );
    await press("Escape");
    await clickNode("f:" + initial[2], ["shift"]);
    assert.deepEqual(await wsState("sel"), [initial[2]]);
    await press("t");
    const expected = [initial[2], initial[0], initial[1]];
    assert.deepEqual(
      await until(() => order().then((ids) => ids[0] === initial[2] && ids)),
      expected,
    );
    assert.deepEqual(
      await page.eval(
        "[...document.querySelectorAll('.ws-order li')].map(li => FeatureMapPanel.pm.feat[li.dataset.id].rank)",
      ),
      [1, 2, 3],
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(
      await until(() => order().then((ids) => ids[0] === initial[0] && ids)),
      initial,
    );
    await press("z", { mods: ["meta", "shift"] });
    assert.deepEqual(
      await until(() => order().then((ids) => ids[0] === initial[2] && ids)),
      expected,
    );
    assert.ok(
      await until(() =>
        page.eval(
          "window.__writes.filter(x => x.name === 'pmFeatures' && x.v.rank != null).length >= 6",
        ),
      ),
      "the reordered ranks are persisted",
    );
  },
);

wsTest(
  "workspace comment commands create distinct ideas and replay their fields",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    for (const id of ["export", "settings"])
      await clickNode("f:" + id, ["shift"]);
    await press("c");
    assert.ok(
      await until(() =>
        page.eval("!!document.querySelector('[data-fkey=\"wm-text\"]')"),
      ),
    );
    await page.eval(
      "(t => { t.value = 'Needs another review'; })(document.querySelector('[data-fkey=\"wm-text\"]'))",
    );
    await page.eval(
      "[...document.querySelectorAll('#wsView .g-new button')].find(b => b.textContent === 'Save').click()",
    );
    const ideas = () =>
      page.eval(
        "Object.entries(FeatureMapPanel.pm.idea).filter(([id, idea]) => idea.text === 'Needs another review').map(([id, idea]) => ({ id, f: idea.f, kind: idea.kind, done: idea.done, created: idea.created }))",
      );
    const created = await until(() =>
      ideas().then((rows) => rows.length === 2 && rows),
    );
    assert.deepEqual(created.map((row) => row.f).sort(), [
      "export",
      "settings",
    ]);
    assert.equal(new Set(created.map((row) => row.id)).size, 2);
    assert.ok(
      created.every(
        (row) =>
          row.kind &&
          row.done === false &&
          !Number.isNaN(Date.parse(row.created)),
      ),
    );
    await press("z", { mods: ["meta"] });
    assert.deepEqual(await until(() => ideas().then((rows) => rows)), []);
    await press("z", { mods: ["meta", "shift"] });
    assert.deepEqual(
      await until(() => ideas().then((rows) => rows.length === 2 && rows)),
      created,
    );
  },
);

wsTest(
  "layers: the same screen outlines its features without lines; lines between areas are off by default and say what they carry",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await press("3");
    assert.equal(
      await page.eval(
        "FeatureMapPanel.workspaceViewer.getState().layers === FeatureMapPanel.wsView.layers && Object.isFrozen(FeatureMapPanel.wsView.layers)",
      ),
      true,
      "workspace layers have one canonical immutable owner",
    );
    assert.equal(
      await page.eval(
        "FeatureMapPanel.workspaceViewer.getState().layers.screen",
      ),
      true,
      "keyboard layer toggles update Zustand",
    );
    await clickNode("f:export");
    assert.ok(
      await until(() =>
        states("f:breadcrumbs").then((x) => x.includes("mate")),
      ),
      "Breadcrumbs is on Export's board",
    );
    assert.equal(
      await page.eval("FeatureMapPanel.wsGraph().getEdges().length"),
      0,
      "and no line is drawn for it",
    );
    const screenMate = await at("f:breadcrumbs");
    await page.mouse("move", screenMate[0], screenMate[1]);
    assert.equal(
      await until(() =>
        page.eval(
          "document.querySelector('.ov-tip:not([hidden]) b')?.textContent",
        ),
      ),
      "Breadcrumbs",
      "screen mates remain hoverable while optional screen lines are hidden",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wsw:screenLines\"]').click()",
    );
    assert.ok(
      await until(() =>
        page.eval(
          "FeatureMapPanel.wsGraph().getEdges().some(e => e.data.layer === 'screen' && e.data.why[0].board)",
        ),
      ),
      "dotted screen lines are optional and name their board",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wsw:screenLines\"]').click()",
    );
    await press("Escape");
    await press("3");
    await new Promise((r) => setTimeout(r, 600)); // past the double-click window: the next click on Export is a new one
    // A link across areas, then the summary line between them, zoomed out.
    await clickNode("f:export", ["shift"]);
    await clickNode("f:settings", ["shift"]);
    await press("x");
    await until(() => page.eval("!!document.querySelector('.g-menu button')"));
    await page.eval("document.querySelector('.g-menu button').click()");
    await press("Escape");
    assert.equal(
      await page.eval(
        "FeatureMapPanel.wsGraph().getEdges().some(e => e.id.startsWith('ae:'))",
      ),
      false,
      "off by default",
    );
    await press("7");
    const ae = await until(() =>
      page.eval(
        "(e => e && e.data.label)(FeatureMapPanel.wsGraph().getEdges().find(e => e.id.startsWith('ae:')))",
      ),
    );
    assert.equal(ae, "1 need");
    await zoomOut();
    assert.ok(
      await until(() =>
        page.eval(
          "FeatureMapPanel.wsGraph().getEdges().filter(e => e.id.startsWith('ae:')).every(e => FeatureMapPanel.wsGraph().getElementStates(e.id).includes('lod'))",
        ),
      ),
      "shown when zoomed out",
    );
    const points = await page.eval(`(() => {
    const g = FeatureMapPanel.wsGraph(), edge = g.getEdges().find(e => e.data.kind === 'area' && e.data.layer === 'needs');
    const at = (t) => { const point = g.inspect.getPathPoint(edge.id, 'key', t); return point && g.canvasToClient(point); };
    return [0.35, 0.5, 0.65].map(t => {
      const [x,y] = at(t), [a,b] = at(t - 0.02), [c,d] = at(t + 0.02), length = Math.hypot(c-a,d-b);
      return [x + 4*(d-b)/length, y - 4*(c-a)/length];
    });
  })()`);
    let tooltip = "";
    for (const [x, y] of points) {
      await page.mouse("move", x, y);
      tooltip = await text(".ov-tip:not([hidden])");
      if (tooltip.includes("1 need")) break;
    }
    assert.match(
      tooltip,
      /1 need/,
      "the relationship can be inspected four pixels from the line",
    );
  },
);

uiTest(
  "a flow without a persona, or a step without a screen, never reads undefined",
  async () => {
    const cfg = LOAD(),
      file = path.join(cfg.__dir, cfg.plan, "flows.json"),
      before = fs.readFileSync(file, "utf8");
    fs.writeFileSync(
      file,
      JSON.stringify([
        {
          id: "bare",
          title: "Bare flow",
          steps: [
            { title: "Only a title" },
            { title: "Export", features: ["export"], play: ["export@1"] },
          ],
        },
      ]),
    );
    try {
      B.build(cfg);
      await open("", "flows");
      assert.ok(
        await until(() =>
          page.eval(
            "document.querySelectorAll('#flowDetail .fstep').length === 2",
          ),
        ),
      );
      assert.equal(await text("#flowDetail .eyebrow"), "User flow");
      assert.equal(
        await page.eval(
          "document.querySelectorAll('#flowDetail .where b').length",
        ),
        0,
        "no empty place label is left behind",
      );
      await open("", "f-export");
      await until(() => page.eval("!!document.querySelector('.dr-title')"));
      assert.match(await text("#drawer"), /Bare flow/);
      assert.doesNotMatch(
        await page.eval("document.body.textContent"),
        /undefined/,
      );
    } finally {
      fs.writeFileSync(file, before);
      B.build(cfg);
    }
  },
);

wsTest(
  "named flows isolate shared links and number steps without changing the other layers",
  async () => {
    const cfg = LOAD(),
      file = path.join(cfg.__dir, cfg.plan, "flows.json"),
      before = fs.readFileSync(file, "utf8");
    const flow = (id, ids) => ({
      id,
      title: id,
      goal: "Try the route",
      persona: "Reader",
      steps: ids.map((id) => ({ title: id, screen: "B1", features: [id] })),
    });
    fs.writeFileSync(
      file,
      JSON.stringify([
        flow("first", ["export", "breadcrumbs", "settings"]),
        flow("second", ["export", "breadcrumbs", "share-link"]),
        flow("phase-check", [
          "export",
          "breadcrumbs",
          "settings",
          "share-link",
          "deep-setting",
        ]),
      ]),
    );
    try {
      B.build(cfg);
      await wsOpen("workspace", true);
      await page.eval(
        "(s => { s.value = 'first'; s.dispatchEvent(new Event('change')); })(document.querySelector('[data-fkey=wflow]'))",
      );
      assert.ok(
        await until(() =>
          page.eval(
            "(g => g.getNode('f:settings').data.flowSteps[0] === 3 && !g.getNode('f:share-link').data.lit)(FeatureMapPanel.wsGraph())",
          ),
        ),
      );
      const sources = await page.eval(
        "FeatureMapPanel.wsGraph().getEdges().filter(e => e.data.layer === 'flow' && e.data.kind === 'rel').map(e => e.data.why.map(w => w.flow))",
      );
      assert.deepEqual(sources, [["first"], ["first"]]);
      await zoomOut();
      assert.ok(
        await page.eval(
          "FeatureMapPanel.wsGraph().getEdges().some(e => e.data.kind === 'area' && e.data.layer === 'flow')",
        ),
        "a chosen flow connects its areas by default",
      );
      await connectDb();
      await page.eval(
        PUSH("pmFeatures", {
          export: { links: [{ kind: "needs", to: "breadcrumbs" }] },
        }),
      );
      await press("7");
      const areaLayers = await until(() =>
        page.eval(
          "((layers) => layers.includes('needs') && layers)(FeatureMapPanel.wsGraph().getEdges().filter(e => e.data.kind === 'area' && [e.source, e.target].includes('a:Share') && [e.source, e.target].includes('a:Nav')).map(e => e.data.layer).sort())",
        ),
      );
      assert.deepEqual(
        areaLayers,
        ["flow", "needs"],
        "two relationship layers get separate lines between the same areas",
      );
      await press("1");
      assert.ok(
        await until(() =>
          page.eval(
            "FeatureMapPanel.wsGraph().getNode('f:share-link').data.lit && !FeatureMapPanel.wsGraph().getEdges().some(e => e.data.layer === 'flow')",
          ),
        ),
        "turning off Flow clears the highlight and edges",
      );
      assert.ok(
        await page.eval(
          "FeatureMapPanel.wsGraph().getEdges().some(e => e.data.layer === 'needs')",
        ),
        "the Needs layer stays visible",
      );
      assert.equal(
        await page.eval("document.querySelector('[data-fkey=wflow]').value"),
        "first",
        "the chooser remembers the flow",
      );
      await open("", "flows");
      await page.eval(`(() => {
      const pm = FeatureMapPanel.pm;
      pm.feat.export = { phase: "later" };
      pm.feat.settings = { phase: "later" };
      pm.feat["share-link"] = { phase: "future" };
      pm.feat["deep-setting"] = { phase: "-" };
      document.querySelector('[data-fkey="fl:phase-check"]').click();
    })()`);
      assert.match(await text("#flowList"), /Later/);
      const detail = await text("#flowDetail");
      assert.match(detail, /Possible from Later/);
      assert.match(detail, /because of Export, Settings/);
      assert.match(
        detail,
        /Also needs 2 features with no phase yet: Share link, Deep setting/,
      );
      const futurePhaseTitle =
        await page.eval(`Array.from(document.querySelectorAll("#flowDetail .fchip"))
      .find(chip => chip.textContent.includes("Share link"))?.title || ""`);
      assert.match(
        futurePhaseTitle,
        /phase future/,
        "unknown phases use the phase-title fallback",
      );
      const unphasedTitle =
        await page.eval(`Array.from(document.querySelectorAll("#flowDetail .fchip"))
      .find(chip => chip.textContent.includes("Deep setting"))?.title || ""`);
      assert.match(
        unphasedTitle,
        /not phased/,
        "the unphased marker has a readable title",
      );
      await page.eval(`(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: text => { window.__flowMarkdown = text; return Promise.resolve(); }
      } });
      document.querySelector("#flowDetail .fl-actions .btn:not(.primary)").click();
    })()`);
      assert.match(
        await page.eval("window.__flowMarkdown || ''"),
        /possible from Later/,
      );
      const markdown = await page.eval("window.__flowMarkdown || ''");
      assert.match(
        markdown,
        /^## phase-check\n\nReader · possible from Later · Proposed/,
      );
      assert.match(markdown, /1\. \*\*export\*\* \(B1 · /);
      assert.match(markdown, /Features: Export\. Design:/);
      assert.match(markdown, /#phase-check$/);
    } finally {
      fs.writeFileSync(file, before);
      B.build(cfg);
    }
  },
);

wsTest(
  "the Workspace key moves onto the stage when the list rail is hidden",
  async () => {
    await wsOpen("workspace", true);
    assert.equal(
      await page.eval("!!document.querySelector('.ws-rail > .ws-key')"),
      true,
      "the key starts under the lists",
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wt:rail\"]').click()",
    );
    assert.equal(
      await until(() =>
        page.eval(
          "!!document.querySelector('#wsStage > .ws-overlay > .ws-key')",
        ),
      ),
      true,
      "the key moves into the stage overlay",
    );
    const key = await page.eval(`(() => {
      const element = document.querySelector('#wsStage > .ws-overlay > .ws-key');
      const style = getComputedStyle(element);
      return { position: style.position, left: style.left, top: style.top, width: style.width };
    })()`);
    assert.deepEqual(key, {
      position: "absolute",
      left: "10px",
      top: "10px",
      width: "248px",
    });
  },
);

wsTest(
  "the key, under the lists, explains every mark for the level on screen; a status in it filters; folded, it stays folded",
  async () => {
    await wsOpen("workspace", true);
    assert.equal(
      await page.eval("!!document.querySelector('.ws-key .ws-key-row')"),
      true,
      "open at first",
    );
    const openSecs = () =>
      page.eval(
        "[...document.querySelectorAll('.ws-key-sh')].map(h => h.dataset.fkey.slice(4) + ':' + h.getAttribute('aria-expanded'))",
      );
    const lv = await page.eval("FeatureMapPanel.ws.level");
    assert.deepEqual(
      await openSecs(),
      lv === "micro"
        ? ["areas:false", "feats:true"]
        : ["areas:true", "feats:false"],
    );
    assert.equal(
      await page.eval(
        "!!document.querySelector('.ws-rail > .ws-key') && !document.querySelector('#wsStage .ws-key')",
      ),
      true,
      "under the lists, not over the graph",
    );
    await page.eval(`(() => {
      const store = FeatureMapPanel.stores.find(candidate => {
        const state = candidate.getState?.();
        return state && Object.hasOwn(state, "f") && Object.hasOwn(state, "only");
      });
      window.__featureFilterUpdates = [];
      window.__featureFilterUnsubscribe = store.subscribe(state => {
        window.__featureFilterUpdates.push([...state.f.cond]);
      });
    })()`);
    if (lv !== "micro") {
      await page.eval(
        "document.querySelector('[data-fkey=\"wks:feats\"]').click()",
      );
    }
    await page.eval(
      "document.querySelector('[data-fkey=\"wkf:decision\"]').click()",
    );
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureMapPanel.wsGraph().getNode('f:export').data.lit === false",
        ),
      ),
      true,
      "only features that need a decision stay lit",
    );
    assert.deepEqual(
      await page.eval("window.__featureFilterUpdates"),
      [["decision"]],
      "the filter store publishes the status selection",
    );
    assert.equal(
      await page.eval(
        "FeatureMapPanel.wsGraph().getNode('f:share-link').data.lit",
      ),
      true,
    );
    await page.eval(
      "document.querySelector('[data-fkey=\"wkf:decision\"]').click()",
    );
    assert.equal(
      await until(() =>
        page.eval(
          "FeatureMapPanel.wsGraph().getNode('f:export').data.lit === true",
        ),
      ),
      true,
      "a second click shows every feature again",
    );
    assert.deepEqual(
      await page.eval("window.__featureFilterUpdates"),
      [["decision"], []],
      "the filter store publishes the cleared status selection",
    );
    await page.eval("window.__featureFilterUnsubscribe?.()");
    await page.eval("document.querySelector('[data-fkey=\"wkey\"]').click()");
    assert.equal(
      await until(() =>
        page.eval("!document.querySelector('.ws-key .ws-key-row')"),
      ),
      true,
      "folded",
    );
    await wsOpen("workspace");
    assert.equal(
      await page.eval(
        "!document.querySelector('.ws-key .ws-key-row') && document.querySelector('.ws-key-h').getAttribute('aria-expanded')",
      ),
      "false",
      "still folded after a reload",
    );
  },
);

wsTest("a search dims the rest; filters wait behind their button", async () => {
  await wsOpen("workspace", true);
  await page.eval(
    `(q => { q.value = 'export'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
  );
  assert.equal(
    await until(() =>
      page.eval(
        "FeatureMapPanel.wsGraph().getNode('f:share-link').data.lit === false",
      ),
    ),
    true,
  );
  assert.equal(
    await page.eval("FeatureMapPanel.wsGraph().getNode('a:Nav').data.lit"),
    0,
  );
  await page.eval(
    `(q => { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
  );
  assert.equal(
    await page.eval("!!document.querySelector('#wsView .g-pop')"),
    false,
  );
  await press(".");
  assert.ok(
    await until(() =>
      page.eval(
        "!!document.querySelector('#wsView .g-pop [data-fkey^=\"f:cond:\"]')",
      ),
    ),
    "status is a filter",
  );
});

wsTest(
  "workspace viewer preferences default, normalize and persist independently",
  async () => {
    await wsOpen("workspace", true);
    const preferences = () =>
      page.eval(`(() => {
        const { layout, rail, lines, areaLinks, screenLines, key } = FeatureMapPanel.workspaceViewer.getState();
        return { layout, rail, lines, areaLinks, screenLines, key };
      })()`);

    assert.deepEqual(await preferences(), {
      layout: "force",
      rail: true,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
    });

    await page.eval(`localStorage.setItem("fmap-ui-acme-v2-ws", JSON.stringify({
      layout: "hierarchy", rail: false, lines: null, screenLines: null, key: null
    }))`);
    await open("?g6=local&l=" + ++loads, "workspace");
    assert.ok(
      await settled(),
      "the graph restores the saved viewer preferences",
    );
    assert.deepEqual(await preferences(), {
      layout: "hierarchy",
      rail: false,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
    });

    await press("6");
    await press("7");
    await press("3");
    await page.eval(
      "document.querySelectorAll('input[data-fkey]').forEach(e => { if (e.dataset.fkey === 'wsw:screenLines') e.click(); })",
    );
    await page.eval(
      "document.querySelectorAll('button[data-fkey]').forEach(e => { if (e.dataset.fkey === 'wkey') e.click(); })",
    );

    assert.deepEqual(await preferences(), {
      layout: "hierarchy",
      rail: false,
      lines: true,
      areaLinks: true,
      screenLines: true,
      key: false,
    });
    assert.deepEqual(
      await page.eval(`(() => {
        const { layout, rail, lines, areaLinks, screenLines, key } =
          JSON.parse(localStorage.getItem("fmap-ui-acme-v2-ws"));
        return { layout, rail, lines, areaLinks, screenLines, key };
      })()`),
      {
        layout: "hierarchy",
        rail: false,
        lines: true,
        areaLinks: true,
        screenLines: true,
        key: false,
      },
      "each viewer preference is saved without overwriting existing preferences",
    );

    await open("?g6=local&l=" + ++loads, "workspace");
    assert.ok(await settled(), "the graph reloads with the saved preferences");
    assert.deepEqual(await preferences(), {
      layout: "hierarchy",
      rail: false,
      lines: true,
      areaLinks: true,
      screenLines: true,
      key: false,
    });
  },
);

wsTest("the hierarchy layout gives each area a lane", async () => {
  await wsOpen("workspace", true);
  await page.eval(
    "(() => { window.__viewerLayoutEvents = []; window.__unsubscribeViewer = FeatureMapPanel.workspaceViewer.subscribe(s => window.__viewerLayoutEvents.push(s.layout)); })()",
  );
  await press("h");
  assert.equal(await page.eval("FeatureMapPanel.wsView.layout"), "hierarchy");
  assert.deepEqual(
    await page.eval("window.__viewerLayoutEvents"),
    ["hierarchy"],
    "the layout command publishes one store update",
  );
  assert.equal(
    await page.eval(
      "FeatureMapPanel.workspaceViewer.getState().layout === FeatureMapPanel.wsView.layout",
    ),
    true,
    "legacy layout reads the canonical value",
  );
  assert.equal(
    await page.eval(
      "JSON.parse(localStorage.getItem('fmap-ui-acme-v2-ws')).layout",
    ),
    "hierarchy",
    "layout persists under the historical key",
  );
  await page.eval("window.__unsubscribeViewer()");
  await until(() => page.eval("!FeatureMapPanel.ws.busy"));
  const boxes = await page.eval(
    "FeatureMapPanel.ws.boxes.map(({ a, x1, y1, x2, y2 }) => ({ a, x1, y1, x2, y2 }))",
  );
  assert.ok(boxes.length >= 2, "hierarchy contains multiple area territories");
  for (const box of boxes) {
    assert.ok(
      [box.x1, box.y1, box.x2, box.y2].every(Number.isFinite) &&
        box.x1 < box.x2 &&
        box.y1 < box.y2,
      `territory ${box.a} has valid bounds: ${JSON.stringify(box)}`,
    );
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j];
      assert.ok(
        a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1,
        `hierarchy territories ${a.a} and ${b.a} do not overlap: ${JSON.stringify([a, b])}`,
      );
    }
  const xs = await page.eval(
    "(g => ['export', 'breadcrumbs', 'settings'].map(id => g.getElementPosition('f:' + id)[0]))(FeatureMapPanel.wsGraph())",
  );
  assert.ok(
    xs[0] !== xs[1] && xs[1] !== xs[2],
    "Share, Nav and Core in separate lanes: " + xs,
  );
});

wsTest(
  "when the graph library cannot load, the workspace says so and points to the other views",
  async () => {
    const dist = path.join(root, "feature-map", "dist"),
      f = path.join(dist, "g6.min.js"),
      away = f + ".away";
    fs.renameSync(f, away);
    try {
      await open("?g6=local&l=" + ++loads, "workspace");
      assert.match(
        await until(() =>
          page
            .eval(
              "(s => s && !s.hidden && s.textContent)(document.getElementById('wsState'))",
            )
            .then((t) => /could not load/.test(t || "") && t),
        ),
        /could not load/,
      );
      page.errors.length = 0;
    } finally {
      fs.renameSync(away, f);
    }
  },
);

uiTest(
  "in the project's language: the interface is translated, counts with their plural forms",
  async () => {
    const proj = JSON.parse(fs.readFileSync(PROJ, "utf8"));
    const cfg = LOAD(),
      flowsFile = path.join(cfg.__dir, cfg.plan, "flows.json"),
      flows = fs.readFileSync(flowsFile, "utf8");
    fs.writeFileSync(PROJ, JSON.stringify({ ...proj, language: "ru" }));
    fs.writeFileSync(
      flowsFile,
      JSON.stringify([
        {
          id: "phase-check",
          title: "phase-check",
          goal: "Try the route",
          persona: "Reader",
          steps: ["export", "breadcrumbs", "settings", "deep-setting"].map(
            (id) => ({ title: id, screen: "B1", features: [id] }),
          ),
        },
      ]),
    );
    try {
      B.build(LOAD());
      await open();
      assert.equal(
        await until(() =>
          page.eval(
            "(t => t === 'Функции' && t)(document.querySelector('[data-view=features]').firstChild.textContent.trim())",
          ),
        ),
        "Функции",
      );
      assert.equal(
        await page.eval("document.getElementById('count').textContent"),
        "7 из 7 функций",
      );
      assert.equal(
        await page.eval("document.getElementById('sync').textContent.trim()"),
        "Не подключено",
      );
      assert.equal(await page.eval("document.documentElement.lang"), "ru");
      assert.equal(
        await page.eval(
          "FeatureMapI18n.tr('1 feature changed · 2 boards updated')",
        ),
        "1 функция изменилась · 2 макета обновлены",
      );
      assert.equal(
        await page.eval("FeatureMapI18n.tr('5 features')"),
        "5 функций",
      );
      assert.deepEqual(
        await page.eval(`({
          bound: [1, 2, 5, 21].map((n) => FeatureMapI18n.tr(n + " bound")),
          walkthrough: [1, 2, 5].map((n) => FeatureMapI18n.tr(n + " walkthrough" + (n === 1 ? "" : "s"))),
          notBound: FeatureMapI18n.tr("Not bound"),
          openInClaude: FeatureMapI18n.tr("Open in Claude"),
          featureButton: FeatureMapI18n.tr("Show the 2 features drawn on Home"),
        })`),
        {
          bound: [
            "1 привязанный элемент",
            "2 привязанных элемента",
            "5 привязанных элементов",
            "21 привязанный элемент",
          ],
          walkthrough: [
            "1 проход по шагам",
            "2 прохода по шагам",
            "5 проходов по шагам",
          ],
          notBound: "Нет привязки",
          openInClaude: "Открыть в Claude",
          featureButton: "Показать 2 функции на макете Home",
        },
      );
      // Interface text only: group headers carry the project's own area names, and brand names stay as they are.
      const left = await page.eval(
        "[...document.querySelectorAll('header .nav a, .bar button, .bar label, th button:not(.gbtn), .rd-chip, #sync')].map(e => e.textContent.replace(/Markdown|Sheets|Excel|Claude/g, '').trim()).filter(t => /[A-Za-z]{3}/.test(t))",
      );
      assert.deepEqual(left, [], "no English left in the main controls");
      await open("", "overview");
      const ov = await page.eval(
        "[...document.querySelectorAll('#fhead button, #fhead label, .ov-key, .ov-title, .ov-sub, .ov-hint, .ov-corner, .ov-tip')].map(e => e.textContent.replace(/MVP|verified everywhere/gi, '').trim()).filter(t => /[A-Za-z]{3}/.test(t))",
      );
      assert.deepEqual(
        ov,
        [],
        "no English left on the overview (the project's own phase names and words stay as written)",
      );
      assert.equal(
        await text(".ov-title"),
        "7 функций в 3 разделах, на 2 этапах",
      );
      await open("", "graph");
      const gr = await page.eval(
        "[...document.querySelectorAll('#fhead button, .g-legend .ov-key, .g-sum, .g-layer, .g-hint, #ovCtl button')].map(e => e.textContent.replace(/MVP|verified everywhere|Enter|Shift|Esc|Alt/g, '').trim()).filter(t => /[A-Za-z]{3}/.test(t))",
      );
      assert.deepEqual(gr, [], "no English left on the graph");
      // Counts, hints and lead-ins are the interface's; names of features, boards and phases stay as written.
      await open("", "table");
      await page.eval(
        "document.querySelector('tr.fr[data-id=\"share-link\"] .fname').click()",
      );
      assert.deepEqual(
        await until(() =>
          page.eval(
            "(v => v.length === 2 && v)([...document.querySelectorAll('#drawer .vlist small')].map(e => e.textContent))",
          ),
        ),
        ["B1 · Export · 1 элемент", "B2 · Share · 1 элемент"],
      );
      await open("", "flows");
      await page.eval(`(() => {
        const pm = FeatureMapPanel.pm;
        for (const id of ["export", "settings"]) pm.feat[id] = { phase: "later" };
        pm.feat["deep-setting"] = { phase: "-" };
        document.querySelector('[data-fkey="fl:phase-check"]').click();
      })()`);
      assert.match(
        await text("#flowDetail .dr-pills"),
        /^Возможен с этапа Later\s*из-за Export, Settings/,
      );
      assert.equal(
        await text("#flowDetail .fl-head .note-box"),
        "Также нужна 1 функция без этапа: Deep setting.",
      );
      await open("", "roadmap");
      const hints = () =>
        page.eval(
          "['rmHint', 'roadmap-keyboard-help'].map(id => document.getElementById(id).textContent)",
        );
      const english = (list) => list.filter((t) => /[A-Za-z]{3}/.test(t));
      assert.deepEqual(
        english(
          (await hints()).map((t) => t.replace(/Claude|Enter|Escape/g, "")),
        ),
        [],
      );
      await connectDb();
      assert.deepEqual(
        english((await hints()).map((t) => t.replace(/Enter|Escape/g, ""))),
        [],
      );
      assert.deepEqual(
        english(
          await page.eval(`[
            "Moving features between phases needs edit access to this page.",
            "Phase inferred by Claude; the roadmap does not name it",
          ].map((t) => FeatureMapI18n.tr(t).replace("Claude", ""))`),
        ),
        [],
      );
      if (G6_OK) {
        await open("?g6=local&l=" + ++loads, "workspace");
        await until(
          () => page.eval("(w => w.drawn && !w.busy)(FeatureMapPanel.ws)"),
          15000,
        );
        const wk = await page.eval(
          "[...document.querySelectorAll('.ws-top button, .ws-rail h3, .ws-rail .linkbtn, .ws-key-row .lab, .ws-key-sh, .ws-key-h, #ovCtl button')].map(e => e.textContent.replace(/MVP|verified everywhere|Enter|Shift|Esc|Alt|⌘Z/g, '').trim()).filter(t => /[A-Za-z]{3}/.test(t))",
        );
        assert.deepEqual(wk, [], "no English left in the workspace's controls");
      }
    } finally {
      fs.writeFileSync(PROJ, JSON.stringify(proj));
      fs.writeFileSync(flowsFile, flows);
      B.build(LOAD());
    }
  },
);

uiTest(
  "a refused save puts the table's and the drawer's controls back to the saved value",
  async () => {
    await open();
    await page.eval(
      FAKE_DB("u1", true, "", {
        pmFeatures: {
          export: {
            priority: "could",
            phase: "mvp",
            by: "u9",
            at: new Date(1e12).toISOString(),
            operationId: "o1",
          },
        },
      }),
    );
    const choose = (select, value) =>
      page.eval(
        `(s => { s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event("change", { bubbles: true })); })(${select})`,
      );
    const refuseNext = () =>
      page.eval(
        "(window.__failedWrites.length = 0, window.__failNextWriteCode = 'invalid_argument')",
      );
    const refused = () =>
      until(() =>
        page.eval(
          "window.__failedWrites.length > 0 && FeatureMapPanel.pm.pending === 0",
        ),
      );

    const priority = `document.querySelector('select[aria-label="Priority for Export"]')`;
    assert.ok(await until(() => page.eval(`${priority}?.value === "could"`)));
    await refuseNext();
    await choose(priority, "must");
    assert.ok(await refused());
    assert.ok(
      await until(() => page.eval(`${priority}?.value === "could"`)),
      "the table shows the saved priority again",
    );

    await page.eval(
      `document.querySelector('tr.fr[data-id="export"] .fname').click()`,
    );
    const phase = "document.getElementById('dr-phase')";
    assert.ok(await until(() => page.eval(`${phase}?.value === "mvp"`)));
    await refuseNext();
    await choose(phase, "later");
    assert.ok(await refused());
    assert.ok(
      await until(() => page.eval(`${phase}?.value === "mvp"`)),
      "the drawer shows the saved phase again",
    );
  },
);

wsTest(
  "a note typed just before its drawer closes is saved at once",
  async () => {
    await wsOpen("workspace", true);
    await connectDb();
    await clickNode("f:share-link");
    await press("Enter");
    const add = `document.querySelector('[data-fkey="an:vari:share-link"]')`;
    const note = `document.querySelector('[data-fkey="ta:vari:share-link"]')`;
    assert.ok(await until(() => page.eval(`!!${add}`)));
    await page.eval(`${add}.click()`);
    assert.ok(
      await until(() => page.eval(`document.activeElement === ${note}`)),
    );
    // One task, so nothing scheduled for after the next paint can run in between: that is how closing the page would lose it.
    const now = await page.eval(`(() => {
      const field = ${note};
      field.blur();
      field.value = "typed and closed";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      const before = FeatureMapPanel.pm.vari["share-link"]?.why ?? "";
      document.querySelector('[data-fkey="dr-close"]').click();
      return { before, after: FeatureMapPanel.pm.vari["share-link"]?.why ?? "", closed: !${note} };
    })()`);
    assert.deepEqual(now, {
      before: "",
      after: "typed and closed",
      closed: true,
    });
    assert.equal(
      await until(() =>
        page.eval("window.__docs.pmVariants?.['share-link']?.why"),
      ),
      "typed and closed",
    );
  },
);

uiTest("moving a feature in the queue keeps the keyboard on it", async () => {
  await open("", "graph");
  await page.eval(FAKE_DB("u1", true));
  await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
  for (const id of ["export", "breadcrumbs", "settings"])
    await page.eval(PD(`.g-n[data-id="${id}"]`, { shiftKey: true }));
  await page.eval(KEY("t"));
  await page.eval(KEY("Escape"));
  const order = () =>
    page.eval(
      "[...document.querySelectorAll('.g-q li')].map(li => li.dataset.id).join()",
    );
  assert.ok(
    await until(() =>
      order().then((ids) => ids === "export,breadcrumbs,settings"),
    ),
  );
  await page.eval(PD('.g-n[data-id="settings"]'));
  await page.eval(`document.querySelector('[data-fkey="q:settings"]').focus()`);
  await page.eval(KEY("ArrowUp", { altKey: true }));
  assert.ok(
    await until(() =>
      order().then((ids) => ids === "export,settings,breadcrumbs"),
    ),
  );
  assert.equal(
    await page.eval("document.activeElement.dataset.fkey"),
    "q:settings",
  );
});

/** Redraws the open drawer the way a teammate's saved change does. */
const redrawDrawer = async () => {
  await page.eval(
    "(window.__drawn = document.querySelector('#drawer .dr-top'), FeatureMapPanel.writeForTest('feat', 'breadcrumbs', { priority: FeatureMapPanel.pm.feat.breadcrumbs?.priority === 'must' ? 'could' : 'must' }))",
  );
  assert.ok(
    await until(() =>
      page.eval(
        "window.__drawn !== document.querySelector('#drawer .dr-top') && FeatureMapPanel.pm.pending === 0",
      ),
    ),
    "the drawer was drawn again",
  );
};

uiTest(
  "a redrawn feature drawer keeps the keyboard on the same control",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    await page.eval(KEY("j"));
    await page.eval("document.activeElement.blur()");
    await page.eval(KEY("o"));
    const onTitle = () =>
      page.eval("document.activeElement.classList.contains('dr-title')");
    assert.ok(await onTitle(), "opening puts the keyboard on the heading");
    await redrawDrawer();
    assert.ok(await onTitle(), "the heading keeps it");

    const controls =
      "[...document.querySelectorAll('#drawer :is(button, a[href], input, select, textarea, summary)')].filter(e => !e.disabled && e.offsetParent && !e.closest('.dr-prev'))";
    const checked = new Set();
    for (const id of await page.eval(
      "[...document.querySelectorAll('tr.fr')].map(row => row.dataset.id)",
    )) {
      await page.eval(`location.hash = "f-${id}"`);
      await until(() => page.eval(`FeatureMapPanel.state.drawer === "${id}"`));
      for (const tab of ["overview", "work"]) {
        await page.eval(
          `document.querySelector('[data-fkey="dt:${tab}"]')?.click()`,
        );
        const kinds = await page.eval(
          `${controls}.map(e => e.tagName + "." + e.className + " " + (e.dataset.fkey || e.getAttribute("aria-label") || e.textContent).split(":")[0])`,
        );
        for (const [index, kind] of kinds.entries()) {
          if (checked.has(kind)) continue;
          checked.add(kind);
          await page.eval(`${controls}[${index}].focus()`);
          await redrawDrawer();
          assert.equal(
            await page.eval(`${controls}.indexOf(document.activeElement)`),
            index,
            `${kind} on ${id} keeps the keyboard`,
          );
        }
      }
    }
    assert.ok(checked.size > 12, `only ${checked.size} controls checked`);
  },
);

uiTest(
  "a redrawn feature drawer keeps the cursor in the note being typed",
  async () => {
    await open();
    await page.eval(FAKE_DB("u1", true));
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    await page.eval("location.hash = 'f-export'");
    const note = `document.querySelector('[data-fkey="ta:feat:export"]')`;
    assert.ok(await until(() => page.eval(`!!${note}`)));
    await page.eval(
      `(${note}.focus(), document.execCommand("insertText", false, "one three"), ${note}.setSelectionRange(4, 4))`,
    );
    await redrawDrawer();
    await page.eval(`document.execCommand("insertText", false, "two ")`);
    assert.equal(await page.eval(`${note}.value`), "one two three");
  },
);

uiTest(
  "deleting a feature's note with the keyboard takes two presses and leaves the keyboard in the drawer",
  async () => {
    await open();
    await page.eval(
      FAKE_DB("u1", true, "", {
        pmIdeas: {
          i1: {
            f: "export",
            kind: "idea",
            text: "Try a shorter name",
            by: "u1",
            at: new Date(1e12).toISOString(),
            operationId: "o1",
          },
        },
      }),
    );
    await until(() => page.eval("FeatureMapPanel.pm.canWrite"));
    await page.eval("location.hash = 'f-export'");
    await until(() =>
      page.eval(`!!document.querySelector('[data-fkey="dt:work"]')`),
    );
    await page.eval(`document.querySelector('[data-fkey="dt:work"]').click()`);
    const remove = "document.querySelector('#drawer .idea .danger')";
    assert.ok(await until(() => page.eval(`!!${remove}`)));
    await page.eval(`(${remove}.focus(), ${remove}.click())`);
    assert.equal(
      await page.eval("document.activeElement.textContent"),
      "Delete for good?",
    );
    await page.eval("document.activeElement.click()");
    assert.ok(await until(() => page.eval(`!${remove}`)));
    assert.ok(
      await page.eval("document.activeElement.classList.contains('dr-title')"),
      "the heading takes the keyboard when its control is gone",
    );
  },
);
