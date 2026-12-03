// The map as people use it, in a headless Chrome: a small project set up with this copy of the tool
// (init, bind, build), served locally, with a fake database standing in for the artifact's.
// Run: node --test tool/test/ui.test.mjs   (skipped when no Chrome is found; set CHROME_PATH)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as B from "../bind.mjs";
import { findChrome, launch, serve } from "./cdp.mjs";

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

let root, page, srv, browser;

function fixture() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-ui-"));
  B.init("feature-map", { name: "Acme", canvases: [{ id: "app", url: "https://example.invalid/app" }], root, phases: ["MVP", "Later"], current: "MVP" });
  fs.mkdirSync(path.join(root, "design"));
  fs.writeFileSync(path.join(root, "design", "Board.html"), BOARD);
  fs.writeFileSync(path.join(root, "design", "Board2.html"), BOARD2);
  const cfgFile = path.join(root, "feature-map", "feature-bind.config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases = [{ id: "app", title: "App", kind: "html", dir: "../design", url: "https://example.invalid/app",
    boards: [{ file: "Board.html", title: "B1 · Export", w: 900, h: 600 }, { file: "Board2.html", title: "B2 · Share", w: 900, h: 600 }] }];
  cfg.features = { file: "features.json" };
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  fs.writeFileSync(path.join(root, "feature-map", "features.json"), JSON.stringify([
    { name: "Export", area: "Share", phase: "mvp", status: "drawn", desc: "Export the session." },
    { name: "Breadcrumbs", area: "Nav", phase: "mvp", status: "drawn" },
    { name: "Share link", area: "Share", phase: "mvp", status: "drawn" },
    { name: "Fast with long sessions", area: "Core", phase: "mvp", quality: true }
  ]));
  const load = () => { const c = JSON.parse(fs.readFileSync(cfgFile, "utf8")); c.__dir = path.dirname(cfgFile); c.__file = cfgFile; return c; };
  B.bindRule(load(), "Board.html", { text: "Export now" }, ["export:1"]);
  B.bindRule(load(), "Board.html", { attr: 'id="st"' }, ["export:2"]);
  B.bindRule(load(), "Board.html", { text: "Library / Session" }, ["breadcrumbs"]);
  B.bindRule(load(), "Board.html", { text: "Copy link" }, ["share-link"]);
  B.bindRule(load(), "Board2.html", { attr: 'class="share"' }, ["share-link"]);
  B.markVariant(load(), "share-link", { board: "Board.html", variant: "copy", title: "Copy a link" });
  B.markVariant(load(), "share-link", { board: "Board2.html", variant: "sheet", title: "Share sheet" });
  B.build(load());   // the change log's baseline
  fs.writeFileSync(path.join(root, "design", "Board.html"), BOARD.replace('<button id="go"', '<button id="go" class="primary"'));
  const r = B.build(load());
  assert.deepEqual(r.news && r.news.changed, ["export"], "the second build records Export as changed");
  return path.join(root, "feature-map", "dist");
}

/** The page's fake database: collections answer snapshots; writes are recorded, or refused with `refuse`. */
const FAKE_DB = (uid, can, refuse) => `(() => {
  window.__writes = [];
  const db = { collection(name) { return {
    onSnapshot(cb) { setTimeout(() => cb({ docs: [], metadata: { fromCache: false } }), 5); return () => {}; },
    doc(id) { return { set(v) { window.__writes.push({ name, id, v }); return ${refuse ? `Promise.reject({ code: ${JSON.stringify(refuse)} })` : "Promise.resolve()"}; } }; }
  }; } };
  const user = { id: async () => ${JSON.stringify(uid)}, can: async () => ${can}, profiles: async () => ({}) };
  return window.FeatureMapPanel.connectWith(db, user);
})()`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return v; await sleep(150); } }
async function open(query = "") { await page.goto(`${srv.url}/index.html${query}`); await until(() => page.eval("!!document.getElementById('count').textContent")); }

before(async () => {
  if (skip) return;
  const dist = fixture();
  srv = await serve(dist);
  browser = await launch(CHROME);
  page = browser;
});
after(async () => { if (browser) await browser.close(); if (srv) srv.close(); if (root) fs.rmSync(root, { recursive: true, force: true }); });

test("on its own, the page loads with the right counts and no errors", { skip }, async () => {
  await open();
  assert.equal(await page.eval("document.getElementById('count').textContent"), "4 of 4 features");
  assert.match(await page.eval("document.getElementById('sync').textContent"), /Not connected/);
  const q = await page.eval(`document.querySelector('tr.fr[data-id="fast-with-long-sessions"]').innerText`);
  assert.match(q, /Quality/); assert.match(q, /Not a screen/);
  assert.equal(await page.eval(`document.querySelector('[data-fkey="rc:undesigned"] b').textContent`), "0", "a quality is not counted as not designed");
  assert.deepEqual(browser.errors, []);
});

test("a walkthrough presses the design's own button", { skip }, async () => {
  await open();
  await page.eval("FeatureBind.open('export')");
  await until(() => page.eval("[...document.querySelectorAll('button')].some(b => /Play walkthrough/.test(b.textContent))"));
  await sleep(800);
  await page.eval("[...document.querySelectorAll('button')].find(b => /Play walkthrough/.test(b.textContent)).click()");
  const text = await until(() => page.eval(`[...document.querySelectorAll('iframe')].map(f => f.contentDocument && f.contentDocument.getElementById('st')).filter(Boolean).map(e => e.textContent).find(t => t === 'Exported') || ''`), 10000);
  assert.equal(text, "Exported");
  assert.deepEqual(browser.errors, []);
});

test("two ways of drawing a feature show side by side", { skip }, async () => {
  await open();
  await page.eval("FeatureBind.open('share-link', { compare: true })");
  assert.equal(await until(() => page.eval("document.querySelectorAll('.fb-pane').length === 2")), true);
  assert.deepEqual(browser.errors, []);
});

test("a call is saved to the map's database with who made it and when", { skip }, async () => {
  await open();
  await page.eval(FAKE_DB("u1", true, ""));
  await until(() => page.eval(`!!document.querySelector('select[aria-label="Priority for Export"]')`));
  await page.eval(`(() => { const s = document.querySelector('select[aria-label="Priority for Export"]'); s.value = [...s.options].map(o => o.value).find(Boolean); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const w = await until(() => page.eval("window.__writes.find(x => x.name === 'pmFeatures' && x.id === 'export')"));
  assert.ok(w && w.v.priority, "the priority is written");
  assert.equal(w.v.by, "u1");
  assert.ok(!Number.isNaN(Date.parse(w.v.at)), "with the time");
  assert.match(await until(() => page.eval("/saved/i.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent")), /saved/i);
});

test("without edit access nothing can be changed; a refused save turns the page view-only", { skip }, async () => {
  await open();
  await page.eval(FAKE_DB("u2", false, ""));
  assert.match(await until(() => page.eval("/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent")), /View only/);
  assert.equal(await page.eval(`!!document.querySelector('select[aria-label^="Priority for"]')`), false);
  await open();
  await page.eval(FAKE_DB("u3", true, "invalid_argument"));
  await until(() => page.eval(`!!document.querySelector('select[aria-label="Priority for Export"]')`));
  await page.eval(`(() => { const s = document.querySelector('select[aria-label="Priority for Export"]'); s.value = [...s.options].map(o => o.value).find(Boolean); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  assert.match(await until(() => page.eval("/View only/.test(document.getElementById('sync').textContent) && document.getElementById('sync').textContent")), /View only/);
});

test("what changed since the last visit is shown once, until marked as seen", { skip }, async () => {
  await open();
  const key = await page.eval("Object.keys(localStorage).find(k => k.endsWith('-seen'))");
  assert.ok(key, "the visit is remembered");
  assert.equal(await page.eval("document.getElementById('news').hidden"), true, "a first visit has nothing new");
  await page.eval(`localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({ base: '2000-01-01T00:00:00.000Z', entryBase: '', shown: '', active: Date.now() - 3600e3 }))`);
  await open();
  assert.equal(await page.eval("document.getElementById('news').hidden"), false);
  assert.match(await page.eval("document.getElementById('news').innerText"), /1 feature changed/);
  assert.match(await page.eval(`document.querySelector('tr.fr[data-id="export"]').innerText`), /New/);
  assert.equal(await page.eval("document.getElementById('nb-features').textContent"), "1");
  await page.eval(`document.querySelector('[data-fkey="news-seen"]').click()`);
  await sleep(200);
  assert.equal(await page.eval("document.getElementById('news').hidden"), true);
  await open();
  assert.equal(await page.eval("document.getElementById('news').hidden"), true, "still seen after a reload");
  assert.deepEqual(browser.errors, []);
});

test("at phone width the page never scrolls sideways", { skip }, async () => {
  await page.viewport(400, 820);
  await open();
  const wide = await page.eval("[document.documentElement.scrollWidth, [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > 401 && getComputedStyle(e).position !== 'fixed').slice(0, 4).map(e => e.tagName + '.' + e.className + '#' + e.id + ' ' + Math.round(e.getBoundingClientRect().right))]");
  assert.ok(wide[0] <= 400, "no horizontal scroll at 400px: " + JSON.stringify(wide));
  await page.viewport(1440, 900);
});
