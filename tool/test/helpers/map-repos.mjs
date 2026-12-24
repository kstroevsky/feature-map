// Repositories for the tests of a map on a branch of its own. Making a project takes much longer than copying one, so
// every repository is a copy of the first; all are in one folder, removed when the tests that import this are done.
import { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findMap } from "../../lib/map/branch.mjs";
import { at, ownMap, project } from "./repo.mjs";

/** @typedef {import("./repo.mjs").Repo} Repo */

export const home = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-branch-")),
);
after(() => fs.rmSync(home, { recursive: true, force: true }));
let made = 0;
export const place = (name = `r${++made}`) => path.join(home, name);
/** @param {Repo} p @param {string} [name] */
export const copy = (p, name) => {
  const root = place(name);
  fs.cpSync(p.root, root, { recursive: true, verbatimSymlinks: true });
  return at(root);
};
/** A repository with one commit and no map. @param {string} [name] */
export const repository = (name) => {
  const p = at(place(name));
  p.put("README.md", "words\n");
  p.git("init", "-qb", "main");
  p.git("config", "user.name", "t");
  p.git("config", "user.email", "t@example.invalid");
  p.commit("first");
  return p;
};
/** Another checkout of the same repository. @param {Repo} p @param {string} branch @param {string} [name] */
export const linked = (p, branch, name) => {
  const root = place(name);
  p.git("worktree", "add", "-q", "-b", branch, root, "main");
  return at(root);
};

const first = project();
// Far fewer files to copy and check out: the tool's modules, and Git's sample hooks and loose objects.
for (const dir of ["lib", "schemas"])
  first.git("rm", "-rq", `tools/feature-bind/${dir}`);
first.git("commit", "-q", "--amend", "-m", "the map");
first.git("gc", "-q");
fs.rmSync(path.join(first.root, ".git", "hooks"), { recursive: true });
export const inCode = copy(first);
fs.rmSync(first.root, { recursive: true });
/** The map has moved, and every branch of the code still has the old copy. */
export const inCodeAndMoved = ownMap(copy(inCode));
/** The usual case: the branch being worked on has no map in it, an older one still does. */
export const gone = copy(inCodeAndMoved);
gone.git("rm", "-rq", "feature-map", "design", "tools", ".feature-map.json");
gone.commit("the map has a branch of its own");
export const empty = repository();

export const FOLDER = ".feature-map";
/** @param {Repo} p */
export const folder = (p) => path.join(p.root, FOLDER);
/** @param {Repo} p @param {string} [ref] */
export const tip = (p, ref = "feature-map") => p.git("rev-parse", ref).trim();
/** Git in the map's folder. @param {Repo} p @param {...string} args */
export const inFolder = (p, ...args) => p.git("-C", FOLDER, ...args).trim();
/** @param {Repo} p */
export const head = (p) => inFolder(p, "rev-parse", "HEAD");
/** @param {string} dir @param {string} [under] @returns {string[]} */
export const filesIn = (dir, under = "") =>
  fs
    .readdirSync(path.join(dir, under), { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? filesIn(dir, path.join(under, e.name))
        : [path.join(under, e.name)],
    )
    .sort();
/** @param {Repo} p */
export const opened = (p) => {
  const s = findMap(p.root, { checkout: true });
  assert.deepEqual([s.kind, s.made, s.notes], ["own", true, []]);
  return p;
};
