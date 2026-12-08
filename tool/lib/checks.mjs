// feature-bind · Does every board render, and is every data file what its schema says.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { build } from "./build.mjs";

// ---------- does every Claude Design board still render? ----------

/** @typedef {{ canvas: string, board: string, expected: number, rendered: number }} RenderBoard */

/**
 * Renders every bound Claude Design board of the built map in a headless Chrome, with the map's runtime or a candidate,
 * and counts the bound elements that appear. A board whose elements do not appear means the boards' format or the runtime
 * changed. Needs Chrome (CHROME_PATH); without it, says so and checks nothing.
 * @param {any} cfg
 * @param {{ runtime?: string | null }} [options]
 */
export async function renderCheck(cfg, { runtime = null } = {}) {
  const { findChrome, launch, serve } = await import("../cdp.mjs");
  const chrome = findChrome();
  if (!chrome) return { chrome: false, boards: [] };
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
    const boards = /** @type {RenderBoard[]} */ (
      await page.eval(`(async () => {
      const D = window.FEATURE_BIND, out = [], rt = D.runtime ? await (await fetch(D.runtime)).text() : "";
      for (const c of D.canvases.filter((x) => x.kind === "dc")) {
        const pay = await (await fetch(c.src)).json();
        for (const b of pay.boards) {
          const expected = (b.html.match(/data-fb-key=/g) || []).length;
          if (!expected) continue;
          const def = c.boards.find((x) => x.file === b.file) || { w: 1440, h: 900 };
          const f = document.createElement("iframe");
          f.style.cssText = "position:fixed;left:-30000px;top:0;border:0;width:" + def.w + "px;height:" + def.h + "px";
          document.body.appendChild(f);
          await new Promise((r) => { f.onload = r; f.srcdoc = FeatureBind.withRuntime(b.html, rt, c.runtimeRef); });
          let rendered = 0;
          for (let k = 0; k < 40; k++) { rendered = f.contentDocument.querySelectorAll("[data-fb-key]").length; if (rendered >= expected) break; await new Promise((r) => setTimeout(r, 100)); }
          out.push({ canvas: c.id, board: b.file, expected, rendered });
          f.remove();
        }
      }
      return out;
    })()`)
    );
    return { chrome: true, boards, errors: page.errors.slice() };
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
