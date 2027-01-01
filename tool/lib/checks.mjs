// feature-bind · Does every board render, and is every data file what its schema says.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { build } from "./build.mjs";
import { loadCanvas } from "./project.mjs";
import { embeddedScreens, readBoard } from "./rules.mjs";

// ---------- does every Claude Design board still render? ----------

/** @typedef {{ canvas: string, board: string, expected: number, rendered: number, live?: number, liveFound?: number, liveMissing?: string[], missing?: string[], undrawn?: string[] }} RenderBoard */
/** @typedef {{ canvas: string, board: string, names: string[] }} MissingScreens */

/** The boards that draw a screen inside themselves which the map has no file for. @param {any} cfg */
function missingScreens(cfg) {
  /** @type {MissingScreens[]} */
  const out = [];
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw);
    if (c.kind !== "dc") continue;
    for (const b of c.boards) {
      if (b.missing || b.image) continue;
      const names = embeddedScreens(
        path.dirname(b.path),
        readBoard(c, b),
      ).missing;
      if (names.length) out.push({ canvas: c.id, board: b.file, names });
    }
  }
  return out;
}

/**
 * Renders every bound Claude Design board of the built map in a headless Chrome, with the map's runtime or a candidate,
 * and counts the bound elements that appear. A board whose elements do not appear means the boards' format or the runtime
 * changed. Says too which boards draw a screen inside themselves that has no file (missingScreens), or that the runtime
 * did not draw (undrawn). Needs Chrome (CHROME_PATH); without it, says so and checks nothing.
 * @param {any} cfg
 * @param {{ runtime?: string | null }} [options]
 */
export async function renderCheck(cfg, { runtime = null } = {}) {
  const { findChrome, launch, serve } = await import("../cdp.mjs");
  const chrome = findChrome();
  const missing = missingScreens(cfg);
  if (!chrome) return { chrome: false, boards: [], missingScreens: missing };
  // A check: built into a folder of its own, so the project's dist, change log and views stay as they are.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-render-"));
  let srv;
  let page;
  try {
    build(cfg, { out: dir, dry: true });
    if (runtime) fs.copyFileSync(runtime, path.join(dir, "dc-runtime.js"));
    srv = await serve(dir);
    page = await launch(chrome);
    await page.goto(srv.url + "/index.html");
    // One evaluation per board: a canvas of many boards would outlast a single call's time limit.
    const list = /** @type {Array<[number, number]>} */ (
      await page.eval(`(async () => {
      const D = window.FEATURE_BIND, out = [];
      window.__rc = { rt: D.runtime ? await (await fetch(D.runtime)).text() : "", pays: [] };
      for (let ci = 0; ci < D.canvases.length; ci++) {
        const c = D.canvases[ci];
        if (c.kind !== "dc") { window.__rc.pays.push(null); continue; }
        const pay = await (await fetch(c.src)).json();
        window.__rc.pays.push(pay);
        pay.boards.forEach((b, bi) => {
          if ((b.html.match(/data-fb-key=/g) || []).length || /var L=\\[/.test(b.html)) out.push([ci, bi]);
        });
      }
      return out;
    })()`)
    );
    /** @type {RenderBoard[]} */
    const boards = [];
    for (const [ci, bi] of list)
      boards.push(
        /** @type {RenderBoard} */ (
          await page.eval(`(async () => {
      const D = window.FEATURE_BIND, c = D.canvases[${ci}], b = window.__rc.pays[${ci}].boards[${bi}];
      const expected = (b.html.match(/data-fb-key=/g) || []).length;
      // Text rules: the keys and words the board's tagging script looks for.
      const lm = /var L=(\\[.*?\\]);var norm=/.exec(b.html);
      const live = lm ? JSON.parse(lm[1]) : [];
      const def = c.boards.find((x) => x.file === b.file) || { w: 1440, h: 900 };
      const f = document.createElement("iframe");
      f.style.cssText = "position:fixed;left:-30000px;top:0;border:0;width:" + def.w + "px;height:" + def.h + "px";
      document.body.appendChild(f);
      await new Promise((r) => { f.onload = r; f.srcdoc = FeatureBind.withRuntime(b.html, window.__rc.rt, c.runtimeRef, window.__rc.pays[${ci}].boards, b.inside); });
      // A screen drawn inside the board that is still an empty box named after it.
      const undrawn = () => [...new Set([...f.contentDocument.querySelectorAll(".sc-host:not(.sc-has-error) > .sc-placeholder")]
        .map((x) => x.title).filter((t) => b.inside && b.inside["./" + encodeURIComponent(t) + ".dc.html"]))];
      let rendered = 0;
      for (let k = 0; k < 40; k++) { rendered = f.contentDocument.querySelectorAll("[data-fb-key]").length; if (rendered >= expected + live.length && !undrawn().length) break; await new Promise((r) => setTimeout(r, 100)); }
      const has = (k) => !!f.contentDocument.querySelector('[data-fb-key~="' + k + '"]');
      const liveMissing = live.filter((x) => !has(x[0])).map((x) => x[1]);
      // Every key the board should show and does not, written in the file or looked for by a text rule.
      const keys = [...new Set([...(b.html.match(/data-fb-key="\\d+"/g) || []).map((x) => x.slice(13, -1)), ...live.map((x) => x[0])])];
      const missing = keys.filter((k) => !has(k));
      const empty = undrawn();
      f.remove();
      return { canvas: c.id, board: b.file, expected, rendered, live: live.length, liveFound: live.length - liveMissing.length, liveMissing, missing, undrawn: empty };
    })()`)
        ),
      );
    return {
      chrome: true,
      boards,
      missingScreens: missing,
      errors: page.errors.slice(),
    };
  } finally {
    try {
      if (page) await page.close();
    } finally {
      if (srv) srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
/** A board renders when at least half of its bound elements appear (some sit in states a board does not open on). */
/** @param {{ rendered: number, expected: number }} b */
export const RENDERS = (b) => b.rendered >= Math.ceil(b.expected / 2);

export {
  editDistance,
  closest,
  validate,
  SCHEMA_DIR,
  schemaOf,
  dataProblems,
} from "./validation.mjs";
