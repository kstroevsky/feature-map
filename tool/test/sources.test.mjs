// Whether the map is built from everything there is: a branch with newer app code, boards missing locally, designs
// nobody compared lately, and other designs of the product that the config does not name. And from one branch: the
// checklist, the test runs and the rest are read where the app is.
// Run: node --test tool/test/sources.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { appOptions, gatherApp } from "../lib/app.mjs";
import { codeView } from "../lib/code-view.mjs";
import { gatherCoverage } from "../lib/coverage.mjs";
import { gatherJourneys } from "../lib/journeys.mjs";
import { notThere } from "../lib/ref.mjs";
import {
  newerBranches,
  recordDesigns,
  relatedDesigns,
  sourceWarnings,
} from "../lib/sources.mjs";
import { nestedProject, project } from "./helpers/repo.mjs";

/** @param {ReturnType<typeof sourceWarnings>} list @param {string} kind */
const of = (list, kind) =>
  list.filter((w) => w.kind === kind).map((w) => w.text);

test("a branch with newer app code is named; one without, or left out on purpose, is not", () => {
  const p = project();
  assert.deepEqual(newerBranches(p.load()), {
    from: "main",
    at: "2026-01-01T12:00:00Z",
    newer: [{ ref: "feat/next", commits: 1, at: "2026-01-02T12:00:00Z" }],
  });
  assert.match(
    of(sourceWarnings(p.load()), "app")[0],
    /read from main .*1 branch has newer code: feat\/next \(1 commit, 2026-01-02\)/,
  );
  // Newer, but nothing in the app's folders changed there.
  p.git("checkout", "-qb", "docs", "main");
  p.put("README.md", "words");
  p.commit("docs");
  p.git("checkout", "-q", "main");
  assert.equal(newerBranches(p.load())?.newer.length, 1);
  p.edit((c) => (c.import.app.skipRefs = ["feat/*"]));
  assert.deepEqual(newerBranches(p.load())?.newer, []);
});

test("the app is read as a branch has it, and the checkout stays as it was", () => {
  const p = project();
  /** @param {string} [ref] */
  const read = (ref) => {
    const cfg = p.load();
    const options = appOptions(cfg);
    return gatherApp(cfg, {
      options: options && { ...options, ...(ref ? { ref } : {}) },
    })?.byFeature["mx-01"];
  };
  assert.equal(read()?.state, "none");
  const there = read("feat/next");
  assert.equal(there?.state, "code");
  assert.deepEqual(
    [...new Set(there?.hits.map((h) => h.path))],
    ["app/src/Mixer.tsx"],
    "a file keeps its path in the project",
  );
  assert.equal(p.git("status", "--short", "app"), "");
  assert.throws(() => read("feat/gone"), /no such branch or commit/);
  assert.throws(() => read("--output=x"), /no such branch or commit/);
  p.edit((c) => (c.import.app.ref = "feat/next"));
  assert.equal(read()?.state, "code");
  assert.deepEqual(newerBranches(p.load())?.newer, []);
});

test("a look at other code leaves the saved report alone, until --save makes it the project's own", () => {
  const p = project();
  /** @param {...string} args */
  const app = (...args) =>
    p.run("app", path.join("feature-map", "config.json"), ...args);
  const report = path.join(p.root, "feature-map", "log", "app.json");
  const state = () =>
    JSON.parse(fs.readFileSync(report, "utf8")).byFeature["mx-01"].state;
  assert.match(app(), /wrote .*app\.json/);
  assert.equal(state(), "none");

  const look = app("--ref", "feat/next");
  assert.match(look, /in the app: 1 of 1 features/, "it shows that branch");
  assert.match(look, /not saved/);
  assert.equal(state(), "none", "and keeps the report of the project's code");
  JSON.parse(app("--ref", "feat/next", "--json"));
  app("--ref", "feat/next", "--feature", "mx-01");
  app("--code", "docs");
  assert.equal(state(), "none");

  app("--ref", "feat/next", "--save");
  assert.equal(state(), "code");
  fs.rmSync(report);
  app("--ref", "feat/next", "--code", path.join("app", "src"));
  assert.equal(state(), "code", "the project's own settings, spelled out");
});

test("a project outside git, or with no app to read, has no branch to warn about", () => {
  const p = project();
  fs.rmSync(path.join(p.root, ".git"), { recursive: true });
  assert.equal(newerBranches(p.load()), null);
  p.edit((c) => delete c.import);
  assert.equal(newerBranches(p.load()), null);
  assert.deepEqual(of(sourceWarnings(p.load()), "app"), []);
});

const CONFIG = path.join("feature-map", "config.json");
const run = (/** @type {string} */ date, /** @type {string} */ rows) =>
  `- Platform: iPhone\n- Date: ${date}\n\n## Mixer\n\n${rows}\n`;
const junit = (/** @type {string} */ name) =>
  `<testsuite timestamp="2026-01-04T10:00:00"><testcase name="${name}"/></testsuite>`;

/** The sources of a map that differ between `main`, checked out, and `feat/next`, which the map reads. */
function sourced() {
  const p = project();
  p.edit((c) => {
    c.import.checklist = "../list.md";
    c.import.runs = "../runs";
    c.import.tests = [{ path: "../out/junit.xml", platform: "ios" }];
    c.import.parity = "../docs/parity.md";
    c.import.app.ref = "feat/next";
  });
  const settings = "feature-map/product/project.json";
  const own = JSON.parse(fs.readFileSync(path.join(p.root, settings), "utf8"));
  p.put(settings, {
    ...own,
    platforms: [{ k: "ios", t: "iOS", match: "iphone" }],
  });
  p.put("list.md", "## Mixer\n\n- [ ] `MX-01` — Mute a drum\n");
  p.put("runs/a.md", run("2026-01-01", "- [ ] `MX-01` — Mute\n  Silent"));
  p.put("out/junit.xml", junit("MX-01 mutes"));
  p.put("docs/parity.md", "| `MX-01` | Mutes here. |\n");
  p.commit("sources");
  p.git("checkout", "-q", "feat/next");
  p.git("merge", "-q", "main");
  p.put(
    "list.md",
    "## Mixer\n\n- [ ] `MX-01` — Mute a drum\n- [ ] `MX-02` — Solo a drum\n",
  );
  p.put(
    "runs/a.md",
    run("2026-01-02", "- [x] `MX-01` — Mute\n- [x] `MX-02` — Solo"),
  );
  // Larger than what is unpacked of files nobody names.
  p.put("out/junit.xml", junit("MX-02 solo") + " ".repeat(2 * 1024 * 1024));
  p.put("docs/parity.md", "| `MX-01` | Mutes there. |\n");
  p.put("docs/nav.md", "MX-08\n```mermaid\ngraph TD\n  A --> B\n```\n");
  p.commit("other sources");
  p.git("checkout", "-q", "main");
  const log = (/** @type {string} */ name) =>
    path.join(p.root, "feature-map", "log", name);
  return {
    ...p,
    log,
    read: (/** @type {string} */ name) =>
      JSON.parse(fs.readFileSync(log(name), "utf8")),
    /** @param {...string} args */
    import: (...args) => p.run("import", CONFIG, ...args),
    /** A commit on the branch the map reads; the map as it is stays on this one. @param {() => void} change */
    there(change) {
      p.git("add", "-A");
      p.git("commit", "-q", "--allow-empty", "-m", "the map");
      p.git("checkout", "-q", "feat/next");
      change();
      p.commit("there");
      p.git("checkout", "-q", "main");
    },
  };
}

test("the checklist, test runs and parity are read from the named branch", () => {
  const p = sourced();
  const said = p.import("--write");
  assert.match(said, /checklist: 2 items/);
  assert.match(said, /runs: 2 · 2 features checked/);
  assert.doesNotMatch(said, /not on/);
  assert.equal(p.load().features.file, "product/features.json");
  const rows = JSON.parse(
    fs.readFileSync(
      path.join(p.root, "feature-map/product/features.json"),
      "utf8",
    ),
  );
  assert.deepEqual(
    rows.map((/** @type {{ src: string }} */ r) => r.src),
    ["list.md MX-01", "list.md MX-02"],
  );
  const { runs, status } = p.read("checks.json");
  assert.deepEqual(
    runs.map((/** @type {{ file: string, date: string }} */ r) => [
      r.file,
      r.date,
    ]),
    [
      ["junit.xml", "2026-01-04"],
      ["a.md", "2026-01-02"],
    ],
  );
  assert.equal(status["mx-01"].ios.v, "works");
  assert.equal(status["mx-02"].ios.run, "junit.xml");
  assert.equal(p.read("parity.json").byFeature["mx-01"].ref, "Mutes there.");
  assert.doesNotMatch(
    fs.readFileSync(p.log("checks.json"), "utf8") +
      fs.readFileSync(p.log("parity.json"), "utf8"),
    /\.cache/,
  );
  assert.equal(
    p.git("status", "--porcelain", "--", "list.md", "docs", "runs", "out"),
    "",
  );
  assert.match(p.import("--write"), /nothing changed/);
});

test("a source the branch does not have is said and leaves the data as it was", () => {
  const p = sourced();
  p.import("--write");
  const saved = () =>
    ["checks.json", "parity.json", "../product/features.json"].map((name) =>
      fs.readFileSync(p.log(name), "utf8"),
    );
  const before = saved();
  p.there(() => p.git("rm", "-qr", "list.md", "runs", "out", "docs/parity.md"));
  const said = p.import("--write");
  for (const file of [
    "list\\.md",
    "runs",
    "out/junit\\.xml",
    "docs/parity\\.md",
  ])
    assert.match(said, new RegExp(`^  ! not on feat/next: ${file}$`, "m"));
  assert.match(said, /nothing changed/);
  assert.doesNotMatch(said, /^(checklist|runs|parity):/m);
  assert.deepEqual(saved(), before);
  // The same when it is all the config names.
  p.edit((c) => (c.import = { app: c.import.app, runs: c.import.runs }));
  assert.equal(
    p.import("--write"),
    "  ! not on feat/next: runs\nnothing changed\n",
  );
  assert.deepEqual(saved(), before);
});

test("runs that are on the branch are read beside the results of a report that is not", () => {
  const p = sourced();
  p.import("--write");
  p.there(() => {
    p.git("rm", "-qr", "out");
    p.put(
      "runs/a.md",
      run("2026-01-03", "- [x] `MX-01` — Mute\n  Clicks\n- [x] `MX-02` — Solo"),
    );
  });
  const said = p.import("--write");
  assert.match(said, /! not on feat\/next: out\/junit\.xml/);
  let { runs, status } = p.read("checks.json");
  assert.equal(status["mx-01"].ios.note, "Clicks");
  assert.deepEqual(status["mx-02"].ios, {
    date: "2026-01-04",
    run: "junit.xml",
    v: "works",
  });
  assert.deepEqual(runs[0], {
    build: "",
    checked: 1,
    date: "2026-01-04",
    device: "",
    file: "junit.xml",
    platform: "ios",
    source: "tests",
    tester: "tests",
  });
  assert.match(p.import("--write"), /nothing changed/);
  // Nor do two missing reports of one name take the same results twice.
  p.edit((c) =>
    c.import.tests.push({ path: "../old/junit.xml", platform: "ios" }),
  );
  assert.match(p.import("--write"), /old\/junit\.xml\n[\s\S]*nothing changed/);

  // The other way round, with a newer report given on the command line.
  p.there(() => p.git("rm", "-qr", "runs"));
  p.put("new/junit.xml", junit("MX-03 pans"));
  assert.match(
    p.import("tests", "new/junit.xml", "--platform", "ios", "--write"),
    /! not on feat\/next: runs\n/,
  );
  ({ runs, status } = p.read("checks.json"));
  assert.deepEqual(
    runs.map((/** @type {{ file: string, checked: number }} */ r) => [
      r.file,
      r.checked,
    ]),
    [
      ["junit.xml", 1],
      ["a.md", 2],
    ],
  );
  assert.equal(status["mx-01"].ios.note, "Clicks");
  assert.equal(status["mx-03"].ios.v, "works");
});

test("a file named on the command line is read as given, and issues need no branch", () => {
  const p = sourced();
  p.edit((c) => (c.import.app.ref = "feat/gone"));
  assert.match(p.import("checklist", "list.md"), /checklist: 1 items/);
  assert.match(p.import("runs", "runs"), /runs: 1 /);
  p.put("issues.json", [{ number: 1, title: "MX-01", state: "OPEN" }]);
  assert.match(p.import("issues", "issues.json"), /issues: 1 of 1/);
  assert.throws(
    () => p.import(),
    /cannot read .*"feat\/gone": .*no such branch or commit/,
  );
  p.edit((c) => (c.import = { app: c.import.app }));
  assert.match(p.import("--issues", "issues.json"), /issues: 1 of 1/);
});

test("a source in the map's own folder is not the project's, and a message names a file by its branch", () => {
  const p = sourced();
  p.edit((c) => {
    c.import = { app: c.import.app, checklist: "list.md" };
  });
  p.put("feature-map/list.md", "- [ ] `MX-05` — Pan a drum\n");
  assert.match(p.import(), /added: mx-05/);
  p.edit((c) => (c.import.checklist = "../docs/nav.md"));
  assert.throws(
    () => p.import(),
    /feature-bind: feat\/next:docs\/nav\.md: no items of the form/,
  );
});

test("without a branch in the config the checkout is read, and a missing checklist is an error as before", () => {
  const p = sourced();
  p.edit((c) => delete c.import.app.ref);
  const said = p.import("--write");
  assert.match(said, /checklist: 1 items/);
  assert.equal(p.read("parity.json").byFeature["mx-01"].ref, "Mutes here.");
  fs.rmSync(path.join(p.root, "runs"), { recursive: true });
  assert.doesNotMatch(p.import(), /not on|a\.md/);
  fs.rmSync(path.join(p.root, "list.md"));
  assert.throws(() => p.import(), /ENOENT/);
});

test("flowcharts and unlisted codes come from the named branch too", () => {
  const p = sourced();
  assert.deepEqual(gatherJourneys(p.load())?.navigation, [
    { path: "docs/nav.md", edges: [{ from: "A", to: "B" }] },
  ]);
  const docs = () =>
    gatherCoverage(p.load()).docs.map(({ key, path: file }) => [key, file]);
  // The list itself is a document: the branch's has a feature that was not imported yet.
  assert.deepEqual(
    docs().filter(([key]) => key === "MX-8"),
    [["MX-8", "docs/nav.md"]],
  );
  p.edit((c) => delete c.import.app.ref);
  assert.deepEqual(gatherJourneys(p.load())?.navigation, []);
  assert.deepEqual(docs(), []);
});

test("flowcharts of an app in a repository of its own are the branch's, and one from around it is marked", () => {
  const p = nestedProject();
  assert.deepEqual(gatherJourneys(p.load())?.navigation, [
    { path: "app/docs/spec.md", edges: [{ from: "C", to: "D" }] },
    { path: "docs/plan.md", edges: [{ from: "P", to: "Q" }], here: true },
  ]);
  assert.match(
    p.run("flows", CONFIG),
    /flowchart: app\/docs\/spec\.md, 1 edges\nflowchart: docs\/plan\.md, 1 edges \(read in this checkout, outside the repository of feat\/next\)\n/,
  );
  p.edit((c) => delete c.import.app.ref);
  assert.deepEqual(gatherJourneys(p.load())?.navigation, [
    { path: "app/docs/spec.md", edges: [{ from: "A", to: "B" }] },
    { path: "docs/plan.md", edges: [{ from: "P", to: "Q" }] },
  ]);
});

test("a source outside the app's own repository is read where it is, and said to be", () => {
  const p = nestedProject();
  p.put("list.md", "- [ ] `MX-02` — Solo\n");
  p.put("app/docs/parity.md", "| `MX-01` | Mutes. |\n");
  p.edit((c) => {
    c.import.checklist = "../list.md";
    c.import.runs = "../runs"; // nowhere: nothing is read, and nothing said
    c.import.parity = "../app/docs/parity.md";
  });
  const said = p.run("import", CONFIG);
  assert.match(
    said,
    /^  ! not on feat\/next: app\/docs\/parity\.md\n  read in this checkout, outside the repository of feat\/next: list\.md\n/,
  );
  assert.match(said, /added: mx-02/);
  p.edit((c) => delete c.import.app.ref);
  assert.doesNotMatch(p.run("import", CONFIG), /not on|read in this checkout/);
});

test("saved screens outside the map's folder follow the branch; its own, and one given on the command line, do not", () => {
  const p = sourced();
  p.edit((c) => (c.import.app.ui = ["../screens", "log/app-ui"]));
  p.put("screens/Here.txt", "Here\n");
  p.put("feature-map/log/app-ui/Own.txt", "Own\n");
  const seen = () =>
    gatherApp(p.load())?.ui.map((/** @type {{ path: string }} */ u) => u.path);
  const app = (/** @type {string[]} */ ...args) =>
    p.run("app", CONFIG, ...args);
  assert.deepEqual(seen(), ["feature-map/log/app-ui/Own.txt"]);
  assert.match(app(), /! not on feat\/next: screens\n/);
  assert.match(
    app("--code", "app/src", "--code", "app/none"),
    /! not on feat\/next: app\/none\n/,
  );
  assert.match(p.run("build", CONFIG), /! not on feat\/next: screens\n/);
  fs.rmSync(path.join(p.root, "screens"), { recursive: true });
  p.there(() => p.put("screens/There.txt", "Tuning fork\n"));
  assert.deepEqual(seen(), [
    "screens/There.txt",
    "feature-map/log/app-ui/Own.txt",
  ]);
  assert.doesNotMatch(app(), /not on/);
  assert.match(app("--discover"), /screens\/There\.txt\n.*tuning fork/);
  p.put("mine/Mine.txt", "Mine\n");
  assert.match(app("--ui", "mine"), /1 screen of a built app \(Mine\)/);
});

test("saved screens typed on the command line are read as given when the config names the same folder", () => {
  const p = sourced();
  p.edit((c) => (c.import.app.ui = ["../screens"]));
  p.put("screens/Mine.txt", "Spoon rest\n");
  const app = (/** @type {string[]} */ ...args) =>
    p.run("app", CONFIG, ...args);
  const typed = () => {
    const said = app("--ui", "screens");
    assert.match(said, /1 screen of a built app \(Mine\)/);
    assert.doesNotMatch(said, /not on/);
    assert.match(said, /not saved/, "a build reads the branch's");
    const found = app("--ui", "screens", "--discover");
    assert.match(found, /screens\/Mine\.txt\n.*spoon rest/);
    assert.doesNotMatch(found, /fork/);
  };
  typed(); // the branch has no such folder
  p.there(() => p.put("screens/There.txt", "Fork\n"));
  typed();
  // In the map's own folder, or with no branch, the typed folder is the one a build reads.
  p.edit((c) => (c.import.app.ui = ["log/app-ui"]));
  p.put("feature-map/log/app-ui/Own.txt", "Own\n");
  assert.match(app("--ui", "feature-map/log/app-ui"), /\nwrote /);
  p.edit((c) => {
    c.import.app.ui = ["../screens"];
    delete c.import.app.ref;
  });
  assert.match(app("--ui", "screens"), /\(Mine\)[\s\S]*\nwrote /);
  p.edit((c) => (c.import.app.ref = "feat/next"));
  assert.match(app(), /1 screen of a built app \(There\)/);
});

test("screens of the checkout are never kept as the report of a branch, and are not said to be with --save", () => {
  const p = sourced();
  p.edit((c) => (c.import.app.ui = ["../screens"]));
  p.put("screens/Mine.txt", "Spoon rest\n");
  p.there(() => p.put("screens/There.txt", "Fork\n"));
  const app = (/** @type {string[]} */ ...args) =>
    p.run("app", CONFIG, ...args);
  app();
  const report = () => fs.readFileSync(p.log("app.json"), "utf8");
  const before = report();
  assert.match(before, /There/);
  for (const more of [[], ["--save"]]) {
    const said = app("--ui", "screens", ...more);
    assert.match(
      said,
      /\nnot saved: the screens read are this checkout's, and the map's are those at feat\/next\n$/,
    );
    assert.doesNotMatch(said, /--save|wrote/);
    assert.equal(report(), before);
  }
  // Screens outside the branch's repository are the same ones a build reads.
  const out = fs.mkdtempSync(path.join(p.root, "..", "feature-screens-"));
  try {
    fs.writeFileSync(path.join(out, "Out.txt"), "Whisk\n");
    assert.match(app("--ui", out, "--save"), /\(Out\)[\s\S]*\nwrote /);
    assert.match(report(), /Out/);
  } finally {
    fs.rmSync(out, { recursive: true });
  }
});

test("what is read from the server's copy of the branch says so", () => {
  const p = project();
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.commit("the branch");
  const local = p.git("rev-parse", "feat/next").trim();
  p.git("checkout", "-q", "feat/next");
  p.put("app/src/Mixer.tsx", "export const Mixer = () => <b>Solo</b>;\n");
  p.commit("solo");
  p.git("update-ref", "refs/remotes/origin/feat/next", "HEAD");
  p.git("checkout", "-q", "main");
  p.git("update-ref", "refs/heads/feat/next", local);
  // The server's copy goes on from the local one: the map reads it, and nothing is newer.
  let found = newerBranches(p.load());
  assert.deepEqual(
    [found?.from, found?.at, found?.newer],
    ["origin/feat/next", "2026-01-04T12:00:00Z", []],
  );
  const app = (/** @type {string[]} */ ...args) =>
    p.run("app", CONFIG, ...args);
  assert.match(
    app("--todo"),
    /read the app at origin\/feat\/next: [\s\S]*read them at origin\/feat\/next, and answer with --ref feat\/next/,
  );
  assert.match(app("--discover"), /read them at origin\/feat\/next/);
  const answer = ["--verdict", "mx-01", "--state", "missing", "--files"];
  assert.match(
    app(...answer, "app/src/Mixer.tsx:1"),
    /Read it at origin\/feat\/next too, and record it with .* --ref feat\/next/,
  );
  assert.match(
    app("--todo"),
    /read on another branch \(1\): read each at origin\/feat\/next and record it with .* --ref feat\/next/,
  );
  assert.throws(
    () => app(...answer, "app/src/No.tsx", "--ref", "feat/next"),
    /No\.tsx \(at origin\/feat\/next\)/,
  );
  // An answer given with --ref is about the code the map reads.
  assert.doesNotMatch(
    app(...answer, "app/src/Mixer.tsx:1", "--ref", "feat/next"),
    /the map/,
  );

  // Parted: the server's copy is read, and what only the local one has is said, with the way to bring it in.
  p.git("checkout", "-q", "feat/next");
  p.put("app/src/Mixer.tsx", "export const Mixer = () => <b>Pan</b>;\n");
  p.commit("pan");
  p.git("checkout", "-q", "main");
  found = newerBranches(p.load());
  assert.deepEqual(
    [found?.from, found?.newer.map((b) => b.ref)],
    ["origin/feat/next", ["feat/next"]],
  );
  const warning = sourceWarnings(p.load()).find((w) => w.kind === "app");
  assert.match(
    String(warning?.text),
    /read from origin\/feat\/next .*: feat\/next \(1 commit/,
  );
  assert.match(
    String(warning?.fix),
    /merge origin\/feat\/next into feat\/next/,
  );
});

test("a board missing locally and a copy nobody compared are said", () => {
  const p = project();
  p.put("design/app/canvas.json", {
    boards: {
      "Main.dc.html": { x: 0, y: 0, w: 400, h: 800, title: "Mixer" },
      "Kits.dc.html": { x: 500, y: 0, w: 400, h: 800, title: "Kits" },
    },
  });
  let w = sourceWarnings(p.load());
  assert.match(of(w, "boards")[0], /1 board of .* is not .*: Kits\.dc\.html/);
  assert.match(of(w, "sync")[0], /never compared/);
  const sync = (/** @type {string} */ checkedAt) =>
    p.put("feature-map/log/sync.json", {
      checkedAt,
      canvases: [{ id: "app", version: "v1", files: {} }],
    });
  const now = Date.parse("2026-02-20T00:00:00Z");
  sync("2026-02-19T00:00:00Z");
  assert.deepEqual(of(sourceWarnings(p.load(), { now }), "sync"), []);
  sync("2026-01-01T00:00:00Z");
  w = sourceWarnings(p.load(), { now });
  assert.match(of(w, "sync")[0], /last compared 50 days ago/);
});

test("nothing newer is said only of what was compared", () => {
  const p = project();
  p.edit((c) => (c.import.app.skipRefs = ["feat/*"]));
  p.put("feature-map/log/sync.json", {
    checkedAt: new Date().toISOString(),
    canvases: [{ id: "app", version: "v1", files: {} }],
  });
  recordDesigns(p.load(), []);
  const said = () => p.run("sources", CONFIG).trim();
  assert.equal(
    said(),
    "nothing newer or missing found: the app, the designs and their copies are as the map has them",
  );
  p.edit((c) => delete c.canvases[0].url);
  assert.equal(
    said(),
    "nothing newer or missing found in the app's code; not compared: the designs (none has a link and a local copy)",
  );
  p.edit((c) => (c.canvases = []));
  assert.match(said(), /found in the app's code; not compared: the designs/);
  p.edit((c) => delete c.import);
  assert.equal(
    said(),
    "nothing was compared: no app code under Git is named (import.app.code), and no design has a link and a local copy",
  );
});

test("other designs of the product are found in a list of artifacts, until each has a place", () => {
  const p = project();
  assert.match(
    of(sourceWarnings(p.load()), "designs")[0],
    /nobody has looked for other designs/,
  );
  const listing = {
    artifacts: [
      {
        title: "Drum Kit · Structure",
        url: "https://claude.ai/artifact/AAAAAAAAAAAAAAAAAA",
      },
      {
        title: "DrumKit experiments",
        url: "https://claude.ai/artifact/BBBBBBBBBBBBBBBBBB",
      },
      {
        title: "Holiday plan",
        url: "https://claude.ai/artifact/CCCCCCCCCCCCCCCCCC",
      },
      {
        title: "Drum kit, deleted",
        url: "https://claude.ai/artifact/DDDDDDDDDDDDDDDDDD",
        soft_deleted: true,
      },
    ],
  };
  assert.deepEqual(
    relatedDesigns(p.load(), listing).map((d) => d.title),
    ["DrumKit experiments"],
  );
  recordDesigns(p.load(), listing);
  assert.match(
    of(sourceWarnings(p.load()), "designs")[0],
    /1 other design of this product is not on the map: “DrumKit experiments”/,
  );
  p.edit(
    (c) =>
      (c.skipDesigns = [
        {
          url: "https://claude.ai/artifact/BBBBBBBBBBBBBBBBBB",
          why: "an old try",
        },
      ]),
  );
  assert.deepEqual(of(sourceWarnings(p.load()), "designs"), []);
});

test("a link on the branch is called a link, and what is behind one too", () => {
  const p = project();
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.git("checkout", "-q", "feat/next");
  p.put("real/list.md", "- [ ] `MX-01` — one\n");
  fs.symlinkSync("real/list.md", path.join(p.root, "list.md"));
  fs.symlinkSync("real", path.join(p.root, "docs-link"));
  p.commit("links");
  p.git("checkout", "-q", "main");
  const cfg = p.load();
  const view = codeView(cfg, { ref: "feat/next" });
  assert.deepEqual(
    notThere(cfg, view, ["../list.md", "../docs-link/list.md", "../none.md"]),
    [
      "not read on feat/next: list.md (a link there; name the file it leads to)",
      "not read on feat/next: docs-link/list.md (a link there; name the file it leads to)",
      "not on feat/next: none.md",
    ],
  );
});
