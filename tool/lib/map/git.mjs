// @ts-check
// Git for the map's branch: its names, the calls that work on the map's files, and what Git says when it cannot.

import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";

export const MAP_BRANCH = "feature-map";
export const MAP_REF = `refs/heads/${MAP_BRANCH}`;
/** The remote copy, as fetched. */
export const FETCHED_REF = `refs/remotes/origin/${MAP_BRANCH}`;

/** The code's sparse checkout is a setting of every checkout, the map's folder included: there it is off. */
export const WHOLE = ["-c", "core.sparseCheckout=false"];

/**
 * Git where the map's files are: every command that works on them goes through here.
 * @param {string} dir
 * @param {string[]} args
 * @param {import("../git.mjs").GitOptions} [o]
 */
export const mapGit = (dir, args, o) => git(dir, [...WHOLE, ...args], o);

/** @param {string} p */
export const real = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
};

/** Git's program is not there at all. @param {unknown} e */
export const noGit = (e) => {
  const { code, syscall } = /** @type {NodeJS.ErrnoException} */ (e);
  return code === "ENOENT" && !!syscall?.startsWith("spawn");
};

/** What went wrong, in Git's own words. @param {unknown} e */
export function words(e) {
  if (noGit(e)) return "Git is not installed, or not on the PATH";
  const { stderr, message } = /** @type {Error & { stderr?: Buffer }} */ (e);
  const said = String(stderr || "")
    .split("\n")
    .filter(Boolean);
  const why = said.find((l) => /^(fatal|error): /.test(l)) || said[0];
  return (why || message || String(e)).split("\n")[0].replace(/^\w+: |;$/g, "");
}

/** A word as a shell reads it. @param {string} word */
export const quoted = (word) =>
  /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;

/** A Git command for a person to paste, in the middle of a sentence. @param {string} dir @param {string} command */
export const gitLine = (dir, command) => `\`git -C ${quoted(dir)} ${command}\``;

/** The files Git names when it refuses to replace them. @param {unknown} e */
export const refused = (e) =>
  [
    ...String(/** @type {{ stderr?: Buffer }} */ (e).stderr || "").matchAll(
      /^\t(.+)$/gm,
    ),
  ].map((m) => m[1]);

/** The first of several names, and how many more. @param {string[]} names */
export const several = (names) =>
  names[0] + (names.length > 1 ? ` (and ${names.length - 1} more)` : "");

/** Where a repository keeps its data. @param {string} top */
export const commonOf = (top) =>
  real(path.resolve(top, git(top, ["rev-parse", "--git-common-dir"])));

/** What a revision names, or "". @param {string} dir @param {string} rev */
export function idOf(dir, rev) {
  try {
    return git(dir, ["rev-parse", "--verify", "--quiet", rev]);
  } catch {
    return "";
  }
}

/** The branch a checkout has out by name, or "". @param {string} dir */
export function branchOut(dir) {
  try {
    return git(dir, ["symbolic-ref", "--quiet", "HEAD"]);
  } catch {
    return "";
  }
}
