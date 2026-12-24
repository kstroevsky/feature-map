// The Git commands a person is told to run: pasted into a shell they do what is said, whatever the folders are called.
// Run: node --test tool/test/map-pasted.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { findMap } from "../lib/map/branch.mjs";
import { saveMap } from "../lib/map/save.mjs";
import {
  FOLDER,
  copy,
  folder,
  head,
  home,
  inFolder,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import { one, say } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** What a shell would run, open or close, were it not quoted. */
const ODD = 'it\'s $HOME `touch ran` "x" $(touch ran)';

/** The commands in a text, each between backticks: one in quotes is part of a name. @param {string} text */
const commandsIn = (text) =>
  [...text.matchAll(/`(git -C (?:'[^']*'|\\'|[^`'])+)`/g)].map((m) => m[1]);

/** Pastes the only command of a text, or the one that is asked for. @param {string} text @param {number} [which] */
function paste(text, which = 0) {
  const line = commandsIn(text)[which];
  assert.ok(line, `no command that can be pasted in: ${text}`);
  const cwd = place("shell");
  fs.mkdirSync(cwd, { recursive: true });
  const r = spawnSync("sh", ["-c", line], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `${line}\n${r.stderr}`);
  assert.deepEqual(fs.readdirSync(cwd), [], `${line}\nran a part of a name`);
  return r.stdout;
}

let made = 0;
/** A project with its map open, in a folder with such a name. */
const odd = () => {
  const p = copy(one(), `${ODD} ${++made}`);
  assert.deepEqual(findMap(p.root, { checkout: true }).notes, []);
  return p;
};
/** @param {Repo} p */
const notes = (p) => findMap(p.root, { checkout: true }).notes.join("\n");
/** @param {Repo} p */
const isWell = (p) => {
  assert.equal(notes(p), "");
  assert.equal(head(p), tip(p));
};

test("another checkout has the branch out by name", () => {
  const p = odd();
  const by = path.join(home, `by ${ODD}`);
  p.git("worktree", "add", "-q", by, "feature-map");
  say(p, "mx-01", "words");
  paste(saveMap(folder(p), "x").text);
  assert.equal(saveMap(folder(p), "x").state, "saved");
});

test("the folder has the branch out by name, or commits of its own, or shows something else", () => {
  let p = odd();
  inFolder(p, "checkout", "-q", "feature-map");
  p.commitTo("feature-map", "newer", { "plan/notes.md": "newer\n" });
  inFolder(p, "reset", "-q", "--hard");
  paste(notes(p));
  isWell(p);

  p = odd();
  inFolder(p, "commit", "-q", "--allow-empty", "-m", "by hand");
  const said = notes(p);
  assert.match(paste(said), /by hand/);
  paste(said, 1);
  isWell(p);

  p = odd();
  inFolder(p, "checkout", "-q", "--detach", "main");
  paste(notes(p));
  isWell(p);
});

test("the folder is gone and locked", () => {
  const p = odd();
  p.git("worktree", "lock", FOLDER);
  fs.rmSync(folder(p), { recursive: true });
  paste(notes(p));
  isWell(p);
});

test("a merge waits in the folder; its commit has nothing in common with the branch", () => {
  let p = odd();
  const at = head(p);
  p.commitTo("feature-map", "newer", { "plan/notes.md": "newer\n" });
  inFolder(p, "merge", "-q", "--no-ff", "--no-commit", "feature-map");
  paste(saveMap(folder(p), "x").text);
  assert.equal(head(p), at);
  isWell(p);

  p = odd();
  inFolder(p, "checkout", "-q", "--orphan", "other");
  inFolder(p, "commit", "-qm", "of its own");
  inFolder(p, "checkout", "-q", "--detach");
  const r = saveMap(folder(p), "x");
  assert.match(r.text, /nothing in common/);
  paste(r.text);
  isWell(p);
});
