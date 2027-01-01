// Evidence: features found by their codes in a project's docs and code, bindings proposed from the labels the docs
// quote, and text rules that bind what a board's script renders. Run: node --test tool/test/evidence.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import {
  applyEvidence,
  codePattern,
  codesIn,
  dropEvidenceRules,
  evidenceRoot,
  gatherEvidence,
  quotedLabels,
} from "../lib/evidence.mjs";
import { liveScript, shownTexts } from "../lib/html.mjs";
import { codeView } from "../lib/code-view.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";
import { builtData } from "./helpers/page-data.mjs";
import { nestedProject, project as repository } from "./helpers/repo.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bind.mjs",
);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "feature-evidence-"));

// One board: a heading and a button written in the file, two buttons its script draws.
const BOARD = `<!doctype html><html><head><meta charset="utf-8"><title>b</title></head><body>
<h2>Export</h2><button id="go">Export now</button>
<div id="list"></div>
<script>document.getElementById("list").innerHTML = ["Copy link", "Share sheet"].map(function (t) { return "<button type=button>" + t + "</button>"; }).join("");</script>
</body></html>`;

/** A project: marker at the root, a feature map with one html board, docs and code that use feature codes. */
function project() {
  const root = tmp();
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "proto", url: "https://example.invalid/p", kind: "html" }],
    root,
  });
  const dir = path.join(root, "feature-map");
  const cfgFile = path.join(dir, "config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases[0].boards = [
    { file: "Board.html", title: "Export screen · main", w: 400, h: 300 },
  ];
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  fs.mkdirSync(path.join(root, "design", "proto"), { recursive: true });
  fs.writeFileSync(path.join(root, "design", "proto", "Board.html"), BOARD);
  fs.writeFileSync(
    path.join(dir, "product", "features.json"),
    JSON.stringify([
      { id: "ex-01", area: "Export", name: "Export", src: "list.md EX-01" },
      {
        id: "ex-02",
        area: "Export",
        name: "Copy a link",
        src: "list.md EX-02",
      },
      { id: "ex-03", area: "Export", name: "Share", src: "list.md EX-03" },
    ]),
  );
  fs.mkdirSync(path.join(root, "docs"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "docs", "map.md"),
    [
      "| ID | Place |",
      "| EX-01 | `Board` → «Export now» |",
      "| EX-02 | Export screen: «Copy link» |",
      "| EX-03 | Replaces `EX-02` for phones: «Share sheet» |",
      "| EX-09 | A code the list does not have |",
      "Index: EX-01…03 and more",
    ].join("\n"),
  );
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "src", "app.ts"),
    "// EX-01: the export button\n",
  );
  fs.mkdirSync(path.join(root, "tests"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "tests", "share.test.ts"),
    'it("EX-02 copies the link", () => {});\n',
  );
  // Hidden folders (other checkouts, caches) are never read.
  fs.mkdirSync(path.join(root, ".claude", "worktrees", "x"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(root, ".claude", "worktrees", "x", "old.md"),
    "| EX-01 | `Board` → «Old label» |",
  );
  const load = () => {
    const c = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    c.__dir = dir;
    c.__file = cfgFile;
    return c;
  };
  return { root, dir, load };
}

test("codes on a line: ranges expand, other prefixes and long ranges do not", () => {
  const re = codePattern(["ED", "APP"]);
  assert.deepEqual(codesIn("ED-01…04 and APP-7", re), [
    "ED-1",
    "ED-2",
    "ED-3",
    "ED-4",
    "APP-7",
  ]);
  assert.deepEqual(codesIn("ED-01..03", re), ["ED-1", "ED-2", "ED-3"]);
  assert.deepEqual(
    codesIn("(changes `ED-01`…`ED-03`, `APP-7`)", re),
    ["ED-1", "ED-2", "ED-3", "APP-7"],
    "a range written as two codes in backticks",
  );
  assert.deepEqual(codesIn("ED-1–ED-2, XX-3", re), ["ED-1", "ED-2"]);
  assert.deepEqual(
    codesIn("ED-01…99", re),
    ["ED-1"],
    "a range over 40 is not expanded",
  );
});

test("quoted labels: guillemets, curly and straight quotes, words in backticks only", () => {
  assert.deepEqual(
    quotedLabels(
      'Tap «Метроном» → “Click” then "Save as" in `Board`, `Темп` / x = "a=b"',
    ),
    ["Метроном", "Click", "Save as", "Темп"],
  );
  assert.deepEqual(quotedLabels("«Сетка / Ноты»"), ["Сетка", "Ноты"]);
});

test("whole shown texts: text nodes, attribute values and script strings, not parts of sentences", () => {
  const t = shownTexts(
    `<b>Клик во время игры</b><i aria-label="Темп, BPM">x</i><script>var a = ['Метроном', "{{x}}"];</script>`,
  );
  assert.ok(t.has("клик во время игры"));
  assert.ok(t.has("темп bpm"));
  assert.ok(t.has("метроном"));
  assert.ok(
    !t.has("клик"),
    "a word inside a longer text is not a text of its own",
  );
  assert.ok(![...t].some((x) => x.includes("{{")));
});

test("evidence reads docs and code by feature code and proposes bindings from quoted labels", () => {
  const { root, load } = project();
  const r = gatherEvidence(load());
  assert.equal(r.root, root);
  assert.deepEqual(
    r.scanned.docs,
    ["docs/map.md"],
    "hidden folders are skipped",
  );
  const e1 = r.byFeature["ex-01"];
  assert.deepEqual(
    e1.docs.map((d) => d.line),
    [2, 6],
    "its row and the index line (three codes)",
  );
  assert.deepEqual(e1.boards, [{ canvas: "proto", file: "Board.html" }]);
  assert.deepEqual(e1.code, [{ path: "src/app.ts", line: 1, test: false }]);
  assert.deepEqual(r.byFeature["ex-02"].code, [
    { path: "tests/share.test.ts", line: 1, test: true },
  ]);
  assert.deepEqual(
    r.byFeature["ex-03"].related,
    ["ex-02"],
    "a line that replaces another code relates them",
  );
  assert.deepEqual(
    r.unknownCodes.map((x) => x.code),
    ["EX-9"],
  );

  const by = (id) => r.proposals.filter((x) => x.feature === id);
  const [p1] = by("ex-01");
  assert.equal(p1.confidence, "high");
  assert.equal(
    p1.find?.tag,
    "button",
    "an element written in the file gets an element rule",
  );
  assert.equal(p1.step, 1);
  const [p2] = by("ex-02");
  assert.equal(
    p2.text,
    "Copy link",
    "an element the script draws gets a text rule",
  );
  assert.equal(p2.confidence, "high", "the line names the board by its title");
  assert.ok(
    by("ex-03").every((x) => x.confidence === "medium"),
    "a label without a named board is only a medium proposal",
  );
});

test("applying evidence marks its rules, replaces them on a rerun and leaves people's rules alone", () => {
  const { load } = project();
  const cfg = load();
  const first = applyEvidence(cfg, gatherEvidence(cfg).proposals);
  assert.deepEqual(
    first.features,
    ["ex-01", "ex-02"],
    "medium proposals wait for --all",
  );
  const rules = () => B.readBindings(load()).rules;
  assert.ok(rules().every((x) => String(x.note).startsWith("evidence: ")));
  assert.ok(rules().some((x) => "live" in x && x.live.text === "Copy link"));
  const again = applyEvidence(load(), gatherEvidence(load()).proposals);
  assert.equal(again.removed, first.added, "a rerun replaces its own rules");
  assert.equal(rules().length, first.added);
  // A person binds Export themselves: evidence no longer touches that feature.
  B.bindRule(load(), "Board.html", { text: "Export" }, ["ex-01"]);
  const third = applyEvidence(load(), gatherEvidence(load()).proposals);
  assert.deepEqual(third.features, ["ex-02"]);
  assert.ok(
    rules().some((x) => !String(x.note || "").startsWith("evidence: ")),
  );
  const r = B.check(load());
  assert.equal(r.problems.length, 0);
  assert.ok(r.bindings["ex-02"], "the text rule counts as a binding");
});

test("a walkthrough whose first step did not render starts again at step 1", () => {
  const { load } = project();
  const from = "docs/map.md:9";
  applyEvidence(load(), [
    {
      feature: "ex-01",
      canvas: "proto",
      file: "Board.html",
      find: { tag: "button", text: "Export now", nth: 1, of: 1 },
      label: "Export now",
      confidence: "high",
      step: 1,
      from,
    },
    {
      feature: "ex-01",
      canvas: "proto",
      file: "Board.html",
      text: "Copy link",
      label: "Copy link",
      confidence: "high",
      step: 2,
      from,
    },
  ]);
  dropEvidenceRules(
    load(),
    new Set([`proto|Board.html|evidence: ${from} «Export now»`]),
  );
  const rules = B.readBindings(load()).rules;
  assert.deepEqual(
    rules.map((r) => r.feature),
    ["ex-01:1"],
  );
  assert.ok(
    !B.check(load()).problems.some((p) => p.kind === "step-gap"),
    "no walkthrough begins at step 2",
  );
});

test("renumbering keeps a step drawn twice as one, and the flows follow it", () => {
  const { dir, load } = project();
  const from = "docs/map.md:9";
  /** @param {number} step @param {string} text @param {string} file */
  const prop = (step, text, file = "Board.html") => ({
    feature: "ex-01",
    canvas: "proto",
    file,
    text,
    label: text,
    confidence: /** @type {"high"} */ ("high"),
    step,
    from,
  });
  // The same step 3 on two boards.
  const second = path.join(dir, "..", "design", "proto", "Board2.html");
  fs.copyFileSync(
    path.join(dir, "..", "design", "proto", "Board.html"),
    second,
  );
  const raw = JSON.parse(fs.readFileSync(load().__file, "utf8"));
  raw.canvases[0].boards.push({
    file: "Board2.html",
    title: "Editor · copy",
    w: 400,
    h: 300,
  });
  fs.writeFileSync(load().__file, JSON.stringify(raw, null, 1));
  applyEvidence(load(), [
    prop(1, "Export now"),
    prop(2, "Copy link"),
    prop(3, "Share"),
    prop(3, "Share", "Board2.html"),
  ]);
  const flows = path.join(dir, "plan", "flows.json");
  fs.writeFileSync(
    flows,
    JSON.stringify([
      {
        id: "fl-share",
        title: "Share",
        steps: [
          { title: "Open", features: ["ex-01"], play: ["ex-01:1", "ex-01:2"] },
          { title: "Share", features: ["ex-01"], play: ["ex-01:3", "ex-02@1"] },
        ],
      },
    ]),
  );
  dropEvidenceRules(
    load(),
    new Set([`proto|Board.html|evidence: ${from} «Export now»`]),
  );
  assert.deepEqual(
    B.readBindings(load())
      .rules.map((r) => r.feature)
      .sort(),
    ["ex-01:1", "ex-01:2", "ex-01:2"],
    "step 3 on both boards is still one step",
  );
  const after = JSON.parse(fs.readFileSync(flows, "utf8"));
  assert.deepEqual(
    after[0].steps.map((/** @type {{ play: string[] }} */ s) => s.play),
    [["ex-01:1"], ["ex-01:2", "ex-02@1"]],
    "the dropped step 1 is no longer replayed; 2 and 3 follow their elements; other references are untouched",
  );
});

test("a row that changes many codes still describes its own; Russian change words relate codes too", () => {
  const { root, dir, load } = project();
  const ids = ["01", "02", "03", "04", "05", "06", "07", "08", "20", "21"];
  fs.writeFileSync(
    path.join(dir, "product", "features.json"),
    JSON.stringify(
      ids.map((n) => ({
        id: "ex-" + n,
        area: "Export",
        name: "Feature " + n,
        src: "list.md EX-" + n,
      })),
    ),
  );
  fs.writeFileSync(
    path.join(root, "docs", "delta.md"),
    [
      "| `EX-20` | The tabs merge into one (changes `EX-01`…`EX-08`) |",
      "| `EX-21` | Вкладки объединяются (изменяет `EX-01`) |",
      "Index: EX-01…08",
    ].join("\n"),
  );
  const r = gatherEvidence(load());
  const docs = (id) =>
    r.byFeature[id].docs.filter((d) => d.path === "docs/delta.md");
  assert.deepEqual(
    docs("ex-20").map((d) => d.line),
    [1],
    "the row's subject keeps its row",
  );
  assert.deepEqual(r.byFeature["ex-20"].related, [
    "ex-01",
    "ex-02",
    "ex-03",
    "ex-04",
    "ex-05",
    "ex-06",
    "ex-07",
    "ex-08",
  ]);
  assert.deepEqual(
    r.byFeature["ex-05"].related,
    ["ex-20"],
    "a code the row changes relates to the row's own code, not to the other codes it changes",
  );
  assert.deepEqual(
    docs("ex-05").map((d) => d.line),
    [1],
    "and keeps the row: it says what changes about it",
  );
  assert.deepEqual(
    docs("ex-04").map((d) => d.line),
    [1],
    "the index line names no feature",
  );
  assert.ok(r.byFeature["ex-21"].related.includes("ex-01"), "изменяет");
  assert.ok(r.byFeature["ex-01"].related.includes("ex-21"));
});

test("the build carries the evidence and a board script for text rules; a lost text is reported", () => {
  const { load, root } = project();
  applyEvidence(load(), gatherEvidence(load()).proposals);
  const out = tmp();
  B.build(load(), { out, dry: true });
  assert.match(
    JSON.stringify(builtData(out).FEATURE_BIND.evidence),
    /^\{"ex-01":\{"d":\[\["docs\/map\.md",2,/,
  );
  const board = JSON.parse(
    fs.readFileSync(path.join(out, "boards", "proto.json"), "utf8"),
  ).boards[0].html;
  assert.match(board, /var L=\[\["\d+","copy link",""\]\]/);
  fs.writeFileSync(
    path.join(root, "design", "proto", "Board.html"),
    BOARD.replace('"Copy link", ', ""),
  );
  const lost = B.check(load()).problems.filter((p) => p.kind === "broken");
  assert.deepEqual(
    lost.map((p) => p.id),
    ["ex-02:1"],
  );
});

test("bind --shows takes only a whole text the board shows", () => {
  const { load } = project();
  assert.throws(
    () => B.bindLiveRule(load(), "Board.html", "Copy", ["ex-02"]),
    /never shows "Copy" as a whole text/,
  );
  const r = B.bindLiveRule(load(), "Board.html", "Share sheet", ["ex-03"]);
  assert.equal(r.found, 1);
  assert.deepEqual(r.rule.live, { text: "Share sheet" });
  const merged = B.bindLiveRule(load(), "Board.html", "share  SHEET", [
    "ex-02",
  ]);
  assert.ok(merged.merged, "the same words on the same board are one rule");
  assert.equal(merged.rule.feature, "ex-03 ex-02");
});

test("no project root, no reading: a map without a marker or with evidence off reads nothing", () => {
  const { root, load } = project();
  const off = { ...load(), import: { evidence: /** @type {false} */ (false) } };
  assert.equal(evidenceRoot(off), null);
  fs.rmSync(path.join(root, ".feature-map.json"));
  assert.equal(evidenceRoot(load()), null);
  assert.deepEqual(gatherEvidence(load()).byFeature, {});
});

/** Documents that differ between `main`, checked out, and `feat/next`, which the map reads. */
function onABranch() {
  const p = repository();
  p.edit((c) => {
    c.import.app.ref = "feat/next";
    c.import.checklist = "../list.txt";
  });
  p.put("docs/here.md", "MX-01 as it is here\n");
  p.put("list.txt", "- [ ] `MX-01` — «Mixer»\n");
  p.commit("documents");
  p.git("checkout", "-q", "feat/next");
  p.git("merge", "-q", "main");
  p.git("rm", "-q", "docs/here.md");
  p.put("docs/spec.md", "words\nMX-01 as it is there, and MX-07\n");
  p.put("guide/start.md", "MX-01 in a folder only that branch has\n");
  p.put("app/src/Mixer.tsx", "// MX-01\n");
  p.put("feature-map/notes.md", "MX-01 in another copy of the map\n");
  p.put("tools/feature-bind/notes.md", "MX-01 in another copy of the tool\n");
  p.put("design/app/notes.md", "MX-01 beside another copy of the design\n");
  p.commit("other documents");
  p.git("checkout", "-q", "main");
  return p;
}

test("documents and code are read from the branch the map describes, by their paths in the project", () => {
  const p = onABranch();
  const r = gatherEvidence(p.load());
  assert.equal(r.root, p.root);
  assert.deepEqual(r.byFeature["mx-01"].docs, [
    {
      path: "docs/spec.md",
      line: 2,
      text: "MX-01 as it is there, and MX-07",
    },
    {
      path: "guide/start.md",
      line: 1,
      text: "MX-01 in a folder only that branch has",
    },
  ]);
  assert.deepEqual(r.byFeature["mx-01"].code, [
    { path: "app/src/Mixer.tsx", line: 1, test: false },
  ]);
  assert.deepEqual(r.unknownCodes[0].refs[0].path, "docs/spec.md");
  assert.equal(p.git("status", "--porcelain"), "");
  // The same for a config that names the branch and no app to check.
  p.edit((c) => (c.import.app = { ref: "feat/next" }));
  assert.deepEqual(gatherEvidence(p.load()).byFeature, r.byFeature);
});

test("the map's own folder on that branch is not read as a document of the project", () => {
  const p = onABranch();
  // Nor are the tool and the designs beside it.
  assert.deepEqual(gatherEvidence(p.load()).scanned.docs, [
    "docs/spec.md",
    "guide/start.md",
  ]);
});

test("the labels of the checklist are those of the named branch", () => {
  const p = onABranch();
  const from = () => gatherEvidence(p.load()).proposals.map((x) => x.from);
  p.put("list.txt", "words\n");
  assert.deepEqual(from(), ["list.txt:1"]);
  p.edit((c) => delete c.import.app.ref);
  assert.deepEqual(from(), []);
});

test("which code the evidence is read from can be asked for", () => {
  const p = onABranch();
  const cfg = p.load();
  const here = gatherEvidence(cfg, { view: codeView(cfg) });
  assert.deepEqual(here.scanned.docs, ["docs/here.md"]);
  const said = () => p.run("evidence", path.join("feature-map", "config.json"));
  assert.match(said(), /^read at feat\/next: 2 documents /);
  p.edit((c) => (c.import.app.ref = "feat/gone"));
  assert.throws(() => gatherEvidence(p.load()), /no such branch or commit/);
  p.edit((c) => delete c.import.app.ref);
  assert.match(said(), /^read 1 documents /);
});

test("an app in a repository of its own is read on the branch, and what is around it is said to be read here", () => {
  const p = nestedProject();
  const r = gatherEvidence(p.load());
  assert.deepEqual(
    r.byFeature["mx-01"].docs.map((d) => [d.path, d.text]),
    [
      ["app/docs/spec.md", "MX-01 as it is there"],
      ["docs/plan.md", "MX-01 as planned"],
    ],
  );
  assert.deepEqual(
    r.byFeature["mx-01"].code.map((c) => c.path),
    ["app/src/New.tsx", "scripts/make.js"],
  );
  assert.deepEqual(r.scanned, {
    docs: ["app/docs/spec.md", "docs/plan.md"],
    code: 2,
    here: { docs: ["docs/plan.md"], code: 1 },
  });
  const said = () => p.run("evidence", path.join("feature-map", "config.json"));
  assert.match(
    said(),
    /^read at feat\/next: 1 documents that use feature codes and 1 source files\nread in this checkout, outside the repository of feat\/next: 1 documents that use feature codes and 1 source files \(docs\/plan\.md\)\n/,
  );
  // Without a branch it is all one checkout, and nothing more is said or saved.
  p.edit((c) => delete c.import.app.ref);
  const { scanned, ref } = gatherEvidence(p.load());
  assert.deepEqual(scanned, {
    docs: ["app/docs/spec.md", "docs/plan.md"],
    code: 2,
  });
  assert.equal(ref, undefined);
  assert.match(said(), /^read 2 documents .* 2 source files\n1 features/);
});

test("a checklist the branch does not have is said, and the bindings made from it stay", () => {
  const p = repository();
  const config = path.join("feature-map", "config.json");
  const say = (/** @type {string[]} */ ...args) => p.run(...args);
  const { rules, __dir } = p.load();
  const bindings = () =>
    fs.readFileSync(path.resolve(__dir, rules || "bindings.json"), "utf8");
  p.edit((c) => (c.import.checklist = "../list.md"));
  p.put("list.md", "- [ ] `MX-01` — «Mixer»\n");
  const first = gatherEvidence(p.load());
  applyEvidence(p.load(), first.proposals, { medium: true });
  const before = bindings();
  assert.match(before, /evidence: list\.md:1 «Mixer»/);
  assert.equal(first.gone, undefined);

  p.edit((c) => (c.import.app.ref = "feat/next"));
  const r = gatherEvidence(p.load());
  assert.deepEqual([r.ref, r.gone], ["feat/next", ["list.md"]]);
  assert.match(
    say("evidence", config),
    /source files\n {2}! not on feat\/next: list\.md\n/,
  );
  const bound = say("evidence", config, "--bind", "--all");
  assert.match(bound, /! not on feat\/next: list\.md\n/);
  assert.match(
    bound,
    /bound 0 features with 0 evidence rules; kept 1 as they were, since list\.md is not on feat\/next;/,
  );
  assert.equal(bindings(), before);
  const built = say("build", config);
  assert.match(built, /! not on feat\/next: list\.md\n/);
  assert.match(built, /1 of 1 features bound/);
});

test("a checklist that is a link on the branch is said to be one, and the link is not followed", () => {
  const config = path.join("feature-map", "config.json");
  // The document itself is the link, or a folder above it is.
  for (const [file, link, to] of [
    ["list.md", "list.md", "real/list.md"],
    ["docs/list.md", "docs", "real"],
  ]) {
    const p = repository();
    p.put("real/list.md", "- [ ] `MX-01` — «Mixer»\n");
    p.git("checkout", "-q", "feat/next");
    fs.mkdirSync(path.join(p.root, "real"), { recursive: true });
    fs.writeFileSync(
      path.join(p.root, "real/list.md"),
      "- [ ] `MX-01` — «Mixer»\n",
    );
    fs.rmSync(path.join(p.root, link), { recursive: true, force: true });
    fs.symlinkSync(to, path.join(p.root, link));
    p.git("add", "real/list.md", link);
    p.git("commit", "-qm", "a link");
    p.git("checkout", "-q", "main");
    p.edit((c) => {
      c.import.checklist = "../" + file;
      c.import.app.ref = "feat/next";
    });
    const r = gatherEvidence(p.load());
    assert.deepEqual([r.gone, r.links], [[file], { [file]: link }]);
    const line = `! ${file === link ? "" : file + ": "}${link} is a link on feat/next, which is not followed\n`;
    for (const said of [
      p.run("evidence", config),
      p.run("evidence", config, "--bind", "--all"),
      p.run("build", config),
    ]) {
      assert.ok(said.includes(line), said);
      assert.doesNotMatch(said, /not on feat\/next/);
    }
  }
});

test("a feature keeps all its evidence rules while the source of one is gone; the others follow the documents", () => {
  const { load } = project();
  const cfg = load();
  /** @param {string} feature @param {string} label @param {string} from @returns {any} */
  const rule = (feature, label, from) => ({
    canvas: "proto",
    file: "Board.html",
    live: { text: label },
    feature,
    note: from && `evidence: ${from} «${label}»`,
  });
  const file = path.resolve(cfg.__dir, cfg.rules || "bindings.json");
  const rules = [
    rule("ex-01:1", "Export", "list.md:3"),
    rule("ex-01:2 ex-02", "Copy link", "docs/a.md:1"),
    rule("ex-02", "Share sheet", "docs/b.md:1"),
    rule("ex-03", "Export now", "my-list.md:3"),
    rule("ex-03", "Copy link", "list.mdx:3"),
    rule("ex-03", "Share sheet", ""),
  ];
  const write = () => fs.writeFileSync(file, JSON.stringify({ rules }));
  const left = () =>
    JSON.parse(fs.readFileSync(file, "utf8")).rules.map(
      (/** @type {any} */ r) => r.feature + " " + r.live.text,
    );
  /** @type {any} */
  const again = {
    feature: "ex-01",
    canvas: "proto",
    file: "Board.html",
    text: "Share sheet",
    label: "Share sheet",
    confidence: "high",
    step: 1,
    from: "docs/a.md:2",
  };
  write();
  // Rules 2 and 3 share a feature with the first one: a walkthrough half kept and half made again has two first steps.
  const a = applyEvidence(cfg, [again], { gone: ["list.md"] });
  assert.deepEqual([a.added, a.removed, a.kept], [0, 2, 3]);
  assert.deepEqual(left(), [
    "ex-01:1 Export",
    "ex-01:2 ex-02 Copy link",
    "ex-02 Share sheet",
    "ex-03 Share sheet",
  ]);
  write();
  const b = applyEvidence(cfg, [again]);
  assert.deepEqual([b.added, b.removed, b.kept], [1, 5, 0]);
  assert.deepEqual(left(), ["ex-03 Share sheet", "ex-01:1 Share sheet"]);
});

test("a rule that a present document and a missing one led to stays while the missing one is gone", () => {
  const { load } = project();
  const cfg = load();
  const file = path.resolve(cfg.__dir, cfg.rules || "bindings.json");
  /** @param {string} feature @param {string} label @returns {any} */
  const rule = (feature, label) => ({
    canvas: "proto",
    file: "Board.html",
    live: { text: label },
    feature,
    note: `evidence: docs/a.md:1 «${label}»`,
  });
  // The note names the document read first: that the checklist gave the rule ex-02 is not written anywhere.
  const rules = [
    rule("ex-01 ex-02", "Copy link"),
    rule("ex-03", "Share sheet"),
    { ...rule("ex-03", "Export"), note: "mine" },
  ];
  /** @type {any} */
  const again = {
    feature: "ex-01",
    canvas: "proto",
    file: "Board.html",
    text: "Copy link",
    label: "Copy link",
    confidence: "high",
    step: null,
    from: "docs/a.md:1",
  };
  const left = (/** @type {string[] | undefined} */ gone) => {
    fs.writeFileSync(file, JSON.stringify({ rules }));
    applyEvidence(cfg, [again], { gone });
    return JSON.parse(fs.readFileSync(file, "utf8")).rules.map(
      (/** @type {any} */ r) => r.feature + " " + r.live.text,
    );
  };
  assert.deepEqual(left(["list.md"]), [
    "ex-01 ex-02 Copy link",
    "ex-03 Export",
  ]);
  // With every document there, what they no longer say goes.
  assert.deepEqual(left(undefined), ["ex-03 Export", "ex-01 Copy link"]);
});

const chrome = findChrome();
test(
  "a check of the rendered boards vouches only for the boards it opened",
  { skip: !chrome && "no Chrome (set CHROME_PATH)", timeout: 60000 },
  () => {
    // A Claude Design board with no bound element: there is nothing to look for on it.
    const p = repository();
    const config = path.join("feature-map", "config.json");
    assert.equal(
      p.run("render-check", config).trim(),
      "nothing checked: no Claude Design board has a bound element to look for",
    );
    p.put("candidate.js", "// a runtime nobody has seen render a board\n");
    const before = fs.readFileSync(path.join(p.root, config), "utf8");
    assert.throws(
      () => p.run("runtime", config, "--try", "candidate.js"),
      (/** @type {any} */ e) =>
        /not adopted: no board .* a runtime is never switched unchecked/.test(
          e.stdout,
        ),
    );
    assert.equal(fs.readFileSync(path.join(p.root, config), "utf8"), before);

    // A board that is plain HTML is not opened by this check, so its new rules are not called found.
    const { root, dir } = project();
    const said = execFileSync(
      "node",
      [BIND, "evidence", path.join(dir, "config.json"), "--bind"],
      { cwd: root, encoding: "utf8" },
    );
    assert.match(said, /bound [1-9]/);
    assert.match(
      said,
      /the new rules were not checked on the rendered boards: only Claude Design boards are opened/,
    );
    assert.doesNotMatch(said, /every rule finds its element/);
  },
);

test(
  "a text rule's script tags the element the board's script renders",
  { skip: !chrome && "no Chrome (set CHROME_PATH)", timeout: 60000 },
  async () => {
    const dir = tmp();
    fs.writeFileSync(
      path.join(dir, "index.html"),
      BOARD.replace(
        "</body>",
        liveScript([
          { key: 7, text: "Copy link" },
          { key: 8, text: "Later" },
          // Another feature on the same button: both are tagged.
          { key: 9, text: "Copy link", tag: "button" },
        ]) + "</body>",
      ),
    );
    // Chrome first: a server left open by a failed start keeps the whole test run waiting.
    const page = await launch(/** @type {string} */ (chrome));
    let srv;
    try {
      srv = await serve(dir);
      await page.goto(srv.url + "/index.html");
      const tagged = async () =>
        page.eval(
          `[...document.querySelectorAll("[data-fb-key]")].map((e) => e.getAttribute("data-fb-key") + " " + e.textContent)`,
        );
      let got = [];
      for (let i = 0; i < 30 && !got.length; i++) {
        got = await tagged();
        if (!got.length) await new Promise((r) => setTimeout(r, 100));
      }
      assert.deepEqual(got, ["7 9 Copy link"]);
      // Drawn later (a menu opening): tagged when it appears.
      await page.eval(
        `document.body.insertAdjacentHTML("beforeend", "<button>Later</button>")`,
      );
      let later = [];
      for (let i = 0; i < 30 && later.length < 2; i++) {
        later = await tagged();
        if (later.length < 2) await new Promise((r) => setTimeout(r, 100));
      }
      assert.deepEqual(later, ["7 9 Copy link", "8 Later"]);
      assert.deepEqual(page.errors, []);
    } finally {
      await page.close();
      srv?.close();
    }
  },
);

test("text rules with the same words on a board are one binding; unbind removes a feature from a text rule", () => {
  const { load } = project();
  B.bindLiveRule(load(), "Board.html", "Share sheet", ["ex-03"], {
    note: "evidence: a",
  });
  // A second rule with the same words (another writer's) merges with the first when the board is read.
  const all = B.readBindings(load());
  all.rules.push({
    canvas: "proto",
    file: "Board.html",
    live: { text: "share sheet" },
    feature: "ex-02",
    note: "analyst: b",
  });
  fs.writeFileSync(
    path.join(load().__dir, "bindings", "bindings.json"),
    JSON.stringify(all),
  );
  const r = B.check(load());
  assert.equal(
    r.bindings["ex-03"][0].order,
    r.bindings["ex-02"][0].order,
    "one element key for both features",
  );
  const out = tmp();
  B.build(load(), { out, dry: true });
  const board = JSON.parse(
    fs.readFileSync(path.join(out, "boards", "proto.json"), "utf8"),
  ).boards[0].html;
  assert.equal(
    (board.match(/"share sheet"/g) || []).length,
    1,
    "the board script looks for the words once",
  );
  B.unbindRule(load(), "ex-02");
  assert.deepEqual(
    B.readBindings(load()).rules.map((x) => x.feature),
    ["ex-03"],
  );
});

test("bind never merges into an evidence rule, so a rerun of evidence keeps the person's binding", () => {
  const { load } = project();
  applyEvidence(load(), gatherEvidence(load()).proposals);
  B.bindLiveRule(load(), "Board.html", "Copy link", ["ex-03"]);
  B.bindRule(load(), "Board.html", { text: "Export now" }, ["ex-02"]);
  applyEvidence(load(), gatherEvidence(load()).proposals);
  const r = B.check(load());
  assert.ok(
    r.bindings["ex-03"] && r.bindings["ex-02"],
    "both survive the rerun",
  );
  assert.equal(r.problems.length, 0);
});
