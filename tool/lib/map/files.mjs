// @ts-check
// The files of a map's folder against what Git has of them: as a tree, with what is not saved yet, and after a checkout
// that was cut short.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commitOf, git, gitBytes } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { MAP_REF, WHOLE, mapGit, several } from "./git.mjs";

/** @typedef {{ status: string, id: string, file: string }} Change */

/**
 * The files that only the code's own exclude list hides. Every checkout shares that list, the map's folder too, and a
 * `design/` in it would keep new boards out of the map without a word. The names are read byte by byte (`latin1`): they
 * are not always UTF-8.
 * @param {string} dir
 * @param {Record<string, string>} env
 */
function hiddenByCode(dir, env) {
  const others = gitBytes(
    dir,
    [
      ...[...WHOLE, "ls-files", "--others", "-z"],
      ...["--exclude-per-directory=.gitignore", "--exclude=.DS_Store"],
    ],
    { env },
  ).toString("latin1");
  if (!others) return [];
  // For each file: the list that hides it, the line, the pattern, the name. `./`, or a name could start as an option of
  // a path does, with a colon.
  const found = gitBytes(
    dir,
    [...WHOLE, "check-ignore", "--verbose", "-z", "--stdin"],
    { env, input: Buffer.from(others.replace(/[^\0]+/g, "./$&"), "latin1") },
  )
    .toString("latin1")
    .split("\0");
  return found.filter(
    (_, i) => i % 4 === 3 && /[\\/]info[\\/]exclude$/.test(found[i - 3]),
  );
}

/**
 * Puts all files of the folder into an index, new and changed ones too.
 * @param {string} dir
 * @param {Record<string, string>} env
 * @param {string[]} [also]  files to put there even when Git ignores them
 */
function addAll(dir, env, also = []) {
  mapGit(dir, ["add", "--all", "--", ".", ":(exclude,glob)**/.DS_Store"], {
    env,
  });
  const more = [...hiddenByCode(dir, env), ...also];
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
 * The folder's files as a tree, with what is not saved yet, through a copy of its index: the folder is only read.
 * @param {string} dir
 */
export function treeOf(dir) {
  const [index, below] = git(dir, [
    "rev-parse",
    "--git-path",
    "index",
    "--show-prefix",
  ]).split("\n");
  if (below) throw new Error(`${dir} is not the map's folder`);
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "feature-index-"));
  const copy = path.join(own, "index");
  const env = { GIT_INDEX_FILE: copy };
  try {
    const from = path.resolve(dir, index);
    const { atime, mtime } = fs.statSync(from);
    fs.copyFileSync(from, copy);
    // Git looks inside a file as young as its index: with a younger one it would miss an edit of the same second.
    fs.utimesSync(copy, atime, mtime);
    addAll(dir, env);
    return mapGit(dir, ["write-tree"], { env });
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
}

/**
 * What differs between two trees, or a tree and the index, or what each of several commits changed.
 * @param {string} dir
 * @param {string[]} args  the command first
 * @param {string} [input]
 * @returns {Change[]}
 */
function changes(dir, args, input) {
  const found = gitBytes(
    dir,
    [...args.slice(0, 1), "-r", "-z", "--no-renames", ...args.slice(1)],
    { input },
  ).toString("latin1");
  return [...found.matchAll(/:\d+ \d+ \w+ (\w+) ([A-Z])\0([^\0]+)\0/g)].map(
    ([, id, status, file]) => ({ id, status, file }),
  );
}

/**
 * The versions of files that the saves after a commit brought: a killed move forward leaves some of them.
 * @param {string} dir
 * @param {string} head
 */
function brought(dir, head) {
  const known = /** @type {Map<string, Set<string>>} */ (new Map());
  const saves = commitOf(dir, MAP_REF)
    ? git(dir, ["rev-list", `${head}..${MAP_REF}`])
    : "";
  if (saves)
    for (const { file, id } of changes(
      dir,
      ["diff-tree", "--stdin", "-m", "--no-commit-id"],
      `${saves}\n`,
    ))
      known.set(file, (known.get(file) || new Set()).add(id));
  return known;
}

/** @param {string} dir @param {string} file  as `latin1` */
const onDisk = (dir, file) =>
  fs.existsSync(
    Buffer.from(`${Buffer.from(dir).toString("latin1")}/${file}`, "latin1"),
  );

/**
 * Finishes a checkout that was cut short: the folder is then as its own commit has it, and a move forward starts anew.
 * Only when every file in it is one that Git has: a file that was being written looks like somebody's edit.
 * @param {string} dir
 * @param {string} entry
 * @returns {string}  why not, and what to do; "" when it is done
 */
export function finish(dir, entry) {
  const index = path.join(entry, "index");
  const lock = `${index}.lock`;
  const locked = path.join(entry, "locked");
  const first = !fs.existsSync(index);
  /** @param {string[]} files */
  const stop = (files) =>
    first
      ? `the first checkout in ${MAP_DIR}/ was cut short, and it has files that are not as the map has them: ${several(files)}. Move the folder away, ${fs.existsSync(locked) ? `run \`git -C "${path.dirname(dir)}" worktree unlock "${dir}"\`, ` : ""}then \`where --checkout\` opens it again`
      : `a Git command in ${MAP_DIR}/ was cut short, or is still running, and files there are changed: ${several(files)}. If none is running, look through them and delete ${lock}, then \`where --checkout\``;

  const head = commitOf(dir, "HEAD");
  if (!head) {
    const files = fs.readdirSync(dir).filter((name) => name !== ".git");
    if (files.length) return stop(files);
    fs.rmSync(path.join(dir, ".git")); // nothing but the link yet: the folder is opened as a new one
    return "";
  }
  // In an index beside the real one: until it is complete, the folder still counts as cut short.
  const next = path.join(entry, "index.next");
  const env = { GIT_INDEX_FILE: next };
  for (const left of [next, `${next}.lock`]) fs.rmSync(left, { force: true });
  mapGit(dir, ["read-tree", head], { env });
  const known = first ? new Map() : brought(dir, head);
  addAll(
    dir,
    env,
    [...known.keys()].filter((file) => onDisk(dir, file)),
  );
  const tree = mapGit(dir, ["write-tree"], { env });
  const found = changes(dir, ["diff-tree", head, tree]);
  /** @param {Change} c */
  const added = (c) => c.status === "A" && !known.has(c.file);
  const odd = found.filter(
    (c) =>
      !added(c) &&
      !(c.status === "D"
        ? first || known.has(c.file)
        : known.get(c.file)?.has(c.id)),
  );
  // What somebody staged and then put back in the file is only in the index that goes.
  if (!first)
    for (const c of changes(dir, ["diff-index", "--cached", head]))
      if (c.status !== "D" && !known.get(c.file)?.has(c.id)) odd.push(c);
  if (odd.length) {
    const files = new Set(odd.map((c) => c.file));
    return stop([...files].map((f) => Buffer.from(f, "latin1").toString()));
  }
  // New files of somebody's stay, as files that are not saved.
  const theirs = found.filter(added).map((c) => `${c.file}\0`);
  if (theirs.length)
    mapGit(dir, ["update-index", "-z", "--force-remove", "--stdin"], {
      env,
      input: Buffer.from(theirs.join(""), "latin1"),
    });
  const now = mapGit(dir, ["write-tree"], { env });
  mapGit(dir, ["read-tree", "-m", "-u", now, head], { env });
  fs.renameSync(next, index);
  for (const left of first ? [lock, locked] : [lock])
    fs.rmSync(left, { force: true });
  return "";
}
