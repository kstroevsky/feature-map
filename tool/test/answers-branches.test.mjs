// Answers given on several branches: recording one never changes which answer another branch uses, and on one code the
// history says which answer counts. The feature is one the check does not find by its words.
// Run: node --test tool/test/answers-branches.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { answerCommand } from "../lib/answer-report.mjs";
import { pickAnswer } from "../lib/answers.mjs";
import { codeView } from "../lib/code-view.mjs";
import { CONFIG, product } from "./helpers/branches.mjs";

const ID = "mx-02";
const EXPORT = "app/src/Export.tsx";
const LINE = EXPORT + ":10";
const OWN = "app/src/Own.tsx:1";
const lines = (/** @type {string} */ tenth) =>
  Array.from({ length: 30 }, (_, i) =>
    i === 9 ? `${tenth}\n` : `const l${i + 1} = ${i + 1};\n`,
  ).join("");
const own = (/** @type {string} */ name) => ({
  "app/src/Own.tsx": `// of ${name}\n`,
});

/**
 * `main` with a file every branch has, and the branches, each with a file of its own.
 * @param {string[]} listed  what the map reads beside `main`
 * @param {Record<string, string>} [from]  a branch, and the one it is made from
 */
function start(listed, from = { "feat/a": "main" }) {
  const p = product([], {});
  p.put(EXPORT, lines("const ten = 10;"));
  p.edit((c) => (c.import.app.branches = listed));
  p.commit("export");
  for (const [name, base] of Object.entries(from)) {
    p.git("branch", name, base);
    p.commitTo(name, "own", own(name));
  }
  const file = path.join(p.root, "feature-map/plan/app.json");
  const record = () => JSON.parse(fs.readFileSync(file, "utf8")).features[ID];
  /** The answer used on a branch; "?" after it when it has to be looked at again, with the one it disagrees with. */
  const uses = (/** @type {string} */ ref, auto = "none") => {
    const saved = record();
    if (!saved) return "";
    const view = codeView(p.load(), { ref });
    const { answer, standing } = pickAnswer(saved, { auto, view });
    const other = standing?.other ? " or " + standing.other.state : "";
    return answer.state + other + (standing?.state === "again" ? "?" : "");
  };
  /** @param {string} state @param {string | undefined} ref @param {string} [files] */
  const say = (state, ref, files) =>
    answerCommand(p.load(), { verdict: ID, state, ref, files, by: "t" });
  const save = (/** @type {object} */ answer) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ features: { [ID]: answer } }));
  };
  const todo = () => p.run("app", CONFIG, "--todo");
  return { ...p, record, uses, say, save, todo };
}

for (const state of ["partial", "removed", "missing"])
  test(`an answer about a branch leaves "${state}" on the main line, also when it cites a line both have`, () => {
    for (const files of [`${LINE},${OWN}`, LINE]) {
      const p = start(["feat/a"]);
      p.say(state, "main", LINE);
      p.say("in", "feat/a", files);
      assert.deepEqual([p.uses("main"), p.uses("feat/a")], [state, "in"]);
      p.say("partial", "feat/a", files);
      assert.deepEqual([p.uses("main"), p.uses("feat/a")], [state, "partial"]);
      // Confirming it is an answer like any other.
      answerCommand(p.load(), { confirm: ID, ref: "feat/a", by: "t" });
      assert.deepEqual([p.uses("main"), p.uses("feat/a")], [state, "partial"]);
    }
  });

test("an answer the main line has from a branch nobody lists stays its answer", () => {
  for (const then of ["again", "deleted", "alone"])
    for (const [state, files] of [
      ["missing", undefined],
      ["partial", LINE],
    ]) {
      const p = start(["feat/a"], { old: "main", "feat/a": "main" });
      p.say("in", "old", LINE);
      assert.equal(p.uses("main"), "in", "carried over");
      if (then === "again") p.say("removed", "old");
      if (then === "deleted") p.git("branch", "-qD", "old");
      assert.equal(p.uses("main"), "in", then);
      p.say(String(state), "feat/a", files);
      assert.deepEqual([p.uses("main"), p.uses("feat/a")], ["in", state], then);
    }
});

test("an older answer without a commit stays the main line's", () => {
  const p = start(["feat/a"]);
  p.save({ state: "in", files: [LINE], at: "2026-01-01" });
  p.say("missing", "feat/a");
  assert.deepEqual([p.uses("main"), p.uses("feat/a")], ["in", "missing"]);
  p.say("partial", "main", LINE);
  assert.deepEqual([p.uses("main"), p.uses("feat/a")], ["partial", "missing"]);
  assert.equal(p.record().also.length, 1, "the older one is replaced");
});

test("a branch made from another has an answer of its own", () => {
  for (const fresh of [false, true]) {
    const p = start(["feat/a", "feat/b"], { "feat/a": "main" });
    p.git("branch", "feat/b", "feat/a");
    if (!fresh) p.commitTo("feat/b", "b", { "app/src/B.tsx": "// b\n" });
    p.say("in", "feat/a", OWN);
    p.say("missing", "feat/b");
    assert.deepEqual([p.uses("feat/a"), p.uses("feat/b")], ["in", "missing"]);
    p.say("partial", "feat/a", OWN);
    assert.deepEqual(
      [p.uses("feat/a"), p.uses("feat/b")],
      ["partial", "missing"],
    );
  }
});

test("an answer from a checkout nobody lists leaves the listed branch it was made from", () => {
  for (const fresh of [false, true]) {
    const p = start(["feat/a"]);
    p.say("in", "feat/a", OWN);
    p.git("checkout", "-qb", "wip", "feat/a");
    if (!fresh) {
      p.put("app/src/Wip.tsx", "// wip\n");
      p.git("add", "app/src/Wip.tsx");
      p.git("commit", "-qm", "wip");
    }
    p.say("missing", undefined);
    assert.equal(p.uses("feat/a"), "in");
    assert.equal(p.uses("wip"), "missing");
  }
});

test("work nobody has committed yet, on a new branch, is not the main line's", () => {
  const p = start(["feat/new"], {});
  p.say("missing", "main");
  p.put("README.md", "words\n");
  p.commit("main goes on");
  p.git("checkout", "-qb", "feat/new");
  p.put("app/src/Own.tsx", "// new\n");
  p.say("in", undefined, OWN);
  assert.match(p.record().commit, /\+$/);
  assert.deepEqual([p.uses("main"), p.uses("feat/new")], ["missing", "in?"]);
  p.git("add", "app/src/Own.tsx");
  p.git("commit", "-qm", "new");
  assert.deepEqual([p.uses("main"), p.uses("feat/new")], ["missing", "in"]);
  p.git("checkout", "-q", "main");
  p.git("merge", "-q", "feat/new");
  assert.equal(p.uses("main"), "in", "the code it cites has come");
});

test("what is due for another look on the main line still is, after an answer about a branch", () => {
  const p = start(["feat/a"]);
  p.say("in", "main", LINE);
  p.commitTo("main", "near it", {
    [EXPORT]: lines("const ten = 10;").replace("const l12 = 12;", "// twelve"),
  });
  assert.equal(p.uses("main"), "in?");
  p.say("missing", "feat/a");
  assert.equal(p.uses("main"), "in?", "not the branch's `missing`");
  p.commitTo("main", "top", { "app/src/Top.tsx": "// top\n" });
  p.git("branch", "-f", "feat/a", "main");
  p.say("partial", "feat/a", "app/src/Top.tsx:1");
  assert.equal(p.uses("main"), "in?", "nor its `partial` in code both have");
});

test("a branch that only had the main line's answer follows it", () => {
  const p = start(["feat/a", "feat/b"], { "feat/a": "main", "feat/b": "main" });
  p.say("in", "main", LINE);
  p.say("partial", "feat/b", LINE);
  p.say("missing", "main");
  assert.deepEqual(
    [p.uses("main"), p.uses("feat/a"), p.uses("feat/b")],
    ["missing", "missing", "partial"],
  );
});

test("clearing an answer about a branch leaves the others, and says which", () => {
  const p = start(["feat/a", "feat/b"], { "feat/a": "main", "feat/b": "main" });
  p.say("missing", "main");
  p.say("in", "feat/a", OWN);
  p.say("partial", "feat/b", OWN);
  const said = p.say("clear", "feat/a").join("\n");
  assert.match(said, /cleared the app verdict of mx-02 on feat\/a/);
  assert.match(said, /2 stay: partial \(t, [^)]*\), missing \(t, /);
  assert.deepEqual([p.uses("main"), p.uses("feat/b")], ["missing", "partial"]);
  assert.equal(p.uses("feat/a"), "missing", "the one its history holds");
  // That one is the main line's too: it is not cleared by its use on a branch.
  assert.match(p.say("clear", "feat/a").join("\n"), /main uses it too/);
  assert.equal(p.uses("main"), "missing");
  p.say("clear", "main");
  assert.equal(p.uses("feat/b"), "partial");
  assert.match(
    p.say("clear", undefined).join("\n"),
    /^cleared the app verdict/,
  );
  assert.equal(p.record(), undefined);
});

test("with one branch, saving and clearing are what they were", () => {
  const p = start([]);
  p.edit((c) => delete c.import.app.branches);
  p.say("missing", "main");
  p.say("in", "feat/a", OWN);
  assert.deepEqual(Object.keys(p.record()), [
    ...["state", "files", "by", "at", "commit", "code", "match"],
  ]);
  p.say("missing", "main");
  assert.deepEqual(
    p.record().also.map((/** @type {{ state: string }} */ a) => a.state),
    ["in"],
  );
  assert.deepEqual(p.say("clear", "feat/a"), [
    "cleared the app verdict of mx-02, with 1 of other branches",
  ]);
});

test("an answer about a branch that is not here stays", () => {
  const p = start(["feat/a", "gone"], { "feat/a": "main", gone: "main" });
  p.say("in", "gone", OWN);
  p.git("branch", "-qD", "gone");
  p.say("missing", "main");
  p.say("partial", "main", LINE);
  assert.deepEqual(
    p.record().also.map((/** @type {{ state: string }} */ a) => a.state),
    ["in"],
  );
});

/** Both orders of the two answers. @param {ReturnType<typeof start>} p @param {string} [files] */
const orders = (p, files = OWN) => [
  () => (p.say("in", "feat/a", files), p.say("missing", "main")),
  () => (p.say("missing", "main"), p.say("in", "feat/a", files)),
];

/** `main` and `feat/a`, each with a commit the other does not have. */
function parted() {
  const p = start(["feat/a"]);
  p.put("README.md", "words\n");
  p.commit("main goes on");
  return p;
}

/** Takes one branch into another. @param {ReturnType<typeof start>} p @param {string} from @param {string} into */
function merge(p, from, into) {
  p.git("checkout", "-q", into);
  p.git("merge", "-q", "--no-ff", "--no-edit", from);
}

test("after a merge the answer whose commit holds the other is used", () => {
  for (const i of [0, 1]) {
    const p = start(["feat/a"]);
    orders(p)[i]();
    assert.deepEqual([p.uses("main"), p.uses("feat/a")], ["missing", "in"]);
    p.git("checkout", "-q", "main");
    p.git("merge", "-q", "--no-ff", "--no-edit", "feat/a");
    assert.equal(p.uses("main"), "in");
  }
});

test("after a merge `missing` says nothing of code that was not there when it was given", () => {
  for (const i of [0, 1])
    for (const [from, into] of [
      ["feat/a", "main"],
      ["main", "feat/a"],
    ])
      for (const files of [OWN, `${LINE},${OWN}`]) {
        const p = parted();
        orders(p, files)[i]();
        merge(p, from, into);
        assert.equal(p.uses(into), "in", `${from} into ${into}`);
        assert.equal(p.uses(into, "code"), "in", "the check finds it too");
        assert.doesNotMatch(p.todo(), /look at again/);
      }
});

test("two answers about code that was there for both are to be looked at again after a merge", () => {
  for (const i of [0, 1])
    for (const [from, into] of [
      ["feat/a", "main"],
      ["main", "feat/a"],
    ]) {
      const p = parted();
      orders(p, LINE)[i]();
      assert.deepEqual([p.uses("main"), p.uses("feat/a")], ["missing", "in"]);
      merge(p, from, into);
      assert.match(p.uses(into), /^(in or missing|missing or in)\?$/);
      const said = p.todo();
      assert.match(
        said,
        new RegExp(
          `to look at again \\(1\\); two answers disagree[^\\n]*--ref ${into}:\\n {2}mx-02 `,
        ),
      );
      assert.doesNotMatch(said, /--confirm/, "it would be refused");
      const summary = p.app();
      assert.match(summary, /1 feature to look at again: two answers disagree/);
      assert.doesNotMatch(summary, /the code changed since/);
      for (const state of ["in", "missing"])
        assert.match(
          said,
          new RegExp(`${state} \\(t, 2[^)]*, read at \\w{7}\\)`),
        );
      assert.throws(
        () => answerCommand(p.load(), { confirm: ID, ref: into }),
        /two answers disagree[^\n]*--verdict mx-02 --state/,
      );
      p.say("in", into, LINE);
      assert.equal(p.uses(into), "in");
    }
});

test("`removed`, and a `missing` whose code cannot be read, still disagree with `in` after a merge", () => {
  const p = parted();
  p.say("in", "feat/a", OWN);
  p.say("removed", "main");
  merge(p, "feat/a", "main");
  assert.match(p.uses("main"), /^(in or removed|removed or in)\?$/);

  const q = parted();
  orders(q)[0]();
  merge(q, "feat/a", "main");
  const record = q.record();
  const view = codeView(q.load(), { ref: "main" });
  const readAt = () => {
    throw new Error("not here");
  };
  const read = pickAnswer(record, { auto: "none", view: { ...view, readAt } });
  assert.equal(read.standing?.why, "disagree");
  // Read with changes nobody committed, it is not known what was there.
  record.commit += "+";
  assert.equal(
    pickAnswer(record, { auto: "none", view }).standing?.why,
    "disagree",
  );
});

test("a branch keeps an answer the main line gave up, while the code is still there", () => {
  const p = parted();
  p.say("in", "feat/a", OWN);
  merge(p, "feat/a", "main");
  assert.equal(p.uses("main"), "in");
  p.git("revert", "-m", "1", "--no-edit", "HEAD");
  assert.equal(p.uses("main"), "in?");
  p.say("missing", "main");
  assert.deepEqual([p.uses("main"), p.uses("feat/a")], ["missing", "in"]);

  for (const state of ["missing", "removed"]) {
    const q = start(["feat/a"]);
    q.say("in", "main", LINE);
    q.commitTo("main", "drop", { [EXPORT]: null });
    q.say(state, "main");
    assert.deepEqual([q.uses("main"), q.uses("feat/a")], [state, "in"]);
  }
});

test("a clone without a listed branch keeps the answer named for it", () => {
  const p = start(["feat/a", "feat/b"], { "feat/a": "main" });
  p.git("branch", "feat/b", "feat/a");
  p.say("in", "feat/a", OWN);
  p.say("missing", "feat/b");
  assert.deepEqual([p.uses("feat/a"), p.uses("feat/b")], ["in", "missing"]);
  const at = p.head("feat/b");
  p.git("branch", "-qD", "feat/b");
  p.say("partial", "feat/a", OWN);
  p.say("in", "main", LINE);
  p.git("branch", "feat/b", at);
  assert.deepEqual(
    [p.uses("main"), p.uses("feat/a"), p.uses("feat/b")],
    ["in", "partial", "missing"],
  );
  // Nor is it cleared by its use on a branch that is here.
  p.git("branch", "-qD", "feat/b");
  p.save({ ...p.record(), also: undefined, for: ["feat/a", "feat/b"] });
  assert.match(p.say("clear", "feat/a").join("\n"), /feat\/b use it too/);
});

test("a map of one branch picks as it always did: the newest that holds", () => {
  const p = parted();
  p.edit((c) => delete c.import.app.branches);
  p.say("partial", "main", LINE);
  p.say("in", "feat/a", LINE);
  merge(p, "feat/a", "main");
  assert.equal(p.uses("main"), "in");
});

test("a squashed branch brings the code and not the commit: `missing` is to be looked at again", () => {
  for (const i of [0, 1]) {
    const p = start(["feat/a"]);
    orders(p)[i]();
    p.git("merge", "-q", "--squash", "feat/a");
    p.commit("squashed");
    assert.equal(p.uses("main"), "missing or in?");
    assert.match(p.todo(), /two answers disagree/);
    // Whoever has looked settles it, and an answer about the branch does not open it again.
    p.say("missing", "main");
    assert.equal(p.uses("main"), "missing");
    p.say("partial", "feat/a", OWN);
    assert.deepEqual(
      [p.uses("main"), p.uses("feat/a")],
      ["missing", "partial"],
    );
  }
});
