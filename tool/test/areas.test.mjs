// Areas: how a checklist's headings become areas (import.areas: level, map, deltas, move), and the check of the
// grouping against the app screens, boards and flow steps features share: its score, the features pulled to another
// area with what ties them there, and the advice the doctor and the build give.
// Run: node --test tool/test/areas.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { gatherAreas, recordAreas, areasPath } from "../lib/areas.mjs";
import { checklistAreas, parseChecklist } from "../lib/imports.mjs";
import { dataProblems } from "../lib/validation.mjs";
import { standaloneName } from "../lib/build.mjs";
import { builtData } from "./helpers/page-data.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bind.mjs",
);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "feature-areas-"));

const CHECKLIST = `# Product checklist

- Build: 1.0

## Editor

- [ ] \`ED-1\` — Draw a note
- [ ] \`ED-2\` — Erase a note

### Tempo

- [ ] \`ED-3\` — Set the tempo
- [ ] \`ED-4\` — Tap the tempo

## Projects

- [ ] \`PR-1\` — Save a project
- [ ] \`PR-2\` — Open a project

## Changes from the original

- [ ] \`ED-5\` — Undo a stroke (new)
- [ ] \`PR-3\` — Rename a project (new)
- [ ] \`XX-1\` — Something with no family elsewhere
`;

/** A fresh map. @returns {{ dir: string, cfgFile: string, load: () => any }} */
function project() {
  const root = tmp();
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "proto", url: "https://example.invalid/p", kind: "html" }],
    phases: ["MVP"],
    current: "MVP",
    root,
  });
  const dir = path.join(root, "feature-map");
  const cfgFile = path.join(dir, "config.json");
  edit(cfgFile, (raw) => {
    raw.canvases[0].boards = [
      { file: "Board.html", title: "Editor", w: 400, h: 300 },
    ];
  });
  fs.mkdirSync(path.join(root, "design/proto"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "design/proto/Board.html"),
    '<!doctype html><html><head><meta charset="utf-8"><title>b</title></head><body><button>Draw</button></body></html>',
  );
  const load = () => {
    const c = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    c.__dir = dir;
    c.__file = cfgFile;
    return c;
  };
  return { dir, cfgFile, load };
}

/** @param {string} cfgFile @param {(raw: any) => void} change */
function edit(cfgFile, change) {
  const raw = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  change(raw);
  fs.writeFileSync(cfgFile, JSON.stringify(raw, null, 1));
}

test("each item keeps its section; areas follow level, map, deltas and move, and unmatched settings are named", () => {
  const { items } = parseChecklist(CHECKLIST);
  const byCode = Object.fromEntries(items.map((it) => [it.code, it]));
  assert.equal(byCode["ED-3"].area, "Tempo", "the nearest heading, as before");
  assert.equal(byCode["ED-3"].section, "Editor");
  assert.equal(byCode["ED-1"].section, "Editor");

  /** @param {object} opts */
  const areas = (opts) => {
    const { areaOf, notes } = checklistAreas(items, opts);
    return {
      notes,
      of: Object.fromEntries(items.map((it) => [it.code, areaOf(it)])),
    };
  };
  assert.equal(areas({}).of["ED-3"], "Tempo", "no settings: nothing changes");
  const l2 = areas({ level: 2 }).of;
  assert.equal(l2["ED-3"], "Editor", "level 2 takes the section");
  assert.equal(l2["ED-5"], "Changes from the original");

  const d = areas({ level: 2, deltas: ["Changes from the original"] }).of;
  assert.equal(d["ED-5"], "Editor", "a change goes where its code family is");
  assert.equal(d["PR-3"], "Projects");
  assert.equal(
    d["XX-1"],
    "Changes from the original",
    "with no family elsewhere it stays",
  );

  const m = areas({
    level: 2,
    map: { Projects: "Files", Tempo: "Playback" },
    move: { "ed-01": "Projects" },
  }).of;
  assert.equal(m["PR-1"], "Files", "map renames a section");
  assert.equal(m["ED-3"], "Playback", "a sub-section's own map comes first");
  assert.equal(m["ED-2"], "Editor");
  assert.equal(m["ED-1"], "Projects", "move: one item, its code in any case");

  const { notes } = areas({
    map: { Projekts: "Files" },
    deltas: ["Changes"],
    move: { "ED-9": "Projects" },
  });
  assert.deepEqual(notes, [
    'import.areas.map: no heading "Projekts"',
    'import.areas.deltas: no heading "Changes"',
    "import.areas.move: no item ED-9",
  ]);
});

test("the import applies import.areas, keeps the heading as section, and a re-import follows the settings", () => {
  const { dir, cfgFile, load } = project();
  const md = path.join(dir, "..", "checklist.md");
  fs.writeFileSync(md, CHECKLIST);
  edit(cfgFile, (raw) => {
    raw.import = {
      areas: {
        level: 2,
        deltas: ["Changes from the original"],
        move: { "PR-2": "Editor" },
      },
    };
  });
  assert.deepEqual(dataProblems(load()), [], "the schema takes import.areas");
  const r = B.importChecklist(load(), md, { write: true });
  assert.deepEqual(r.notes, []);
  const rows = () =>
    Object.fromEntries(
      JSON.parse(
        fs.readFileSync(path.join(dir, "product/features.json"), "utf8"),
      ).map((/** @type {any} */ x) => [x.id, x]),
    );
  let f = rows();
  assert.equal(f["ed-3"].area, "Editor");
  assert.equal(f["ed-3"].section, "Tempo", "the sub-section stays as a detail");
  assert.equal(f["ed-1"].section, undefined, "no section when it is the area");
  assert.equal(f["ed-5"].area, "Editor");
  assert.equal(f["ed-5"].section, "Changes from the original");
  assert.equal(f["pr-2"].area, "Editor");
  assert.deepEqual(dataProblems(load()), [], "and the schema takes section");

  // A person's own fields stay; dropping the move puts the item back where its heading is.
  const all = JSON.parse(
    fs.readFileSync(path.join(dir, "product/features.json"), "utf8"),
  );
  all.find((/** @type {any} */ x) => x.id === "pr-2").phase = "MVP";
  fs.writeFileSync(
    path.join(dir, "product/features.json"),
    "[\n" +
      all.map((/** @type {any} */ x) => " " + JSON.stringify(x)).join(",\n") +
      "\n]\n",
  );
  edit(cfgFile, (raw) => {
    delete raw.import.areas.move;
    delete raw.import.areas.level;
  });
  const again = B.importChecklist(load(), md, { write: true });
  f = rows();
  assert.equal(f["pr-2"].area, "Projects");
  assert.equal(f["pr-2"].phase, "MVP");
  assert.equal(f["ed-3"].area, "Tempo");
  assert.equal(f["ed-3"].section, undefined, "back to its heading: no section");
  assert.ok(again.changes.updated.includes("pr-2"));
  assert.equal(
    B.importChecklist(load(), md, { write: true }).changes.updated.length,
    0,
    "importing twice changes nothing",
  );

  edit(cfgFile, (raw) => {
    raw.import.areas.levle = 2;
  });
  assert.ok(
    dataProblems(load()).some((p) => /unknown field "levle".*"level"/.test(p)),
    "a misspelt setting gets a did-you-mean",
  );
});

/**
 * Areas A, B and C share screens; b5 lives on A's screen with A's features (a planted misfit); x is on A's, B's and C's
 * screens alike (cross-cutting); d1 is on no screen, board or flow.
 */
function sample(/** @type {Record<string, string>} */ moved = {}) {
  /** @type {Array<{ id: string, area: string, name: string }>} */
  const features = [];
  /** @type {Record<string, { screens: string[] }>} */
  const byFeature = {};
  const add = (
    /** @type {string} */ id,
    /** @type {string} */ area,
    /** @type {string[]} */ screens,
  ) => {
    features.push({ id, area: moved[id] || area, name: id.toUpperCase() });
    byFeature[id] = { screens };
  };
  for (let i = 1; i <= 5; i++) add("a" + i, "A", ["SA"]);
  for (let i = 1; i <= 4; i++) add("b" + i, "B", ["SB"]);
  add("b5", "B", ["SA"]);
  for (let i = 1; i <= 4; i++) add("c" + i, "C", ["SC"]);
  add("x", "C", ["SA", "SB", "SC"]);
  add("d1", "D", []);
  const app = /** @type {any} */ ({ byFeature });
  return { features, app, bindings: {}, flows: [] };
}

test("the check flags a planted misfit with what ties it, not a cross-cutting feature, and scores the grouping", () => {
  const cfg = /** @type {any} */ ({ canvases: [] });
  const r = gatherAreas(cfg, sample());
  const pulled = Object.fromEntries(r.pulled.map((p) => [p.id, p]));
  assert.ok(pulled.b5, "b5 sits with A's features");
  assert.equal(pulled.b5.to, "A");
  assert.deepEqual(pulled.b5.screens, ["SA"], "the screen that ties it");
  assert.equal(pulled.x, undefined, "x is spread: no one area pulls it");
  assert.deepEqual(r.noSignal, ["d1"]);
  assert.equal(r.score.withSignal, r.score.features - 1);
  const d = r.byArea.find((a) => a.area === "D");
  assert.equal(d?.kept, null, "nothing checks an area with no signal");
  assert.ok(r.score.modularity !== null && r.score.modularity > 0.2);

  const fixed = gatherAreas(cfg, sample({ b5: "A" }));
  assert.ok(
    /** @type {number} */ (fixed.score.modularity) >
      /** @type {number} */ (r.score.modularity),
    "moving the misfit raises the score",
  );
  assert.equal(
    fixed.pulled.find((p) => p.id === "b5"),
    undefined,
  );

  const s = sample();
  const one = gatherAreas(cfg, {
    ...s,
    features: s.features.map((f) => ({ ...f, area: "All" })),
  });
  assert.equal(one.score.modularity, 0, "one area for all scores 0");
  assert.equal(
    gatherAreas(cfg, { ...s, app: null }).score.modularity,
    null,
    "no signal at all: no score",
  );

  // Flow steps and boards are neighbours too.
  const flows = gatherAreas(cfg, {
    ...s,
    app: null,
    flows: [{ id: "fl", steps: [{ features: ["b5", "a1", "a2", "a3"] }] }],
  });
  assert.equal(flows.pulled.find((p) => p.id === "b5")?.flows[0], "fl · 1");
});

test("equal links to two other areas do not produce an arbitrary move recommendation", () => {
  const features = [
    { id: "a1", area: "A" },
    { id: "a2", area: "A" },
    { id: "b1", area: "B" },
    { id: "b2", area: "B" },
    { id: "c1", area: "C" },
    { id: "c2", area: "C" },
    { id: "x", area: "A" },
  ];
  const app = {
    byFeature: {
      a1: { screens: ["A"] },
      a2: { screens: ["A"] },
      b1: { screens: ["B"] },
      b2: { screens: ["B"] },
      c1: { screens: ["C"] },
      c2: { screens: ["C"] },
      x: { screens: ["B", "C"] },
    },
  };
  const r = gatherAreas(
    { canvases: [] },
    { features, app, bindings: {}, flows: [] },
  );
  const areaA = r.byArea.find((area) => area.area === "A");

  assert.equal(
    r.pulled.some((feature) => feature.id === "x"),
    false,
  );
  assert.equal(areaA?.mostlyTo, undefined);
  assert.doesNotMatch(
    r.warnings.join("\n"),
    /«A» keeps .* one area split in two/,
  );
});

test("small feature maps still identify a real shared screen", () => {
  const result = gatherAreas(
    { canvases: [] },
    {
      features: [
        { id: "a", area: "A" },
        { id: "b", area: "B" },
      ],
      app: {
        byFeature: {
          a: { screens: ["Home"] },
          b: { screens: ["Home"] },
        },
      },
      bindings: {},
      flows: [],
    },
  );
  assert.equal(result.signals.screens, 1);
  assert.equal(result.score.withSignal, 2);
});

test("boards with the same filename and title in different canvases remain separate signals", () => {
  const features = Array.from({ length: 10 }, (_, i) => ({
    id: "f" + i,
    area: i < 5 ? "A" : "B",
  }));
  const cfg = /** @type {any} */ ({
    canvases: [
      {
        id: "canvas-a",
        boards: [{ file: "overview.html", title: "Overview" }],
      },
      {
        id: "canvas-b",
        boards: [{ file: "overview.html", title: "Overview" }],
      },
    ],
  });
  const bindings = Object.fromEntries(
    features.map((f, i) => [
      f.id,
      [
        {
          canvas: i < 5 ? "canvas-a" : "canvas-b",
          board: "overview.html",
        },
      ],
    ]),
  );
  const r = gatherAreas(cfg, { features, app: null, bindings, flows: [] });

  assert.equal(r.signals.boards, 2);
  assert.equal(r.score.modularity, 0.5);
  assert.deepEqual(
    r.byArea.map((area) => area.kept),
    [1, 1],
    "each area keeps all of its board relationships inside",
  );
  assert.equal(r.pulled.length, 0);
});

test("features sharing one board in the same canvas remain connected across areas", () => {
  const features = Array.from({ length: 10 }, (_, i) => ({
    id: "f" + i,
    area: i < 5 ? "A" : "B",
  }));
  const cfg = /** @type {any} */ ({
    canvases: [
      {
        id: "canvas-a",
        boards: [{ file: "overview.html", title: "Overview" }],
      },
    ],
  });
  const bindings = Object.fromEntries(
    features
      .filter((f, i) => i < 3 || (i >= 5 && i < 7))
      .map((f) => [f.id, [{ canvas: "canvas-a", board: "overview.html" }]]),
  );
  const r = gatherAreas(cfg, { features, app: null, bindings, flows: [] });

  assert.equal(r.signals.boards, 1);
  assert.equal(r.score.modularity, -0.12);
  assert.deepEqual(
    r.byArea.map((area) => area.mostlyTo),
    [
      { area: "B", share: 1 },
      { area: "A", share: 1 },
    ],
    "a genuinely shared board still exposes the cross-area relationship",
  );
});

test("a global screen, board and flow step do not connect every area", () => {
  const features = Array.from({ length: 30 }, (_, i) => ({
    id: "f" + i,
    area: i < 15 ? "A" : "B",
  }));
  const cfg = /** @type {any} */ ({
    canvases: [{ id: "app", boards: ["overview.html"] }],
  });
  const bindings = Object.fromEntries(
    features.map((f) => [f.id, [{ canvas: "app", board: "overview.html" }]]),
  );
  const byFeature = Object.fromEntries(
    features.map((f) => [f.id, { screens: ["Home"] }]),
  );
  const r = gatherAreas(cfg, {
    features,
    app: { byFeature },
    bindings,
    flows: [{ id: "global", steps: [{ features: features.map((f) => f.id) }] }],
  });
  assert.equal(r.signals.screens, 0);
  assert.equal(r.signals.boards, 0);
  assert.equal(r.signals.flows, 0);
  assert.equal(r.score.modularity, null);

  const small = features.slice(0, 10);
  const smallByFeature = Object.fromEntries(
    small.map((f) => [f.id, { screens: ["Home"] }]),
  );
  const smallBindings = Object.fromEntries(
    small.map((f) => [f.id, [{ canvas: "app", board: "overview.html" }]]),
  );
  const smallResult = gatherAreas(cfg, {
    features: small,
    app: { byFeature: smallByFeature },
    bindings: smallBindings,
    flows: [{ id: "global", steps: [{ features: small.map((f) => f.id) }] }],
  });
  assert.equal(smallResult.signals.screens, 0);
  assert.equal(smallResult.signals.boards, 0);
  assert.equal(smallResult.signals.flows, 0);
  assert.equal(smallResult.score.modularity, null);
});

test("area size thresholds must be positive integers", () => {
  const { cfgFile, load } = project();
  for (const [key, value] of [
    ["max", 0],
    ["min", 1.5],
  ]) {
    edit(cfgFile, (raw) => {
      raw.import = { areas: { [key]: value } };
    });
    assert.ok(dataProblems(load()).length, `${key} rejects ${value}`);
  }
});

test("the advice: too many areas, too small ones, a bucket from across the product, one area split in two", () => {
  /** @type {Array<{ id: string, area: string }>} */
  const features = [];
  /** @type {Record<string, { screens: string[] }>} */
  const byFeature = {};
  const add = (
    /** @type {string} */ id,
    /** @type {string} */ area,
    /** @type {string[]} */ screens,
  ) => {
    features.push({ id, area });
    byFeature[id] = { screens };
  };
  // P and Q: one screen per pair; Changes: one feature on each of two P/Q screens.
  for (let i = 1; i <= 8; i++) {
    add("p" + i, "P", ["S" + i, "SP"]);
    add("q" + i, "Q", ["S" + i, "SQ"]);
  }
  for (let i = 1; i <= 4; i++)
    add("ch" + i, "Changes", ["S" + i, "S" + (i + 4)]);
  // Storage and Import: one screen, Import the smaller.
  for (let i = 1; i <= 6; i++) add("st" + i, "Storage", ["Projects"]);
  for (let i = 1; i <= 4; i++) add("im" + i, "Import", ["Projects"]);
  for (let i = 1; i <= 3; i++) add("tiny" + i, "Tiny", []);
  for (let i = 1; i <= 7; i++) add("z" + i, "Z", []);
  const cfg = /** @type {any} */ ({
    canvases: [],
    import: { areas: { max: 5, min: 4 } },
  });
  const r = gatherAreas(cfg, {
    features,
    app: /** @type {any} */ ({ byFeature }),
    bindings: {},
    flows: [],
  });
  const w = r.warnings.join("\n");
  assert.match(w, /^7 areas: past 5/m);
  assert.match(w, /1 area has fewer than 4 features: «Tiny» \(3\)/);
  assert.match(w, /«Changes» spreads over 8 screens and boards/);
  assert.match(w, /«Import» keeps \d+% .* to «Storage»: one area split in two/);
  assert.doesNotMatch(w, /«P» (spreads|keeps)/, "P holds together");
  assert.doesNotMatch(w, /«Z»/, "nothing to judge an area with no signal by");
});

test("each build records the score once per change; the command and the doctor advise without failing", () => {
  const { dir, cfgFile, load } = project();
  const md = path.join(dir, "..", "checklist.md");
  fs.writeFileSync(md, CHECKLIST);
  B.importChecklist(load(), md, { write: true });
  const cfg = load();
  const r = gatherAreas(cfg, sample());
  const first = recordAreas(cfg, r, { today: "2026-01-01" });
  assert.equal(first.changed, true);
  assert.equal(first.was, null, "nothing before the first record");
  assert.equal(recordAreas(cfg, r).changed, false, "the same score: no entry");
  const better = recordAreas(cfg, gatherAreas(cfg, sample({ b5: "A" })), {
    today: "2026-01-02",
  });
  assert.equal(better.changed, true);
  assert.equal(better.was, r.score.modularity);
  const saved = JSON.parse(fs.readFileSync(areasPath(cfg), "utf8"));
  assert.equal(saved.history.length, 2);
  assert.ok(areasPath(cfg).endsWith(path.join("log", "areas.json")));

  fs.writeFileSync(areasPath(cfg), "{broken history");
  const recoveredBuild = B.build(load());
  assert.equal(
    recoveredBuild.areas,
    null,
    "a bad history does not block the build",
  );
  assert.match(recoveredBuild.areasError, /Cannot read area history/);
  assert.equal(
    fs.readFileSync(areasPath(cfg), "utf8"),
    "{broken history",
    "a bad history is preserved instead of silently replaced",
  );

  fs.rmSync(areasPath(cfg));
  const built = B.build(load());
  assert.ok(built.areas, "the build scores the grouping");
  assert.equal(built.areas?.areas, 4);
  assert.ok(fs.existsSync(areasPath(cfg)), "and keeps it in log/");
  assert.equal(B.build(load()).areas?.changed, false, "a rebuild adds nothing");

  // The tool's code and styles sit beside the page, named by their content, so only a tool change renames them.
  const page = fs.readFileSync(built.page, "utf8");
  const code = Object.keys(built.files).filter((k) => k.startsWith("app/"));
  const islandAssets = code.filter((k) =>
    /^app\/fm-islands\.[a-f0-9]{10}\.js$/.test(k),
  );
  assert.equal(
    islandAssets.length,
    1,
    "the production React island bundle is published once",
  );
  const panelAsset = code.find((k) =>
    /^app\/fm-panel\.[a-f0-9]{10}\.js$/.test(k),
  );
  assert.ok(panelAsset, "the legacy panel remains a separate script");
  assert.ok(
    page.indexOf(`<script src="${islandAssets[0]}"></script>`) <
      page.indexOf(`<script src="${panelAsset}"></script>`),
    "React islands load before the legacy panel initializes",
  );
  assert.ok(
    code.some((k) => k.endsWith(".css")) && code.some((k) => k.endsWith(".js")),
    "the page's scripts and styles are files of their own",
  );
  for (const served of code) {
    const body = fs.readFileSync(
      path.resolve(process.cwd(), built.files[served]),
    );
    assert.equal(
      served.split(".").at(-2),
      createHash("sha256").update(body).digest("hex").slice(0, 10),
      served + " is named by its content",
    );
    assert.ok(
      page.includes(`<script src="${served}"></script>`) ||
        page.includes(`<link rel="stylesheet" href="${served}">`),
      "the page links " + served,
    );
  }
  assert.doesNotMatch(page, /<style>/, "no stylesheet is left in the page");
  // The project's data sits beside the page too, one file per kind, so the page read before each publish is small.
  const dataFiles = Object.keys(built.files).filter((k) =>
    k.startsWith("data/"),
  );
  assert.deepEqual(
    [...dataFiles].sort(),
    [
      "data/feature-bind.js",
      "data/feature-rows.js",
      "data/plan.js",
      "data/project.js",
      "data/reference.js",
    ],
    "fixed names, so each publish overwrites them rather than leaving old ones",
  );
  /** @param {string} served */
  const dataHash = (served) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(built.out, served)))
      .digest("hex");
  const dataBefore = Object.fromEntries(
    dataFiles.map((served) => [served, dataHash(served)]),
  );
  for (const served of dataFiles)
    assert.ok(page.includes(`<script src="${served}"></script>`));
  assert.doesNotMatch(
    page,
    /window\.(FEATURE_BIND|FEATURE_ROWS|PM_DATA|PROJECT) = /,
    "no data is left in the page",
  );
  const shown = builtData(built.out);
  assert.equal(shown.FEATURE_BIND.buildId, built.buildId);
  assert.equal(shown.FEATURE_BIND.contentId, built.contentId);
  assert.ok(shown.FEATURE_ROWS.length > 0 && shown.PROJECT.name);
  assert.equal(
    shown.__reference,
    fs.readFileSync(path.join(dir, load().reference), "utf8"),
    "the reference comes back as it was written",
  );
  assert.doesNotMatch(page, /id="v-product"/, "and is not in the page itself");
  assert.ok(
    page.includes(`"buildId":"${built.buildId}"`),
    "the page names its build, for the publish check",
  );

  // The single file to share outside Claude: the page, dark by default, with every published text file inside it.
  assert.ok(built.standalone.endsWith("-feature-map.html"));
  const one = fs.readFileSync(built.standalone, "utf8");
  assert.match(one, /dataset\.theme = "dark"/);
  assert.ok(
    one.includes(`"buildId":"${built.buildId}"`),
    "the same build as index.html",
  );
  assert.doesNotMatch(
    one,
    /<script src="app\/|<link rel="stylesheet" href="app\//,
    "the single file links nothing beside it",
  );
  assert.ok(
    one.includes(
      fs.readFileSync(
        path.resolve(process.cwd(), built.files[islandAssets[0]]),
        "utf8",
      ),
    ),
    "the standalone export embeds the complete React island bundle",
  );
  for (const served of [...code, ...dataFiles]) {
    const body = fs
      .readFileSync(path.resolve(process.cwd(), built.files[served]), "utf8")
      .replace(served.endsWith(".js") ? /<\/script/gi : /<\/style/gi, (m) =>
        m.replace("/", "\\/"),
      );
    assert.ok(one.includes(body), served + " is inline in the single file");
  }
  for (const [served, from] of Object.entries(built.files)) {
    if (/^(app|data)\//.test(served)) continue;
    const tag = one.match(
      new RegExp(
        `<script type="application/json" data-fm-file="${served.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}">([\\s\\S]*?)</script>`,
      ),
    );
    assert.ok(tag, served + " travels inside");
    assert.equal(
      JSON.parse(tag[1]),
      fs.readFileSync(path.resolve(process.cwd(), from), "utf8"),
      served + " intact",
    );
  }

  // A data-only republish keeps the exact code files and leaves unrelated app assets alone.
  const assetStats = new Map(
    code.map((served) => [
      served,
      fs.statSync(path.resolve(process.cwd(), built.files[served]), {
        bigint: true,
      }),
    ]),
  );
  const appDir = path.join(built.out, "app");
  const unrelatedAsset = path.join(appDir, "project-owned.js");
  fs.writeFileSync(unrelatedAsset, "window.projectOwned = true;\n");
  const staleAsset = "app/stale.0123456789.js";
  fs.writeFileSync(path.join(built.out, staleAsset), "stale generated code");
  // Data named by its hash, as builds before fixed data names wrote it.
  const staleData = "data/feature-rows.0123456789.js";
  fs.writeFileSync(
    path.join(built.out, staleData),
    "window.FEATURE_ROWS = [];",
  );
  const manifestPath = path.join(built.out, "build.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  manifest.files[staleAsset] = "stale-hash";
  manifest.files[staleData] = "stale-hash";
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  const projectFile = path.join(dir, load().project);
  const projectData = JSON.parse(fs.readFileSync(projectFile, "utf8"));
  projectData.name = "Acme after a data-only republish";
  fs.writeFileSync(projectFile, JSON.stringify(projectData, null, 2));
  const dataOnly = B.build(load());
  assert.notEqual(
    dataOnly.buildId,
    built.buildId,
    "project data changes the page",
  );
  assert.match(
    fs.readFileSync(dataOnly.page, "utf8"),
    /Acme after a data-only republish/,
  );
  assert.deepEqual(
    dataFiles.filter((served) => dataHash(served) !== dataBefore[served]),
    ["data/project.js"],
    "only the settings' own data file changes",
  );
  assert.deepEqual(
    Object.keys(dataOnly.files).filter((file) => file.startsWith("app/")),
    code,
  );
  for (const served of code) {
    const after = fs.statSync(
      path.resolve(process.cwd(), dataOnly.files[served]),
      { bigint: true },
    );
    assert.equal(
      after.ino,
      assetStats.get(served).ino,
      served + " is left as the same file",
    );
  }
  assert.ok(
    fs.existsSync(unrelatedAsset),
    "unrelated files in app/ are preserved",
  );
  assert.ok(
    !fs.existsSync(path.join(built.out, staleAsset)),
    "old generated assets are pruned",
  );
  assert.ok(
    !fs.existsSync(path.join(built.out, staleData)),
    "data named by its hash by an older build is pruned",
  );

  // A new sync record alone (a board moved on the canvas) gives a new build that shows viewers the same map.
  const syncFile = path.join(dir, load().syncFile || "sync.json");
  fs.mkdirSync(path.dirname(syncFile), { recursive: true });
  fs.writeFileSync(
    syncFile,
    JSON.stringify({ syncedAt: "2026-12-17T10:00:00.000Z", canvases: [] }),
  );
  const synced = B.build(load());
  fs.writeFileSync(
    syncFile,
    JSON.stringify({ syncedAt: "2026-12-17T11:00:00.000Z", canvases: [] }),
  );
  const resynced = B.build(load());
  assert.notEqual(resynced.buildId, synced.buildId, "the sync is on the page");
  assert.equal(resynced.contentId, synced.contentId, "and nothing else moved");
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(resynced.out, "build.json"), "utf8"))
      .files,
    JSON.parse(fs.readFileSync(path.join(synced.out, "build.json"), "utf8"))
      .files,
    "every file beside the page is the same",
  );
  assert.equal(
    builtData(resynced.out).FEATURE_BIND.sync.syncedAt,
    "2026-12-17T11:00:00.000Z",
  );
  assert.equal(
    resynced.contentId,
    dataOnly.contentId,
    "a first sync record changes nothing viewers see either",
  );
  assert.notEqual(
    dataOnly.contentId,
    built.contentId,
    "a changed setting changes what viewers see",
  );

  assert.equal(
    standaloneName({ name: "Spoko Drums / Beta" }),
    "Spoko-Drums-Beta-feature-map.html",
  );
  assert.equal(standaloneName({}), "feature-feature-map.html");

  edit(cfgFile, (raw) => {
    raw.import = { areas: { max: 2 } };
  });
  const out = execFileSync("node", [BIND, "areas", cfgFile], {
    encoding: "utf8",
  });
  assert.match(out, /^\d+ features in 4 areas/m);
  assert.match(out, /! 4 areas: past 2/);
  const doc = execFileSync("node", [BIND, "doctor", cfgFile], {
    encoding: "utf8",
  });
  assert.match(doc, /! 4 areas: past 2/, "the doctor advises");
  assert.match(doc, /the structure and every reference check out/);

  // The import says how the grouping changes before anything is written.
  edit(cfgFile, (raw) => {
    raw.import = { areas: { level: 2 } };
  });
  const dry = execFileSync("node", [BIND, "import", cfgFile, "checklist", md], {
    encoding: "utf8",
  });
  assert.match(dry, /areas: 4 → 3/);
  assert.match(dry, /dry run/);
});

test("history tracks grouping changes with equal scores and identifies changed evidence", () => {
  const { load } = project();
  const cfg = load();
  const original = sample();
  const report = gatherAreas(cfg, original);
  recordAreas(cfg, report, { today: "2026-01-01" });

  // Moving an isolated feature changes the grouping but leaves the modularity and area count unchanged.
  const moved = gatherAreas(cfg, {
    ...original,
    features: original.features.map((f) =>
      f.id === "d1" ? { ...f, area: "E" } : f,
    ),
  });
  assert.equal(moved.score.modularity, report.score.modularity);
  assert.equal(moved.score.areas, report.score.areas);
  const regrouped = recordAreas(cfg, moved, { today: "2026-01-02" });
  assert.equal(regrouped.changed, true);
  assert.equal(regrouped.comparable, true);
  assert.equal(recordAreas(cfg, moved).changed, false);

  // Adding a feature without any evidence also leaves the score unchanged, but changes its evidence basis.
  const expanded = gatherAreas(cfg, {
    ...original,
    features: [
      ...original.features.map((f) =>
        f.id === "d1" ? { ...f, area: "E" } : f,
      ),
      { id: "e1", area: "E" },
    ],
  });
  assert.equal(expanded.score.modularity, moved.score.modularity);
  const withNewFeature = recordAreas(cfg, expanded, { today: "2026-01-03" });
  assert.equal(withNewFeature.changed, true);
  assert.equal(withNewFeature.comparable, false);
  const saved = JSON.parse(fs.readFileSync(areasPath(cfg), "utf8"));
  assert.equal(saved.history.length, 3);
  assert.ok(saved.history.every((entry) => entry.basis && entry.grouping));
});

test("a failed build does not record an area history entry", () => {
  const { dir, cfgFile, load } = project();
  const md = path.join(dir, "..", "checklist.md");
  fs.writeFileSync(md, CHECKLIST);
  B.importChecklist(load(), md, { write: true });
  edit(cfgFile, (cfg) => {
    cfg.page = "missing-panel.html";
  });
  assert.throws(() => B.build(load()), /ENOENT/);
  assert.equal(fs.existsSync(areasPath(load())), false);
});
