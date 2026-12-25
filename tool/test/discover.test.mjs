// What the app has and the list does not: unlisted screens become proposals, never features; unfinished and unopened
// ones are pointed at; a running simulator's or device's screen is saved without touching it.
// Run: node --test tool/test/discover.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { appOptions, gatherApp, readUiDump } from "../lib/app.mjs";
import { captureDevice } from "../lib/app-capture.mjs";
import { discoverApp } from "../lib/discover.mjs";
import { unlistedUnits } from "../lib/discover-report.mjs";
import { loadConfig } from "../lib/project.mjs";
import { project as repository } from "./helpers/repo.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bind.mjs",
);

/** An app of four screens and a sheet, and a list that describes only the editor and the settings. */
function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-discover-"));
  /** @param {string} rel @param {string} body */
  const put = (rel, body) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  };
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "proto", url: "https://example.invalid/p", kind: "html" }],
    phases: ["MVP"],
    current: "MVP",
    root,
  });
  put("design/proto/Board.html", "<!doctype html><body><h2>Editor</h2></body>");
  const cfgFile = path.join(root, "feature-map", "config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases[0].boards = [
    { file: "Board.html", title: "Editor", w: 400, h: 300 },
  ];
  cfg.import = {
    app: { code: ["../app/src"], ui: ["log/app-ui"], phase: "mvp" },
  };
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  put(
    "feature-map/product/features.json",
    JSON.stringify([
      {
        id: "ed-01",
        area: "Editor",
        name: "Tap the tempo",
        desc: "«Tap tempo» sets it, «Halve the tempo» halves it.",
        src: "list.md ED-01",
        phase: "-",
        status: "none",
      },
      {
        id: "st-01",
        area: "Settings",
        name: "Choose the theme",
        src: "list.md ST-01",
        phase: "-",
        status: "none",
      },
      {
        id: "st-02",
        area: "Settings",
        name: "List free sample packs",
        desc: "«Where to get samples» in the settings opens it.",
        src: "list.md ST-02",
        phase: "-",
        status: "none",
      },
    ]),
  );
  put(
    "app/src/App.tsx",
    `import { EditorScreen } from './screens/EditorScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ScanImportScreen } from './screens/ScanImportScreen';
import { SourcesScreen } from './screens/SourcesScreen';
export const App = () => <><EditorScreen /><SettingsScreen /><ScanImportScreen /><SourcesScreen /></>;
`,
  );
  put(
    "app/src/screens/EditorScreen.tsx",
    `import { ShareSheet } from '../editor/ShareSheet';
export const EditorScreen = () => <View>
  <Button label="Tap tempo" /><Button label="Halve the tempo" />
  <Text>Project name</Text><ShareSheet />
</View>;
`,
  );
  put(
    "app/src/screens/SettingsScreen.tsx",
    `// ST-01
export const SettingsScreen = () => <View><Text>Pick a theme</Text><Text>Sync is coming soon</Text><Button label="Where to get samples" /></View>;
`,
  );
  // None of its words is in the list: only its comment says what the settings button calls it.
  put(
    "app/src/screens/SourcesScreen.tsx",
    `/** “Where to get samples”. */
export function SourcesScreen() { return <View><Text>Recordings under a free licence</Text><Text>Download the files yourself</Text></View>; }
`,
  );
  put(
    "app/src/screens/ScanImportScreen.tsx",
    `import { PageList } from '../scan/PageList';
export const ScanImportScreen = () => <View>
  <NavHeader title="Scan sheet music" onBack={() => {}} />
  <Text>Project name</Text><Text>Check every bar before importing</Text><PageList />
</View>;
`,
  );
  put(
    "app/src/scan/PageList.tsx",
    `export const PageList = () => <Text>Pages of the scan</Text>;\n`,
  );
  put(
    "app/src/editor/ShareSheet.tsx",
    `export const ShareSheet = () => <Sheet label="Share the groove"><Text>Copy a link</Text><Text>Send as audio</Text></Sheet>;\n`,
  );
  put(
    "app/src/screens/PracticeScreen.tsx",
    `export const PracticeScreen = () => <View><Text>Practice with silence</Text><Text>Rounds to play</Text></View>;\n`,
  );
  // A test opens a screen too, and that does not make it part of the app.
  put(
    "app/src/screens/PracticeScreen.test.tsx",
    `import { PracticeScreen } from './PracticeScreen';\n`,
  );
  const load = () => loadConfig(cfgFile);
  const discover = () => {
    const c = load();
    return discoverApp(
      c,
      /** @type {import("../lib/app.mjs").AppOptions} */ (appOptions(c)),
    );
  };
  /** @param {...string} args */
  const run = (...args) =>
    execFileSync("node", [BIND, "app", cfgFile, ...args], {
      encoding: "utf8",
      stdio: "pipe",
    });
  return { root, put, load, discover, run };
}

test("a screen no feature describes is found, with its own heading, words and the parts only it uses", () => {
  const { discover } = project();
  const units = discover();
  const by = Object.fromEntries(units.map((u) => [u.key, u]));
  assert.equal(by.editor.state, "listed");
  assert.deepEqual(by.editor.features, ["ed-01"]);
  assert.equal(by.settings.state, "listed", "its code comment names ST-01");
  assert.deepEqual(
    [by.sources.state, by.sources.features],
    ["listed", ["st-02"]],
    "its own comment calls it what the feature does",
  );
  const scan = by["scan-import"];
  assert.equal(scan.state, "unlisted");
  assert.equal(scan.title, "Scan sheet music");
  assert.deepEqual(scan.from, ["App"]);
  assert.ok(
    scan.texts.includes("Pages of the scan"),
    "a component only it uses is part of it",
  );
  assert.ok(
    !scan.texts.includes("Project name"),
    "a text two screens show describes neither",
  );
  const share = by["share-sheet"];
  assert.equal(share.state, "unlisted");
  assert.equal(share.title, "Share the groove");
  assert.deepEqual(share.from, ["Editor"]);
  assert.equal(share.area, "Editor", "the area of the features around it");
});

test("a screen nothing opens is reported, not offered; the app's own words tell what is unfinished", () => {
  const { discover, run } = project();
  const units = discover();
  const practice = units.find((u) => u.key === "practice");
  assert.equal(practice?.opened, false);
  assert.deepEqual(
    unlistedUnits(units)
      .map((u) => u.key)
      .sort(),
    ["scan-import", "share-sheet"],
  );
  const out = run("--discover");
  assert.match(out, /nothing opens them:\n {2}\? practice/);
  assert.match(
    out,
    /not finished[^\n]*\n {2}~ .*SettingsScreen\.tsx:2 “Sync is coming soon” · features here: st-01/,
  );
});

test("a proposal goes to the product manager and leaves the list alone; it is not offered twice", () => {
  const { root, run, discover } = project();
  const list = path.join(root, "feature-map", "product", "features.json");
  const before = fs.readFileSync(list, "utf8");
  run("--discover");
  const plan = path.join(root, "feature-map", "plan", "suggestions.json");
  assert.deepEqual(JSON.parse(fs.readFileSync(plan, "utf8")), []);
  assert.match(run("--propose", "scan-import"), /proposed “Scan sheet music”/);
  const [made] = JSON.parse(fs.readFileSync(plan, "utf8"));
  assert.equal(made.id, "app-scan-import");
  assert.equal(made.kind, "add");
  assert.equal(made.phase, "mvp");
  assert.equal(made.proposedBy, "app check");
  assert.match(made.problem, /ScanImportScreen\.tsx/);
  assert.equal(fs.readFileSync(list, "utf8"), before);
  assert.deepEqual(
    unlistedUnits(discover()).map((u) => u.key),
    ["share-sheet"],
  );
  assert.match(run("--discover"), /waiting for a call: scan-import/);
  assert.throws(() => run("--propose", "scan-import"), /already exists/);
  assert.throws(() => run("--propose", "nope"), /the app has no "nope"/);
  assert.throws(() => run("--propose", "editor"), /already describes "editor"/);
});

test("a proposal under another id counts as the screen's when it names the screen's file", () => {
  const { root, run, discover } = project();
  const plan = path.join(root, "feature-map", "plan", "suggestions.json");
  const open = () => unlistedUnits(discover()).map((u) => u.key);
  /** @param {string} problem */
  const propose = (problem) =>
    fs.writeFileSync(
      plan,
      JSON.stringify([
        { id: "cv-photo", kind: "add", title: "Notes by camera", problem },
      ]),
    );
  propose("The app has it in MyScanImportScreen.tsx.");
  assert.ok(open().includes("scan-import"), "that is another file");
  propose("The app has it in ScanImportScreen.tsx.");
  assert.ok(!open().includes("scan-import"));
  assert.throws(
    () => run("--propose", "scan-import"),
    /"cv-photo" already proposes "scan-import"/,
  );
});

test("a screen of the running app that neither the code nor the list explains is found too", () => {
  const { put, discover } = project();
  put(
    "feature-map/log/app-ui/paywall.txt",
    "Try it free for a week\nRestore purchases\n",
  );
  put(
    "feature-map/log/app-ui/scan.txt",
    "Scan sheet music\nCheck every bar before importing\n",
  );
  const units = discover();
  const seen = units.filter((u) => u.kind === "seen");
  assert.deepEqual(
    seen.map((u) => u.key),
    ["paywall"],
  );
  assert.deepEqual(units.find((u) => u.key === "scan-import")?.seen, ["scan"]);
});

test("an accessibility tree printed as text gives its labels and values, not its frames", () => {
  const f = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-tree-")),
    "a.txt",
  );
  fs.writeFileSync(
    f,
    'Window 0,0,390,844\n  Button 16,60,120,44 (Selected) "Tap tempo"\n  - 16,120.5,120,44 disabled "Volume" ="80 percent"\nPlain line\n',
  );
  assert.deepEqual([...readUiDump(f).texts].sort(), [
    "80 percent",
    "plain line",
    "tap tempo",
    "volume",
  ]);
});

const BOOTED = JSON.stringify({
  devices: {
    "iOS 26": [{ udid: "U-1", name: "iPhone 17", state: "Booted" }],
  },
});
const TREE =
  'Update available!\n{ "attributes": { "accessibilityText": "Tap tempo", "resource-id": "tap" }, "children": [] }\n';

test("an open simulator screen is saved with reading commands only, and the check then calls it seen", () => {
  const { root, load } = project();
  const file = path.join(root, "feature-map/log/app-ui/editor.json");
  /** @type {string[]} */
  const calls = [];
  const got = captureDevice("ios", () => file, {
    exec: (command, args) => {
      calls.push([command, ...args].join(" "));
      return command === "xcrun" ? BOOTED : TREE;
    },
  });
  assert.deepEqual(calls, [
    "xcrun simctl list devices booted -j",
    "maestro --device U-1 hierarchy",
  ]);
  assert.deepEqual([got.device.name, got.texts, got.ids], ["iPhone 17", 1, 1]);
  assert.equal(gatherApp(load())?.byFeature["ed-01"].state, "ui");
});

test("an Android screen is read through adb; no device, several devices or an empty screen save nothing", () => {
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-adb-")),
    "s.json",
  );
  /** @param {string} devices @param {string} [dump] */
  const adb =
    (devices, dump = "") =>
    (/** @type {string} */ _c, /** @type {string[]} */ args) =>
      args[0] === "devices" ? "List of devices attached\n" + devices : dump;
  const xml =
    '<hierarchy><node text="Tap tempo" resource-id="a.b:id/tap"/></hierarchy>UI hierchary dumped to: /dev/tty';
  const two = "emu-1\tdevice\nemu-2\tdevice\n";
  const fail = (/** @type {any} */ exec, /** @type {RegExp} */ re) =>
    assert.throws(() => captureDevice("android", () => file, { exec }), re);
  fail(adb(""), /no Android device is running/);
  fail(adb("emu-1\tunauthorized\n"), /no Android device is running/);
  fail(adb(two, xml), /several match: pass --device with one of emu-1, emu-2/);
  fail(adb("emu-1\tdevice\n", "<hierarchy></hierarchy>"), /shows no texts/);
  assert.equal(fs.existsSync(file), false);
  captureDevice("android", () => file, {
    device: "emu-2",
    exec: adb(two, xml),
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    source: "android",
    texts: ["tap tempo"],
    ids: ["tap"],
  });
});

test("what the app already has gets a row with its code as the source, once it was shown", () => {
  const p = project();
  const { run } = p;
  /** @param {string} rel */
  const read = (rel) => fs.readFileSync(path.join(p.root, rel), "utf8");
  const list = "feature-map/product/features.json";
  const before = read(list);
  const units = unlistedUnits(
    discoverApp(p.load(), /** @type {any} */ (appOptions(p.load()))),
  );
  const unit = units[0];
  const area = ["--area", "Editor"];
  assert.match(run("--add", unit.key, ...area), /a draft: show it/);
  assert.equal(read(list), before);
  run("--propose", unit.key, ...area);
  run("--add", unit.key, ...area, "--write");
  const rows = JSON.parse(read(list));
  const row = rows.find((/** @type {any} */ r) => r.src.startsWith("App code"));
  assert.equal(row.src, "App code: " + unit.path);
  assert.equal(row.name, unit.title);
  assert.equal(rows.indexOf(row), 1, "after the last row of its area");
  assert.equal(
    JSON.parse(read("feature-map/plan/app.json")).features[row.id].state,
    "in",
  );
  assert.equal(
    JSON.parse(read("feature-map/plan/suggestions.json"))[0].outcome,
    "accepted",
    "the proposal to add it is answered",
  );
  assert.equal(
    gatherApp(p.load())?.byFeature[row.id].state,
    "code",
    "and the check counts it as read",
  );
  assert.throws(
    () => run("--add", unit.key, ...area, "--write"),
    /the list already has/,
  );

  // A feature that is only a part of a screen, found while reading it.
  assert.throws(
    () => run("--add", "undo-tap", "--title", "Undo a tap", ...area),
    /name the code that shows the feature/,
  );
  assert.throws(
    () =>
      run("--add", "undo-tap", "--title", "Undo", ...area, "--files", "no.tsx"),
    /not in the code being read: no\.tsx/,
  );
  run(
    ...["--add", "undo-tap", "--title", "Undo a tap", ...area],
    ...["--files", "app/src/screens/EditorScreen.tsx:3", "--write"],
  );
  assert.ok(
    JSON.parse(read(list)).some((/** @type {any} */ r) => r.id === "undo-tap"),
  );
});

test("a row for code of another branch is recorded against that branch, and the list names it", () => {
  const p = repository();
  const config = path.join("feature-map", "config.json");
  /** @param {...string} args */
  const app = (...args) => p.run("app", config, ...args);
  p.git("checkout", "-q", "feat/next");
  const kits = "app/src/KitsScreen.tsx";
  p.put(
    kits,
    "export const KitsScreen = () => <View><Text>Pick a drum kit</Text><Text>Coming soon</Text></View>;\n",
  );
  p.commit("kits");
  p.git("checkout", "-q", "main");
  assert.doesNotMatch(app("--discover"), /kits|--ref/);
  p.edit((c) => (c.import.app.ref = "feat/next"));
  const list = app("--discover");
  assert.match(list, /read them at feat\/next/);
  assert.match(list, /--verdict <id> --state partial --ref feat\/next/);
  assert.doesNotMatch(app("--discover", "--here"), /kits|feat\/next/);
  const add = ["--add", "kits", "--area", "Kits"];
  assert.throws(
    () => app(...add, "--files", "app/src/Nope.tsx"),
    /not in the code being read: app\/src\/Nope\.tsx/,
  );
  app(...add, "--write");
  const { features } = JSON.parse(
    fs.readFileSync(path.join(p.root, "feature-map/plan/app.json"), "utf8"),
  );
  const [saved] = /** @type {any[]} */ (Object.values(features));
  assert.deepEqual(
    [saved.state, saved.files, saved.commit],
    ["in", [kits], p.git("rev-parse", "feat/next").trim()],
  );

  // A saved screen of the running app is a file of this computer, not of that branch.
  p.put("feature-map/log/app-ui/paywall.txt", "Try it free for a week\n");
  p.edit((c) => (c.import.app.ui = ["log/app-ui"]));
  assert.match(
    app("--add", "paywall", "--area", "Kits"),
    /app check: in, read in the running app/,
  );
});

test("a screen stays described by its row when its code changed since it was read", () => {
  const p = project();
  const unit = unlistedUnits(p.discover())[0];
  p.run(
    ...["--add", unit.key, "--id", "new-row", "--title", "Something else"],
    ...["--desc", "Nothing it shows", "--area", "Editor", "--write"],
  );
  const state = () => p.discover().find((u) => u.path === unit.path)?.state;
  assert.equal(state(), "listed");
  fs.appendFileSync(path.join(p.root, unit.path), "// touched\n");
  assert.equal(gatherApp(p.load())?.byFeature["new-row"].verdict, undefined);
  assert.equal(state(), "listed", "not offered as something new");
});
