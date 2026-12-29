// What the map leaves out: every board, canvas note and app screen leads to something on it, or has a reason not to.
// Run: node --test tool/test/coverage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { explain, gatherCoverage } from "../lib/coverage.mjs";
import { coverageLine, noteTexts } from "../lib/coverage-report.mjs";
import { gatherEvidence } from "../lib/evidence.mjs";
import { bindLiveRule, inventory } from "../lib/layout.mjs";
import { check, loadConfig } from "../lib/project.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bind.mjs",
);

const utf8 = /** @type {const} */ ({ encoding: "utf8" });

/** @param {string} body */
const dc = (body) =>
  `<!doctype html><html><body><x-dc>${body}</x-dc></body></html>`;
/** @param {number} n @param {string} title */
const at = (n, title) => ({ x: n * 500, y: 0, w: 400, h: 800, title });
/** @param {number} n @param {string} color @param {string} name */
const mark = (n, color, name) => ({
  kind: "section",
  x: n * 500 - 20,
  y: -20,
  w: 440,
  h: 840,
  color,
  name,
});

/** A canvas whose boards are built, agreed, refused, shown in another state and forgotten. */
function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-coverage-"));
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
  put(
    "design/app/Mixer.dc.html",
    dc("<h1>Mixer</h1><button>Mute the drum</button>"),
  );
  put(
    "design/app/MixerWide.dc.html",
    dc('<dc-import name="Mixer" land="true"></dc-import>'),
  );
  put("design/app/TapGrid.dc.html", dc("<h1>Tap grid</h1>"));
  put("design/app/OldMixer.dc.html", dc("<h1>Old mixer</h1>"));
  put("design/app/Forgotten.dc.html", dc("<h1>Forgotten</h1>"));
  const canvas = {
    boards: {
      "Mixer.dc.html": at(0, "Mixer"),
      "MixerWide.dc.html": at(1, "Mixer, landscape"),
      "TapGrid.dc.html": at(2, "Tap grid"),
      "OldMixer.dc.html": at(3, "Old mixer"),
      "Forgotten.dc.html": at(4, "Forgotten"),
    },
    notes: {
      a: mark(0, "green", "In the app"),
      b: mark(1, "green", "In the app"),
      c: mark(2, "blue", "Agreed"),
      d: mark(3, "red", "Refused"),
      n: { x: 0, y: 900, w: 400, text: "Kits\n\nThe kits keep their order." },
    },
  };
  put("design/app/canvas.json", canvas);
  put("feature-map/product/features.json", [
    {
      id: "mx-01",
      area: "Mixer",
      name: "Mute a drum",
      src: "list.md MX-01",
      phase: "mvp",
      status: "drawn",
    },
  ]);
  put("feature-map/plan/suggestions.json", [
    {
      id: "tap",
      kind: "add",
      title: "Tap a rhythm in",
      problem: "",
      proposal: "Drawn on TapGrid.",
    },
  ]);
  const file = path.join(root, "feature-map", "config.json");
  return { root, put, canvas, file, load: () => loadConfig(file) };
}

/** @param {ReturnType<typeof gatherCoverage>} r */
const how = (r) => Object.fromEntries(r.boards.map((b) => [b.file, b.how]));

test("every board is bound, named, refused, another state of one, or leads nowhere", () => {
  const p = project();
  bindLiveRule(p.load(), "Mixer.dc.html", "Mute the drum", ["mx-01"]);
  const r = gatherCoverage(p.load());
  assert.deepEqual(how(r), {
    "Mixer.dc.html": "bound",
    "MixerWide.dc.html": "state",
    "TapGrid.dc.html": "named",
    "OldMixer.dc.html": "refused",
    "Forgotten.dc.html": "open",
  });
  assert.equal(
    r.boards.find((b) => b.file === "MixerWide.dc.html")?.of,
    "Mixer.dc.html",
  );
  assert.deepEqual(r.open, { boards: 1, notes: 1, app: 0, docs: 0 });
  assert.equal(r.app, null, "no app to read is not an app fully covered");
  assert.equal(
    coverageLine(r),
    "lead nowhere on the map: 1 board, 1 canvas note; between the sources: 1 disagreement",
  );
  // An addition still waiting for an answer about a board the canvas already agrees on.
  assert.deepEqual(
    r.disagree.map((d) => d.id),
    ["tap"],
  );
});

test("a reason closes a gap, and a reworded note opens again", () => {
  const p = project();
  explain(p.load(), "app/Forgotten", "a sketch of the icon, no feature");
  explain(p.load(), "app/n", "order kept: mx-01");
  explain(p.load(), "map/tap", "the size is still open");
  let r = gatherCoverage(p.load());
  assert.equal(how(r)["Forgotten.dc.html"], "explained");
  assert.deepEqual(r.disagree, []);
  assert.equal(r.open.notes, 0);
  assert.deepEqual(noteTexts(r, "all"), []);
  assert.match(noteTexts(r, "app/n")[0], /The kits keep their order\./);

  p.canvas.notes.n.text = "Kits\n\nThe kits are sorted by name.";
  p.put("design/app/canvas.json", p.canvas);
  r = gatherCoverage(p.load());
  assert.equal(r.notes[0].how, "changed");
  assert.match(noteTexts(r, "all")[0], /read before: order kept: mx-01/);

  explain(p.load(), "app/n", null);
  assert.equal(gatherCoverage(p.load()).notes[0].how, "open");
  assert.throws(
    () => explain(p.load(), "app/Nowhere", "x"),
    /nothing is called "app\/Nowhere"/,
  );
  assert.throws(() => explain(p.load(), "app/n", " "), /say why/);
});

test("a pattern covers a family of boards, and a reason for something gone is pointed at", () => {
  const p = project();
  assert.equal(explain(p.load(), "app/*Mixer*", "one screen").count, 3);
  assert.equal(how(gatherCoverage(p.load()))["Mixer.dc.html"], "explained");
  const boards = /** @type {Record<string, unknown>} */ (p.canvas.boards);
  for (const f of ["Mixer", "MixerWide", "OldMixer"])
    delete boards[f + ".dc.html"];
  p.put("design/app/canvas.json", p.canvas);
  assert.deepEqual(gatherCoverage(p.load()).stale, ["boards: app/*Mixer*"]);
});

test("sources that contradict each other are named", () => {
  const p = project();
  bindLiveRule(p.load(), "Mixer.dc.html", "Mute the drum", ["mx-01"]);
  p.put("feature-map/plan/app.json", {
    features: { "mx-01": { state: "missing", note: "no mute" } },
  });
  const said = () =>
    gatherCoverage(p.load()).disagree.find((d) => d.id === "mx-01")?.text || "";
  assert.match(said(), /marks Mixer\.dc\.html as built.*missing/);
  p.canvas.notes.a.name = "Refused";
  p.put("design/app/canvas.json", p.canvas);
  assert.match(said(), /only on refused boards/);
});

test("an answer that no longer holds contradicts nothing", () => {
  const p = project();
  bindLiveRule(p.load(), "Mixer.dc.html", "Mute the drum", ["mx-01"]);
  const app = () =>
    execFileSync(
      "node",
      [
        ...[BIND, "app", p.file, "--verdict", "mx-01"],
        ...["--state", "missing", "--files", "app/src/Mixer.tsx:1"],
      ],
      { stdio: "pipe" },
    );
  /** @param {boolean} read  whether the app is read too */
  const said = (read) =>
    gatherCoverage(p.load(), { app: read })
      .disagree.filter((d) => d.id === "mx-01")
      .map((d) => d.text);
  p.put("app/src/Mixer.tsx", "export const Mixer = () => null;\n");
  for (const config of [false, true]) {
    if (config) {
      const c = JSON.parse(fs.readFileSync(p.file, "utf8"));
      c.import = { app: { code: ["../app/src"] } };
      p.put("feature-map/config.json", c);
    }
    p.put("app/src/Mixer.tsx", "export const Mixer = () => null;\n");
    app();
    for (const read of [true, false])
      assert.match(said(read).join(), /as built.*missing/);
    p.put("app/src/Mixer.tsx", "export const Mixer = () => <Mute />;\n");
    for (const read of [true, false]) assert.deepEqual(said(read), []);
  }
});

test("a dispute between the app and two sources is one item, and a quick check honours its reason", () => {
  const p = project();
  bindLiveRule(p.load(), "Mixer.dc.html", "Mute the drum", ["mx-01"]);
  p.canvas.notes.a.name = "Refused";
  p.put("design/app/canvas.json", p.canvas);
  p.put("feature-map/product/features.json", [
    {
      id: "mx-01",
      area: "Mixer",
      name: "Mute a drum",
      desc: "Mute the drum, or set it from 0 to 100",
      src: "list.md MX-01",
      phase: "mvp",
      status: "drawn",
    },
  ]);
  p.put(
    "app/MixerScreen.tsx",
    `export const MixerScreen = () => <View><Text>Mute the drum</Text><Slider min={0} max={200} /></View>;\n`,
  );
  const cfg = JSON.parse(fs.readFileSync(p.file, "utf8"));
  cfg.import = { app: { code: ["../app"] } };
  p.put("feature-map/config.json", cfg);
  const ids = (/** @type {boolean} */ app) =>
    gatherCoverage(p.load(), { app }).disagree.filter((d) => d.id === "mx-01");
  assert.match(ids(true)[0].text, /the list says 0–100, .* goes 0–200/);
  assert.match(ids(true)[0].text, /only on refused boards/);
  assert.equal(ids(true).length, 1);
  explain(p.load(), "map/mx-01", "the app is right, the list follows");
  assert.deepEqual([ids(true), ids(false)], [[], []]);
  p.put(
    "app/MixerScreen.tsx",
    `export const MixerScreen = () => <View><Text>Mute the drum</Text><Slider min={0} max={300} /></View>;\n`,
  );
  assert.equal(ids(true).length, 1, "another limit opens it again");
});

test("a feature the documents define and the list lacks is a gap", () => {
  const p = project();
  p.put("feature-map/product/features.json", [
    ...[1, 2, 3].map((n) => ({
      id: "mx-0" + n,
      area: "Mixer",
      name: "Mixer " + n,
      src: "list.md MX-0" + n,
      phase: "mvp",
      status: "none",
    })),
  ]);
  p.put(
    "docs/contract.md",
    `| Code | What |
| --- | --- |
| \`MX-01\` | Mute |
| \`MX-02\` | Solo |
| \`MX-03\` | Volume |
| \`MX-04\` | Pan |
| \`KT-01\` | A whole area the list does not have |
`,
  );
  p.put("docs/notes.md", "- UTF-8 everywhere\n- MX-01 uses RFC-7231\n");
  const codes = () =>
    gatherCoverage(p.load()).docs.map((d) => [d.key, d.how, d.path, d.line]);
  assert.deepEqual(codes(), [
    ["KT-1", "open", "docs/contract.md", 7],
    ["MX-4", "open", "docs/contract.md", 6],
  ]);
  explain(p.load(), "doc/KT-1", "dropped in March");
  assert.deepEqual(
    codes().map(([k, how]) => [k, how]),
    [
      ["KT-1", "explained"],
      ["MX-4", "open"],
    ],
  );
  assert.equal(gatherCoverage(p.load()).open.docs, 1);
});

test("a settled item is no open question, and an agreed addition needs its row", () => {
  const p = project();
  p.put("feature-map/plan/suggestions.json", [
    {
      id: "tap",
      kind: "add",
      title: "Tap a rhythm in",
      problem: "",
      proposal: "Drawn on TapGrid.",
      outcome: "accepted",
      outcomeFrom: "canvas mark “Agreed”",
    },
    {
      id: "old",
      kind: "improve",
      title: "The old mixer",
      problem: "",
      proposal: "OldMixer.dc.html",
      outcome: "rejected",
    },
  ]);
  const r = gatherCoverage(p.load());
  assert.deepEqual(
    r.disagree.map((d) => d.text),
    [
      "an addition already agreed (canvas mark “Agreed”) that the list does not have: add its row",
    ],
  );
});

test("a board is read with the boards it shows inside itself", () => {
  const p = project();
  const r = bindLiveRule(p.load(), "MixerWide.dc.html", "Mute the drum", [
    "mx-01",
  ]);
  assert.equal(r.found, 1);
  const res = check(p.load());
  assert.deepEqual(res.problems, []);
  assert.equal(res.bindings["mx-01"][0].board, "MixerWide.dc.html");
  assert.throws(
    () => bindLiveRule(p.load(), "MixerWide.dc.html", "Solo", ["mx-01"]),
    /never shows "Solo"/,
  );
  const wide = inventory(p.load(), { board: "MixerWide.dc.html" })[0];
  assert.deepEqual([wide.inside, wide.items], [["Mixer.dc.html"], []]);
  // Boards that show each other must not send the reader round for ever.
  p.put(
    "design/app/Mixer.dc.html",
    dc(
      '<button>Mute the drum</button><dc-import name="MixerWide"></dc-import>',
    ),
  );
  assert.deepEqual(check(p.load()).problems, []);
  assert.doesNotThrow(() => gatherEvidence(p.load()));
});

test("a build records marks and notes that changed; the page hears of the marks only", () => {
  const p = project();
  const build = () => B.build(p.load());
  const data = () =>
    fs.readFileSync(path.join(p.root, "feature-map/dist/index.html"), "utf8");
  const first = build();
  assert.equal(first.news, null, "where things stand at first is not news");
  p.canvas.notes.n.text = "Kits, sorted\n\nBy name.";
  p.put("design/app/canvas.json", p.canvas);
  const noted = build();
  assert.deepEqual(noted.news?.notes, [
    { canvas: "app", id: "n", title: "Kits, sorted", change: "changed" },
  ]);
  assert.ok(
    noted.summary.some((l) =>
      l.startsWith("Canvas notes to read: app/n changed “Kits, sorted”"),
    ),
  );
  assert.doesNotMatch(data(), /Kits, sorted/);
  assert.equal(noted.contentId, first.contentId, "readers see no change");

  p.canvas.notes.c.name = "In the app";
  p.put("design/app/canvas.json", p.canvas);
  const marked = build();
  assert.deepEqual(marked.news?.marks, [
    {
      canvas: "app",
      board: "TapGrid.dc.html",
      title: "Tap grid",
      from: "agreed",
      to: "done",
    },
  ]);
  assert.ok(
    marked.summary.some((l) =>
      l.startsWith("Marks changed on the canvas: Tap grid (agreed → done)"),
    ),
  );
  assert.notEqual(marked.contentId, noted.contentId);
  assert.match(
    fs.readFileSync(path.join(p.root, "feature-map/DESIGNS.md"), "utf8"),
    /\| Board \| Mark \|/,
  );
});

test("an app with no recognised screen is not called fully described", () => {
  const p = project();
  p.put(
    "app/src/feature-roadmap.tsx",
    "export const Roadmap = () => <Button>Move to phase</Button>;",
  );
  const config = JSON.parse(fs.readFileSync(p.file, "utf8"));
  config.import = { app: { code: ["../app/src"] } };
  p.put("feature-map/config.json", config);
  const said = () => execFileSync("node", [BIND, "coverage", p.file], utf8);
  assert.match(said(), /no app screen was recognised, so none was compared/);
  assert.doesNotMatch(said(), /every screen/);

  p.put(
    "app/src/MixerScreen.tsx",
    "export const MixerScreen = () => <Button>Mute the drum</Button>;",
  );
  execFileSync(
    "node",
    [
      ...[BIND, "app", p.file, "--verdict", "mx-01", "--state", "in"],
      ...["--files", "app/src/MixerScreen.tsx:1"],
    ],
    utf8,
  );
  assert.match(said(), /every screen of the app is described .*\(1 read\)/);
});

test("the command prints the gaps, and a build names them in one line", () => {
  const p = project();
  /** @param {...string} args */
  const run = (...args) =>
    execFileSync("node", [BIND, ...args], { encoding: "utf8" });
  const out = run("coverage", p.file);
  assert.match(out, /✗ app\/Forgotten\.dc\.html · Forgotten/);
  assert.match(out, /✗ app\/n “Kits” · beside Mixer\.dc\.html/);
  assert.match(out, /≠ map\/tap: an open suggestion/);
  assert.match(run("check", p.file), /coverage: lead nowhere on the map: /);
  assert.match(run("coverage", p.file, "--read", "all"), /keep their order/);
  run("coverage", p.file, "--explain", "app/Forgotten", "only a sketch");
  assert.doesNotMatch(run("coverage", p.file), /✗ app\/Forgotten/);
  const saved = JSON.parse(run("coverage", p.file, "--json"));
  assert.deepEqual(saved.open, { boards: 2, notes: 1, app: 0, docs: 0 });
  assert.match(run("doctor", p.file), /the structure and every reference/);
  run("build", p.file);
  const page = fs.readFileSync(
    path.join(p.root, "feature-map/dist/index.html"),
    "utf8",
  );
  assert.doesNotMatch(
    page,
    /only a sketch/,
    "the reasons stay with the keeper",
  );
});
