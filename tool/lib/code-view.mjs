// @ts-check
// The project's files as the checkout has them, or as a commit does. The map often lives behind the branch the app is
// built on: a commit is unpacked into the cache and read there, without touching the checked-out files.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { rel } from "./canvas.mjs";
import {
  commitOf,
  git,
  gitBytes,
  noGit,
  repositoryOf,
  unpackTree,
} from "./git.mjs";
import { evidenceRoot, inside } from "./paths.mjs";
import { holds, namedSources, refOf, resolveRef } from "./ref.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").CodeView} CodeView */

/** What the app check reads. */
export const SOURCE_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".vue",
  ".svelte",
  ".swift",
  ".kt",
  ".kts",
  ".java",
  ".dart",
  ".m",
  ".mm",
  ".html",
  ".htm",
  ".xml",
  ".strings",
  ".json",
  ".yaml",
  ".yml",
]);
/** What evidence reads as documents, and as code. */
export const DOC_EXT = new Set([".md", ".markdown", ".mdx"]);
export const CODE_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".swift",
  ".kt",
  ".java",
  ".py",
  ".dart",
  ".yaml",
  ".yml",
]);
const KNOWN_EXT = new Set([...SOURCE_EXT, ...DOC_EXT, ...CODE_EXT]);
const MAX_BYTES = 2 * 1024 * 1024;
/** Unpacked commits kept, the last used first; with other branches listed, as many more. */
const KEPT = 3;

/** How many other branches the config lists. @param {WorkspaceConfig} cfg */
function branchesBeside(cfg) {
  const branches = cfg.import?.app?.branches;
  return Array.isArray(branches) ? branches.length : 0;
}

/** What `for` of an answer calls a branch, whichever copy is read. @param {string} ref */
export const listedName = (ref) => ref.replace(/^origin\//, "");

/** @param {string} dir */
const usedAt = (dir) => {
  try {
    return fs.statSync(dir).mtimeMs;
  } catch {
    return 0; // another process removed it
  }
};

/**
 * The commit's files in the cache, unpacked once: those of a known kind that are not huge, all of the app's, and the
 * other sources the config names.
 * @param {WorkspaceConfig} cfg
 * @param {string} top  the repository
 * @param {string} commit
 * @param {string[]} folders  the app's folders, as git names them
 * @param {string[]} named  files, and folders whose own files are read
 */
function unpacked(cfg, top, commit, folders, named) {
  const home = path.join(rel(cfg, cfg.cache || ".cache"), "ref");
  const key = createHash("sha256")
    .update(JSON.stringify([folders, named]))
    .digest("hex");
  const name = `${commit.slice(0, 12)}-${key.slice(0, 8)}`;
  const dir = path.join(home, name);
  if (!fs.existsSync(dir)) {
    // Filled under a name of its own, so another process never reads half of it.
    const part = `${dir}.part-${process.pid}`;
    fs.rmSync(part, { recursive: true, force: true });
    try {
      unpackTree(
        top,
        commit,
        part,
        (f) =>
          (f.size <= MAX_BYTES &&
            KNOWN_EXT.has(path.extname(f.path).toLowerCase())) ||
          folders.some(
            (d) => d === "." || f.path === d || f.path.startsWith(d + "/"),
          ) ||
          named.some((d) => f.path === d || path.posix.dirname(f.path) === d),
      );
      fs.renameSync(part, dir);
    } catch (e) {
      if (!fs.existsSync(dir)) throw e; // else another process was first
    } finally {
      fs.rmSync(part, { recursive: true, force: true });
    }
  }
  const now = new Date();
  fs.utimesSync(dir, now, now);
  fs.readdirSync(home)
    .filter((n) => n !== name && !n.includes(".part-"))
    .map((n) => path.join(home, n))
    .sort((a, b) => usedAt(b) - usedAt(a))
    .slice(KEPT + branchesBeside(cfg) - 1)
    .forEach((old) => fs.rmSync(old, { recursive: true, force: true }));
  return dir;
}

/** The name of the branch read, or "". @param {string} top @param {string | undefined} ref */
function branchOf(top, ref) {
  try {
    const full = git(
      top,
      ref
        ? ["rev-parse", "--symbolic-full-name", ref]
        : ["symbolic-ref", "-q", "HEAD"],
    );
    return /^refs\/(?:heads|remotes)\/(.+)$/.exec(full)?.[1] || "";
  } catch {
    return "";
  }
}

/**
 * The commits `rev-list` names, asked for once.
 * @param {string} top
 * @param {() => string[] | null} args  null when there is nothing to ask
 */
function listed(top, args) {
  /** @type {Set<string> | undefined} */
  let set;
  return (/** @type {string} */ commit) => {
    if (!set)
      try {
        const asked = args();
        set = new Set(
          asked ? git(top, ["rev-list", ...asked]).split("\n") : [],
        );
      } catch {
        set = new Set();
      }
    return commit !== "" && set.has(commit);
  };
}

/**
 * A file of a commit that was not unpacked; null for a folder, a link, or nothing. Throws when Git cannot read it.
 * @param {string} top
 * @param {string} commit
 * @param {string} file  as git names it
 */
function blobAt(top, commit, file) {
  const entry = git(top, ["ls-tree", "-z", commit, "--", file], {
    env: { GIT_LITERAL_PATHSPECS: "1" },
  });
  const sha = /^100(?:644|755) blob (\w+)\t/.exec(entry)?.[1];
  return sha ? gitBytes(top, ["cat-file", "blob", sha]).toString("utf8") : null;
}

/**
 * @param {WorkspaceConfig} cfg
 * @param {{ ref?: string }} [o]  ref: the branch, tag or commit to read instead of the checkout
 * @returns {CodeView}
 */
export function codeView(cfg, { ref } = {}) {
  const root = evidenceRoot(cfg) || path.resolve(cfg.__dir);
  const app = cfg.import?.app?.code;
  const code = Array.isArray(app) ? app.map((p) => rel(cfg, p)) : [];
  // The app's repository says which commit is read; with no app in one, the project's own does.
  const repo =
    repositoryOf(code.length ? code : [root]) ||
    (ref ? null : repositoryOf([root]));
  if (ref && !repo)
    throw new Error(
      `cannot read the project at "${ref}": ${noGit() ? "Git is not installed, or not on the PATH" : "its folders are not in one git repository"}`,
    );
  const top = repo?.root || "";
  const found = ref && top ? resolveRef(top, ref) : null;
  const commit = ref ? found?.commit || "" : top && commitOf(top, "HEAD");
  if (ref && !commit)
    throw new Error(
      `cannot read the project at "${ref}": the repository has no such branch or commit (fetch it first?)`,
    );
  /** @param {string} p  as git names it */
  const named = (p) => path.relative(top, p).split(path.sep).join("/");
  const copy = ref
    ? unpacked(
        cfg,
        top,
        commit,
        code.length && repo ? [...repo.paths].sort() : [],
        namedSources(cfg)
          .filter((p) => inside(top, p))
          .map((p) => named(p) || ".")
          .sort(),
      )
    : "";

  /** @param {string} p */
  const at = (p) =>
    copy && inside(top, p) ? path.join(copy, path.relative(top, p)) : p;
  /** @param {string} p */
  const real = (p) =>
    copy && inside(copy, p) ? path.join(top, path.relative(copy, p)) : p;

  // The name people use, whichever copy of the branch was read.
  const branch =
    found && found.name !== ref ? ref || "" : top && branchOf(top, ref);
  // A commit says the same each time it is asked.
  /** @type {Map<string, boolean>} */
  const held = new Map();
  /** @type {Map<string, string | null>} */
  const blobs = new Map();
  /** @param {string} at  a commit @param {string} file */
  const readAt = (at, file) => {
    const name = named(path.resolve(root, file));
    const key = `${at} ${name}`;
    const text = blobs.has(key) ? blobs.get(key) : blobAt(top, at, name);
    blobs.set(key, text ?? null);
    return text ?? null;
  };

  return {
    root,
    dir: at(root),
    commit,
    branch,
    name: branchesBeside(cfg) ? listedName(branch || ref || commit) : "",
    ref: found?.name || "",
    at,
    real,
    read(file) {
      const here = path.resolve(root, file);
      try {
        return fs.readFileSync(at(here), "utf8");
      } catch {
        if (at(here) === here) return null;
        try {
          return readAt(commit, file);
        } catch {
          return null;
        }
      }
    },
    readAt,
    changed(files) {
      if (copy || !top) return false;
      const paths = files
        .map((f) => path.resolve(root, f))
        .filter((p) => inside(top, p))
        .map((p) => path.relative(top, p) || ".");
      // With no paths, status would answer for the whole repository.
      if (!paths.length) return false;
      try {
        return (
          git(
            top,
            ["status", "--porcelain", "--untracked-files=all", "--", ...paths],
            { env: { GIT_LITERAL_PATHSPECS: "1" } },
          ) !== ""
        );
      } catch {
        return true; // unknown is not clean
      }
    },
    has: listed(top, () => (commit ? [commit] : null)),
    onABranch: listed(top, () => (top ? ["--branches", "--remotes"] : null)),
    branchesWith(commit) {
      try {
        const refs = git(top, [
          "for-each-ref",
          "--contains=" + commit,
          "--format=%(refname)",
          "refs/heads",
          "refs/remotes",
        ]).split("\n");
        const names = refs.flatMap((r) => {
          const name = /^refs\/(?:heads|remotes)\/(.+)$/.exec(r)?.[1] || "";
          return name && !/^[^/]+\/HEAD$/.test(name) ? [listedName(name)] : [];
        });
        return [...new Set(names)];
      } catch {
        return [];
      }
    },
    linked(file) {
      const parts = named(path.resolve(root, file)).split("/");
      if (!copy || parts[0] === "..") return false;
      try {
        return git(
          top,
          [
            ...["ls-tree", "-z", commit, "--"],
            ...parts.map((_, i) => parts.slice(0, i + 1).join("/")),
          ],
          { env: { GIT_LITERAL_PATHSPECS: "1" } },
        )
          .split("\0")
          .some((entry) => entry.startsWith("120000 "));
      } catch {
        return false;
      }
    },
    contains(commit, older) {
      const key = `${commit} ${older}`;
      const known = held.get(key) ?? holds(top, older, commit);
      held.set(key, known);
      return known;
    },
    own: listed(top, () => {
      if (!commit || !branchesBeside(cfg)) return null;
      const main = resolveRef(top, refOf(cfg))?.commit;
      if (!main) return null;
      return commit === main ? [commit] : [commit, "^" + main];
    }),
  };
}
