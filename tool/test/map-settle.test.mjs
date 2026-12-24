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
    assert.equal(note(p, "mx-01", `refs/feature-map/unsaved/${name}`), "first");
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
