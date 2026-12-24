// The map's folder after the project was renamed, copied or mixed up with another one: it is joined to its own
// repository again, or left alone, and no other checkout is touched.
// Run: node --test tool/test/map-place.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findMap, forward } from "../lib/map/branch.mjs";
import {
  copy,
  folder,
  gone,
  head,
  inFolder,
  linked,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import { at } from "./helpers/repo.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** The two links between a checkout and its repository, as they are written. @param {string} dir */
const links = (dir) => {
  const own = fs.readFileSync(path.join(dir, ".git"), "utf8");
  const side = own.replace("gitdir: ", "").trim();
  return [own, fs.readFileSync(path.join(side, "gitdir"), "utf8")];
};
/** Git's own side of the open folder. @param {Repo} p */
const sideOf = (p) =>
  fs.realpathSync(
    path.resolve(folder(p), inFolder(p, "rev-parse", "--git-dir")),
  );

test("the project's folder was renamed or copied on disk: the map opens again, each its own", () => {
  const was = opened(copy(gone));
  was.put(".feature-map/plan/mine.json", "[]\n");
  const renamed = at(place("Мой проект й"));
  fs.renameSync(was.root, renamed.root);
  const s = findMap(renamed.root, { checkout: true });
  assert.deepEqual([s.kind, s.made, s.notes.length], ["own", false, 0]);
  assert.equal(inFolder(renamed, "status", "--porcelain"), "?? plan/mine.json");
  const twin = copy(renamed);
  assert.equal(findMap(twin.root, { checkout: true }).kind, "own");
  for (const repo of [renamed, twin])
    assert.equal(
      sideOf(repo),
      path.join(repo.root, ".git", "worktrees", "-feature-map"),
    );
});

test("opening the map in a copied project leaves the original's other checkouts to the original", () => {
  const orig = opened(copy(gone));
  const work = opened(linked(orig, "work"));
  const agent = linked(
    orig,
    "agent",
    path.relative(place(".."), path.join(orig.root, "wt/agent")),
  );
  const all = [folder(orig), work.root, folder(work), agent.root];
  const before = all.map(links);
  const twin = copy(orig);
  // Before the two are told apart, nothing done in the copy's folder may reach the original.
  const was = head(orig);
  for (const p of [orig, twin])
    p.commitTo("feature-map", "a save", { "plan/a.json": "[]" });
  assert.equal(forward(folder(twin)).moved, false);
  assert.match(findMap(twin.root).notes.join(), /moved or copied from/);
  assert.equal(head(orig), was);
  findMap(orig.root, { checkout: true });
  const s = findMap(twin.root, { checkout: true });
  assert.deepEqual([s.kind, s.made, s.notes], ["own", false, []]);
  assert.deepEqual(all.map(links), before);
  assert.deepEqual(findMap(twin.root).notes, []);
  assert.equal(
    sideOf(twin),
    path.join(twin.root, ".git/worktrees/-feature-map"),
  );
  // What is done in the original's checkout stays there, and the two maps go their own ways.
  work.put("app/src/Mixer.tsx", "changed\n");
  work.commit("work in the original");
  const last = (/** @type {Repo} */ p) =>
    p.git("log", "-1", "--format=%s", "work").trim();
  assert.deepEqual(
    [last(orig), last(twin)],
    ["work in the original", "the map has a branch of its own"],
  );
  twin.commitTo("feature-map", "a save in the copy", { "plan/new.json": "[]" });
  assert.equal(findMap(twin.root, { checkout: true }).moved, true);
  assert.deepEqual([head(orig), head(work)], [tip(orig), was]);
});

test("a folder that another living repository or checkout uses is left alone, and whose it is is said", () => {
  const one = opened(copy(gone));
  one.put(".feature-map/plan/mine.json", "mine\n");
  const theirs = links(folder(one));
  for (const opens of [false, true]) {
    const two = copy(gone);
    if (opens) fs.rmSync(folder(opened(two)), { recursive: true });
    // Moved in from the other one, which still waits for it, or copied.
    for (const moved of [true, false]) {
      if (moved) fs.renameSync(folder(one), folder(two));
      else fs.cpSync(folder(one), folder(two), { recursive: true });
      for (const checkout of [true, true, false]) {
        const s = findMap(two.root, { checkout });
        assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
        assert.match(s.notes.join(), /Move it away, then `where --checkout`/);
        assert.ok(s.notes.join().includes(one.root), s.notes.join());
      }
      assert.equal(
        fs.readFileSync(path.join(folder(two), "plan/mine.json"), "utf8"),
        "mine\n",
      );
      if (moved) fs.renameSync(folder(two), folder(one));
      else fs.rmSync(folder(two), { recursive: true });
      assert.deepEqual(links(folder(one)), theirs);
    }
    assert.equal(findMap(two.root, { checkout: true }).made, true);
  }
  // A checkout of the same repository, copied by hand: two folders cannot share one side of Git.
  const side = opened(linked(one, "side"));
  const twin = linked(one, "twin");
  fs.cpSync(folder(side), folder(twin), { recursive: true });
  const s = findMap(twin.root, { checkout: true });
  assert.deepEqual([s.config, s.notes.length], ["", 1]);
  assert.ok(s.notes[0].includes(side.root), s.notes[0]);
});

test("a .feature-map that is a link to another folder is left alone, also when nothing is behind it", () => {
  const q = copy(gone);
  const away = place();
  for (const there of [false, true]) {
    if (there) fs.mkdirSync(away);
    else fs.symlinkSync(away, folder(q));
    const status = q.git("status", "--porcelain");
    for (const checkout of [true, false]) {
      const s = findMap(q.root, { checkout });
      assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
      assert.match(s.notes.join(), /move it away, then `where --checkout`/);
    }
    assert.equal(q.git("status", "--porcelain"), status);
  }
  assert.deepEqual(fs.readdirSync(away), []);
  // Nor when it leads to a map that is open somewhere else.
  const other = opened(copy(gone));
  fs.unlinkSync(folder(q));
  fs.symlinkSync(folder(other), folder(q));
  assert.equal(findMap(q.root, { checkout: true }).config, "");
});

test("a person's setting for relative links is not written into the code's own settings", () => {
  const q = copy(gone);
  const file = path.join(q.root, ".git", "config");
  const before = fs.readFileSync(file, "utf8");
  const theirs = place("settings");
  fs.writeFileSync(theirs, "[worktree]\n\tuseRelativePaths = true\n");
  const was = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = theirs;
  try {
    opened(q);
  } finally {
    process.env.GIT_CONFIG_GLOBAL = was;
  }
  assert.equal(fs.readFileSync(file, "utf8"), before);
});

test("a checkout moved by hand, its map inside: the repository learns the new place", () => {
  const main = copy(gone);
  const side = opened(linked(main, "side"));
  const moved = at(place());
  fs.renameSync(side.root, moved.root);
  const s = findMap(moved.root, { checkout: true });
  assert.deepEqual([s.kind, s.made, s.notes], ["own", false, []]);
  assert.equal(
    links(folder(moved))[1].trim(),
    path.join(folder(moved), ".git"),
  );
});
