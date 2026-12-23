// The app check: which features the app itself has, read from its source (strings, element ids, feature codes,
// screens) and from saved screens of a built app; checked verdicts win; the page shows it and stops calling a feature
// the app has an experiment. Run: node --test tool/test/app.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import {
  gatherApp,
  lex,
  looksShown,
  readSource,
  readUiDump,
  writeVerdict,
} from "../lib/app.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";
import { builtData } from "./helpers/page-data.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bind.mjs",
);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "feature-app-"));

const BOARD = `<!doctype html><html><head><meta charset="utf-8"><title>b</title></head><body>
<h2>Editor</h2><button id="tap">Tap tempo</button><button id="met">Metronome</button>
</body></html>`;

/** @param {string} root @param {string} rel @param {string} body */
function put(root, rel, body) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
}

/** A map with one board, six features, and an app: screens, a component, a dictionary, tests and built-app dumps. */
function project() {
  const root = tmp();
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "proto", url: "https://example.invalid/p", kind: "html" }],
    phases: ["MVP", "Beta"],
    current: "MVP",
    root,
  });
  const dir = path.join(root, "feature-map");
  const cfgFile = path.join(dir, "config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases[0].boards = [
    { file: "Board.html", title: "Editor · main", w: 400, h: 300 },
  ];
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  put(root, "design/proto/Board.html", BOARD);
  const features = [
    {
      id: "ex-01",
      area: "Editor",
      name: "Tap tempo",
      desc: "Set the tempo with «Tap tempo».",
      src: "list.md EX-01",
      phase: "-",
      status: "none",
    },
    {
      id: "ex-02",
      area: "Editor",
      name: "Keep at most 80 undo snapshots",
      src: "list.md EX-02",
      phase: "-",
      status: "none",
      quality: true,
    },
    {
      id: "ex-03",
      area: "Export",
      name: "Export the project as a MIDI file",
      src: "list.md EX-03",
      phase: "-",
      status: "none",
    },
    {
      id: "ex-04",
      area: "Editor",
      name: "Reorder tabs by dragging on a desktop",
      src: "list.md EX-04",
      phase: "-",
      status: "none",
      quality: true,
    },
    {
      id: "ex-05",
      area: "Editor",
      name: "Cycle ride cells through bow, bell and shoulder",
      src: "list.md EX-05",
      phase: "-",
      status: "none",
    },
    {
      id: "ex-06",
      area: "Editor",
      name: "Turn the click on and off",
      src: "list.md EX-06",
      phase: "beta",
      status: "none",
    },
  ];
  fs.writeFileSync(
    path.join(dir, "product", "features.json"),
    JSON.stringify(features),
  );
  // The app: Russian source strings with an English dictionary, as many React Native apps keep them.
  put(
    root,
    "app/src/screens/EditorScreen.tsx",
    `import { TempoRow } from '../editor/TempoRow';
// EX-04 removed: a phone has no desktop drag.
// EX-06: the click switch sits beside EX-01's tap tempo row.
export function EditorScreen() {
  const t = (s: string) => s;
  return <View testID="editor">
    <TempoRow />
    <Button label={t('Метроном')} style={{ alignItems: 'center' }} />
    <Text>Don't panic</Text>
  </View>;
}
`,
  );
  put(
    root,
    "app/src/editor/TempoRow.tsx",
    `export function TempoRow() {
  /* a comment with 'quotes' that is not a string */
  return <Button testID="tap-tempo" label="Tap tempo" />;
}
`,
  );
  put(
    root,
    "app/src/screens/ProjectsScreen.tsx",
    `import { ExportPanel } from '../export/ExportPanel';
export const ProjectsScreen = () => <ExportPanel />;
`,
  );
  put(
    root,
    "app/src/export/ExportPanel.tsx",
    `export const ExportPanel = () => <Button title="Export MIDI file" testID={\`export-\${kind}\`} />;
`,
  );
  put(
    root,
    "app/src/state/history.ts",
    `// EX-02: the undo history keeps at most 80 snapshots.
export const LIMIT = 80;
`,
  );
  put(
    root,
    "app/src/i18n/en.ts",
    `export const en = {
  'Метроном': 'Metronome',
  'Партия': 'Pattern',
};
`,
  );
  put(
    root,
    "app/src/editor/TempoRow.test.tsx",
    `it('EX-01 taps', () => {});\n`,
  );
  // What a built app showed: a Maestro hierarchy and an Android uiautomator dump.
  put(
    root,
    "dumps/editor.json",
    JSON.stringify({
      attributes: { text: "" },
      children: [
        {
          attributes: { text: "Tap tempo", "resource-id": "tap-tempo" },
          children: [],
        },
      ],
    }),
  );
  put(
    root,
    "dumps/projects.xml",
    `<?xml version="1.0"?><hierarchy><node text="Export MIDI file" resource-id="com.acme:id/export-midi" content-desc=""/></hierarchy>`,
  );
  const load = () => {
    const c = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    c.__dir = dir;
    c.__file = cfgFile;
    return c;
  };
  return { root, dir, cfgFile, load };
}

/** Turns the app check on in the config. @param {string} cfgFile @param {Record<string, unknown>} app */
function setApp(cfgFile, app) {
  const raw = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  raw.import = { ...(raw.import || {}), app };
  fs.writeFileSync(cfgFile, JSON.stringify(raw, null, 1));
}

test("shown words: other alphabets, sentences and capitalised words; never paths, identifiers or styles", () => {
  for (const s of [
    "Tap tempo",
    "Метроном",
    "Settings",
    "Export MIDI file",
    "Ещё",
  ])
    assert.ok(looksShown(s), s);
  for (const s of [
    "center",
    "flex-start",
    "./TempoRow",
    "@/state",
    "onPress",
    "a = b",
    "#fff",
    "x",
    "<b>Bold</b>",
    "12:30",
  ])
    assert.ok(!looksShown(s), s);
});

test("lexing: strings with offsets, comments blanked, an apostrophe in text is not a string", () => {
  const src =
    "// it's a comment\nconst a = 'one'; /* 'two' */ const b = `three ${x} four`;\n<Text>Don't</Text>";
  const { code, strings } = lex(src);
  assert.deepEqual(
    strings.map((s) => s.text),
    ["one", "three ", " four"],
  );
  assert.ok(
    !code.includes("comment") && !code.includes("two"),
    "comments are blanked",
  );
  assert.ok(code.includes("Don't"), "text between tags is kept");
  assert.equal(
    code.split("\n").length,
    src.split("\n").length,
    "lines are kept",
  );
});

test("lexing: nested template expressions and regular expressions do not leak identifiers", () => {
  const src =
    'const label = `Tap ${format({ value: "}" }, /}/, `inner ${"}"}`)} tempo`;\n' +
    'const pattern = /R\\.string\\.fake|testID="fake"/;\n' +
    "const real = R.string.realLabel;";
  const { code, strings } = lex(src);

  assert.deepEqual(
    strings.map((s) => s.text),
    ["Tap ", " tempo"],
  );
  assert.ok(code.includes("R.string.realLabel"));
  assert.ok(!code.includes("R.string.fake"));
  assert.ok(!code.includes('testID="fake"'));
  assert.equal(src.slice(strings[1].at, strings[1].at + 6), " tempo");
});

test("source IDs and localization references ignore comments and string literals", () => {
  const root = tmp();
  const file = path.join(root, "Screen.tsx");
  put(
    root,
    "Screen.tsx",
    `// testID="line-comment" R.string.lineComment
/* testID="block-comment" R.string.blockComment */
const single = 'testID="single-string" R.string.singleString';
const double = "testID='double-string' R.string.doubleString";
const template = \`testID="template-string" R.string.templateString\`;
const button = <Button testID="tap-tempo" title="Tap tempo" />;
const dynamic = <Button testID={\`export-\${kind}\`} />;
const label = R.string.realLabel;
`,
  );
  const source = readSource(file, "src/Screen.tsx", null);
  assert.ok(source);
  assert.deepEqual(
    source.ids.map((x) => x.id),
    ["tap-tempo", "export-${kind}"],
  );
  assert.deepEqual(
    source.strings.filter((x) => x.n.startsWith("@string/")).map((x) => x.n),
    ["@string/realLabel"],
  );
  assert.ok(source.strings.some((x) => x.text === "Tap tempo"));
});

test("markup evidence ignores XML and Vue comments and script string literals", () => {
  const root = tmp();
  put(
    root,
    "strings.xml",
    `<!-- <string name="fake">Fake</string><Button id="fake"/> @string/comment -->
<resources><string name="real">Metronome</string></resources>
<Button id="real-id" />`,
  );
  const xml = readSource(
    path.join(root, "strings.xml"),
    "values/strings.xml",
    null,
  );
  assert.ok(xml);
  assert.deepEqual(xml.pairs, [["real", "Metronome"]]);
  assert.deepEqual(
    xml.ids.map((x) => x.id),
    ["real-id"],
  );

  put(
    root,
    "Editor.vue",
    `<!-- <button data-testid="comment-id">Comment</button> -->
<template><button data-testid="editor" aria-label="Tap tempo">Tap tempo</button></template>
<script>
const example = 'data-testid="script-string" R.string.fake';
const label = R.string.realLabel;
// data-testid="script-comment"
</script>`,
  );
  const vue = readSource(path.join(root, "Editor.vue"), "src/Editor.vue", null);
  assert.ok(vue);
  assert.deepEqual(
    vue.ids.map((x) => x.id),
    ["editor"],
  );
  assert.deepEqual(
    vue.strings.filter((x) => x.n.startsWith("@string/")).map((x) => x.n),
    ["@string/realLabel"],
  );
  assert.ok(vue.strings.some((x) => x.text === "Tap tempo"));
});

test("markup scanning respects real script boundaries and preserves script strings containing comment markers", () => {
  const root = tmp();
  put(
    root,
    "Editor.vue",
    `<template>
  <div data-template="<script>" id="template-id" aria-label="@string/templateLabel"></div>
  <div data-source="from './attribute-fake'"></div>
  <p>R.string.fakeMarkup</p>
  <p>from './template-fake'</p>
  <!-- import Commented from './commented' -->
  <scripture>R.string.fakeTag</scripture>
</template>
<script setup lang="ts">
import { actual } from "./real-script";
const dynamic = import("./dynamic-script");
const example = "<!-- R.string.fakeComment -->";
const importExample = "import StringImport from './script-string'";
// import ScriptComment from "./script-comment";
const label = R.string.realScript;
const element = document.createElement("button");
element.id = "script-drawn-id";
const hidden = 'id="script-string" R.string.scriptString';
</script>
<style>
  @import "./style.css";
  [id="style-selector"] { color: red; }
</style>`,
  );

  const source = readSource(
    path.join(root, "Editor.vue"),
    "src/Editor.vue",
    null,
  );
  assert.ok(source);
  assert.deepEqual(
    source.ids.map((x) => x.id),
    ["template-id", "script-drawn-id"],
  );
  assert.deepEqual(
    source.strings.filter((x) => x.n.startsWith("@string/")).map((x) => x.n),
    ["@string/templateLabel", "@string/realScript"],
  );
  assert.deepEqual(source.imports, ["./real-script", "./dynamic-script"]);
});

test("Android XML resource parsing accepts single quotes and reordered attributes", () => {
  const root = tmp();
  put(
    root,
    "strings.xml",
    `<resources>
  <!-- <string name="fake">Fake</string> -->
  <string formatted="false" name='welcome'>Welcome</string>
</resources>`,
  );
  put(
    root,
    "layout.xml",
    `<Button android:contentDescription='Play' android:id='@+id/play' android:text='@string/welcome' />`,
  );

  const strings = readSource(
    path.join(root, "strings.xml"),
    "values/strings.xml",
    null,
  );
  const layout = readSource(
    path.join(root, "layout.xml"),
    "layout/main.xml",
    null,
  );
  assert.ok(strings);
  assert.ok(layout);
  assert.deepEqual(strings.pairs, [["welcome", "Welcome"]]);
  assert.deepEqual(
    layout.ids.map((x) => x.id),
    ["play"],
  );
  assert.deepEqual(
    layout.strings.filter((x) => x.n.startsWith("@string/")).map((x) => x.n),
    ["@string/welcome"],
  );
});

test("built-app screens: Maestro JSON, uiautomator XML and saved web pages", () => {
  const d = tmp();
  put(
    d,
    "a.json",
    JSON.stringify({
      attributes: {
        text: "Tap tempo",
        accessibilityText: "Play",
        "resource-id": "com.x:id/play",
      },
      children: [{ attributes: { hintText: "BPM" } }],
    }),
  );
  put(
    d,
    "b.xml",
    '<hierarchy><node text="Export &amp; share" content-desc="Close" resource-id="com.x:id/close"/></hierarchy>',
  );
  put(
    d,
    "c.html",
    '<body><button id="go" aria-label="Start">Go now</button></body>',
  );
  const a = readUiDump(path.join(d, "a.json"));
  assert.ok(
    a.texts.has("tap tempo") && a.texts.has("play") && a.texts.has("bpm"),
  );
  assert.ok(
    a.ids.has("play"),
    "the package prefix of an Android id is dropped",
  );
  const b = readUiDump(path.join(d, "b.xml"));
  assert.ok(
    b.texts.has("export & share") && b.texts.has("close") && b.ids.has("close"),
  );
  const c = readUiDump(path.join(d, "c.html"));
  assert.ok(c.texts.has("go now") && c.texts.has("start") && c.ids.has("go"));
});

test("the check finds features by code, label, design words and phrases; a removal note is no match", () => {
  const { root, load, cfgFile } = project();
  B.bindRule(load(), "Board.html", { text: "Metronome" }, ["ex-06"]);
  setApp(cfgFile, { code: ["../app/src"] });
  const r = /** @type {import("../lib/app.mjs").AppReport} */ (
    gatherApp(load())
  );
  const s = (id) => r.byFeature[id].state;
  const kinds = (id) => r.byFeature[id].hits.map((h) => h.kind);
  assert.equal(s("ex-01"), "code");
  assert.ok(
    kinds("ex-01").includes("label") && kinds("ex-01").includes("test"),
    "the quoted label and the test",
  );
  assert.equal(s("ex-02"), "code");
  assert.equal(r.byFeature["ex-02"].hits[0].path, "app/src/state/history.ts");
  assert.equal(
    s("ex-03"),
    "code",
    "an app string whose words the description holds",
  );
  assert.deepEqual(
    r.byFeature["ex-03"].screens,
    ["Projects"],
    "the component's screen, through its importer",
  );
  assert.equal(
    s("ex-04"),
    "none",
    "a comment saying it was removed is not presence",
  );
  assert.ok(r.byFeature["ex-04"].hits.some((h) => h.neg));
  assert.equal(s("ex-05"), "none");
  assert.equal(
    s("ex-06"),
    "code",
    "the bound design's words, through the app's dictionary",
  );
  assert.ok(
    r.byFeature["ex-06"].hits.some(
      (h) => h.kind === "bound" && h.text === "Метроном",
    ),
  );
  assert.deepEqual(r.byFeature["ex-06"].screens, ["Editor"]);
  assert.deepEqual(r.screens, ["Editor", "Projects"]);
  assert.equal(r.files.dicts, 1, "the dictionary is no place in the app");
  assert.ok(!r.byFeature["ex-06"].hits.some((h) => h.path.includes("i18n")));
  assert.deepEqual(
    r.byFeature["ex-06"].related,
    ["ex-01"],
    "features sharing a file of the app",
  );
  assert.equal(r.counts.inApp, 4);
  assert.ok(fs.existsSync(path.join(root, "app/src/i18n/en.ts")));
});

test("saved screens of a built app mark features seen there; a checked verdict wins over the match", () => {
  const { load, cfgFile } = project();
  setApp(cfgFile, { code: ["../app/src"], ui: ["../dumps"] });
  writeVerdict(load(), "ex-05", {
    state: "partial",
    note: "bow and bell only",
    by: "claude",
  });
  writeVerdict(load(), "ex-02", {
    state: "missing",
    note: "the limit is never applied",
  });
  const r = /** @type {import("../lib/app.mjs").AppReport} */ (
    gatherApp(load())
  );
  assert.equal(r.byFeature["ex-01"].state, "ui");
  assert.equal(
    r.byFeature["ex-03"].state,
    "ui",
    "a phrase on a uiautomator dump",
  );
  assert.equal(r.byFeature["ex-05"].state, "partial");
  assert.equal(r.byFeature["ex-05"].auto, "none");
  assert.equal(r.byFeature["ex-02"].state, "missing");
  assert.equal(
    r.byFeature["ex-02"].auto,
    "code",
    "the match is kept beside the verdict",
  );
  assert.deepEqual(
    r.ui.map((u) => u.name),
    ["editor", "projects"],
  );
  assert.equal(
    B.doctor(load()).filter((p) => /app/.test(p)).length,
    0,
    "the verdicts file passes the doctor",
  );
  writeVerdict(load(), "ex-99", { state: "in" });
  assert.ok(B.doctor(load()).some((p) => /unknown feature: ex-99/.test(p)));
});

test("the build carries the check, places unplaced features the app has, and leaves the list as it is", () => {
  const { dir, load, cfgFile } = project();
  setApp(cfgFile, { code: ["../app/src"], phase: "mvp" });
  writeVerdict(load(), "ex-05", { state: "missing", note: "not built" });
  const before = fs.readFileSync(
    path.join(dir, "product", "features.json"),
    "utf8",
  );
  const out = tmp();
  const built = B.build(load(), { out });
  const page = builtData(out);
  const data = page.FEATURE_BIND;
  assert.equal(data.app.by["ex-02"].s, "code");
  assert.equal(data.app.by["ex-02"].h[0][1], "app/src/state/history.ts");
  assert.equal(data.app.by["ex-05"].v.s, "missing");
  const plan = page.PM_DATA;
  assert.ok(
    !("app" in plan),
    "the verdicts reach the page once, with the check, not again as plan data",
  );
  const rows = page.FEATURE_ROWS;
  const row = (id) => rows.find((x) => x.id === id);
  assert.equal(row("ex-02").phase, "mvp");
  assert.equal(row("ex-02").phaseFrom, "app");
  assert.equal(row("ex-05").phase, "-", "not found in the app: left unplaced");
  assert.equal(row("ex-06").phase, "beta", "a phase the list gives is kept");
  assert.equal(
    fs.readFileSync(path.join(dir, "product", "features.json"), "utf8"),
    before,
  );
  assert.ok(fs.existsSync(path.join(dir, "log", "app.json")));
  assert.equal(
    built.app.placed,
    3,
    "the three found in the app and left unplaced",
  );
  setApp(cfgFile, { code: ["../app/src"], phase: "Later" });
  assert.ok(B.doctor(load()).some((p) => /import\.app\.phase "Later"/.test(p)));
});

test("the command: needs folders, saves them, lists what to check and records verdicts", () => {
  const { dir, cfgFile } = project();
  const run = (...a) =>
    execFileSync("node", [BIND, "app", cfgFile, ...a], {
      cwd: dir,
      encoding: "utf8",
    });
  assert.throws(
    () => run(),
    (e) => /needs the app's source/.test(String(e.stdout)),
  );
  const out = run(
    "--code",
    "../app/src",
    "--code",
    "../app/src/i18n",
    "--save",
    "--todo",
  );
  assert.match(out, /in the app: 4 of 6 features/);
  assert.match(out, /ex-05/);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(cfgFile, "utf8")).import.app.code,
    ["../app/src", "../app/src/i18n"],
  );
  assert.match(
    run("--verdict", "ex-05", "--state", "partial", "--note", "bow only"),
    /ex-05: partial · bow only/,
  );
  assert.match(
    run("--feature", "ex-05"),
    /partial \(checked by claude: bow only; the match says none\)/,
  );
  assert.match(run(), /1 checked by reading the code/);
  assert.match(run("--verdict", "ex-05", "--state", "clear"), /cleared/);
  assert.throws(
    () => run("--verdict", "nope", "--state", "in"),
    (e) => /unknown feature/.test(String(e.stderr)),
  );
});

test(
  "the page: a feature the app has is not an experiment, and its drawer says where it is",
  { skip: !findChrome() && "no Chrome (CHROME_PATH)" },
  async () => {
    const { load, cfgFile } = project();
    setApp(cfgFile, { code: ["../app/src"] });
    writeVerdict(load(), "ex-03", {
      state: "removed",
      note: "dropped on purpose",
      by: "claude",
    });
    const out = tmp();
    B.build(load(), { out, dry: true });
    const srv = await serve(out);
    const page = await launch(/** @type {string} */ (findChrome()));
    try {
      await page.goto(srv.url + "/index.html#f-ex-02");
      const got = await page.eval(`new Promise((done) => {
        const t0 = Date.now();
        const tick = () => {
          const d = document.getElementById("drawer");
          if ((d && !d.hidden && /In the app/.test(d.textContent)) || Date.now() - t0 > 8000)
            return done({ drawer: d ? d.textContent : "", rows: window.FeatureMapPanel.exportBaseline().features.map((f) => [f.id, f.phase, f.condition]) });
          setTimeout(tick, 100);
        };
        tick();
      })`);
      assert.match(got.drawer, /In the app's code/);
      assert.match(got.drawer, /app\/src\/state\/history\.ts:1/);
      const cond = Object.fromEntries(
        got.rows.map(([id, ph, c]) => [id, ph + " " + c]),
      );
      // Two qualities (nothing to draw) without a phase: only the one the app lacks is an experiment.
      assert.equal(
        cond["ex-02"],
        "- review",
        "in the app: waiting for approval, not an experiment",
      );
      assert.equal(
        cond["ex-04"],
        "- experimental",
        "not in the app (its code only says it was removed)",
      );
      assert.equal(
        cond["ex-05"],
        "- develop",
        "undesigned comes first, as before",
      );
      assert.equal(
        cond["ex-03"],
        "- out",
        "removed on purpose: left out, not work still to do",
      );
    } finally {
      await page.close();
      srv.close();
    }
  },
);

test(
  "the page leads with what is built when it has an app to compare with, and looks as before when it has none",
  { skip: !findChrome() && "no Chrome (CHROME_PATH)" },
  async () => {
    const { load, cfgFile } = project();
    // One feature of each kind in the current phase: confirmed, partly built and not built; the rest as matched.
    const list = path.join(path.dirname(cfgFile), "product", "features.json");
    const rows = JSON.parse(fs.readFileSync(list, "utf8"));
    for (const f of rows)
      if (["ex-01", "ex-03", "ex-05"].includes(f.id)) f.phase = "mvp";
    fs.writeFileSync(list, JSON.stringify(rows));
    writeVerdict(load(), "ex-01", { state: "in", note: "", by: "claude" });
    writeVerdict(load(), "ex-05", { state: "partial", note: "", by: "claude" });
    writeVerdict(load(), "ex-03", { state: "missing", note: "", by: "claude" });
    const without = tmp();
    B.build(load(), { out: without, dry: true });
    setApp(cfgFile, { code: ["../app/src"], phase: "mvp" });
    const out = tmp();
    B.build(load(), { out, dry: true });
    const page = await launch(/** @type {string} */ (findChrome()));
    /** @param {string} dir */
    const read = async (dir) => {
      const srv = await serve(dir);
      try {
        await page.goto(srv.url + "/index.html#table");
        return await page.eval(`new Promise((done) => {
          const t0 = Date.now();
          const q = (key) => document.querySelector('[data-fkey="' + key + '"]');
          const tick = () => {
            if (!q("rd-main") && Date.now() - t0 < 8000) return setTimeout(tick, 100);
            const app = q("rd-app");
            const got = {
              app: app && app.textContent,
              parts: [...document.querySelectorAll('[data-fkey^="rc:app:"]')].map((e) => e.dataset.fkey.slice(7)),
              statuses: [...document.querySelectorAll('.st[class*=" in-"]')].map((e) => e.textContent.trim()),
            };
            if (!app) return done(got);
            q("rc:app:partial").click();
            setTimeout(() => {
              got.partly = [...document.querySelectorAll(".fname")].map((e) => e.textContent.trim());
              done(got);
            }, 300);
          };
          tick();
        })`);
      } finally {
        srv.close();
      }
    };
    try {
      const old = await read(without);
      assert.equal(old.app, null, "no app check, no claim about the app");
      assert.deepEqual([old.parts, old.statuses], [[], []]);
      const got = await read(out);
      assert.match(got.app, /in the app/i);
      assert.ok(got.parts.includes("partial") && got.parts.includes("missing"));
      for (const label of ["Built", "Partly built", "Not built"])
        assert.ok(
          got.statuses.some((/** @type {string} */ s) => s.startsWith(label)),
          `${label} in ${got.statuses.join(" | ")}`,
        );
      assert.equal(got.partly.length, 1);
      assert.match(got.partly[0], /Cycle ride cells/);
    } finally {
      await page.close();
    }
  },
);
