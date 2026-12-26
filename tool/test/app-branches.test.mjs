// The map reads several branches: the main line and those the product is being built on. A feature counts when any of
// them has it, and what the main line lacks says which branch has it.
// Run: node --test tool/test/app-branches.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { answerCommand } from "../lib/answer-report.mjs";
import { gatherCoverage } from "../lib/coverage.mjs";
import { bindLiveRule } from "../lib/layout.mjs";
import { sourceWarnings } from "../lib/sources.mjs";
import { CONFIG, LABELS, file, product, shows } from "./helpers/branches.mjs";
import { builtData } from "./helpers/page-data.mjs";

/** @typedef {import("./helpers/branches.mjs").Id} Id */

/** @param {{ hits: Array<{ path: string }> }} x */
const paths = (x) => [...new Set(x.hits.map((h) => h.path))];

test("a feature the main line has is the main line's, also when a branch has more of it", () => {
  const p = product(["mx-01", "mx-02"], { "feat/a": ["mx-02"], "feat/b": [] });
  p.answer("mx-01", "partial", "main", file("mx-01") + ":2");
  p.commitTo("feat/a", "finished", {
    [file("mx-01")]: "// all of it\nexport const All = () => null;\n",
  });
  p.answer("mx-01", "in", "feat/a", file("mx-01") + ":2");
  const { byFeature: by } = p.report();
  assert.equal(by["mx-01"].state, "partial");
  assert.equal(by["mx-01"].verdict?.state, "partial");
  assert.equal(by["mx-01"].only, undefined);
  assert.deepEqual(by["mx-01"].on, [["feat/a", "code"]]);
  assert.equal(by["mx-02"].only, undefined);
  assert.equal(by["mx-02"].on, undefined, "the same everywhere");
});

test("a feature on one branch only counts, with that branch's name and lines", () => {
  const p = product(["mx-01"], { "feat/a": [], "feat/b": ["mx-02"] });
  const r = p.report();
  const x = r.byFeature["mx-02"];
  assert.equal(x.state, "code");
  assert.equal(x.only, "feat/b");
  assert.equal(x.verdict, undefined, "found by its words, as on the main line");
  assert.deepEqual(x.on, [["feat/b", "code"]]);
  assert.deepEqual(paths(x), [file("mx-02")]);
  assert.equal(x.hits[0].line, 2);
  assert.equal(r.byFeature["mx-03"].state, "none");
  assert.equal(r.byFeature["mx-03"].on, undefined);
  assert.deepEqual(
    [r.counts.inApp, r.counts.main, r.counts.elsewhere, r.counts.features],
    [2, 1, 1, 4],
  );
  assert.deepEqual(r.branches, [
    { branch: "feat/a", commit: p.head("feat/a"), at: "2026-01-03T12:00:00Z" },
    { branch: "feat/b", commit: p.head("feat/b"), at: "2026-01-04T12:00:00Z" },
  ]);
});

test("an answer read on a branch is shown, and the main line keeps its own", () => {
  // The branch was made from the commit the main line's answer was read at, so its history holds both.
  const p = product([], { "feat/a": ["mx-02"] });
  const at = file("mx-02") + ":2";
  p.answer("mx-02", "missing", "main");
  p.answer("mx-02", "in", "feat/a", at);
  const shown = () => {
    const x = p.report().byFeature["mx-02"];
    return [x.state, x.only, x.verdict?.state, x.earlier?.state];
  };
  assert.deepEqual(shown(), ["code", "feat/a", "in", undefined]);
  const states = () =>
    [p.saved("mx-02"), ...(p.saved("mx-02").also || [])].map((a) => a.state);
  assert.deepEqual(states(), ["in", "missing"]);

  // Said again about the main line, it does not hide what somebody read on the branch.
  p.answer("mx-02", "missing", "main");
  assert.deepEqual(states(), ["missing", "in"]);
  assert.deepEqual(shown(), ["code", "feat/a", "in", undefined]);

  // The branch's answer is to be checked again there; the main line's says nothing about that branch.
  p.commitTo("feat/a", "changed", { [file("mx-02")]: "// no words\n" });
  assert.deepEqual(shown(), ["missing", undefined, "missing", undefined]);
  assert.match(
    p.app("--todo"),
    /to look at again \(1\); [^\n]*--ref feat\/a:\n {2}mx-02 /,
  );
});

test("words alone on a branch do not outweigh a person's answer on the main line", () => {
  const p = product([], { "feat/a": [], "feat/b": [] });
  p.answer("mx-02", "missing", "main");
  p.commitTo("feat/b", "a label", shows("mx-02"));
  const shown = () => {
    const x = p.report().byFeature["mx-02"];
    return [x.state, x.only, x.verdict?.state, x.earlier, x.on];
  };
  const on = [["feat/b", "code"]];
  assert.deepEqual(shown(), ["missing", undefined, "missing", undefined, on]);
  assert.equal(p.report().counts.inApp, 0);
  // It is one to read on that branch, and nothing to look at again on the main line.
  const todo = p.app("--todo");
  assert.match(
    todo,
    /to read on feat\/b \(1\)[^\n]*--ref feat\/b:\n {2}mx-02 [^\n]*\n {6}look at: app\/src\/mx-02\.tsx:2/,
  );
  assert.doesNotMatch(todo, /to look at again/);
  assert.match(p.app(), /4 features no match settles/);
  // Once somebody has read it there, the answer counts, either way.
  p.answer("mx-02", "missing", "feat/b");
  assert.doesNotMatch(p.app("--todo"), /to read on feat\/b/);
  p.answer("mx-02", "in", "feat/b", file("mx-02") + ":2");
  assert.deepEqual(shown().slice(0, 3), ["code", "feat/b", "in"]);
  assert.doesNotMatch(p.app("--todo"), /to read on feat\/b/);
});

test("a feature whose answer on the main line is to be looked at again is not settled by a branch", () => {
  for (const state of ["in", "partial"]) {
    const p = product([], { "feat/a": [] });
    p.commitTo("main", "export", { "app/src/Export.tsx": "// one\n" });
    p.answer("mx-02", state, "main", "app/src/Export.tsx:1");
    p.commitTo("main", "changed", { "app/src/Export.tsx": "// two\n" });
    p.commitTo("feat/a", "built", shows("mx-02"));
    p.answer("mx-02", "in", "feat/a", file("mx-02") + ":2");
    const x = p.report().byFeature["mx-02"];
    assert.deepEqual(
      [x.state, x.only, x.earlier?.state, x.on],
      ["none", undefined, state, [["feat/a", "code"]]],
    );
    assert.match(
      p.app("--todo"),
      /to look at again \(1\); [^\n]*--ref main:\n {2}mx-02 /,
    );
  }
});

test("removed on the main line stays removed, whatever an old branch still has", () => {
  const p = product([], { "feat/old": ["mx-02"] });
  p.answer("mx-02", "removed", "main");
  const r = p.report();
  const x = r.byFeature["mx-02"];
  assert.deepEqual([x.state, x.only], ["removed", undefined]);
  assert.deepEqual(x.on, [["feat/old", "code"]]);
  assert.equal(r.counts.inApp, 0);
});

test("on two branches, what somebody read wins over words, and between equals the first listed", () => {
  const p = product([], {
    "feat/a": ["mx-02", "mx-03", "mx-04"],
    "feat/b": ["mx-02", "mx-03", "mx-04"],
  });
  // The same lines hold on both, so each branch gets a file of its own to cite.
  p.commitTo("feat/a", "a", { "app/src/a.tsx": "// a\n" });
  p.commitTo("feat/b", "b", { "app/src/b.tsx": "// b\n" });
  p.answer("mx-02", "in", "feat/b", "app/src/b.tsx:1");
  p.answer("mx-03", "partial", "feat/b", "app/src/b.tsx:1");
  p.answer("mx-03", "in", "feat/a", "app/src/a.tsx:1");
  const from = () => {
    const { byFeature: by } = p.report();
    return ["mx-02", "mx-03", "mx-04"].map((id) => by[id].only);
  };
  assert.deepEqual(from(), ["feat/b", "feat/a", "feat/a"]);
  p.edit((c) => (c.import.app.branches = ["feat/b", "feat/a"]));
  assert.deepEqual(from(), ["feat/b", "feat/a", "feat/b"]);
});

test("a feature only a branch has keeps no phase, and the page has the main line's own state", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02", "mx-03"] });
  p.edit((c) => (c.import.app.phase = "mvp"));
  p.put(
    "feature-map/product/features.json",
    Object.entries(LABELS).map(([id, label]) => ({
      ...{ id, area: "Mixer", name: `«${label}»`, phase: "-", status: "drawn" },
    })),
  );
  p.answer("mx-02", "missing", "main");
  p.answer("mx-02", "in", "feat/a", file("mx-02") + ":2");
  const out = p.build();
  assert.match(out, /; 1 unplaced ones shown in /);
  const page = builtData(p.out);
  const phases = Object.fromEntries(
    page.FEATURE_ROWS.map((/** @type {any} */ f) => [f.id, f.phase]),
  );
  assert.deepEqual(
    [phases["mx-01"], phases["mx-02"], phases["mx-03"]],
    ["mvp", "-", "-"],
  );
  const { by } = page.FEATURE_BIND.app;
  assert.deepEqual([by["mx-02"].o, by["mx-02"].m], ["feat/a", "missing"]);
  assert.deepEqual([by["mx-03"].o, "m" in by["mx-03"]], ["feat/a", false]);
  assert.equal("m" in by["mx-01"], false);
});

test("the build and the app check print both totals, and say which listed branch is not here", () => {
  const p = product(["mx-01", "mx-03"], { "feat/a": ["mx-02"], gone: [] });
  p.git("branch", "-qD", "gone");
  const out = p.build();
  assert.match(
    out,
    /app check: 3 of 4 features found in the app: 2 on main, 1 only on other branches \(/,
  );
  const note = "not read: gone (no such branch here: deleted, or not fetched)";
  assert.ok(out.includes("  ! " + note), out);
  const said = p.app();
  assert.match(
    said,
    /in the app: 3 of 4 features: 2 on main, 1 only on other branches \(/,
  );
  assert.ok(said.includes("  ! " + note), said);
  const { FEATURE_BIND: page } = builtData(p.out);
  const { counts } = page.app;
  assert.equal(counts.inApp, counts.main + counts.elsewhere);
  assert.deepEqual(
    [page.app.by["mx-02"].o, page.app.by["mx-02"].on],
    ["feat/a", [["feat/a", "code"]]],
  );
  assert.equal(page.app.by["mx-01"].o, undefined);
  assert.deepEqual(page.code.branches, [
    { branch: "feat/a", commit: p.head("feat/a"), at: "2026-01-04T12:00:00Z" },
  ]);
  const { branches } = JSON.parse(
    fs.readFileSync(path.join(p.root, "feature-map/log/app.json"), "utf8"),
  );
  assert.deepEqual(branches[1], { branch: "gone", missing: true });
  assert.match(
    p.app("--feature", "mx-02"),
    /main: none · feat\/a: code[\s\S]*read them at feat\/a, and answer with --ref feat\/a/,
  );
});

test("a listed branch is not a newer one nobody reads; one the main line holds can be taken off the list", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"], "feat/b": ["mx-03"] });
  const about = () => sourceWarnings(p.load()).filter((w) => w.kind === "app");
  assert.deepEqual(about(), []);
  p.commitTo("feat/a", "more", shows("mx-04"));
  p.git("branch", "part", "feat/a~1"); // a piece of a branch that is read
  assert.deepEqual(about(), []);
  p.git("merge", "-q", "--no-edit", "feat/b");
  assert.equal(p.report().byFeature["mx-03"].only, undefined);
  assert.equal(p.report().byFeature["mx-02"].only, "feat/a");
  const [only, ...rest] = about();
  assert.deepEqual(rest, []);
  assert.match(only.text, /^main already has all of feat\/b/);
  assert.match(only.fix, /take it off import\.app\.branches/);
  p.git("branch", "other", "main");
  p.commitTo("other", "news", shows("mx-04"));
  assert.match(about()[0].text, /1 branch has newer code: other /);
});

test("two checkouts on different branches build the same content", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"], "feat/b": ["mx-03"] });
  const id = () => {
    p.build();
    return JSON.parse(fs.readFileSync(path.join(p.out, "build.json"), "utf8"));
  };
  const onMain = id();
  p.git("checkout", "-q", "feat/a");
  const onBranch = id();
  assert.equal(onBranch.contentId, onMain.contentId);
  assert.deepEqual(onBranch.code, { branch: "main", commit: p.head("main") });
  // A new commit on a branch that changes nothing shown is no new content.
  p.commitTo("feat/b", "words", { "README.md": "words\n" });
  const later = id();
  assert.equal(later.contentId, onMain.contentId);
  assert.notEqual(later.buildId, onMain.buildId);
});

test("with one branch the report and the page's data are what they were", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"] });
  p.edit((c) => delete c.import.app.branches);
  const out = p.build();
  assert.match(out, /app check: 1 of 4 features found in the app \(1 by /);
  const at = file("mx-01");
  const hits = [
    { kind: "label", path: at, line: 2, text: LABELS["mx-01"] },
    { kind: "term", path: at, line: 0, text: "mute" },
    { kind: "term", path: at, line: 0, text: "drum" },
  ];
  const none = {
    state: "none",
    auto: "none",
    screens: [],
    hits: [],
    related: [],
  };
  const counts = {
    ...{ ui: 0, code: 1, partial: 0, mention: 0, missing: 0, removed: 0 },
    ...{ none: 3, inApp: 1, features: 4, checked: 0, words: 1 },
  };
  assert.equal(
    fs.readFileSync(path.join(p.root, "feature-map/log/app.json"), "utf8"),
    JSON.stringify(
      {
        dirs: ["app/src"],
        files: { source: 2, tests: 0, dicts: 0 },
        screens: [],
        ui: [],
        byFeature: {
          "mx-01": { ...none, state: "code", auto: "code", hits },
          "mx-02": none,
          "mx-03": none,
          "mx-04": none,
        },
        counts,
      },
      null,
      1,
    ) + "\n",
  );
  const { FEATURE_BIND: page } = builtData(p.out);
  assert.equal(
    JSON.stringify(page.app),
    JSON.stringify({
      by: {
        "mx-01": {
          s: "code",
          a: "code",
          w: [],
          h: hits.map((h) => [h.kind, h.path, h.line, h.text, 0]),
          r: [],
        },
      },
      dirs: ["app/src"],
      ui: [],
      counts,
    }),
  );
  assert.equal(
    JSON.stringify(page.code),
    JSON.stringify({
      branch: "main",
      commit: p.head("main"),
      at: "2026-01-03T12:00:00Z",
    }),
  );
});

test("a page of this checkout and a look at one branch read one code", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"] });
  p.build();
  const saved = path.join(p.root, "feature-map/log/app.json");
  const before = fs.readFileSync(saved, "utf8");
  assert.match(
    p.build("--here"),
    /app check: 1 of 4 features found in the app \(/,
  );
  const here = builtData(path.join(p.root, "feature-map/.cache/here"));
  assert.equal(here.FEATURE_BIND.app.by["mx-02"], undefined);
  assert.equal(here.FEATURE_BIND.code.branches, undefined);
  for (const [ref, found] of [
    ["main", 1],
    ["feat/a", 2],
  ]) {
    const said = p.app("--ref", String(ref));
    assert.match(said, new RegExp(`in the app: ${found} of 4 features \\(`));
    assert.match(said, /not saved/);
  }
  assert.match(p.app("--here"), /in the app: 1 of 4 features \(/);
  assert.equal(fs.readFileSync(saved, "utf8"), before);
});

test("other branches without a main line are an error that says what to name", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"] });
  assert.match(p.run("doctor", CONFIG), /check out/);
  p.edit((c) => delete c.import.app.ref);
  const says = /name the main line in import\.app\.ref/;
  const stopped = (/** @type {() => string} */ run) => {
    try {
      run();
    } catch (e) {
      const { stdout, stderr } = /** @type {any} */ (e);
      return stdout + stderr;
    }
    return "";
  };
  assert.match(
    stopped(() => p.run("doctor", CONFIG)),
    says,
  );
  assert.match(
    stopped(() => p.build()),
    says,
  );
});

test("every branch of a build stays unpacked for the next one", () => {
  const names = ["feat/a", "feat/b", "feat/c", "feat/d"];
  const p = product(
    ["mx-01"],
    Object.fromEntries(names.map((n) => [n, /** @type {Id[]} */ (["mx-02"])])),
  );
  p.build();
  assert.deepEqual(
    fs
      .readdirSync(path.join(p.root, "feature-map/.cache/ref"))
      .map((n) => n.slice(0, 12))
      .sort(),
    ["main", ...names].map((n) => p.head(n).slice(0, 12)).sort(),
  );
});

test("the saved screens are the main line's, whichever branch is read", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"] });
  p.edit((c) => (c.import.app.ui = ["../screens"]));
  p.put("screens/Main.txt", `"${LABELS["mx-01"]}"\n"${LABELS["mx-03"]}"\n`);
  p.commit("screens");
  const r = p.report();
  assert.equal(r.byFeature["mx-01"].state, "ui");
  assert.equal(r.byFeature["mx-01"].on, undefined);
  assert.equal(r.missing, undefined);
  // Not there on the main line, and read on a branch: the screen keeps its own path in that branch's record.
  p.answer("mx-01", "missing", "main");
  p.commitTo("feat/a", "a", { "app/src/a.tsx": "// a\n" });
  p.answer("mx-01", "in", "feat/a", "app/src/a.tsx:1");
  const x = p.report().byFeature["mx-01"];
  assert.deepEqual([x.state, x.only], ["ui", "feat/a"]);
  assert.ok(paths(x).includes("screens/Main.txt"), paths(x).join());
});

test("the lists name the branch to read and answer on, for each group", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02", "mx-03"] });
  p.answer("mx-01", "in", "main", file("mx-01") + ":2");
  p.answer("mx-02", "in", "feat/a", file("mx-02") + ":2");
  p.commitTo("main", "changed", { [file("mx-01")]: "// no words\n" });
  p.commitTo("feat/a", "changed", { [file("mx-02")]: "// no words\n" });
  const todo = p.app("--todo");
  assert.match(
    todo,
    /to look at again \(1\); [^\n]*--ref main:\n {2}mx-01 [\s\S]*to look at again \(1\); [^\n]*--ref feat\/a:\n {2}mx-02 /,
  );
  assert.match(
    todo,
    /to check by reading the code \(1\)[^\n]*--ref main:\n {2}mx-04 /,
  );
  assert.match(p.app(), /2 answers to look at again/);
  assert.match(
    p.app("--words"),
    /found by their words only \(1\)[^\n]*--ref feat\/a:\n {2}mx-03 /,
  );
});

test("whoever answers about a listed branch is told when the main line has the feature", () => {
  const p = product(["mx-01"], { "feat/a": ["mx-02"] });
  p.commitTo("feat/a", "a", { "app/src/a.tsx": "// a\n" });
  const answered = (/** @type {Id} */ id) =>
    p.answer(id, "in", "feat/a", "app/src/a.tsx:1").slice(1);
  assert.deepEqual(answered("mx-02"), []);
  assert.deepEqual(answered("mx-01"), [
    "the map shows what main has: an answer about feat/a counts for a feature main does not have",
  ]);
});

test("from a checkout of a listed branch nobody is told that the map keeps another answer when it shows this one", () => {
  const p = product([], { "feat/a": ["mx-02"] });
  const say = (/** @type {string} */ state, /** @type {string} */ files) =>
    answerCommand(p.load(), { verdict: "mx-02", state, files, by: "t" });
  p.answer("mx-02", "missing", "main");
  p.git("checkout", "-q", "feat/a");
  assert.deepEqual(say("in", file("mx-02") + ":2").slice(1), []);
  assert.equal(p.report().byFeature["mx-02"].only, "feat/a");
  // The map reads what is committed.
  p.put("app/src/New.tsx", "// new\n");
  assert.match(
    say("in", "app/src/New.tsx:1")[1],
    /^the map is made from main, where app\/src\/New\.tsx:1 is not the same: it keeps the answer given there \(missing\)$/,
  );
});

test("whoever answers elsewhere is told when the main line still asks about its own answer", () => {
  const p = product([], { "feat/a": [] });
  const both = "app/src/Both.tsx";
  p.commitTo("main", "both", {
    [both]: "// both\n",
    "app/src/Main.tsx": "// one\n",
  });
  p.answer("mx-02", "in", "main", "app/src/Main.tsx:1");
  p.commitTo("main", "changed", { "app/src/Main.tsx": "// two\n" });
  p.git("branch", "other", "main");
  p.commitTo("other", "more", { "app/src/Other.tsx": "// other\n" });
  assert.deepEqual(
    p.answer("mx-02", "partial", "other", both + ":1").slice(1),
    [
      "the map is made from main, which still asks to look again at the answer given there (in)",
    ],
  );
});

test("a board marked as built is no dispute when a listed branch has the feature", () => {
  const p = product([], { "feat/a": ["mx-02"], "feat/b": [], gone: [] });
  p.git("branch", "-qD", "gone");
  p.put("design/app/Main.dc.html", "<x-dc><h1>Share a song</h1></x-dc>");
  p.put("design/app/canvas.json", {
    boards: { "Main.dc.html": { x: 0, y: 0, w: 400, h: 800, title: "Mixer" } },
    notes: {
      a: {
        ...{ kind: "section", x: -20, y: -20, w: 440, h: 840 },
        ...{ color: "green", name: "In the app" },
      },
    },
  });
  bindLiveRule(p.load(), "Main.dc.html", "Share a song", ["mx-02"]);
  /** @param {{ here?: boolean }} [o]  with the app read, and as a build asks */
  const disputes = (o) =>
    [true, false].map((app) =>
      gatherCoverage(p.load(), { app, ...o })
        .disagree.filter((d) => d.id === "mx-02")
        .map((d) => d.text),
    );
  const at = file("mx-02") + ":2";
  p.answer("mx-02", "missing", "main");
  for (const said of disputes())
    assert.match(
      said.join(),
      /as built.*missing/,
      "words alone settle nothing",
    );

  p.answer("mx-02", "partial", "feat/a", at);
  assert.equal(p.report().byFeature["mx-02"].only, "feat/a");
  assert.deepEqual(disputes(), [[], []], "it is built, on a branch");
  for (const said of disputes({ here: true }))
    assert.match(said.join(), /as built.*missing/, "this checkout lacks it");

  p.commitTo("feat/a", "taken out", shows("mx-02", false));
  for (const said of disputes())
    assert.match(said.join(), /as built.*missing/, "the branch lost it");
});
