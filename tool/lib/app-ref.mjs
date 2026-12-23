// @ts-check
// The app's code as a branch has it. The map often lives on a branch of its own, behind the one the app is built on:
// `import.app.ref` (or `app --ref`) names that branch, and its files are read without touching the checked-out ones.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { rel } from "./canvas.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppOptions} AppOptions */

/** @param {string} dir @param {string[]} args */
export function git(dir, args) {
  return execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

/** The nearest folder that is there: a code folder may exist only on the branch to read. @param {string} p */
function standing(p) {
  let d = p;
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  return fs.statSync(d).isDirectory() ? d : path.dirname(d);
}

/**
 * The repository the app's folders are in, and those folders as git names them; null outside a repository.
 * @param {string[]} code
 * @returns {{ root: string, paths: string[] } | null}
 */
export function repositoryOf(code) {
  if (!code.length) return null;
  try {
    const at = standing(code[0]);
    const up = git(at, ["rev-parse", "--show-cdup"]);
    const root = path.resolve(at, up || ".");
    const paths = code.map(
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
 * The options with their code folders taken from the branch they name, unpacked once per commit into the cache.
 * `real` gives the path a file has in the project, for the report.
 * @param {WorkspaceConfig} cfg
 * @param {AppOptions} options
 * @returns {{ code: string[], real: (p: string) => string }}
 */
export function codeAt(cfg, { code, ref }) {
  if (!ref) return { code, real: (p) => p };
  const repo = repositoryOf(code);
  if (!repo)
    throw new Error(
      `cannot read the app from "${ref}": its folders are not in one git repository`,
    );
  const sha = commitOf(repo.root, ref);
  if (!sha)
    throw new Error(
      `cannot read the app from "${ref}": the repository has no such branch or commit (fetch it first?)`,
    );
  // Folders the branch does not have are left out, as a folder that is missing from the checkout is.
  const there = repo.paths.filter(
    (p) => p === "." || git(repo.root, ["ls-tree", sha, "--", p]),
  );
  const home = path.join(rel(cfg, cfg.cache || ".cache"), "app-ref");
  const dir = path.join(home, sha);
  if (!fs.existsSync(dir)) {
    // Only this module writes here: what an older commit left is no longer read.
    fs.rmSync(home, { recursive: true, force: true });
    const part = dir + ".part";
    fs.mkdirSync(part, { recursive: true });
    const tar = path.join(home, "app.tar");
    if (there.length) {
      git(repo.root, [
        "archive",
        "--format=tar",
        "-o",
        tar,
        sha,
        "--",
        ...there,
      ]);
      execFileSync("tar", ["-xf", tar, "-C", part], { stdio: "pipe" });
      fs.rmSync(tar);
    }
    fs.renameSync(part, dir);
  }
  return {
    code: there.map((p) => path.join(dir, p)),
    real: (p) => {
      const inside = path.relative(dir, p);
      return inside.startsWith("..") || path.isAbsolute(inside)
        ? p
        : path.join(repo.root, inside);
    },
  };
}
