// A board that draws other boards inside itself (<dc-import>): the viewer, the still preview and render-check show them.
// Run: node --test tool/test/embedded.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import * as B from "../bind.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";
import { renderCheck } from "../lib/checks.mjs";
import { bindLiveRule } from "../lib/layout.mjs";
import { loadConfig } from "../lib/project.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const BIND = path.resolve(here, "../bind.mjs");
const chrome = findChrome();
const browser = {
  skip: !chrome && "no Chrome (set CHROME_PATH)",
  timeout: 90000,
};

/** The design runtime as the map carries it, with the React it would fetch already there: the tests need no network. */
function runtime() {
  const react = buildSync({
    stdin: {
      contents:
        'import * as React from "preact/compat"; window.React = window.ReactDOM = React;',
      resolveDir: path.resolve(here, "../../apps/panel"),
    },
    bundle: true,
    write: false,
    minify: true,
    format: "iife",
  }).outputFiles[0].text;
  return (
    react +
    fs.readFileSync(path.resolve(here, "../runtime/dc-support.js"), "utf8")
  );
}

/** @param {string} body @param {string} [script] */
const dc = (body, script = "") =>
  `<!doctype html><html><head><script src="./support.js"></script></head><body><x-dc>${body}</x-dc>${
    script && `<script type="text/x-dc" data-dc-script>${script}</script>`
  }</body></html>`;

const MIXER = dc(
  '<!-- <script> --><h1 data-feature="mx-03">Mixer</h1><p>{{ kit }}</p>' +
    '<button onclick="{{ mute }}">Mute the drum</button>' +
    '<sc-if value="{{ muted }}"><em>Drum is silent</em></sc-if>' +
    '<dc-import name="Meter" level="{{ kit }}"></dc-import>',
  `class Component extends DCLogic {
    renderVals() {
      return {
        muted: !!(this.state || {}).muted,
        mute: () => this.setState({ muted: true }),
      };
    }
  }`,
);

/**
 * MixerWide draws only Mixer; Mixer draws Meter, which is a file beside the boards and no board of the canvas; Meter
 * draws both again. Hole draws a screen that is not there.
 */
function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-embedded-"));
  /** @param {string} rel @param {string | object} body */
  const put = (rel, body) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      typeof body === "string" ? body : JSON.stringify(body, null, 1),
    );
  };
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "app", url: "https://example.invalid/p", kind: "dc" }],
    phases: ["MVP"],
    current: "MVP",
    root,
  });
  const file = path.join(root, "feature-map", "config.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  config.canvases[0].runtime = "runtime.js";
  put("feature-map/config.json", config);
  put("feature-map/runtime.js", runtime());
  put(
    "design/app/MixerWide.dc.html",
    dc('<dc-import name="Mixer" kit="Studio kit"></dc-import>'),
  );
  put("design/app/Mixer.dc.html", MIXER);
  put(
    "design/app/Meter.dc.html",
    dc(
      '<b>Level</b><i>{{ level }}</i><dc-import name="Mixer"></dc-import><dc-import name="MixerWide"></dc-import>',
    ),
  );
  put(
    "design/app/Hole.dc.html",
    dc(
      '<!-- <dc-import name="Draft"></dc-import> --><dc-import name="Nowhere"></dc-import>',
    ),
  );
  put("design/app/canvas.json", {
    boards: Object.fromEntries(
      ["MixerWide", "Mixer", "Hole"].map((title, n) => [
        title + ".dc.html",
        { x: n * 500, y: 0, w: 400, h: 600, title },
      ]),
    ),
  });
  put(
    "feature-map/product/features.json",
    ["Mute a drum", "See it is silent", "Mixer", "Meter"].map((name, n) => ({
      id: "mx-0" + (n + 1),
      area: "Mixer",
      name,
      src: "list.md",
      phase: "mvp",
      status: "drawn",
    })),
  );
  const load = () => loadConfig(file);
  /** @param {string} board @param {string} text @param {string} id */
  const bind = (board, text, id) => bindLiveRule(load(), board, text, [id]);
  bind("MixerWide.dc.html", "Mute the drum", "mx-01");
  bind("MixerWide.dc.html", "Drum is silent", "mx-02");
  return { root, file, put, load, bind };
}

/** @param {() => Promise<any>} ask */
async function until(ask) {
  for (let i = 0; i < 120; i++) {
    const got = await ask();
    if (got) return got;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

test(
  "the viewer and the still preview draw the boards a board shows inside itself",
  browser,
  async () => {
    const p = project();
    const out = path.join(p.root, "out");
    B.build(p.load(), { out, dry: true });
    const page = await launch(/** @type {string} */ (chrome));
    let srv;
    try {
      srv = await serve(out);
      await page.goto(srv.url + "/index.html");
      await page.eval(
        `(addEventListener("message", (e) => { if (e.data?.rects) window.seen = e.data.rects; }),
          FeatureBind.open("mx-01"))`,
      );
      assert.ok(
        await until(() => page.eval("FeatureBind.state()?.ready")),
        "a board with nothing of its own but an embedded screen loads",
      );
      // Keys 0 and 1 are the outer board's two text rules. Mixer's own key 0, on its heading, is not one of them.
      const keys = () =>
        page.eval(
          "Object.entries(window.seen || {}).map(([k, v]) => k + ' x' + v.length).join()",
        );
      assert.equal(await keys(), "0 x1");
      const at = await page.eval(`(() => {
        const f = document.querySelector(".fb-board:not([hidden]) iframe").getBoundingClientRect();
        const q = window.seen[0][0], s = FeatureBind.state().scale;
        return [f.x + (q.x + q.w / 2) * s, f.y + (q.y + q.h / 2) * s];
      })()`);
      await page.click(at[0], at[1]);
      assert.ok(
        await until(async () => (await keys()) === "0 x1,1 x1"),
        "the embedded board's button can be pressed, and the words it then shows are outlined",
      );
      await page.eval("FeatureBind.close()");

      await page.eval(`(() => {
        const host = document.body.appendChild(document.createElement("div"));
        host.id = "still";
        FeatureBind.preview("mx-01", host);
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            "document.querySelectorAll('#still .is-ready .fb-prev-box').length === 1",
          ),
        ),
        "the still preview outlines the word of the embedded board",
      );
    } finally {
      await page.close();
      srv?.close();
      fs.rmSync(p.root, { recursive: true, force: true });
    }
  },
);

test(
  "render-check draws embedded boards and names the ones that are missing",
  browser,
  async () => {
    const p = project();
    try {
      p.bind("MixerWide.dc.html", "Level", "mx-04");
      p.bind("MixerWide.dc.html", "Studio kit", "mx-03");
      const r = await renderCheck(p.load());
      const board = (/** @type {string} */ name) =>
        r.boards.find((b) => b.board === name + ".dc.html");
      // A word of Mixer, one of Meter inside it, and the prop MixerWide gives; the fourth shows after a press.
      assert.deepEqual(board("MixerWide")?.liveMissing, ["drum is silent"]);
      assert.deepEqual(
        r.boards.flatMap((b) => b.undrawn),
        [],
      );
      assert.deepEqual(r.missingScreens, [
        { canvas: "app", board: "Hole.dc.html", names: ["Nowhere"] },
      ]);
      const said = execFileSync("node", [BIND, "render-check", p.file], {
        cwd: p.root,
        encoding: "utf8",
      });
      assert.match(
        said,
        /Hole\.dc\.html: embedded screen missing, .*: Nowhere\.dc\.html/,
      );
      assert.equal(said.match(/embedded screen/g)?.length, 1);
    } finally {
      fs.rmSync(p.root, { recursive: true, force: true });
    }
  },
);
