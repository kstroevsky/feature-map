// @ts-check
// The files of a map's folder against what Git has of them: as a tree, with what is not saved yet, and what differs.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, gitBytes } from "../git.mjs";
import { inside } from "../paths.mjs";
import { WHOLE, mapGit, several } from "./git.mjs";

/**
 * was, id: what is in the file; wasMode, mode: what kind of file it is. All zeros: there is none.
 * @typedef {{ status: string, was: string, id: string, wasMode: string, mode: string, file: string }} Change
 */

/**
 * The files that only the code's own exclude list hides. Every checkout shares that list, the map's folder too, and a
 * `design/` in it would keep new boards out of the map without a word. The names are read byte by byte (`latin1`): they
 * are not always UTF-8.
 * @param {string} dir
 * @param {Record<string, string>} env
 * @param {string[]} built  folders that are not the map
 */
function hiddenByCode(dir, env, built) {
  const others = gitBytes(
    dir,
    [
      ...[...WHOLE, "ls-files", "--others", "-z"],
      ...["--exclude-per-directory=.gitignore", "--exclude=.DS_Store"],
    ],
    { env },
  )
    .toString("latin1")
    .split("\0")
    .filter((file) => {
      const name = Buffer.from(file, "latin1").toString();
      return file && !built.some((folder) => name.startsWith(`${folder}/`));
    });
  if (!others.length) return [];
  // For each file: the list that hides it, the line, the pattern, the name. `./`, or a name could start as an option of
  // a path does, with a colon.
  const found = gitBytes(
    dir,
    [...WHOLE, "check-ignore", "--verbose", "-z", "--stdin"],
    {
      env,
      input: Buffer.from(others.map((f) => `./${f}\0`).join(""), "latin1"),
    },
  )
    .toString("latin1")
    .split("\0");
  return found.filter(
    (_, i) => i % 4 === 3 && /[\\/]info[\\/]exclude$/.test(found[i - 3]),
  );
}

/**
 * The folders for the built page and the cache, by names in the config that no `.gitignore` may know: they are not the
 * map. One that the index has files in is.
 * @param {string} dir
 * @param {Record<string, string>} env
 */
function builtFolders(dir, env) {
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8"));
  } catch {
    return [];
  }
  return [cfg?.out, cfg?.cache]
    .filter((name) => typeof name === "string" && name)
    .map((name) => path.relative(dir, path.resolve(dir, name)))
    .filter((name) => name && inside(dir, path.resolve(dir, name)))
    .map((name) => name.split(path.sep).join("/"))
    .filter((name) => !mapGit(dir, ["ls-files", "--", literal(name)], { env }));
}
/** @param {string} dir @param {string} name @param {Record<string, string>} env */
function isIgnored(dir, name, env) {
  try {
    git(dir, ["check-ignore", "--quiet", "--", name], { env });
    return true;
  } catch {
    return false;
  }
}
/** @param {string} name */
const literal = (name) => `:(literal)${name}`;

/**
 * Puts all files of the folder into an index, new and changed ones too.
 * @param {string} dir
 * @param {Record<string, string>} env
 * @param {string[]} [also]  files to put there even when Git ignores them
 */
export function addAll(dir, env, also = []) {
  const built = builtFolders(dir, env);
  // Git refuses to be told of one that it ignores already.
  const not = built
    .filter((name) => !isIgnored(dir, name, env))
    .map((name) => `:(exclude,literal)${name}`);
  mapGit(
    dir,
    ["add", "--all", "--", ".", ":(exclude,glob)**/.DS_Store", ...not],
    { env },
  );
  const more = [...hiddenByCode(dir, env, built), ...also];
  if (more.length)
    mapGit(
      dir,
      ["add", "--force", "--pathspec-from-file=-", "--pathspec-file-nul"],
      {
        env: { ...env, GIT_LITERAL_PATHSPECS: "1" },
        input: Buffer.from(more.join("\0"), "latin1"),
      },
    );
}

/**
 * Copies an index. Git looks inside a file as young as its index: with a younger one it would miss an edit of the same
 * second.
 * @param {string} from
 * @param {string} to
 */
export function copyIndex(from, to) {
  const { atime, mtime } = fs.statSync(from);
  fs.copyFileSync(from, to);
  fs.utimesSync(to, atime, mtime);
}

/**
 * Works with an index that is not the folder's, and goes afterwards.
 * @template T
 * @param {(index: string, env: Record<string, string>) => T} run
 * @returns {T}
 */
export function withIndex(run) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "feature-index-"));
  const index = path.join(own, "index");
  try {
    return run(index, { GIT_INDEX_FILE: index });
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
}

/**
 * The folder's files as a tree, with what is not saved yet, through a copy of its index: the folder is only read.
 * @template T
 * @param {string} dir
 * @param {(tree: string, index: string) => T} use  index: the copy, with all of the files; it goes afterwards
 * @param {string} [from]  an index that is not in its place yet
 */
export function snapshot(dir, use, from) {
  const [index, below] = git(dir, [
    "rev-parse",
    "--git-path",
    "index",
    "--show-prefix",
  ]).split("\n");
  if (below) throw new Error(`${dir} is not the map's folder`);
  return withIndex((copy, env) => {
    copyIndex(from || path.resolve(dir, index), copy);
    addAll(dir, env);
    return use(mapGit(dir, ["write-tree"], { env }), copy);
  });
}

/** That tree alone. @param {string} dir @param {string} [from] */
export const treeOf = (dir, from) => snapshot(dir, (tree) => tree, from);

/** Git's list of changes, read. @param {Buffer} found @returns {Change[]} */
const listed = (found) =>
  [
    ...found
      .toString("latin1")
      .matchAll(/:(\d+) (\d+) (\w+) (\w+) ([A-Z])\0([^\0]+)\0/g),
  ].map(([, wasMode, mode, was, id, status, file]) => ({
    ...{ wasMode, mode, was, id },
    ...{ status, file },
  }));

/**
 * What differs between two trees, or a tree and the index.
 * @param {string} dir
 * @param {string} command
 * @param {...string} args
 * @returns {Change[]}
 */
export const changes = (dir, command, ...args) =>
  listed(gitBytes(dir, [command, "-r", "-z", "--no-renames", ...args]));

/** What each of these commits changed, a merge against each of its parents. @param {string} dir @param {string[]} commits */
export const changesIn = (dir, commits) =>
  listed(
    gitBytes(
      dir,
      [
        ...["diff-tree", "--stdin", "--no-commit-id", "--root", "-m"],
        ...["-r", "-z", "--no-renames"],
      ],
      { input: commits.map((commit) => `${commit}\n`).join("") },
    ),
  );

/**
 * What Git left undone when it moved the folder. It ends well also when it could not write or delete a file, and the
 * next save would delete that file on the branch, or put it back there.
 * @param {string} dir
 * @param {string} from
 * @param {string} to
 * @param {string} [index]  the one it wrote, when that is not in its place yet
 * @returns {string}  "" when every file is as it should be
 */
export function undone(dir, from, to, index) {
  const moved = new Set(changes(dir, "diff-tree", from, to).map((c) => c.file));
  if (!moved.size) return "";
  /** @type {{ written: string[], deleted: string[] }} */
  const not = { written: [], deleted: [] };
  // A file that the move had nothing to do with is somebody's, of this moment.
  for (const c of changes(dir, "diff-tree", to, treeOf(dir, index)))
    if (moved.has(c.file))
      not[c.status === "A" ? "deleted" : "written"].push(
        Buffer.from(c.file, "latin1").toString(),
      );
  return Object.entries(not)
    .filter(([, files]) => files.length)
    .map(([what, files]) => `${several(files)} could not be ${what}`)
    .join(", and ");
}
