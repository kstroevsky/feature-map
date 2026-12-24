// A checkout that was killed half-way leaves a map's folder with some of its files: never taken for the map, finished
// when nothing can be lost by it, and otherwise explained.
// Run: node --test tool/test/map-cut.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { findMap, forward } from "../lib/map/branch.mjs";
import {
  FOLDER,
  copy,
  filesIn,
  folder,
  gone,
  head,
  inFolder,
  opened,
  tip,
} from "./helpers/map-repos.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** Git's own side of the folder. @param {Repo} p @param {string} [file] */
const side = (p, file = "") =>
  path.join(p.root, ".git/worktrees/-feature-map", file);

/**
 * A Git command killed at a moment that is certain: writing `m.txt` takes long. The files before it are there, those
 * after it are not.
 * @param {Repo} p
 * @param {string} at
 * @param {...string} args
 */
const killed = (p, at, ...args) => {
  p.git("config", "filter.slow.smudge", 'touch "$PWD/../slow"; sleep 5; cat');
  const mark = path.join(p.root, "slow");
  const script = [
    "-c",
    `set -m; git "$@" & P=$!; while ! [ -e '${mark}' ]; do sleep 0.02; done; kill -9 -- -$P`,
    ...["sh", "-C", at, ...args],
  ];
  spawnSync("/bin/sh", script, { stdio: "ignore" });
  fs.rmSync(mark);
  p.git("config", "--unset", "filter.slow.smudge");
  assert.equal(fs.existsSync(side(p, "index.lock")), true, "it was killed");
  // As if it were a while ago: a lock this young can be that of a command that is running.
  fs.utimesSync(side(p, "index.lock"), new Date(0), new Date(0));
};
const SAVE = {
  ".gitattributes": "* -text\nm.txt filter=slow\n",
  "a.txt": "new\n",
  "m.txt": "m\n",
  "z.txt": "z\n",
};
/** The first checkout, killed. */
const cutOpen = () => {
  const q = copy(gone);
  q.commitTo("feature-map", "a save", SAVE);
  killed(q, q.root, ...["worktree", "add", "--detach", FOLDER, "feature-map"]);
  assert.equal(fs.existsSync(path.join(folder(q), "z.txt")), false);
  return q;
};
/** A move to a newer save, killed. */
const cutForward = () => {
  const q = opened(copy(gone));
  q.commitTo("feature-map", "a save", {
    ...SAVE,
    "README.md": null,
    "design/app/canvas.json": "{}\n",
  });
  killed(q, folder(q), "checkout", "-q", "--detach", "feature-map");
  assert.equal(fs.existsSync(path.join(folder(q), "a.txt")), true);
  return q;
};
const LOCK = "refs/worktree/map-command";
/** The folder's lock, as another process holds it. @param {Repo} q @param {number} pid */
const held = (q, pid) => {
  const file = path.join(q.root, ".git", "pid");
  fs.writeFileSync(file, String(pid));
  q.git("update-ref", LOCK, q.git("hash-object", "-w", file).trim());
};
/** @param {Repo} q */
const level = (q) => {
  assert.equal(head(q), tip(q));
  assert.equal(inFolder(q, "status", "--porcelain", "--ignored"), "");
  assert.deepEqual(
    fs.readdirSync(side(q)).filter((f) => /lock|next|check/.test(f)),
    [],
  );
};

test("a first checkout that was killed is not open; `where --checkout` finishes it", () => {
  const q = cutOpen();
  const before = filesIn(folder(q));
  for (let i = 0; i < 2; i += 1) {
    const s = findMap(q.root);
    assert.deepEqual([s.kind, s.config], ["own", ""]);
    assert.match(s.notes.join(), /cut short.*`where --checkout` finishes it/);
  }
  assert.deepEqual(filesIn(folder(q)), before);
  // While another command is at it, that is what is said.
  held(q, process.ppid);
  const now = findMap(q.root);
  assert.deepEqual([now.config, now.notes.length], ["", 1]);
  assert.match(now.notes[0], /another command is opening/);
  q.git("update-ref", "-d", LOCK);

  // A file somebody has already added is kept.
  q.put(".feature-map/plan/mine.json", "[]\n");
  q.commitTo("feature-map", "a newer save", { "plan/new.json": "[]\n" });
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.made, !!s.config], [true, true]);
  assert.match(s.notes.join(), /not saved/);
  assert.equal(inFolder(q, "status", "--porcelain"), "?? plan/mine.json");
  fs.rmSync(path.join(folder(q), "plan/mine.json"));
  assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
  level(q);
});

test("a killed first checkout with a file of somebody's in it: nothing is replaced, and the way out works", () => {
  const q = cutOpen();
  q.put(".feature-map/config.json", "my own words\n");
  for (let i = 0; i < 2; i += 1) {
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
    assert.match(s.notes.join(), /config\.json.*worktree unlock/);
  }
  const file = path.join(folder(q), "config.json");
  assert.equal(fs.readFileSync(file, "utf8"), "my own words\n");
  const command = /`git (-C .* unlock ".*")`/.exec(
    findMap(q.root, { checkout: true }).notes.join(),
  );
  fs.renameSync(folder(q), path.join(q.root, "away"));
  spawnSync("/bin/sh", ["-c", `git ${command?.[1]}`]);
  assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
  level(q);
});

test("a killed first checkout whose folder was then deleted, or has nothing in it yet, is opened again", () => {
  const q = cutOpen();
  fs.rmSync(folder(q), { recursive: true });
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.made, s.notes], [true, []]);
  level(q);
  // Killed before Git knew the commit: the folder has only the link.
  const early = cutOpen();
  for (const name of fs.readdirSync(folder(early)))
    if (name !== ".git")
      fs.rmSync(path.join(folder(early), name), { recursive: true });
  fs.writeFileSync(side(early, "HEAD"), "0".repeat(40) + "\n");
  fs.rmSync(side(early, "index.lock"));
  assert.match(findMap(early.root).notes.join(), /cut short/);
  assert.deepEqual(findMap(early.root, { checkout: true }).notes, []);
  level(early);
  // Locked by a person: Git is not overruled.
  q.git("worktree", "lock", folder(q));
  fs.rmSync(folder(q), { recursive: true });
  for (const checkout of [false, true])
    assert.match(
      findMap(q.root, { checkout }).notes.join(),
      /locked.*worktree unlock ".*`where --checkout`/,
    );
});

test("a killed move forward is not open; `where --checkout` finishes it, also when the branch has gone on", () => {
  for (const later of [false, true]) {
    const q = cutForward();
    const s = findMap(q.root);
    assert.deepEqual([s.kind, s.config], ["own", ""]);
    assert.match(s.notes.join(), /cut short/);
    assert.equal(forward(folder(q)).moved, false);
    if (later)
      q.commitTo("feature-map", "later", { "a.txt": null, "z.txt": "zz" });
    const done = findMap(q.root, { checkout: true });
    assert.deepEqual([done.made, done.moved, done.notes], [false, true, []]);
    level(q);
  }
  // Killed at the very end: the files are the newer save's, and only HEAD is not.
  const q = opened(copy(gone));
  q.commitTo("feature-map", "a save", { "plan/new.json": "[]\n" });
  inFolder(q, "read-tree", "-m", "-u", "HEAD", "feature-map");
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.moved, s.notes], [true, []]);
  level(q);
});

test("a file that Git was writing when it was killed, with a part of its text or none, is written again", () => {
  for (const make of [cutOpen, cutForward]) {
    const q = make();
    // The first is in every save, the other two only in the newer one or changed by it.
    for (const [name, size] of /** @type {Array<[string, number]>} */ ([
      ...(make === cutOpen ? [["config.json", 40]] : []),
      ["a.txt", 0],
      ["design/app/canvas.json", 1],
    ]))
      fs.truncateSync(path.join(folder(q), name), size);
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([!!s.config, s.notes], [true, []]);
    level(q);
  }
  // The same when it was the finishing that was killed.
  const q = cutForward();
  fs.copyFileSync(side(q, "index"), side(q, "index.next"));
  fs.truncateSync(path.join(folder(q), "config.json"), 0);
  fs.rmSync(path.join(folder(q), ".gitignore"));
  assert.equal(findMap(q.root, { checkout: true }).moved, true);
  level(q);
});

test("a killed move forward with edits in the folder: nothing is replaced, and the lock to delete is named", () => {
  const q = cutForward();
  const edits = /** @type {Array<[string, string | null]>} */ ([
    ["config.json", "my own words\n"],
    ["a.txt", "my own words\n"], // new in that save
    ["z.txt", "my own words\n"], // the same, and Git had not come to it
    ["config.json", null],
    ["config.json", "{"], // its beginning, but no save was writing it
  ]);
  for (const [name, words] of edits) {
    const file = path.join(folder(q), name);
    const read = () =>
      fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    const write = (/** @type {string | null} */ text) =>
      text === null ? fs.rmSync(file) : fs.writeFileSync(file, text);
    const before = read();
    write(words);
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.config, s.moved], ["", false]);
    assert.ok(s.notes.join().includes(name), s.notes.join());
    assert.ok(s.notes.join().includes(side(q, "index.lock")));
    assert.equal(read(), words);
    write(before);
  }
  // Staged and then put back: only the index has it.
  const text = path.join(folder(q), "config.json");
  const was = fs.readFileSync(text, "utf8");
  const lock = side(q, "index.lock");
  fs.renameSync(lock, `${lock}.away`);
  fs.writeFileSync(text, "my own words\n");
  inFolder(q, "add", "config.json");
  fs.writeFileSync(text, was);
  fs.renameSync(`${lock}.away`, lock);
  assert.match(
    findMap(q.root, { checkout: true }).notes.join(),
    /config\.json/,
  );
  assert.equal(inFolder(q, "show", ":config.json"), "my own words");
  fs.renameSync(lock, `${lock}.away`);
  inFolder(q, "reset", "-q", "--", "config.json");
  fs.renameSync(`${lock}.away`, lock);
  assert.equal(findMap(q.root, { checkout: true }).moved, true);
  fs.rmSync(`${lock}.away`, { force: true });
  level(q);
});

test("a lock of a moment ago, or of a command that is running, is not taken for a cut", () => {
  const q = opened(copy(gone));
  const lock = side(q, "index.lock");
  fs.writeFileSync(lock, "");
  spawnSync("/bin/sh", ["-c", `(sleep 0.3; rm '${lock}') >/dev/null 2>&1 &`]);
  const s = findMap(q.root);
  assert.deepEqual([!!s.config, s.notes], [true, []]);
  // Another command of the tool is saving or moving the folder: it is open all the same.
  fs.writeFileSync(lock, "");
  fs.utimesSync(lock, new Date(0), new Date(0));
  held(q, process.ppid);
  assert.deepEqual(
    [!!findMap(q.root).config, findMap(q.root).notes],
    [true, []],
  );
  q.git("update-ref", "-d", LOCK);
  assert.equal(findMap(q.root).config, "");
});
