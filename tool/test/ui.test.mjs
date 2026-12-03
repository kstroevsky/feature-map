// The map as people use it, in a headless Chrome: a small project set up with this copy of the tool
// (init, bind, build), served locally, with a fake database standing in for the artifact's.
// Run: node --test --test-timeout=60000 tool/test/ui.test.mjs   (skipped when no Chrome is found; set CHROME_PATH)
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

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = findChrome();
const skip = !CHROME && "no Chrome or Chromium found (set CHROME_PATH)";

const BOARD = `<!doctype html><html><head><title>b1</title></head><body>
<h2>Export</h2>
<button id="go" onclick="document.getElementById('st').textContent='Exported'">Export now</button>
<p id="st">Not yet</p>
<nav aria-label="Breadcrumb">Library / Session</nav>
<button class="copy">Copy link</button>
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
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

let root, srv, page, LOAD, PROJ;

function fixture() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-ui-"));
  B.init("feature-map", { name: "Acme", canvases: [{ id: "app", url: "https://example.invalid/app" }], root, phases: ["MVP", "Later"], current: "MVP" });
  fs.mkdirSync(path.join(root, "design"));
  fs.writeFileSync(path.join(root, "design", "Board.html"), BOARD);
  fs.writeFileSync(path.join(root, "design", "Board2.html"), BOARD2);
  fs.writeFileSync(path.join(root, "design", "Board3.html"), BOARD3);
  fs.writeFileSync(path.join(root, "design", "Board4.html"), BOARD4);
  fs.mkdirSync(path.join(root, "shots"));
  fs.writeFileSync(path.join(root, "shots", "home.png"), PNG);
  fs.writeFileSync(path.join(root, "shots", "regions.json"), JSON.stringify({ "home.png": { title: "Home · iPhone", w: 390, h: 844, regions: [{ id: "save", label: "Save", x: 20, y: 700, w: 120, h: 44 }] } }));
  const cfgFile = path.join(root, JSON.parse(fs.readFileSync(path.join(root, ".feature-map.json"), "utf8")).config);
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases = [{ id: "app", title: "App", kind: "html", dir: "../design", url: "https://example.invalid/app",
    boards: [{ file: "Board.html", title: "B1 · Export", w: 900, h: 600 }, { file: "Board2.html", title: "B2 · Share", w: 900, h: 600 }, { file: "Board3.html", title: "B3 · Settings", w: 3200, h: 2400 },
      { file: "Board4.html", title: "B4 · Tabs", w: 900, h: 600, views: [{ id: "second", title: "Second tab", click: '[data-tab="second"]' }] }] },
    { id: "ios", title: "iOS screens", kind: "images", dir: "../shots" }];
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  fs.writeFileSync(path.join(path.dirname(cfgFile), cfg.features.file), JSON.stringify([
    { name: "Export", area: "Share", phase: "mvp", status: "drawn", desc: "Export the session.", src: "B1" },
    { name: "Breadcrumbs", area: "Nav", phase: "mvp", status: "drawn" },
    { name: "Share link", area: "Share", phase: "mvp", status: "drawn" },
    { name: "Settings", area: "Core", phase: "mvp", status: "drawn" },
    { name: "Fast with long sessions", area: "Core", phase: "mvp", quality: true },
    { name: "Deep setting", area: "Core", phase: "mvp", status: "drawn" },
    { name: "Save on the phone", area: "Core", phase: "mvp", status: "drawn" }
  ]));
  const load = () => { const c = JSON.parse(fs.readFileSync(cfgFile, "utf8")); c.__dir = path.dirname(cfgFile); c.__file = cfgFile; return c; };
  const projFile = path.join(path.dirname(cfgFile), "product", "project.json");
  LOAD = load; PROJ = projFile;
  B.bindRule(load(), "Board.html", { text: "Export now" }, ["export:1"]);
  B.bindRule(load(), "Board.html", { attr: 'id="st"' }, ["export:2"]);
  B.bindRule(load(), "Board.html", { text: "Library / Session" }, ["breadcrumbs"]);
  B.bindRule(load(), "Board.html", { text: "Copy link" }, ["share-link"]);
  B.bindRule(load(), "Board2.html", { attr: 'class="share"' }, ["share-link"]);
  B.bindRule(load(), "Board3.html", { text: "Open settings" }, ["settings:1"]);
  B.bindRule(load(), "Board3.html", { text: "Layout is kept per person" }, ["settings:2"]);
  B.bindRule(load(), "Board4.html", { text: "Deep setting", view: "second" }, ["deep-setting"]);
  B.bindRule(load(), "home.png", { attr: 'data-region="save"' }, ["save-on-the-phone"]);
  B.markVariant(load(), "share-link", { board: "Board.html", variant: "copy", title: "Copy a link" });
  B.markVariant(load(), "share-link", { board: "Board2.html", variant: "sheet", title: "Share sheet" });
  // Two platforms, and what a test run found: Export works on iOS; Breadcrumbs does not.
  const proj = JSON.parse(fs.readFileSync(projFile, "utf8"));
  fs.writeFileSync(projFile, JSON.stringify({ ...proj, platforms: [{ k: "ios", t: "iOS" }, { k: "android", t: "Android" }], readyText: "verified everywhere" }));
  fs.mkdirSync(path.join(path.dirname(cfgFile), "log"), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(cfgFile), "log", "checks.json"), JSON.stringify({ runs: [], status: { export: { ios: { v: "works", build: "142", date: "2026-12-03" } }, breadcrumbs: { ios: { v: "fails", build: "142", note: "Back goes to Library" } } } }));
  fs.writeFileSync(path.join(path.dirname(cfgFile), "log", "issues.json"), JSON.stringify({ byFeature: { export: [{ number: 12, title: "Export button misaligned", state: "open", url: "https://github.com/o/r/issues/12" }] } }));
  fs.writeFileSync(path.join(path.dirname(cfgFile), "log", "parity.json"), JSON.stringify({ byFeature: { breadcrumbs: { state: "different", note: "PR-24: crumbs become tabs", ref: "Library / Session crumbs" } } }));
  B.build(load());   // the change log's baseline
  fs.writeFileSync(path.join(root, "design", "Board.html"), BOARD.replace('<button id="go"', '<button id="go" class="primary"'));
  const r = B.build(load());
  assert.deepEqual(r.news && r.news.changed, ["export"], "the second build records Export as changed");
  return path.join(root, "feature-map", "dist");
}

/**
 * The page's fake database. Collections answer snapshots (and keep the callback, so a test can play another
 * person's change); writes are recorded, or refused with `refuse`; `docs` seeds documents `get` answers.
 */
const FAKE_DB = (uid, can, refuse = "", docs = {}) => `(() => {
  window.__writes = []; window.__cbs = {}; window.__docs = ${JSON.stringify(docs)};
  const db = { collection(name) { return {
    onSnapshot(cb) { (window.__cbs[name] = window.__cbs[name] || []).push(cb); setTimeout(() => cb({ docs: [], metadata: { fromCache: false } }), 5); return () => {}; },
    doc(id) { return {
      set(v) { window.__writes.push({ name, id, v }); return ${refuse ? `Promise.reject({ code: ${JSON.stringify(refuse)} })` : "Promise.resolve()"}; },
      get() { const d = (window.__docs[name] || {})[id]; return Promise.resolve({ exists: !!d, data: () => d }); }
    }; }
  }; } };
  const user = { id: async () => ${JSON.stringify(uid)}, can: async () => ${can}, profiles: async () => ({ u9: { name: "Anna" } }) };
  return window.FeatureMapPanel.connectWith(db, user);
})()`;
/** Plays a snapshot of one collection into the page, as if someone else had changed it. */
const PUSH = (name, docs) => `window.__cbs[${JSON.stringify(name)}].forEach(cb => cb({ docs: Object.entries(${JSON.stringify(docs)}).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: false } }))`;

async function until(fn, ms = 8000) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return v; await new Promise((r) => setTimeout(r, 100)); } }
async function open(query = "") { await page.goto(`${srv.url}/index.html${query}`); await until(() => page.eval("!!document.getElementById('count').textContent")); }
const text = (sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ""`);
const syncText = () => page.eval("document.getElementById('sync').textContent");
const pickPriority = (name) => page.eval(`(() => { const s = document.querySelector('select[aria-label="Priority for ${name}"]'); s.value = [...s.options].map(o => o.value).find(Boolean); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);

/** A test with a fresh clock, no errors left over, and a screenshot when it fails. */
function uiTest(name, body) {
  test(name, { skip }, async () => {
    page.errors.length = 0;
    await page.clockOffset(0);
    try { await body(); assert.deepEqual(page.errors, [], "no errors in the page"); }
    catch (e) { try { await page.screenshot(path.join(here, ".artifacts", name.replace(/[^a-z0-9]+/gi, "-").slice(0, 80) + ".png")); } catch { /* best effort */ } throw e; }
  });
}

before(async () => {
  if (skip) return;
  srv = await serve(fixture());
  page = await launch(CHROME);
});
after(async () => { if (page) await page.close(); if (srv) srv.close(); if (root) fs.rmSync(root, { recursive: true, force: true }); });

uiTest("on its own, the page loads with the right counts", async () => {
  await open();
  assert.equal(await text("#count"), "7 of 7 features");
  assert.match(await syncText(), /Not connected/);
  const q = await page.eval(`document.querySelector('tr.fr[data-id="fast-with-long-sessions"]').innerText`);
  assert.match(q, /Quality/); assert.match(q, /Not a screen/);
  assert.equal(await text('[data-fkey="rc:undesigned"] b'), "0", "a quality is not counted as not designed");
});

uiTest("each status says where it comes from", async () => {
  await open();
  assert.match(await page.eval(`document.querySelector('tr.fr[data-id="export"] .st').title`), /from a walkthrough on B1 · Export/);
  assert.match(await page.eval(`document.querySelector('tr.fr[data-id="breadcrumbs"] .st').title`), /from the feature list, and the designs agree \(elements outlined on B1 · Export\)/);
});

uiTest("a walkthrough presses the design's own button", async () => {
  await open();
  await page.eval("FeatureBind.open('export')");
  await until(() => page.eval("(FeatureBind.state() || {}).ready"));
  await page.eval("[...document.querySelectorAll('button')].find(b => /Play walkthrough/.test(b.textContent)).click()");
  const done = await until(() => page.eval(`[...document.querySelectorAll('iframe')].map(f => f.contentDocument && f.contentDocument.getElementById('st')).filter(Boolean).some(e => e.textContent === 'Exported')`), 10000);
  assert.equal(done, true);
});

uiTest("on a big board, a walkthrough zooms to each step", async () => {
  await open();
  await page.eval("FeatureBind.open('settings')");
  await until(() => page.eval("(FeatureBind.state() || {}).ready"));
  const whole = await page.eval("FeatureBind.state().scale");
  await page.eval("[...document.querySelectorAll('button')].find(b => /Play walkthrough/.test(b.textContent)).click()");
  const st = await until(() => page.eval("(s => s && s.zoomed && s.step === 0 && s)(FeatureBind.state())"));
  assert.ok(st && st.scale > whole * 2, `zoomed from ${whole} to ${st && st.scale}`);
});

uiTest("two ways of drawing a feature show side by side", async () => {
  await open();
  await page.eval("FeatureBind.open('share-link', { compare: true })");
  assert.equal(await until(() => page.eval("document.querySelectorAll('.fb-pane').length === 2")), true);
});

uiTest("a call is saved with who and when, and the change trail keeps what it replaced", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true));
  await until(() => page.eval(`!!document.querySelector('select[aria-label="Priority for Export"]')`));
  await pickPriority("Export");
  const w = await until(() => page.eval("window.__writes.find(x => x.name === 'pmFeatures' && x.id === 'export')"));
  assert.ok(w && w.v.priority && w.v.by === "u1" && !Number.isNaN(Date.parse(w.v.at)));
  const log = await page.eval("window.__writes.find(x => x.name === 'pmLog')");
  assert.equal(log.v.kind, "feat"); assert.equal(log.v.id, "export"); assert.equal(log.v.prev, null); assert.ok(log.v.patch.priority);
  assert.match(await until(() => page.eval("/saved/i.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent")), /saved/i);
});

uiTest("when someone else changes what you just changed, the page says so", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true));
  await until(() => page.eval(`!!document.querySelector('select[aria-label="Priority for Export"]')`));
  await pickPriority("Export");
  await until(() => page.eval("window.__writes.some(x => x.name === 'pmFeatures')"));
  await page.eval(PUSH("pmFeatures", { export: { priority: "could", by: "u9", at: new Date(Date.now() + 60000).toISOString() } }));
  assert.match(await until(() => page.eval("[...document.querySelectorAll('.toast, [role=status]')].map(e => e.textContent).find(t => /after you/.test(t)) || ''")), /“Export” after you/);
});

uiTest("a feature reads as Claude's draft until someone confirms it", async () => {
  await open();
  await page.eval(FAKE_DB("u1", true));
  await page.eval("FeatureMapPanel.state && 0");
  await page.eval(`document.querySelector('tr.fr[data-id="export"] .fname').click()`);
  assert.match(await until(() => page.eval("(document.querySelector('.prov') || {}).textContent || ''")), /Drafted by Claude from B1/);
  await page.eval(`document.querySelector('[data-fkey="confirm:export"]').click()`);
  const w = await until(() => page.eval("window.__writes.find(x => x.name === 'pmFeatures' && x.v.confirmed)"));
  assert.equal(w.v.confirmedBy, "u1");
  assert.match(await until(() => page.eval("(t => /Confirmed/.test(t) && t)((document.querySelector('.prov') || {}).textContent || '')")), /Confirmed/);
});

uiTest("without edit access nothing can be changed; a refused save turns the page view-only", async () => {
  await open();
  await page.eval(FAKE_DB("u2", false));
  assert.match(await until(() => page.eval("/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent")), /View only/);
  assert.equal(await page.eval(`!!document.querySelector('select[aria-label^="Priority for"]')`), false);
  await open();
  await page.eval(FAKE_DB("u3", true, "invalid_argument"));
  await until(() => page.eval(`!!document.querySelector('select[aria-label="Priority for Export"]')`));
  await pickPriority("Export");
  assert.match(await until(() => page.eval("/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent")), /View only/);
});

uiTest("what changed since the last visit shows until marked as seen; a reload in the same half hour keeps it", async () => {
  await open();
  const key = await page.eval("Object.keys(localStorage).find(k => k.endsWith('-seen'))");
  assert.ok(key, "the visit is remembered");
  assert.equal(await page.eval("document.getElementById('news').hidden"), true, "a first visit has nothing new");
  await page.eval(`localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({ base: '2000-01-01T00:00:00.000Z', entryBase: '', shown: '', active: Date.now() - 3600e3 }))`);
  await open();
  assert.equal(await page.eval("document.getElementById('news').hidden"), false);
  assert.match(await page.eval("document.getElementById('news').innerText"), /1 feature changed/);
  assert.match(await page.eval(`document.querySelector('tr.fr[data-id="export"]').innerText`), /New/);
  await page.clockOffset(10 * 60000);           // ten minutes later: the same visit
  await open();
  assert.equal(await page.eval("document.getElementById('news').hidden"), false, "still new within the half hour");
  await page.eval(`document.querySelector('[data-fkey="news-seen"]').click()`);
  assert.equal(await until(() => page.eval("document.getElementById('news').hidden")), true);
  await page.clockOffset(60 * 60000);           // an hour later: a new visit, nothing new since
  await open();
  assert.equal(await page.eval("document.getElementById('news').hidden"), true, "still seen after a new visit");
});

uiTest("another device's last visit counts: the person's own record in the map's database", async () => {
  await open();
  await page.eval("localStorage.clear()");
  await open();                                  // a first visit in this browser: nothing new on its own
  await page.eval(FAKE_DB("u1", true, "", { "data/users/u1": { seen: { base: "2000-01-01T00:00:00.000Z", entryBase: "", shown: "", active: Date.now() - 3600e3 } } }));
  assert.equal(await until(() => page.eval("!document.getElementById('news').hidden")), true, "the visit elsewhere an hour ago is the baseline");
  assert.ok(await until(() => page.eval("window.__writes.some(x => x.name === 'data/users/u1' && x.id === 'seen')")), "the record is kept up to date");
});

uiTest("at phone width the page never scrolls sideways", async () => {
  await page.viewport(400, 820);
  try {
    await open();
    const wide = await page.eval("[document.documentElement.scrollWidth, [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > 401 && getComputedStyle(e).position !== 'fixed').slice(0, 4).map(e => e.tagName + '.' + e.className)]");
    assert.ok(wide[0] <= 400, "no horizontal scroll at 400px: " + JSON.stringify(wide));
  } finally { await page.viewport(1440, 900); }
});

uiTest("each feature shows what the test runs found on each platform, and readiness needs every platform", async () => {
  await open();
  const exp = await page.eval(`[...document.querySelectorAll('tr.fr[data-id="export"] .plat')].map(e => e.textContent + "|" + e.title)`);
  assert.deepEqual(exp.map((x) => x.split("|")[0]), ["iOS ✓", "Android —"]);
  assert.match(exp[0], /iOS: works · build 142 · 2026-12-03/);
  const bc = await page.eval(`document.querySelector('tr.fr[data-id="breadcrumbs"] .plat').title`);
  assert.match(bc, /iOS: does not work · build 142 · Back goes to Library/);
  assert.match(await page.eval("document.getElementById('kpis').innerText"), /verified everywhere/);
  assert.match(await page.eval("document.getElementById('kpis').innerText"), /not working everywhere yet/);
  await page.eval(`document.querySelector('tr.fr[data-id="breadcrumbs"] .fname').click()`);
  assert.match(await until(() => page.eval("(document.querySelector('.plat-list') || {}).innerText || ''")), /does not work · build 142/);
});

uiTest("open issues and parity with the original show on the feature", async () => {
  await open();
  assert.match(await page.eval(`document.querySelector('tr.fr[data-id="export"] .flags').innerText`), /1/);
  await page.eval(`document.querySelector('tr.fr[data-id="export"] .fname').click()`);
  assert.equal(await until(() => page.eval(`(a => a && a.href)(document.querySelector('.plat-list a[href^="https://github.com"]'))`)), "https://github.com/o/r/issues/12");
  await page.eval(`document.querySelector('tr.fr[data-id="breadcrumbs"] .fname').click()`);
  assert.match(await until(() => page.eval("[...document.querySelectorAll('.note-box')].map(n => n.innerText).find(t => /original/.test(t)) || ''")), /Intentionally different from the original\. PR-24: crumbs become tabs The original: Library \/ Session crumbs/);
});

uiTest("an element on a hidden tab: the board's view is opened before it is shown", async () => {
  await open();
  await page.eval("FeatureBind.open('deep-setting')");
  const shown = await until(() => page.eval(`(() => { const f = [...document.querySelectorAll('iframe')].find(x => x.contentDocument && x.contentDocument.getElementById('second')); return f && f.contentWindow.getComputedStyle(f.contentDocument.getElementById('second')).display === 'block'; })()`));
  assert.equal(shown, true, "the second tab was pressed inside the board");
});

uiTest("a screenshot is a board: its region is outlined over the image", async () => {
  await open();
  await page.eval("FeatureBind.open('save-on-the-phone')");
  const r = await until(() => page.eval(`(() => { const f = [...document.querySelectorAll('iframe')].find(x => x.contentDocument && x.contentDocument.querySelector('[data-region="save"]')); if (!f) return null; const img = f.contentDocument.querySelector('img'); return img && img.complete && img.naturalWidth > 0 && { keyed: !!f.contentDocument.querySelector('[data-region="save"][data-fb-key]') }; })()`));
  assert.deepEqual(r, { keyed: true });
});

uiTest("in the project's language: the interface is translated, counts with their plural forms", async () => {
  const proj = JSON.parse(fs.readFileSync(PROJ, "utf8"));
  fs.writeFileSync(PROJ, JSON.stringify({ ...proj, language: "ru" }));
  try {
    B.build(LOAD());
    await open();
    assert.equal(await until(() => page.eval("(t => t === 'Функции' && t)(document.querySelector('[data-view=features]').firstChild.textContent.trim())")), "Функции");
    assert.equal(await page.eval("document.getElementById('count').textContent"), "7 из 7 функций");
    assert.equal(await page.eval("document.getElementById('sync').textContent.trim()"), "Не подключено");
    assert.equal(await page.eval("document.documentElement.lang"), "ru");
    assert.equal(await page.eval("FeatureMapI18n.tr('1 feature changed · 2 boards updated')"), "1 функция изменилась · 2 макета обновлены");
    assert.equal(await page.eval("FeatureMapI18n.tr('5 features')"), "5 функций");
    // Interface text only: group headers carry the project's own area names, and brand names stay as they are.
    const left = await page.eval("[...document.querySelectorAll('header .nav a, .bar button, .bar label, th button:not(.gbtn), .rd-chip, #sync')].map(e => e.textContent.replace(/Markdown|Sheets|Excel|Claude/g, '').trim()).filter(t => /[A-Za-z]{3}/.test(t))");
    assert.deepEqual(left, [], "no English left in the main controls");
  } finally {
    fs.writeFileSync(PROJ, JSON.stringify(proj));
    B.build(LOAD());
  }
});
