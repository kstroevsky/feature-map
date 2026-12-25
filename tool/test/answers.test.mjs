// Whether an answer about the app still holds on the code in front of whoever reads it.
// Run: node --test tool/test/answers.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WHY_TEXT,
  citedPlace,
  comparePrint,
  pageAnswer,
  pickAnswer,
  printOf,
  standingOf,
} from "../lib/answers.mjs";
import { replaceAnswer } from "../lib/answers-kept.mjs";
import { schemaOf, validate } from "../lib/validation.mjs";

const A = "a".repeat(40);
const B = "b".repeat(40);
const GONE = "c".repeat(40);

const lines = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => `l${from + i}\n`).join("");

/** A view over files in memory: `history` is what `has` knows, `branches` what some branch holds, `own` what this one
 * has beside the main line. */
const viewWith = (
  files,
  { commit = A, history = [A], branches = [A, B], own = [] } = {},
) => ({
  commit,
  read: (file) => files[file] ?? null,
  has: (c) => new Set(history).has(c),
  onABranch: (c) => new Set(branches).has(c),
  own: (c) => new Set(own).has(c),
});

const same = lines(1, 40);
const changed = same.replace("l20\n", "other\n");
const code = { "a.ts:20": printOf(same, 20), "a.ts:1": printOf(same, 1) };
const viewOf = (text) => viewWith({ "a.ts": text });
const view = viewOf(same);
const onA = view;
const onB = viewWith({ "a.ts": same }, { commit: B, history: [B] });

test("a cited place: branch, path and line", () => {
  assert.deepEqual(citedPlace("src/a.ts:12"), {
    ref: "",
    path: "src/a.ts",
    line: 12,
  });
  assert.deepEqual(citedPlace("feat/x:src/a.ts:12"), {
    ref: "feat/x",
    path: "src/a.ts",
    line: 12,
  });
  assert.deepEqual(citedPlace("docs/a.md"), {
    ref: "",
    path: "docs/a.md",
    line: 0,
  });
  assert.deepEqual(citedPlace("feat/x:docs/a.md"), {
    ref: "feat/x",
    path: "docs/a.md",
    line: 0,
  });
});

test("eight lines on each side decide; spaces and lines added above do not", () => {
  const file = lines(1, 40);
  const print = printOf(file, 20);
  assert.match(print, /^17\.[0-9a-f]{12}\.[0-9a-f]{12}$/);
  assert.deepEqual(
    comparePrint(print, "new\nnew\n" + file.replaceAll("l", "  l"), 20),
    { holds: true, line: 22 },
  );
  assert.equal(
    comparePrint(print, file.replaceAll("\n", "\r\n"), 20).holds,
    true,
  );
  assert.equal(
    comparePrint(print, file.replace("l12\n", "changed\n"), 20).why,
    "around",
  ); // 8 above
  assert.equal(
    comparePrint(print, file.replace("l28\n", "changed\n"), 20).why,
    "around",
  ); // 8 below
  assert.equal(
    comparePrint(print, file.replace("l11\n", "changed\n"), 20).holds,
    true,
  ); // 9 above
  assert.equal(
    comparePrint(print, file.replace("l29\n", "changed\n"), 20).holds,
    true,
  ); // 9 below
  assert.equal(comparePrint(print, file.replace("l20\n", ""), 20).why, "gone");
  assert.equal(comparePrint(print, null, 20).why, "file");
  // Where the line went is told even when the code around it changed.
  assert.deepEqual(
    comparePrint(print, "new\n" + file.replace("l12\n", "changed\n"), 20),
    { holds: false, line: 21, why: "around" },
  );
});

test("a line near the start or the end of a file, and one that repeats", () => {
  assert.deepEqual(
    comparePrint(printOf("a\nb\nc\n", 1), "x\ny\na\nb\nc\nz\n", 1),
    { holds: true, line: 3 },
  );
  assert.deepEqual(comparePrint(printOf(same, 40), "new\n" + same, 40), {
    holds: true,
    line: 41,
  });
  const twice = lines(1, 12) + "}\n" + lines(20, 40) + "}\n" + lines(50, 60);
  assert.deepEqual(comparePrint(printOf(twice, 13), "new\n" + twice, 13), {
    holds: true,
    line: 14,
  });
  // The whole window twice: the one nearest the old line.
  const copied = same + same;
  assert.equal(comparePrint(printOf(copied, 60), copied, 60).line, 60);
  assert.equal(
    comparePrint(printOf(copied, 20), "new\n" + copied, 20).line,
    21,
  );
  assert.throws(() => printOf("a\n", 5), RangeError);
  assert.throws(() => printOf("a\n", 2), RangeError);
});

test("a whole file is one fingerprint", () => {
  const print = printOf("a\nb\n", 0);
  assert.match(print, /^[0-9a-f]{12}$/);
  assert.deepEqual(comparePrint(print, "  a\r\n\tb\r\n", 0), {
    holds: true,
    line: 0,
  });
  assert.equal(comparePrint(print, "a\nc\n", 0).why, "file");
  assert.equal(comparePrint(print, null, 0).why, "file");
});

test("the three states", () => {
  const at = (commit, text) =>
    standingOf(
      { state: "in", files: ["a.ts:20"], code, commit },
      { auto: "none", view: viewOf(text) },
    ).state;
  assert.deepEqual(
    [
      at(A, same),
      at(A + "+", same),
      at(B, same),
      at(GONE, same),
      at(A, changed),
    ],
    ["here", "here", "carried", "carried", "again"],
  );
});

test("outside git a match is here", () => {
  const plain = viewWith({ "a.ts": same }, { commit: "", history: [] });
  const answer = { state: "in", files: ["a.ts:20"], code };
  assert.equal(standingOf(answer, { auto: "none", view: plain }).state, "here");
});

test("the places are told with today's line numbers, branch and all", () => {
  const moved = viewOf("new\n" + same);
  const answer = {
    state: "in",
    files: ["feat/x:a.ts:20"],
    code: { "feat/x:a.ts:20": printOf(same, 20) },
    commit: A,
  };
  assert.deepEqual(standingOf(answer, { auto: "none", view: moved }), {
    state: "here",
    files: ["feat/x:a.ts:21"],
  });
});

test("a place without a fingerprint is checked again, and the worst reason is told", () => {
  const answer = { state: "in", files: ["a.ts:20"], commit: A };
  assert.equal(standingOf(answer, { auto: "none", view }).why, "unprinted");
  const two = {
    state: "in",
    files: ["a.ts:1", "b.ts:1"],
    code: { "a.ts:1": printOf(same, 1), "b.ts:1": printOf("b\n", 1) },
    commit: A,
  };
  const broken = viewOf(same.replace("l2\n", "other\n"));
  assert.equal(standingOf(two, { auto: "none", view: broken }).why, "file");
});

test("'not built' holds until the check finds more than it did, or until the code it cites changes", () => {
  const no = { state: "missing", match: "mention", commit: A };
  assert.equal(standingOf(no, { auto: "mention", view }).state, "here");
  assert.equal(standingOf(no, { auto: "none", view }).state, "here");
  assert.equal(standingOf(no, { auto: "code", view }).why, "stronger");
  const gone = { ...no, state: "removed", files: ["a.ts:20"], code };
  assert.equal(
    standingOf(gone, { auto: "mention", view: viewOf(changed) }).why,
    "gone",
  );
  // "Built" is not reopened by a stronger match.
  assert.equal(
    standingOf({ ...gone, state: "partial" }, { auto: "ui", view }).state,
    "here",
  );
});

test("'built' that cites nothing holds only where it was read", () => {
  assert.equal(
    standingOf({ state: "in", commit: B }, { auto: "none", view }).why,
    "uncited",
  );
  assert.equal(
    standingOf({ state: "in", commit: A }, { auto: "none", view }).state,
    "here",
  );
});

test("two branches disagree: the answer read on this code wins over a newer one carried over", () => {
  const built = {
    state: "in",
    files: ["a.ts:1"],
    code,
    commit: A,
    at: "2026-12-01",
  };
  const both = {
    state: "missing",
    match: "none",
    commit: B,
    at: "2026-12-20",
    also: [built],
  };
  assert.equal(
    pickAnswer(both, { auto: "none", view: onA }).answer.state,
    "in",
  );
  assert.equal(
    pickAnswer(both, { auto: "none", view: onB }).answer.state,
    "missing",
  );
  assert.equal(
    pickAnswer(both, { auto: "none", view: onB }).answer.also,
    undefined,
  );
  // Neither is from this history: the newest that holds.
  const onNeither = viewWith({ "a.ts": same }, { history: [] });
  assert.equal(
    pickAnswer(both, { auto: "none", view: onNeither }).answer.state,
    "missing",
  );
  // The newest no longer holds: an older one that does.
  assert.equal(
    pickAnswer(both, { auto: "code", view: onNeither }).answer.state,
    "in",
  );
  // None holds: the newest, to be checked again.
  const none = pickAnswer(both, {
    auto: "code",
    view: viewWith({}, { history: [] }),
  });
  assert.equal(none.answer.state, "missing");
  assert.equal(none.standing.why, "stronger");
});

test("a new answer replaces the one of this history or of no branch, and stands beside another branch's", () => {
  const next = { state: "in", commit: A };
  const fromHere = { state: "missing", commit: A + "+" };
  const fromNoBranch = { state: "missing", commit: GONE };
  const older = { state: "missing" };
  const elsewhere = { state: "missing", commit: B + "+" };
  assert.equal(replaceAnswer(fromHere, next, view).also, undefined);
  assert.equal(replaceAnswer(fromNoBranch, next, view).also, undefined);
  assert.equal(replaceAnswer(older, next, view).also, undefined); // no `commit`
  assert.deepEqual(replaceAnswer(elsewhere, next, view).also, [elsewhere]);
  assert.deepEqual(replaceAnswer(undefined, next, view), next);
  // What stood beside the replaced one is judged the same way, in the same order.
  const earlier = { state: "partial", commit: B };
  assert.deepEqual(
    replaceAnswer({ ...elsewhere, also: [fromHere, earlier] }, next, view).also,
    [elsewhere, earlier],
  );
});

test("an older answer without the new fields is used as before", () => {
  assert.equal(
    pickAnswer({ state: "in", files: ["a.ts:1"] }, { auto: "none", view })
      .standing,
    null,
  );
});

test("outside git, 'not built' that cites nothing is still looked at again", () => {
  const plain = viewWith({}, { commit: "", history: [], branches: [] });
  const no = { state: "missing", match: "none" };
  const picked = pickAnswer(no, { auto: "ui", view: plain });
  assert.equal(picked.standing?.state, "again");
  assert.equal(picked.standing?.why, "stronger");
  assert.equal(
    pickAnswer(no, { auto: "none", view: plain }).standing?.state,
    "here",
  );
  // With no commit it is still replaced by a new answer, not kept beside it.
  assert.equal(replaceAnswer(no, { state: "in" }, plain).also, undefined);
});

test("every reason has words", () => {
  assert.deepEqual(Object.keys(WHY_TEXT).sort(), [
    "around",
    "disagree",
    "file",
    "gone",
    "stronger",
    "uncited",
    "unprinted",
  ]);
});

test("the schema takes the new fields, and checks the answers beside one", () => {
  const schema = schemaOf("app");
  const answer = {
    state: "in",
    note: "n",
    files: ["a.ts:1"],
    by: "claude",
    at: "2026-12-24",
    commit: A + "+",
    code,
    match: "ui",
    for: ["main"],
  };
  const problems = (v) => validate(schema, { features: { "mx-01": v } }, "app");
  assert.deepEqual(problems({ ...answer, also: [answer] }), []);
  assert.equal(problems({ ...answer, code: { "a.ts:1": 1 } }).length, 1);
  assert.equal(problems({ ...answer, match: "partial" }).length, 1);
  assert.match(
    problems({ ...answer, also: [{ state: "in", comit: A }] })[0],
    /also\[0\]: unknown field "comit"/,
  );
  assert.match(problems({ ...answer, also: [{}] })[0], /missing "state"/);
  assert.match(
    problems({ ...answer, also: [{ state: "in", also: [] }] })[0],
    /unknown field "also"/,
  );
});

test("the page hears why an answer is to be looked at again, also when nothing could be compared", () => {
  const earlier = { state: /** @type {const} */ ("in"), note: "bow only" };
  for (const why of /** @type {const} */ (["around", "unprinted"]))
    assert.equal(
      pageAnswer({ earlier, standing: { state: "again", why } }).e?.w,
      why,
    );
});
