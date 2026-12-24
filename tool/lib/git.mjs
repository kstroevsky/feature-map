// @ts-check
// Every Git call of the tool. It runs on people's own computers, in their repositories: each call names its folder and
// starts none of the programs a repository can name, and nothing a surrounding hook set points it elsewhere.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** @typedef {{ input?: string | Buffer, env?: Record<string, string> }} GitOptions */

/** @type {string[] | undefined} */
let local;

/** The variables that say which repository Git works on: a hook sets them for its own. */
function localVariables() {
  if (!local)
    try {
      local = execFileSync("git", ["rev-parse", "--local-env-vars"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      })
        .split("\n")
        .filter(Boolean);
    } catch {
      return []; // no git: the call that follows says so
    }
  return local;
}

/** @param {string} dir @param {string[]} args @param {GitOptions} [o] */
export function gitBytes(dir, args, o = {}) {
  const env = { ...process.env };
  for (const name of localVariables()) delete env[name];
  return execFileSync(
    "git",
    [
      "-C",
      dir,
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "core.fsmonitor=false",
      ...args,
    ],
    {
      env: {
        ...env,
        GIT_OPTIONAL_LOCKS: "0",
        GIT_TERMINAL_PROMPT: "0",
        ...o.env,
      },
      input: o.input,
      stdio: [o.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    },
  );
}

/** @param {string} dir @param {string[]} args @param {GitOptions} [o] */
export function git(dir, args, o) {
  return gitBytes(dir, args, o).toString("utf8").trim();
}

/** Whether there is no Git to ask on this computer. */
export function noGit() {
  try {
    git(".", ["--version"]);
    return false;
  } catch (e) {
    return /** @type {NodeJS.ErrnoException} */ (e).code === "ENOENT";
  }
}

/** The nearest folder that is there: a code folder may exist only on the branch to read. @param {string} p */
function standing(p) {
  let d = p;
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  return fs.statSync(d).isDirectory() ? d : path.dirname(d);
}

/**
 * The repository the folders are in, and those folders as git names them; null outside a repository.
 * @param {string[]} folders
 * @returns {{ root: string, paths: string[] } | null}
 */
export function repositoryOf(folders) {
  if (!folders.length) return null;
  try {
    const at = standing(folders[0]);
    const up = git(at, ["rev-parse", "--show-cdup"]);
    const root = path.resolve(at, up || ".");
    const paths = folders.map(
      (p) => path.relative(root, p).split(path.sep).join("/") || ".",
    );
    return paths.some((p) => p.startsWith("..")) ? null : { root, paths };
  } catch {
    return null;
  }
}

/** The commit a branch, a tag or a hash names, or "" when there is none. @param {string} root @param {string} ref */
export function commitOf(root, ref) {
  try {
    return git(root, [
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      ref + "^{commit}",
    ]);
  } catch {
    return "";
  }
}

/**
 * The files of a commit or tree written under a folder, without touching the checkout or its index. Links and
 * submodules are left out: a link could point outside the folder.
 * @param {string} root
 * @param {string} treeish
 * @param {string} dest
 * @param {(f: { path: string, size: number }) => boolean} [keep]
 */
export function unpackTree(root, treeish, dest, keep) {
  /** @type {string[]} */
  const files = [];
  const listed = gitBytes(root, [
    "ls-tree",
    "-r",
    "-l",
    "-z",
    "--full-tree",
    treeish,
  ]);
  for (const entry of listed.toString("utf8").split("\0")) {
    const m = /^100(?:644|755) blob \w+ +(\d+)\t([\s\S]+)$/.exec(entry);
    if (!m) continue;
    const f = { path: m[2], size: Number(m[1]) };
    // A name that is not UTF-8 cannot be asked for by the name read here.
    if (!f.path.includes("\uFFFD") && (!keep || keep(f))) files.push(f.path);
  }
  fs.mkdirSync(dest, { recursive: true });
  if (!files.length) return;
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "feature-index-"));
  const env = { GIT_INDEX_FILE: path.join(own, "index") };
  try {
    git(root, ["read-tree", treeish], { env });
    git(
      root,
      [
        // Large files stay the pointers the commit holds: nothing is fetched.
        "-c",
        "filter.lfs.smudge=",
        "-c",
        "filter.lfs.process=",
        "-c",
        "filter.lfs.required=false",
        "checkout-index",
        // Two names that differ only in case are one file on some systems: the later one stays.
        "-f",
        "-z",
        "--stdin",
        `--prefix=${path.resolve(dest)}/`,
      ],
      { env, input: files.join("\0") + "\0" },
    );
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
}
