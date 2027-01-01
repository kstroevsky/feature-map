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
import { makeAnswer } from "../lib/answer-record.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";
import { builtData } from "./helpers/page-data.mjs";
import { project as repository } from "./helpers/repo.mjs";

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
    // Chrome first: a server left open by a failed start keeps the whole test run waiting.
    const page = await launch(/** @type {string} */ (findChrome()));
    let srv;
    try {
      srv = await serve(out);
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
      // Nobody has read that code yet: found there, not said to be in the app.
      assert.match(got.drawer, /In the appFound in the app's code/);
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
      srv?.close();
    }
  },
);

test(
  "the one file to share shows a design when it is opened straight at its link",
  { skip: !findChrome() && "no Chrome (CHROME_PATH)" },
  async () => {
    const { load } = project();
    B.bindRule(load(), "Board.html", { attr: 'id="tap"' }, ["ex-01"]);
    const built = B.build(load(), { out: tmp(), dry: true });
    // Alone, as someone it was sent to has it: nothing beside it can answer a request.
    const alone = tmp();
    fs.copyFileSync(built.standalone, path.join(alone, "map.html"));
    const page = await launch(/** @type {string} */ (findChrome()));
    let srv;
    try {
      srv = await serve(alone);
      await page.goto(srv.url + "/map.html#design-ex-01");
      const shown = await page.eval(`new Promise((done) => {
        const t0 = Date.now();
        const tick = () => {
          // Drawn around the element once the board, which answers from its own frame, says where it is.
          const outlined = document.querySelectorAll(".fb-board .fb-ov .fb-box").length;
          const failed = [...document.querySelectorAll(".fb-failed, .fb-pfail")].some((e) => e.offsetParent);
          if (outlined || failed || Date.now() - t0 > 8000) return done({ outlined, failed });
          setTimeout(tick, 100);
        };
        tick();
      })`);
      assert.deepEqual(shown, { outlined: 1, failed: false });
    } finally {
      await page.close();
      srv?.close();
    }
  },
);

test(
  "above a design stands the phase the map shows, in the map's own words",
  { skip: !findChrome() && "no Chrome (CHROME_PATH)" },
  async () => {
    const { load, cfgFile } = project();
    B.bindRule(load(), "Board.html", { attr: 'id="tap"' }, ["ex-01"]);
    const settings = path.join(path.dirname(cfgFile), "product/project.json");
    const own = JSON.parse(fs.readFileSync(settings, "utf8"));
    const placed = own.phases[0];
    own.language = "ru";
    own.phases.find((phase) => phase.k === "-").t = "Без фазы";
    fs.writeFileSync(settings, JSON.stringify(own));
    const flow = {
      id: "play",
      title: "Play",
      steps: [{ title: "Tap", features: ["ex-01"] }],
    };
    fs.writeFileSync(
      path.join(path.dirname(cfgFile), "plan/flows.json"),
      JSON.stringify([flow]),
    );
    writeVerdict(load(), "ex-01", { state: "in", note: "", by: "claude" });
    const unplaced = tmp();
    B.build(load(), { out: unplaced, dry: true });
    // The list names no phase; the app has the feature, so the map shows it in this one.
    setApp(cfgFile, { code: ["../app/src"], phase: placed.k });
    const inApp = tmp();
    B.build(load(), { out: inApp, dry: true });
    const page = await launch(/** @type {string} */ (findChrome()));
    /** @type {any[]} */
    const servers = [];
    try {
      for (const [out, phase] of [
        [unplaced, "Без фазы"],
        [inApp, placed.t],
      ]) {
        const srv = await serve(out);
        servers.push(srv);
        await page.goto(srv.url + "/index.html#design-ex-01");
        const above = await page.eval(`new Promise((done) => {
          const t0 = Date.now();
          const tick = () => {
            const text = document.querySelector(".fb-eyebrow")?.textContent;
            if (text || Date.now() - t0 > 8000) return done(text);
            setTimeout(tick, 50);
          };
          tick();
        })`);
        assert.equal(String(above).split(" · ").at(-1), phase);
      }
      await page.goto(servers[1].url + "/index.html?flows#flows");
      const hint = await page.eval(`new Promise((done) => {
        const t0 = Date.now();
        const tick = () => {
          const chip = document.querySelector(".fchip")?.title;
          if (chip || Date.now() - t0 > 8000) return done(chip);
          setTimeout(tick, 50);
        };
        tick();
      })`);
      assert.equal(
        hint,
        `Сделано · ${placed.t}`,
        "a flow's hint is in the map's language",
      );
    } finally {
      await page.close();
      for (const srv of servers) srv.close();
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
        const table = await page.eval(`new Promise((done) => {
          const t0 = Date.now();
          const q = (key) => document.querySelector('[data-fkey="' + key + '"]');
          const tick = () => {
            if (!q("rd-main") && Date.now() - t0 < 8000) return setTimeout(tick, 100);
            const app = q("rd-app");
            const got = {
              app: app && app.textContent,
              parts: [...document.querySelectorAll('[data-fkey^="rc:app:"]')].map((e) => e.dataset.fkey.slice(7)),
              statuses: [...document.querySelectorAll('.st[class*=" in-"]')].map((e) => e.textContent.trim()),
              ready: Object.fromEntries(window.FeatureMapPanel.exportBaseline().features.map((f) => [f.id, f.ready])),
              filters: document.querySelector("#facets")?.textContent || "",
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
        await page.goto("about:blank");
        await page.goto(srv.url + "/index.html#overview");
        const overview = await page.eval(`new Promise((done) => {
          const t0 = Date.now();
          const tick = () => {
            const now = document.querySelector('[data-fkey="ov-ready"]');
            if (!now && Date.now() - t0 < 8000) return setTimeout(tick, 100);
            done(now && now.textContent);
          };
          tick();
        })`);
        // One feature opened: its label under "In the app", and what Claude is told when it is asked about it.
        /** @param {string} id */
        const opened = async (id) => {
          await page.goto("about:blank");
          await page.goto(srv.url + "/index.html#f-" + id);
          return page.eval(`(async () => {
            const until = async (find) => {
              for (const t0 = Date.now(); Date.now() - t0 < 8000; ) {
                const got = find();
                if (got) return got;
                await new Promise((next) => setTimeout(next, 50));
              }
              return null;
            };
            const tag = await until(() => document.querySelector("#drawer .appst"));
            if (!tag) return null;
            const seen = {
              label: tag.textContent,
              color: getComputedStyle(tag).color,
              section: tag.closest("section").textContent,
            };
            let told = "";
            window.FeatureMapPanel.pm.sample = async (messages) => {
              told = messages[0].content;
              return { text: "ok" };
            };
            document.querySelector('.dr-tabs [data-fkey="dt:work"]').click();
            (await until(() => document.querySelector('[data-fkey^="ws-p:"]')))?.click();
            await until(() => told);
            return { ...seen, told: told.match(/^In the app: .*$/m)?.[0] };
          })()`);
        };
        return {
          ...table,
          overview,
          ...(table.app && {
            readBySomeone: await opened("ex-01"),
            byWords: await opened("ex-02"),
          }),
        };
      } finally {
        srv.close();
      }
    };
    try {
      const old = await read(without);
      assert.equal(old.app, null, "no app check, no claim about the app");
      assert.deepEqual([old.parts, old.statuses], [[], []]);
      const got = await read(out);
      // One was read by someone; the ones found by their words are shown beside it, not counted in it.
      assert.match(got.app, /MVP1 of \d+ confirmed in the app/);
      assert.equal(got.overview, "1 confirmed in the app");
      // The same for one feature, in its details and in what Claude is told about it.
      const { readBySomeone, byWords } = got;
      assert.equal(readBySomeone.label, "In the app's code");
      assert.match(readBySomeone.told, /^In the app: In the app's code/);
      assert.equal(byWords.label, "Found in the app's code");
      assert.match(byWords.told, /^In the app: Found in the app's code/);
      assert.notEqual(byWords.color, readBySomeone.color, "not as a built one");
      const hint = "Reading the code will tell whether it is there.";
      assert.ok(byWords.section.includes(hint));
      assert.ok(!readBySomeone.section.includes(hint));
      assert.ok(got.parts.includes("found"));
      assert.ok(got.parts.includes("partial") && got.parts.includes("missing"));
      for (const label of ["Built", "Partly built", "Not built"])
        assert.ok(
          got.statuses.some((/** @type {string} */ s) => s.startsWith(label)),
          `${label} in ${got.statuses.join(" | ")}`,
        );
      assert.equal(got.partly.length, 1);
      assert.match(got.partly[0], /Cycle ride cells/);
      // Read by someone: built. Matched by its words: found, a kind of its own in the readiness filter.
      assert.deepEqual(got.ready["ex-01"], ["built"]);
      assert.deepEqual(got.ready["ex-02"], ["found"]);
      assert.match(
        got.filters,
        /Ready to build.*Already in the app\s*1.*Found in the code\s*\d/s,
      );
    } finally {
      await page.close();
    }
  },
);

const MIXER = "app/src/Mixer.tsx";

/** The project of helpers/repo.mjs with a mixer of 30 lines on `main`, and what is recorded about its one feature. */
function answered() {
  const p = repository();
  const config = path.join("feature-map", "config.json");
  const appJson = path.join(p.root, "feature-map", "plan", "app.json");
  const lines = Array.from(
    { length: 30 },
    (_, i) => `export const l${i + 1} = ${i + 1};`,
  );
  /** Writes the mixer as `change` leaves its lines. @param {(l: string[]) => void} [change] */
  const mixer = (change = () => {}) => {
    const now = [...lines];
    change(now);
    p.put(MIXER, now.join("\n") + "\n");
  };
  mixer();
  p.commit("mixer");
  /** @param {...string} args */
  const app = (...args) => p.run("app", config, ...args);
  return {
    ...p,
    config,
    appJson,
    mixer,
    app,
    /** @param {string} files @param {...string} more */
    record: (files, ...more) =>
      app(
        ...["--verdict", "mx-01", "--state", "partial"],
        ...["--note", "bow only", "--files", files, ...more],
      ),
    verdict: () =>
      JSON.parse(fs.readFileSync(appJson, "utf8")).features["mx-01"],
    /** What someone recorded before answers named their code. @param {object} v */
    old: (v) =>
      p.put("feature-map/plan/app.json", { features: { "mx-01": v } }),
    head: (ref = "HEAD") => p.git("rev-parse", ref).trim(),
    feature: () =>
      /** @type {import("../lib/app.mjs").AppReport} */ (gatherApp(p.load()))
        .byFeature["mx-01"],
    page: () => {
      const out = tmp();
      B.build(p.load(), { out, dry: true });
      return builtData(out).FEATURE_BIND.app.by["mx-01"];
    },
  };
}

test("an answer records the code it was read in, and says when that code changed", () => {
  const p = answered();
  assert.match(p.record(MIXER + ":12"), /^mx-01: partial · bow only/);
  const saved = p.verdict();
  assert.equal(saved.commit, p.head());
  assert.match(saved.code[MIXER + ":12"], /^17\.[0-9a-f]{12}\.[0-9a-f]{12}$/);
  assert.equal(saved.match, "none");
  assert.equal(p.feature().verdict?.state, "partial");
  p.mixer((l) => (l[13] = "changed"));
  p.commit("around");
  assert.match(
    p.app("--todo"),
    /to look at again \(1\)[\s\S]*mx-01[\s\S]*partial · bow only[\s\S]*Mixer\.tsx:12: the line is still there, the code around it changed/,
  );
  const again = p.feature();
  assert.equal(again.verdict, undefined);
  assert.equal(again.earlier?.state, "partial");
  assert.equal(again.state, "none", "judged by the check alone");
  assert.match(p.app(), /1 answer to look at again: .*--todo/);
  assert.match(
    p.app("--feature", "mx-01"),
    /to look at again: partial · bow only \(claude, .*the code around it changed/,
  );
  const list = p.app("--todo");
  assert.match(list, /to check by reading the code \(0\)/, "listed once");
  assert.match(p.app("--confirm", "mx-01"), /^mx-01: still partial · bow only/);
  assert.equal(p.feature().standing?.state, "here");
  assert.equal(p.verdict().note, "bow only");
  assert.equal(p.verdict().commit, p.head());
});

test("the answers name their schema by a path that every computer has, whichever copy of the tool runs", () => {
  const p = answered();
  /** What the file says of its schema after an answer. @param {string} [said]  before it */
  const schema = (said) => {
    if (said !== undefined)
      p.put("feature-map/plan/app.json", { $schema: said, features: {} });
    p.record(MIXER + ":12");
    return JSON.parse(fs.readFileSync(p.appJson, "utf8")).$schema;
  };
  // The tool these tests run is not in the project.
  assert.equal(schema(), undefined);
  const own = "../../tools/feature-bind/schemas/app.schema.json";
  const web = "https://example.invalid/app.schema.json";
  assert.equal(schema(own), own);
  assert.equal(schema(web), web);
  // The project's own copy names itself, also in place of a path of one computer.
  const vendored = path.join(p.root, "tools", "feature-bind", "bind.mjs");
  const byOwn = () => {
    const args = ["--verdict", "mx-01", "--state", "in", "--files", MIXER];
    execFileSync("node", [vendored, "app", p.config, ...args], { cwd: p.root });
    return JSON.parse(fs.readFileSync(p.appJson, "utf8")).$schema;
  };
  p.put("feature-map/plan/app.json", { features: {} });
  assert.equal(byOwn(), own);
  schema("../../../../plugins/map/tool/schemas/app.schema.json");
  assert.equal(byOwn(), own);
});

test("uncommitted changes in the cited file are marked, and other files do not matter", () => {
  const p = answered();
  p.put("app/src/Other.tsx", "export const other = 1;\n");
  p.record(MIXER + ":12");
  assert.equal(p.verdict().commit, p.head());
  p.mixer((l) => (l[13] = "changed"));
  p.record(MIXER + ":12");
  assert.match(p.verdict().commit, /^[0-9a-f]{40}\+$/);
  assert.equal(p.feature().standing?.state, "here");
});

test("a confirmed line that moved gets its new number; one that is gone needs a new answer", () => {
  const p = answered();
  p.record(MIXER + ":12");
  p.mixer((l) => {
    l[13] = "changed";
    l.unshift("a", "b", "c");
  });
  p.app("--confirm", "mx-01");
  assert.deepEqual(p.verdict().files, [MIXER + ":15"]);
  p.mixer((l) => l.splice(11, 1));
  const before = fs.readFileSync(p.appJson, "utf8");
  assert.throws(
    () => p.app("--confirm", "mx-01"),
    /the cited line is gone.*--verdict/,
  );
  fs.rmSync(path.join(p.root, MIXER));
  assert.throws(
    () => p.app("--confirm", "mx-01"),
    /the cited file is gone.*--verdict/,
  );
  assert.equal(fs.readFileSync(p.appJson, "utf8"), before);
});

test("a whole file that changed can be confirmed, but not together with a line that is gone", () => {
  const p = answered();
  p.put("app/src/Kit.tsx", "export const kit = 1;\n");
  p.record(`app/src/Kit.tsx,${MIXER}:12`);
  p.put("app/src/Kit.tsx", "export const kit = 2;\n");
  p.app("--confirm", "mx-01");
  assert.equal(p.feature().standing?.state, "here");
  p.put("app/src/Kit.tsx", "export const kit = 3;\n");
  p.mixer((l) => l.splice(11, 1));
  assert.throws(
    () => p.app("--confirm", "mx-01"),
    /Mixer\.tsx:12: the cited line is gone/,
  );
  assert.match(
    p.app("--todo"),
    /Kit\.tsx: the cited file changed or is gone\n.*Mixer\.tsx:12: the cited line is gone/,
    "each place with its own reason",
  );
});

test("a place on another branch is read there, and the answer names that branch's commit", () => {
  const p = answered();
  const there = "feat/next:" + MIXER;
  p.record(there + ":1");
  assert.equal(p.verdict().commit, p.head("feat/next"));
  assert.deepEqual(p.verdict().files, [there + ":1"]);
  assert.equal(
    p.verdict().match,
    "code",
    "what the check finds on that branch",
  );
  assert.equal(p.feature().standing?.why, "gone", "main has other code there");
  assert.throws(
    () => p.record(`${there}:1,main:${MIXER}:1`),
    /names feat\/next and main/,
  );
  assert.throws(
    () => p.record(there + ":1", "--ref", "main"),
    /names main and feat\/next/,
  );
  // Confirmed on this code, the place is no longer the other branch's.
  p.put(MIXER, p.git("show", there));
  p.record(there + ":1");
  assert.equal(p.feature().standing?.state, "carried");
  p.app("--confirm", "mx-01");
  assert.deepEqual(p.verdict().files, [MIXER + ":1"]);
  assert.equal(p.verdict().commit, p.head() + "+");
});

test("an answer describes the code that was looked at: this checkout, or the branch named with --ref", () => {
  const p = answered();
  p.edit((c) => (c.import.app.ref = "feat/next"));
  assert.match(
    p.record(MIXER + ":1"),
    /made from feat\/next, where app\/src\/Mixer\.tsx:1 is not the same.*--ref feat\/next/,
  );
  assert.equal(p.verdict().commit, p.head("main"));
  assert.equal(p.verdict().match, "none", "what the check finds here");
  assert.doesNotMatch(
    p.record(MIXER + ":1", "--ref", "feat/next"),
    /not the same/,
  );
  assert.equal(p.verdict().commit, p.head("feat/next"));
  assert.equal(p.verdict().also[0].commit, p.head("main"));
  const list = p.app("--todo");
  assert.match(list, /read them at feat\/next[\s\S]*--ref feat\/next/);
  assert.doesNotMatch(list, /to look at again/);
  assert.match(
    p.record(MIXER + ":2"),
    /Mixer\.tsx:2 is not the same: it keeps the answer given there \(partial\)/,
  );
  // The same answers, for the code in front of the reader.
  const here = p.app("--here", "--todo");
  assert.doesNotMatch(here, /feat\/next/);
  assert.match(here, /not saved/);
  assert.equal(
    JSON.parse(p.app("--here", "--json")).byFeature["mx-01"].state,
    "partial",
  );
  assert.throws(() => p.app("--here", "--ref", "main"), /--here .*--ref/);
});

test("an answer that the map does not use is not recorded without a word", () => {
  const p = answered();
  const told =
    /made from this checkout, where app\/src\/Mixer\.tsx:1 is not the same: it does not use this answer/;
  assert.match(p.record(MIXER + ":1", "--ref", "feat/next"), told);
  assert.equal(p.feature().verdict, undefined);

  // An older one counted until its code was recorded. The list does not ask to confirm it once more.
  const there = `feat/next:${MIXER}:1`;
  p.old({ state: "in", files: [there], at: "2026-01-01" });
  assert.equal(p.feature().state, "code");
  assert.match(p.app("--confirm", "mx-01"), told);
  const list = p.app("--todo");
  assert.match(
    list,
    /to look at again, read on another branch \(1\): .*in this checkout.*--verdict <id> .*import\.app\.ref.*\n.*mx-01.*\n.*read at feat\/next/,
  );
  assert.doesNotMatch(list, /--confirm/);

  // Either way the list names ends it.
  p.edit((c) => (c.import.app.ref = "feat/next"));
  assert.equal(p.feature().standing?.state, "here");
  p.edit((c) => delete c.import.app.ref);
  assert.doesNotMatch(p.record(MIXER + ":1"), /the map/);
  assert.equal(p.feature().standing?.state, "here");
  assert.doesNotMatch(p.app("--todo"), /to look at again/);
});

test("the map says why it does not use an answer: no code cited, more found, or its own answer", () => {
  const p = answered();
  /** @param {string} state @param {...string} more */
  const say = (state, ...more) =>
    p.app("--verdict", "mx-01", "--state", state, ...more);
  assert.match(
    say("in", "--ref", "feat/next"),
    /made from this checkout, where an answer that cites no code does not count/,
  );
  say("clear");
  p.edit((c) => (c.import.app.ref = "feat/next"));
  assert.match(
    say("missing"),
    /made from feat\/next, where the automatic check finds more: .*--ref feat\/next/,
  );
  // The same code on both branches, and two answers about it.
  const same = ["--files", "design/app/Main.dc.html"];
  assert.doesNotMatch(say("partial", ...same, "--ref", "feat/next"), /the map/);
  assert.match(
    say("in", ...same),
    /made from feat\/next, which keeps the answer given there \(partial\)/,
  );
  assert.equal(p.feature().verdict?.state, "partial");
});

test("an answer whose own branch went on is confirmed as before", () => {
  const p = answered();
  p.record(MIXER + ":12");
  p.mixer((l) => (l[13] = "changed"));
  p.commit("around");
  const list = p.app("--todo");
  assert.match(list, /to look at again \(1\).*--confirm <id>/);
  assert.doesNotMatch(list, /another branch/);
});

test("--here with --save makes the checkout the code the map reads", () => {
  const p = answered();
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.app("--here", "--save");
  assert.equal(p.load().import?.app?.ref, undefined);
});

test("a file or a line that is not there is refused, and so is another way to write a place", () => {
  const p = answered();
  assert.throws(
    () => p.record("app/src/Nope.tsx:1"),
    /not in the code being read: app\/src\/Nope\.tsx/,
  );
  assert.throws(() => p.record("app/src"), /not in the code being read/);
  assert.throws(() => p.record(MIXER + ":900"), /has 30 lines/);
  for (const place of [":12-20", ":L12", ":12:5", ":0"])
    assert.throws(
      () => p.record(MIXER + place),
      /is not a place in the code: write <path> or <path>:<line>/,
      place,
    );
  assert.throws(
    () => p.record(`feat/next:${MIXER}:1-2`),
    /is not a place in the code/,
  );
  assert.equal(fs.existsSync(p.appJson), false, "nothing was recorded");
});

test("a rebase and a squash carry the answer over; a build renews nothing", () => {
  const p = answered();
  p.git("checkout", "-qb", "work");
  p.mixer((l) => l.unshift("// louder"));
  p.commit("work");
  p.record(MIXER + ":12");
  p.commit("the answer");
  const read = p.verdict().commit;
  assert.equal(p.feature().standing?.state, "here");
  p.git("checkout", "-q", "main");
  p.put("app/src/Other.tsx", "export const other = 1;\n");
  p.commit("meanwhile");
  p.git("checkout", "-q", "work");
  p.git("rebase", "-q", "main");
  assert.equal(p.feature().standing?.state, "carried");
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "--squash", "work");
  p.commit("squashed");
  p.git("branch", "-qD", "work");
  assert.equal(p.feature().standing?.state, "carried");
  assert.equal(p.feature().verdict?.commit, read);
  assert.match(
    p.app("--feature", "mx-01"),
    new RegExp(`read at ${read.slice(0, 7)}, in other code`),
  );
  const before = fs.readFileSync(p.appJson, "utf8");
  p.run("build", p.config);
  assert.equal(fs.readFileSync(p.appJson, "utf8"), before);
});

test("'not built' and 'removed' are looked at again once the check finds more, and the feature counts again", () => {
  for (const state of ["missing", "removed"]) {
    const p = answered();
    p.app("--verdict", "mx-01", "--state", state, "--note", "no mute");
    assert.deepEqual(
      [p.verdict().match, p.verdict().commit, p.verdict().files],
      ["none", p.head(), undefined],
    );
    assert.equal(p.feature().state, state);
    p.put(MIXER, "export const Mixer = () => <Text>Mute the drum</Text>;\n");
    const now = p.feature();
    assert.deepEqual([now.state, now.earlier?.state], ["code", state]);
    assert.match(
      p.app("--todo"),
      new RegExp(`${state} · no mute.*\\n.*the automatic check now finds more`),
    );
    p.app("--confirm", "mx-01");
    assert.equal(p.feature().state, state);
    assert.equal(p.verdict().match, "code");
  }
});

test("the page gets the answer with where it holds, and one to check again beside what the check says", () => {
  const p = answered();
  p.record(MIXER + ":12");
  const at = p.verdict().at;
  const said = { s: "partial", n: "bow only", by: "claude", at };
  const c = p.head().slice(0, 7);
  p.mixer((l) => l.unshift("// louder"));
  assert.deepEqual(p.page().v, { ...said, f: [MIXER + ":13"], st: "here", c });
  assert.equal(p.page().e, undefined);
  p.mixer((l) => (l[13] = "changed"));
  assert.deepEqual(
    [p.page().s, p.page().v, p.page().e],
    ["none", undefined, { ...said, w: "around" }],
  );
});

test("an answer from before is used as it was, counted, and confirming it records its code", () => {
  const p = answered();
  const before = {
    state: "in",
    note: "read",
    files: ["feat/next:" + MIXER + ":1"],
    by: "claude",
    at: "2026-01-01",
  };
  p.old(before);
  assert.deepEqual(p.feature().verdict, before);
  assert.equal(p.feature().standing, undefined);
  assert.deepEqual(p.page().v, {
    s: "in",
    n: "read",
    by: "claude",
    at: "2026-01-01",
    f: before.files,
  });
  assert.match(
    p.app("--todo"),
    /1 answer does not say which code it was read in; app <config> --confirm <feature> records it/,
  );
  // Its place says where it was read.
  p.app("--confirm", "mx-01", "--by", "someone else");
  assert.equal(p.verdict().commit, p.head("feat/next"));
  assert.deepEqual(
    [p.verdict().files, p.verdict().by],
    [before.files, "someone else"],
  );
  assert.doesNotMatch(p.app("--todo"), /which code/);
  // On a branch asked for, it is read there.
  p.old({ ...before, files: ["feat/next:" + MIXER + ":1"] });
  p.app("--confirm", "mx-01", "--ref", "main");
  assert.deepEqual(
    [p.verdict().files, p.verdict().commit],
    [[MIXER + ":1"], p.head("main")],
  );
});

test("confirming an older answer reads each place where the answer says it was read", () => {
  const p = answered();
  p.git("checkout", "-q", "feat/next");
  p.put("app/src/Both.tsx", "export const both = 2;\n");
  p.commit("both, there");
  p.git("checkout", "-q", "main");
  p.put("app/src/Both.tsx", "export const both = 1;\n");
  p.put("app/src/Here.tsx", "export const here = 1;\n");
  p.commit("both and one more, here");
  const files = [
    `feat/next:${MIXER}:1`,
    "app/src/Both.tsx:1",
    "app/src/Here.tsx:1",
  ];
  p.record(files.join(","));
  const { commit, code } = p.verdict();
  const before = { state: "partial", files, at: "2026-01-01" };
  p.old(before);
  p.app("--confirm", "mx-01");
  const now = p.verdict();
  assert.deepEqual([now.files, now.commit, now.code], [files, commit, code]);
  // On a branch asked for, all of them are read there.
  p.old(before);
  assert.throws(
    () => p.app("--confirm", "mx-01", "--ref", "feat/next"),
    /Here\.tsx:1: the cited file is gone/,
  );
});

test("--confirm keeps an answer as it is, and needs one", () => {
  const p = answered();
  assert.throws(
    () => p.app("--confirm", "mx-01"),
    /no answer about "mx-01".*--verdict mx-01/,
  );
  assert.throws(() => p.app("--confirm", "nope"), /unknown feature/);
  p.record(MIXER + ":12");
  assert.throws(
    () => p.app("--confirm", "mx-01", "--note", "all of it"),
    /--confirm keeps the answer as it is/,
  );
});

test("a promise is compared with the control beside the line as it is today", () => {
  const p = answered();
  p.put("feature-map/product/features.json", [
    {
      id: "mx-01",
      area: "Mixer",
      name: "Level",
      desc: "From 0 to 100",
      src: "list.md MX-01",
      phase: "mvp",
      status: "drawn",
    },
  ]);
  const slider = "<Slider min={0} max={50} />";
  p.mixer((l) => (l[12] = slider));
  p.app("--verdict", "mx-01", "--state", "in", "--files", MIXER + ":12");
  assert.equal(p.feature().limits?.[0].line, 13);
  const above = Array.from({ length: 60 }, (_, i) => `// ${i}`);
  p.mixer((l) => {
    l[12] = slider;
    l.unshift(...above);
  });
  assert.equal(p.feature().limits?.[0].line, 73);
  // To check again: nothing ties the feature to that control any more.
  p.mixer((l) => {
    l[12] = slider;
    l[9] = "changed";
  });
  assert.equal(p.feature().limits?.[0].how, "unseen");
  // Nor does an answer from before that names another branch.
  p.old({ state: "in", files: [`feat/next:${MIXER}:13`], at: "2026-01-01" });
  assert.equal(p.feature().verdict?.state, "in");
  assert.equal(p.feature().limits?.[0].how, "unseen");
});

test("outside git an answer keeps the fingerprints alone, and without an app to read no match", () => {
  const p = answered();
  fs.rmSync(path.join(p.root, ".git"), { recursive: true });
  p.record(MIXER + ":12");
  assert.deepEqual(Object.keys(p.verdict()), [
    "state",
    "note",
    "files",
    "by",
    "at",
    "code",
    "match",
  ]);
  assert.equal(p.feature().standing?.state, "here");
  p.edit((c) => delete c.import);
  p.record("./" + MIXER);
  assert.deepEqual(Object.keys(p.verdict()), [
    "state",
    "note",
    "files",
    "by",
    "at",
    "code",
  ]);
  assert.deepEqual(p.verdict().files, [MIXER], "from the project's root");
  assert.deepEqual(
    makeAnswer(p.load(), { state: "missing", at: "2026-01-01" }, {}),
    { state: "missing", at: "2026-01-01" },
  );
});

test("a place with no fingerprint is said to have none, not that the code around it changed", () => {
  const p = answered();
  p.record(MIXER + ":12");
  const { code, ...rest } = p.verdict();
  assert.ok(code);
  p.old(rest);
  const list = p.app("--todo");
  assert.match(
    list,
    /Mixer\.tsx:12: the answer does not say what code was there/,
  );
  assert.doesNotMatch(list, /the code around it changed/);
  p.app("--confirm", "mx-01");
  assert.equal(p.feature().standing?.state, "here");
});

test("a place that cannot be confirmed points to a new answer", () => {
  const p = answered();
  const old = (/** @type {string} */ place) =>
    p.old({ state: "in", files: [MIXER + place], at: "2026-01-01" });
  for (const ref of [[], ["--ref", "main"]]) {
    old(":12-20");
    assert.throws(
      () => p.app("--confirm", "mx-01", ...ref),
      /is not a place in the code: .*needs a new answer: --verdict mx-01 --state …/,
    );
    old(":900");
    assert.throws(
      () => p.app("--confirm", "mx-01", ...ref),
      /has 30 lines, .*needs a new answer: --verdict mx-01 --state …/,
    );
  }
});

test("a place named twice is stored once", () => {
  const p = answered();
  p.record(`${MIXER}:12,./${MIXER}:12,${MIXER}:3`);
  assert.deepEqual(p.verdict().files, [MIXER + ":12", MIXER + ":3"]);
});

test("nobody is told to name the branch the map is already made from", () => {
  const p = answered();
  p.git("update-ref", "refs/remotes/origin/feat/next", "feat/next");
  p.commitTo("feat/next", "on", { [MIXER]: "// other\n" });
  p.edit((c) => (c.import.app.ref = "feat/next"));
  const said = p.record(MIXER + ":1", "--ref", "origin/feat/next");
  assert.match(said, /made from feat\/next, where .* is not the same/);
  assert.doesNotMatch(said, /name origin\/feat\/next in import\.app\.ref/);
  p.edit((c) => {
    c.import.app.ref = "main";
    c.import.app.branches = ["feat/next"];
  });
  assert.doesNotMatch(
    p.record(MIXER + ":1", "--ref", "origin/feat/next"),
    /add origin\/feat\/next to import\.app\.branches/,
  );
});

test("an answer read on another branch is listed with the branch to name, not only a hash", () => {
  const p = answered();
  p.git("update-ref", "refs/remotes/origin/feat/next", "feat/next");
  p.git(
    "symbolic-ref",
    "refs/remotes/origin/HEAD",
    "refs/remotes/origin/feat/next",
  );
  p.record(MIXER + ":1", "--ref", "feat/next");
  const at = p.head("feat/next").slice(0, 7);
  assert.match(
    p.app("--todo"),
    new RegExp(
      `name its branch in import\\.app\\.ref[^\\n]*\\n.*mx-01.*\\n.*read at ${at} on feat/next\\)`,
    ),
  );
});
