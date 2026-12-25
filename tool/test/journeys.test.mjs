// Journeys: how people move through the app, read from its device flows (Maestro), the UI tests that press controls,
// and its docs' flowcharts; each step resolved to the element in the app's code, its screen and sheet, the features
// and the design element that replays it; proposed as user flows, with what no journey reaches.
// Run: node --test tool/test/journeys.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { writeVerdict } from "../lib/app.mjs";
import {
  gatherJourneys,
  mergeFlows,
  mermaidEdges,
  parseMaestro,
  parseUiTests,
} from "../lib/journeys.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bind.mjs",
);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "feature-journeys-"));

/** @param {string} root @param {string} rel @param {string} body */
function put(root, rel, body) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
}

const TEMPO_FLOW = `# Set the tempo by tapping, then switch the click on.
appId: com.acme
---
- runFlow: start.yaml
# Tap the tempo twice.
- tapOn:
    id: "tap-tempo"
- tapOn: "Tap tempo"
- tapOn:
    id: "editor-bpm-inc"
# Open the tempo sheet.
- tapOn:
    id: "open-tempo"
- assertVisible:
    id: "tempo-sheet"
- runFlow:
    when:
      visible:
        id: "metronome-toggle"
    commands:
      - tapOn:
          id: "metronome-toggle"
- assertNotVisible:
    id: "export-midi"
- inputText: "120"
`;

/** A map with one board and an app: two screens, a sheet, a shared stepper, a device flow, a UI test and a flowchart. */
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
  const raw = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  raw.canvases[0].boards = [
    { file: "Board.html", title: "Editor · main", w: 400, h: 300 },
  ];
  fs.writeFileSync(cfgFile, JSON.stringify(raw, null, 1));
  put(
    root,
    "design/proto/Board.html",
    `<!doctype html><html><head><meta charset="utf-8"><title>b</title></head><body>
<button>Tap tempo</button><button>Export MIDI file</button></body></html>`,
  );
  const feature = (
    /** @type {string} */ id,
    /** @type {string} */ name,
    /** @type {string} */ desc,
  ) => ({
    id,
    area: "Editor",
    name,
    desc,
    src: "list.md " + id.toUpperCase(),
    phase: "MVP",
    status: "none",
  });
  fs.writeFileSync(
    path.join(dir, "product", "features.json"),
    JSON.stringify([
      feature("ex-01", "Tap tempo", "Set the tempo with «Tap tempo»."),
      feature(
        "ex-03",
        "Export MIDI",
        "Save the groove with «Export MIDI file».",
      ),
      feature("ex-07", "Undo the last edit", "Undo what was just drawn."),
    ]),
  );
  put(
    dir,
    "plan/screens.json",
    JSON.stringify({ P1: ["auto-proto", "Editor · main (Board)"] }),
  );
  put(
    root,
    "app/src/screens/EditorScreen.tsx",
    `import { TempoRow } from '../editor/TempoRow';
import { Stepper } from '../ui/Stepper';
import { TempoSheet } from '../editor/TempoSheet';
export function EditorScreen() {
  return <View testID="editor">
    <TempoRow />
    <Stepper testID="editor-bpm" label="Темп" />
    <Button testID="open-tempo" label="Темп и клик" />
    <TempoSheet toggleLabel={t('Метроном {state}')} />
  </View>;
}
`,
  );
  put(
    root,
    "app/src/ui/Stepper.tsx",
    `export function Stepper({ testID, label }: Props) {
  return <Pressable testID={testID ? \`\${testID}-inc\` : undefined} accessibilityLabel={label} />;
}
`,
  );
  put(
    root,
    "app/src/editor/TempoRow.tsx",
    `export function TempoRow() {
  return <Button testID="tap-tempo" label="Tap tempo" />;
}
`,
  );
  put(
    root,
    "app/src/editor/TempoSheet.tsx",
    `export function TempoSheet({ toggleLabel }: Props) {
  return <View testID="tempo-sheet">
    <Pressable testID="metronome-toggle" accessibilityLabel={toggleLabel} />
  </View>;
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
    `export const ExportPanel = ({ kind }: Props) => <View>
  <Button title="Export MIDI file" testID={'export-' + kind} />
  <TextInput placeholder="File name" />
  <Button title="Save" />
</View>;
`,
  );
  put(
    root,
    "app/src/screens/SettingsScreen.tsx",
    `// EX-07: undo lives in the editor's history.
export const SettingsScreen = () => <Text>Настройки</Text>;
`,
  );
  put(
    root,
    "app/src/screens/ProjectsScreen.test.tsx",
    `it('exports a MIDI file', async () => {
  fireEvent.press(screen.getByText('Export MIDI file'));
  fireEvent.changeText(screen.getByPlaceholderText('File name'), 'groove');
  expect(screen.queryByTestId('export-error')).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Save' }));
});
it('renders', () => {
  expect(screen.getByText('Export MIDI file')).toBeTruthy();
});
`,
  );
  put(
    root,
    "app/.maestro/start.yaml",
    `appId: com.acme
---
- launchApp
- assertVisible:
    id: "editor"
`,
  );
  put(root, "app/.maestro/tempo.yaml", TEMPO_FLOW);
  put(root, "app/.maestro/.tmp-copy.yaml", TEMPO_FLOW);
  put(
    root,
    "docs/nav.md",
    "# Navigation\n\n```mermaid\nflowchart LR\n  APP[Приложение] --> E[Партия]\n  E -->|шестерёнка| S(Настройки)\n  E --> P[Проекты] --> X{Экспорт}\n```\n",
  );
  const load = () => {
    const c = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    c.__dir = dir;
    c.__file = cfgFile;
    return c;
  };
  B.bindRule(load(), "Board.html", { text: "Tap tempo" }, ["ex-01:1"]);
  B.bindRule(load(), "Board.html", { text: "Export MIDI file" }, ["ex-03:1"]);
  return { root, dir, cfgFile, load };
}

/** Turns the app check on. @param {string} cfgFile */
function withApp(cfgFile) {
  const raw = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  raw.import = { ...(raw.import || {}), app: { code: ["../app"] } };
  fs.writeFileSync(cfgFile, JSON.stringify(raw, null, 1));
}

test("a device flow: commands in order, the comment above each, conditional blocks optional", () => {
  const { title, steps } = parseMaestro(TEMPO_FLOW);
  assert.equal(title, "Set the tempo by tapping, then switch the click on.");
  assert.deepEqual(
    steps.map((s) => [
      s.action,
      s.target?.id || s.target?.text || s.value || "",
    ]),
    [
      ["run", "start.yaml"],
      ["tap", "tap-tempo"],
      ["tap", "Tap tempo"],
      ["tap", "editor-bpm-inc"],
      ["tap", "open-tempo"],
      ["see", "tempo-sheet"],
      ["tap", "metronome-toggle"],
      ["gone", "export-midi"],
      ["type", "120"],
    ],
  );
  assert.equal(steps[1].note, "Tap the tempo twice.");
  assert.equal(steps[2].note, undefined);
  assert.equal(steps[6].optional, true, "inside `when`: only if shown");
  assert.equal(steps[7].optional, undefined, "the block ended");
  // The condition names an element too; it is not a step's target.
  assert.ok(
    !steps.some(
      (s) => s.action === "see" && s.target?.id === "metronome-toggle",
    ),
  );
  const opt = parseMaestro(
    `---\n- tapOn:\n    id: "x"\n    optional: true\n- back\n`,
  ).steps;
  assert.deepEqual(
    opt.map((s) => [s.action, s.optional || false]),
    [
      ["tap", true],
      ["back", false],
    ],
  );
});

test("UI tests: a test that presses at least twice is a journey, with what it types and what it expects gone", () => {
  const out = parseUiTests(`it('exports a MIDI file', async () => {
  fireEvent.press(screen.getByText('Export MIDI file'));
  fireEvent.changeText(screen.getByPlaceholderText('File name'), 'groove');
  expect(screen.queryByTestId('export-error')).toBeNull();
  expect(screen.getByTestId('done')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Save' }));
});
it('renders', () => {
  expect(screen.getByText('Export MIDI file')).toBeTruthy();
});
test('one press is not a journey', () => {
  fireEvent.press(getByTestId('a'));
});`);
  assert.equal(out.length, 1);
  assert.equal(out[0].title, "exports a MIDI file");
  assert.deepEqual(
    out[0].steps.map((s) => [
      s.action,
      s.target?.id || s.target?.text,
      s.value || "",
    ]),
    [
      ["tap", "Export MIDI file", ""],
      ["type", "File name", "groove"],
      ["gone", "export-error", ""],
      ["see", "done", ""],
      ["tap", "Save", ""],
    ],
  );
});

test("a flowchart in the docs gives the screens and what leads from one to another", () => {
  const edges = mermaidEdges(
    "text\n```mermaid\nflowchart LR\n  APP[Приложение] --> E[Партия]\n  E -->|шестерёнка| S(Настройки)\n  E --> P[Проекты] --> X{Экспорт}\n  classDef x fill:#fff\n```\n",
  );
  assert.deepEqual(edges, [
    { from: "Приложение", to: "Партия" },
    { from: "Партия", to: "Настройки", via: "шестерёнка" },
    { from: "Партия", to: "Проекты" },
    { from: "Проекты", to: "Экспорт" },
  ]);
  assert.deepEqual(mermaidEdges("no chart here"), []);
});

test("journeys resolve each control to the app, its screen and sheet, the features and the design", () => {
  const { cfgFile, load } = project();
  assert.equal(gatherJourneys(load()), null, "off without the app check");
  withApp(cfgFile);
  writeVerdict(load(), "ex-07", {
    state: "in",
    note: "undo in the editor",
    by: "test",
  });
  const r = /** @type {import("../lib/journeys.mjs").JourneyReport} */ (
    gatherJourneys(load())
  );
  assert.deepEqual(r.read, { device: 2, tests: 1, docs: 1 });
  assert.deepEqual(
    r.journeys.map((j) => [j.id, j.kind, j.helper]),
    [
      ["start", "device", true],
      ["tempo", "device", false],
      ["projectsscreen-1", "test", false],
    ],
    "device flows first; a flow that only opens and checks is a helper; hidden files are scratch copies",
  );
  const tempo = r.journeys[1];
  const at = (/** @type {string} */ id) =>
    /** @type {import("../lib/journeys.mjs").Step} */ (
      tempo.steps.find((s) => s.target?.id === id)
    );
  // An element id: the file, the screen it is part of, the features matched there and the design element that replays it.
  assert.equal(at("tap-tempo").at?.path, "app/src/editor/TempoRow.tsx");
  assert.deepEqual(at("tap-tempo").at?.screens, ["Editor"]);
  assert.ok(at("tap-tempo").features.includes("ex-01"));
  assert.deepEqual(at("tap-tempo").play, ["ex-01:1"]);
  // The words shown: the same control by its label.
  const byText = tempo.steps[2];
  assert.equal(byText.at?.path, "app/src/editor/TempoRow.tsx");
  // `${testID}-inc` in a shared stepper: the control is where its parent names it.
  assert.equal(
    at("editor-bpm-inc").at?.path,
    "app/src/screens/EditorScreen.tsx",
  );
  assert.deepEqual(at("editor-bpm-inc").at?.labels, ["Темп"]);
  // A sheet, and words its parent passes in, with the placeholder kept as a gap.
  assert.equal(at("metronome-toggle").at?.sheet, "TempoSheet");
  assert.deepEqual(at("metronome-toggle").at?.labels, ["Метроном …"]);
  assert.equal(at("metronome-toggle").optional, true);
  // A prefix joined to a value: `'export-' + kind`.
  assert.equal(at("export-midi").at?.path, "app/src/export/ExportPanel.tsx");

  // As a user flow: one step per comment block and per screen or sheet; checks that something is gone make no step.
  const p = /** @type {import("../lib/journeys.mjs").FlowProposal} */ (
    r.proposals.find((x) => x.id === "fl-tempo")
  );
  assert.equal(p.title, "Set the tempo by tapping, then switch the click on.");
  assert.deepEqual(
    p.steps.map((s) => [s.title, s.surface, s.sheet || ""]),
    [
      ["Tap the tempo twice.", "Editor", ""],
      ["Open the tempo sheet.", "Editor", ""],
      ["see #tempo-sheet, tap «Метроном …»", "Editor", "TempoSheet"],
    ],
  );
  assert.equal(
    p.steps[0].screen,
    "P1",
    "the plan's screen for the board the step is drawn on",
  );
  assert.deepEqual(p.steps[0].play, ["ex-01:1"]);
  assert.equal(p.steps[0].from, "app/.maestro/tempo.yaml:6");
  assert.ok(p.steps[2].actions.includes("type = 120"));
  assert.ok(
    !r.proposals.some((x) => x.id === "fl-start"),
    "helpers are not flows",
  );

  const ui = /** @type {import("../lib/journeys.mjs").FlowProposal} */ (
    r.proposals.find((x) => x.id === "fl-projectsscreen-1")
  );
  assert.equal(ui.steps.length, 1);
  assert.equal(ui.steps[0].surface, "Projects");
  assert.deepEqual(ui.steps[0].play, ["ex-03:1"]);
  assert.deepEqual(ui.steps[0].actions, [
    "tap «Export MIDI file»",
    "type «File name» = groove",
    "tap «Save»",
  ]);

  // What no journey reaches.
  assert.deepEqual(r.coverage.features.missed, ["ex-07"]);
  assert.equal(r.coverage.features.reached, r.coverage.features.inApp - 1);
  assert.deepEqual(r.coverage.surfaces.all, [
    "Editor",
    "Projects",
    "Settings",
    "TempoSheet",
  ]);
  assert.deepEqual(r.coverage.surfaces.missed, ["Settings"]);
  assert.deepEqual(r.navigation, [
    {
      path: "docs/nav.md",
      edges: [
        { from: "Приложение", to: "Партия" },
        { from: "Партия", to: "Настройки", via: "шестерёнка" },
        { from: "Партия", to: "Проекты" },
        { from: "Проекты", to: "Экспорт" },
      ],
    },
  ]);
  assert.ok(r.counts.resolved >= r.counts.steps - 1, JSON.stringify(r.counts));
});

test("the command: needs the app check, writes log/journeys.json and shows one journey step by step", () => {
  const { dir, cfgFile } = project();
  const run = (/** @type {string[]} */ ...a) =>
    execFileSync("node", [BIND, "flows", cfgFile, ...a], {
      cwd: dir,
      encoding: "utf8",
    });
  assert.throws(
    () => run(),
    (e) =>
      /need the app check's folders/.test(
        String(/** @type {{ stdout: string }} */ (e).stdout),
      ),
  );
  withApp(cfgFile);
  const out = run();
  assert.match(
    out,
    /read 2 device flows, 1 UI test files and 1 docs with flowcharts: 3 journeys/,
  );
  assert.match(out, /fl-tempo: 3 steps/);
  assert.match(out, /flowchart: docs\/nav\.md, 4 edges/);
  const file = path.join(dir, "log", "journeys.json");
  assert.ok(fs.existsSync(file));
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).proposals.length, 2);
  const one = run("--journey", "tempo");
  assert.match(
    one,
    /tap {4}#tap-tempo {2}→ app\/src\/editor\/TempoRow\.tsx:2 «Tap tempo» · Editor {2}\[ex-01\] {2}▶ ex-01:1/,
  );
  assert.match(
    one,
    /as a user flow:\n {2}1\. Tap the tempo twice\. · Editor \(P1\)/,
  );
  assert.throws(() => run("--journey", "nope"), /no journey "nope"/);
});

test("drafted flows merge by id after the doctor's checks; a replay must name a binding the map can find", () => {
  const { dir, cfgFile, load } = project();
  const file = path.join(dir, "plan", "flows.json");
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: "fl-old",
        title: "Kept",
        steps: [{ title: "a", features: [], play: [] }],
      },
      {
        id: "fl-tempo",
        title: "Old tempo",
        steps: [{ title: "x", features: [], play: [] }],
      },
    ]),
  );
  const good = [
    {
      id: "fl-tempo",
      title: "Задать темп",
      persona: "Барабанщик",
      goal: "Темп под песню",
      steps: [
        {
          title: "Отстучать темп",
          screen: "P1",
          features: ["ex-01"],
          play: ["ex-01:1"],
        },
      ],
    },
    {
      id: "fl-export",
      title: "Экспорт",
      steps: [{ title: "Сохранить MIDI", play: ["ex-03:1"] }],
    },
  ];
  const dry = mergeFlows(load(), good);
  assert.deepEqual(
    [dry.added, dry.replaced, dry.problems],
    [["fl-export"], ["fl-tempo"], []],
  );
  assert.equal(
    JSON.parse(fs.readFileSync(file, "utf8"))[1].title,
    "Old tempo",
    "nothing written without write",
  );
  mergeFlows(load(), good, { write: true });
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual(
    after.map((/** @type {{ id: string }} */ f) => f.id),
    ["fl-old", "fl-tempo", "fl-export"],
  );
  assert.deepEqual(
    after[2].steps[0].features,
    [],
    "a step always lists its features",
  );

  const bad = mergeFlows(
    load(),
    [
      {
        id: "fl-bad",
        title: "Bad",
        steps: [
          {
            title: "a",
            screen: "Z9",
            features: ["ex-99"],
            play: ["ex-01:7", "ex-01", "ex-03@4"],
          },
          { name: "no title" },
        ],
      },
    ],
    { write: true },
  );
  for (const want of [
    /step 1 is on an unknown screen: Z9/,
    /step 1 names an unknown feature: ex-99/,
    /plays ex-01:7, which no binding has/,
    /plays "ex-01": write feature:step or feature@order/,
    /plays ex-03@4, which no binding has/,
    /drafted flows\[0\]\.steps\[1\]: missing "title"/,
    /drafted flows.*name/,
  ])
    assert.ok(
      bad.problems.some((p) => want.test(p)),
      want + " in " + bad.problems.join(" | "),
    );
  assert.ok(
    !JSON.parse(fs.readFileSync(file, "utf8")).some(
      (/** @type {{ id: string }} */ f) => f.id === "fl-bad",
    ),
  );

  // The doctor reads the same rule in the file.
  after[0].steps[0].play = ["ex-01:5"];
  fs.writeFileSync(file, JSON.stringify(after));
  assert.ok(
    B.doctor(load()).some((p) =>
      /flow "fl-old" step 1 plays ex-01:5, which no binding has/.test(p),
    ),
  );

  // The command: checks, then writes with --write.
  const draft = path.join(dir, "draft.json");
  fs.writeFileSync(
    draft,
    JSON.stringify([
      {
        id: "fl-new",
        title: "New",
        steps: [{ title: "s", play: ["ex-03:1"] }],
      },
    ]),
  );
  const run = (/** @type {string[]} */ ...a) =>
    execFileSync("node", [BIND, "flows", cfgFile, "--apply", draft, ...a], {
      cwd: dir,
      encoding: "utf8",
    });
  assert.match(
    run(),
    /1 new flow\(s\): fl-new; 0 replaced; 4 in all\nchecked; --write merges them/,
  );
  assert.match(run("--write"), /wrote /);
  assert.ok(
    JSON.parse(fs.readFileSync(file, "utf8")).some(
      (/** @type {{ id: string }} */ f) => f.id === "fl-new",
    ),
  );
  fs.writeFileSync(
    draft,
    JSON.stringify([
      { id: "fl-x", title: "X", steps: [{ title: "s", play: ["ex-03:9"] }] },
    ]),
  );
  assert.throws(
    () => run("--write"),
    (e) =>
      /nothing written: fix the drafts first/.test(
        String(/** @type {{ stdout: string }} */ (e).stdout),
      ),
  );
});

test("option rows, words set where a component is used, default ids, and controls shared by screens", () => {
  const { root, cfgFile, load } = project();
  withApp(cfgFile);
  put(
    root,
    "app/src/editor/MixSheet.tsx",
    `function LevelField({ label }: Props) {
  return (
    <TextInput
      testID="mix-level"
      accessibilityLabel={label}
    />
  );
}
export function MixSheet() {
  return <View testID="mix-sheet">
    <Segmented options={[
      { value: 'click', label: t('Tap tempo'), testID: 'mix-tab-click' },
      { value: 'feel', label: t('Живость'), testID: 'mix-tab-feel' },
    ]} />
    <LevelField label={t('Громкость {lane}')} />
  </View>;
}
`,
  );
  put(
    root,
    "app/src/ui/MiniPlayer.tsx",
    `export function MiniPlayer({ testID = 'mini-player' }: Props) {
  return <Pressable testID={\`\${testID}-bpm\`} accessibilityLabel="Темп песни" />;
}
`,
  );
  put(
    root,
    "app/src/screens/EditorScreen.tsx",
    fs
      .readFileSync(path.join(root, "app/src/screens/EditorScreen.tsx"), "utf8")
      .replace(
        "import { TempoSheet } from '../editor/TempoSheet';",
        "import { TempoSheet } from '../editor/TempoSheet';\nimport { MixSheet } from '../editor/MixSheet';\nimport { MiniPlayer } from '../ui/MiniPlayer';",
      ),
  );
  put(
    root,
    "app/src/screens/ProjectsScreen.tsx",
    `import { ExportPanel } from '../export/ExportPanel';
import { MiniPlayer } from '../ui/MiniPlayer';
export const ProjectsScreen = () => <ExportPanel />;
`,
  );
  put(
    root,
    "app/.maestro/mix.yaml",
    `# Mix the lanes.
---
- runFlow: start.yaml
- tapOn:
    id: "tap-tempo"
- tapOn:
    id: "mini-player-bpm"
- tapOn:
    id: "mix-tab-click"
- tapOn:
    id: "mix-level"
`,
  );
  put(
    root,
    "app/.maestro/suite.yaml",
    "---\n- runFlow: tempo.yaml\n- runFlow: mix.yaml\n",
  );
  const r = /** @type {import("../lib/journeys.mjs").JourneyReport} */ (
    gatherJourneys(load())
  );
  const mix = /** @type {import("../lib/journeys.mjs").Journey} */ (
    r.journeys.find((j) => j.id === "mix")
  );
  const at = (/** @type {string} */ id) =>
    /** @type {import("../lib/journeys.mjs").Step} */ (
      mix.steps.find((s) => s.target?.id === id)
    );
  // An option row: its own words and only the features matched on its line.
  assert.deepEqual(at("mix-tab-click").at?.labels, ["Tap tempo"]);
  assert.ok(at("mix-tab-click").features.includes("ex-01"));
  assert.deepEqual(at("mix-tab-click").play, ["ex-01:1"]);
  // `accessibilityLabel={label}` in LevelField: the words come from `<LevelField label=…>` in the same file.
  assert.deepEqual(at("mix-level").at?.labels, ["Громкость …"]);
  assert.equal(at("mix-level").at?.sheet, "MixSheet");
  // `${testID}-bpm` whose testID is a default in the same component: the element itself.
  assert.equal(at("mini-player-bpm").at?.path, "app/src/ui/MiniPlayer.tsx");
  assert.equal(at("mini-player-bpm").at?.line, 2);
  assert.deepEqual(at("mini-player-bpm").at?.labels, ["Темп песни"]);
  assert.deepEqual(at("mini-player-bpm").at?.screens, ["Editor", "Projects"]);
  // On two screens, the player keeps the flow on the screen it is on.
  const p = /** @type {import("../lib/journeys.mjs").FlowProposal} */ (
    r.proposals.find((x) => x.id === "fl-mix")
  );
  assert.equal(p.steps[0].surface, "Editor");
  assert.ok(p.steps[0].actions.includes("tap «Темп песни»"));
  // start.yaml is run by the others: a helper, not a flow.
  assert.equal(r.journeys.find((j) => j.id === "start")?.helper, true);
  // A suite that runs each journey once leaves them journeys; the suite itself only runs others.
  assert.equal(r.journeys.find((j) => j.id === "tempo")?.helper, false);
  assert.equal(r.journeys.find((j) => j.id === "suite")?.helper, true);
});

test("`flows --dry` does not say that it wrote something", () => {
  const { cfgFile } = project();
  withApp(cfgFile);
  const file = path.join(path.dirname(cfgFile), "log/journeys.json");
  const flows = (/** @type {string[]} */ ...a) =>
    execFileSync("node", [BIND, "flows", cfgFile, ...a], { encoding: "utf8" });
  const dry = flows("--dry");
  assert.doesNotMatch(dry, /wrote/);
  assert.match(dry, /nothing written.*--journey <name>/);
  assert.equal(fs.existsSync(file), false);
  assert.match(flows(), /wrote .*journeys\.json; one journey step by step/);
});
