// What becomes of a save that stopped: it stays kept until all of it is on the branch, and what was settled is not undone.
// Run: node --test tool/test/map-settle.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findMap } from "../lib/map/branch.mjs";
import { saveMap, unsavedSaves } from "../lib/map/save.mjs";
import {
  folder,
  head,
  inFolder,
  linked,
  opened,
  tip,
} from "./helpers/map-repos.mjs";
import {
  APP,
  answered,
  answers,
  elsewhere,
  isLevel,
  note,
  one,
  say,
  two,
} from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** @param {Repo} p @param {string} [message] @param {Parameters<typeof saveMap>[2]} [o] */
const save = (p, message = "a save", o) => saveMap(folder(p), message, o);
/** @param {Repo} p */
const names = (p) => unsavedSaves(folder(p)).map((u) => u.name);
/** @param {string} name */
const unsavedRef = (name) => `refs/feature-map/unsaved/${name}`;
/** A folder whose edit of mx-01 clashes with the branch's. @param {Repo} p @param {string} [words] */
const clash = (p, words = "mine") => {
  say(p, "mx-01", words);
  elsewhere(p, "mx-01", `not ${words}`);
  const r = save(p, words);
  assert.equal(r.state, "stopped");
  return r;
};

test("a person took the edits out of the folder after a save stopped: it stays kept until it is settled by name", () => {
  /** @type {Array<(p: Repo) => void>} */
  const ways = [
    (p) => inFolder(p, "checkout", "-qf", "--detach", "feature-map"),
    (p) => inFolder(p, "checkout", "-q", "."),
    // Only that record: the file still has other edits.
    (p) => p.put(`.feature-map/${APP}`, answered(answers(p, head(p)))),
  ];
  for (const [i, leave] of ways.entries()) {
    const p = one();
    say(p, "mx-02", "x");
    save(p);
    say(p, "mx-03", "also there");
    clash(p, "first");
    leave(p);
    say(p, "mx-05", "other work");
    const r = save(p);
    assert.equal(r.state, "saved");
    const [name] = names(p);
    assert.ok(name, `way ${i}: the only copy of the edit is gone`);
    assert.equal(note(p, "mx-01", unsavedRef(name)), "first");
    assert.ok(r.text.includes(`--from ${name}`), "and it is said");
    clash(p, "second");
    assert.deepEqual(names(p), [name, name + "-2"]);
    const o = { mine: ["all"] };
    assert.equal(save(p, "settle", { from: name, ...o }).state, "saved");
    assert.equal(note(p, "mx-01", "feature-map"), "first");
    assert.deepEqual(names(p), [name + "-2"]);
  }
  // By its name right after, with nothing else saved between.
  const p = one();
  say(p, "mx-02", "x");
  save(p);
  clash(p);
  inFolder(p, "checkout", "-q", ".");
  const [name] = names(p);
  const o = { from: name, mine: ["all"] };
  assert.equal(save(p, "settle", o).state, "saved");
  assert.equal(note(p, "mx-01", "feature-map"), "mine");
  isLevel(p);
});

test("the ref cannot be deleted at this moment: the save has succeeded, and the next one deletes it", () => {
  const p = one();
  clash(p);
  const lock = path.join(p.root, ".git/packed-refs.lock");
  fs.writeFileSync(lock, "somebody's\n");
  const r = save(p, "settle", { mine: ["all"] });
  assert.deepEqual([r.state, tip(p)], ["saved", r.commit]);
  isLevel(p);
  assert.deepEqual(names(p), [], "it is not a stopped save any more");
  assert.equal(r.text, `saved ${r.commit.slice(0, 7)} to feature-map`);
  say(p, "mx-03", "while it is still there");
  assert.equal(save(p).state, "saved");
  assert.equal(fs.readFileSync(lock, "utf8"), "somebody's\n");
  fs.rmSync(lock);
  assert.notEqual(p.git("for-each-ref", "refs/feature-map"), "");
  say(p, "mx-02", "next");
  assert.equal(save(p).state, "saved");
  assert.equal(p.git("for-each-ref", "refs/feature-map"), "");
});

test("a save that stopped here is settled from another checkout: this folder goes on from it", () => {
  const [p, other] = two();
  clash(other);
  const [{ name }] = unsavedSaves(folder(p));
  const o = { from: name, branch: ["all"] };
  assert.equal(save(p, "settle", o).state, "saved");
  assert.equal(findMap(other.root, { checkout: true }).moved, true);
  assert.equal(note(other, "mx-01"), "not mine");
  isLevel(other);
  // Edited since: that is a new save, and what was settled is not asked again.
  clash(other, "second");
  const [again] = unsavedSaves(folder(p));
  save(p, "settle", { from: again.name, branch: ["all"] });
  say(other, "mx-02", "since");
  assert.equal(save(other).state, "saved");
  assert.deepEqual(
    [note(p, "mx-01", "feature-map"), note(p, "mx-02", "feature-map")],
    ["not second", "since"],
  );
  assert.deepEqual(names(p), []);
});

test("a person took the edits out, and the save was settled from another checkout: this folder does not undo it", () => {
  const p = one();
  say(p, "mx-02", "x");
  save(p);
  const other = opened(linked(p, "other"));
  clash(other);
  inFolder(other, "checkout", "-q", ".");
  say(other, "mx-05", "other work");
  const o = { from: names(p)[0], mine: ["all"] };
  assert.equal(save(p, "settle", o).state, "saved");
  assert.equal(note(p, "mx-01", "feature-map"), "mine");
  assert.equal(save(other).state, "saved");
  assert.deepEqual(
    ["mx-01", "mx-05"].map((id) => note(p, id, "feature-map")),
    ["mine", "other work"],
  );
  isLevel(other);
});

test("a person took the branch's version of a record after a save stopped: their own stays kept, and it is said", () => {
  /** @type {Array<[string, (p: Repo) => void]>} */
  const ways = [
    ["with Git", (p) => inFolder(p, "checkout", "feature-map", "--", APP)],
    ["by hand", (p) => say(p, "mx-01", "not first")],
    [
      "after the branch changed it again",
      (p) => {
        elsewhere(p, "mx-01", "third");
        inFolder(p, "checkout", "feature-map", "--", APP);
      },
    ],
  ];
  for (const [how, take] of ways) {
    const p = one();
    clash(p, "first");
    const [name] = names(p);
    take(p);
    say(p, "mx-05", "other work");
    const r = save(p);
    assert.equal(r.state, "saved", how + r.text);
    assert.deepEqual(names(p), [name], `${how}: the only copy is gone`);
    assert.equal(note(p, "mx-01", unsavedRef(name)), "first");
    assert.ok(r.text.includes(`--from ${name}`), how);
    isLevel(p);
  }
  // The version the branch had for a while only: that is not what it has now, so both are kept.
  const p = one();
  clash(p, "first");
  elsewhere(p, "mx-01", "third");
  say(p, "mx-01", "not first");
  assert.equal(save(p).state, "stopped");
  assert.deepEqual(
    names(p).map((name) => note(p, "mx-01", unsavedRef(name))),
    ["first", "not first"],
  );
});

test("the same for the version of the fetched branch, and for the one before a commit made by hand here", () => {
  for (const words of ["fetched", "saved"]) {
    const p = one();
    say(p, "mx-01", "saved");
    save(p);
    const at = tip(p);
    if (words === "fetched") {
      elsewhere(p, "mx-01", words);
      p.git("update-ref", "refs/remotes/origin/feature-map", tip(p));
      p.git("update-ref", "refs/heads/feature-map", at);
    }
    say(p, "mx-01", "by hand");
    inFolder(p, "commit", "-qam", "by hand");
    say(p, "mx-01", "first");
    // The two saves clash in another file: the branch never touches this one.
    p.put(".feature-map/plan/notes.md", "here\n");
    p.commitTo("feature-map", "there", { "plan/notes.md": "there\n" });
    assert.equal(save(p).state, "stopped");
    const [name] = names(p);
    say(p, "mx-01", words);
    assert.equal(save(p, "x", { mine: ["all"] }).state, "saved");
    assert.deepEqual(names(p), [name], `${words}: the only copy is gone`);
    assert.equal(note(p, "mx-01", unsavedRef(name)), "first");
  }
});

test("the same when the branch removed the record or the file, and for a file that is taken whole", () => {
  const some = answered({ "mx-01": { note: "x" }, "mx-02": { note: "x" } });
  const mine = answered({ "mx-01": { note: "me" }, "mx-02": { note: "x" } });
  const less = answered({ "mx-02": { note: "x" } });
  for (const [file, before, here, there] of /** @type {const} */ ([
    [APP, some, mine, less],
    [APP, some, mine, null],
    ["plan/notes.md", "one\n", "mine\n", "theirs\n"],
    ["design/a/b.html", "<p>one", "<p>mine", "<p>theirs"],
  ])) {
    const p = one();
    p.commitTo("feature-map", "before", { [file]: before });
    findMap(p.root, { checkout: true });
    p.put(`.feature-map/${file}`, here);
    p.commitTo("feature-map", "there", { [file]: there });
    assert.equal(save(p).state, "stopped", file);
    const [name] = names(p);
    if (there === null) fs.rmSync(path.join(folder(p), file));
    else p.put(`.feature-map/${file}`, there);
    p.put(".feature-map/plan/other.md", "other work\n");
    if (there === less) say(p, "mx-05", "other work in the same file");
    const r = save(p);
    assert.equal(r.state, "saved", r.text);
    assert.deepEqual(names(p), [name], `${file}: the only copy is gone`);
    assert.equal(p.git("show", `${unsavedRef(name)}:${file}`), here);
  }
});

test("a person took the branch's version, and theirs was settled from another checkout: this folder does not undo it", () => {
  /** @type {Array<(p: Repo) => void>} */
  const ways = [
    (p) => inFolder(p, "checkout", "feature-map", "--", APP),
    (p) => say(p, "mx-01", "not mine"),
  ];
  for (const take of ways) {
    const [p, other] = two();
    clash(other);
    const [name] = names(p);
    take(other);
    say(other, "mx-05", "other work");
    const o = { from: name, mine: ["all"] };
    assert.equal(save(p, "settle", o).state, "saved");
    const at = tip(p);
    const r = save(other);
    assert.deepEqual([r.state, tip(p)], ["stopped", at], r.text);
    assert.deepEqual(r.clashes, [{ file: APP, record: "mx-01" }]);
    assert.equal(note(p, "mx-01", "feature-map"), "mine");
    assert.equal(save(other, "x", { branch: ["all"] }).state, "saved");
    assert.deepEqual(
      ["mx-01", "mx-05"].map((id) => note(p, id, "feature-map")),
      ["mine", "other work"],
    );
    isLevel(other);
  }
});

test("the same for what somebody wrote into a merge by hand: neither side of it had that", () => {
  const p = one();
  const before = tip(p);
  elsewhere(p, "mx-01", "one side");
  const side = tip(p);
  elsewhere(p, "mx-01", "put together");
  const parents = ["-p", side, "-p", before];
  const merge = p
    .git("commit-tree", `${tip(p)}^{tree}`, ...parents, "-m", "by hand")
    .trim();
  p.git("update-ref", "refs/heads/feature-map", merge);
  say(p, "mx-01", "first");
  assert.equal(save(p).state, "stopped");
  const [name] = names(p);
  say(p, "mx-01", "put together");
  say(p, "mx-05", "other work");
  assert.equal(save(p).state, "saved");
  assert.deepEqual(names(p), [name], "the only copy is gone");
});

test("what was edited once more is in the later save: the stopped one goes", () => {
  const notes = ".feature-map/plan/notes.md";
  const p = one();
  say(p, "mx-02", "x");
  save(p);
  p.put(notes, "first\n");
  p.commitTo("feature-map", "there", { "plan/notes.md": "not first\n" });
  clash(p, "first");
  say(p, "mx-01", "both of them");
  p.put(notes, "both of them\n");
  assert.equal(save(p, "x", { mine: ["all"] }).state, "saved");
  assert.equal(note(p, "mx-01", "feature-map"), "both of them");
  assert.equal(p.git("show", "feature-map:plan/notes.md"), "both of them\n");
  assert.deepEqual(names(p), []);
  assert.equal(p.git("for-each-ref", "refs/feature-map"), "");
});

test("many records and many saves since: each version of a file is read once, not once for each record", (t) => {
  const p = one();
  const ids = Array.from({ length: 12 }, (_, i) => `mx-${i + 1}`);
  /** @param {string} words */
  const all = (words) =>
    answered(Object.fromEntries(ids.map((id) => [id, { note: words }])));
  p.commitTo("feature-map", "before", { [APP]: all("x") });
  findMap(p.root, { checkout: true });
  p.put(`.feature-map/${APP}`, all("mine"));
  for (let i = 1; i <= 20; i += 1)
    p.commitTo("feature-map", `save ${i}`, { [APP]: all(`theirs ${i}`) });
  assert.equal(save(p).state, "stopped");
  p.put(`.feature-map/${APP}`, all("mine again"));
  const { parse } = JSON;
  let large = 0;
  t.mock.method(
    JSON,
    "parse",
    (/** @type {string} */ text, /** @type {any} */ o) => {
      if (String(text).includes("theirs")) large += 1;
      return parse(text, o);
    },
  );
  assert.equal(save(p, "again", { mine: ["all"] }).state, "saved");
  assert.ok(large < 100, `${large} times`);
});
