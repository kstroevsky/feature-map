// @ts-check
// The folder a map of its own is opened in, `.feature-map/`: a checkout of the map's branch inside the code's checkout.
// It is detached, so the branch stays free and every checkout of the code can have the map open; and the code's Git does
// not see it. Nothing here changes the code, its branches or its settings.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commitOf, git, gitBytes } from "../git.mjs";
import { MAP_DIR, MARKER, isOwnMap, marksOwnMap } from "../paths.mjs";
import { holds } from "../ref.mjs";

export const MAP_BRANCH = "feature-map";
export const MAP_REF = `refs/heads/${MAP_BRANCH}`;
/** The remote copy, as fetched. */
export const FETCHED_REF = `refs/remotes/origin/${MAP_BRANCH}`;

/** The code's sparse checkout is a setting of every checkout, the map's folder included: there it is off. */
const WHOLE = ["-c", "core.sparseCheckout=false"];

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

/** What a revision names, or "". @param {string} dir @param {string} rev */
function idOf(dir, rev) {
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

/** Whether a commit is of a map alone: its marker and its config at the root. @param {string} top @param {string} rev */
export function isMap(top, rev) {
  try {
    git(top, ["cat-file", "-e", `${rev}:config.json`]);
    return marksOwnMap(git(top, ["cat-file", "blob", `${rev}:${MARKER}`]));
  } catch {
    return false;
  }
}

/**
 * What is where the map's folder goes. free: nothing; open: this repository's checkout; lost: the same, but Git cannot
 * open it, as after the project was moved or copied; taken: something else.
 * @param {string} dir
 * @param {string} common
 * @returns {"free" | "open" | "lost" | "taken"}
 */
export function placeOf(dir, common) {
  if (!fs.existsSync(dir)) return "free";
  try {
    if (!fs.readdirSync(dir).length) return "free";
    const link = fs.readFileSync(path.join(dir, ".git"), "utf8");
    if (!/^gitdir: .*[\\/]worktrees[\\/]/.test(link)) return "taken";
  } catch {
    return "taken"; // a file, or a folder with no `.git` file
  }
  try {
    const own = git(dir, ["rev-parse", "--git-common-dir"]);
    if (real(path.resolve(dir, own)) === common) return "open";
  } catch {
    // Git says why; the marker says whether to repair it
  }
  return isOwnMap({ __dir: dir }) ? "lost" : "taken";
}

/** The repository's checkouts, those whose folder is gone included. @param {string} top */
const checkouts = (top) =>
  git(top, ["worktree", "list", "--porcelain"])
    .split(/\n\n+/)
    .map((entry) => ({
      dir: /^worktree (.+)$/m.exec(entry)?.[1] || "",
      head: /^HEAD (\w+)$/m.exec(entry)?.[1] || "",
    }));

/** The command that brings a deleted branch back, when a checkout still has it. @param {string} top */
export function restoring(top) {
  const heads = checkouts(top)
    .filter((c) => path.basename(c.dir) === MAP_DIR && isMap(top, c.head))
    .map((c) => c.head);
  if (!heads.length) return "";
  const last = git(top, ["rev-list", "--max-count=1", ...heads]);
  return `the branch ${MAP_BRANCH} is gone, and a checkout still has it: \`git branch ${MAP_BRANCH} ${last}\` brings it back`;
}

/** Hides the folder from the code's Git, in every checkout: one line, added once. @param {string} top */
export function hide(top) {
  const file = path.resolve(
    top,
    git(top, ["rev-parse", "--git-path", "info/exclude"]),
  );
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (/^\/?\.feature-map\/?\s*$/m.test(text)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const end = text && !text.endsWith("\n") ? "\n" : "";
  fs.appendFileSync(file, `${end}/${MAP_DIR}/\n`);
}

/**
 * Opens the map's folder at a commit.
 * @param {string} top
 * @param {string} dir
 * @param {string} commit
 */
export function open(top, dir, commit) {
  // Only over a folder that Git still lists and that is gone: `--force` would also pass other refusals.
  const same = (/** @type {string} */ p) =>
    p.normalize("NFC") === dir.normalize("NFC");
  const listed = checkouts(top).some((c) => same(c.dir));
  mapGit(top, [
    "worktree",
    "add",
    "--quiet",
    ...(listed ? ["--force"] : []),
    "--detach",
    MAP_DIR,
    commit,
  ]);
}

/** Whether the code's own ignore files undo the line of `hide`. @param {string} top */
export function shown(top) {
  try {
    git(top, ["check-ignore", "--quiet", MAP_DIR]);
    return false;
  } catch {
    return true;
  }
}

/**
 * The files that only the code's own exclude list hides. Every checkout shares that list, the map's folder too, and a
 * `design/` in it would keep new boards out of the map without a word. As bytes: names are not always UTF-8.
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
  if (!others) return null;
  // For each file: the list that hides it, the line, the pattern, the name. `./`, or a name could start as an option of
  // a path does, with a colon.
  const found = gitBytes(
    dir,
    [...WHOLE, "check-ignore", "--verbose", "-z", "--stdin"],
    { env, input: Buffer.from(others.replace(/[^\0]+/g, "./$&"), "latin1") },
  )
    .toString("latin1")
    .split("\0");
  const names = found.filter(
    (_, i) => i % 4 === 3 && /[\\/]info[\\/]exclude$/.test(found[i - 3]),
  );
  return names.length ? Buffer.from(names.join("\0"), "latin1") : null;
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
    mapGit(dir, ["add", "--all", "--", ".", ":(exclude,glob)**/.DS_Store"], {
      env,
    });
    const hidden = hiddenByCode(dir, env);
    if (hidden)
      mapGit(
        dir,
        ["add", "--force", "--pathspec-from-file=-", "--pathspec-file-nul"],
        { env: { ...env, GIT_LITERAL_PATHSPECS: "1" }, input: hidden },
      );
    return mapGit(dir, ["write-tree"], { env });
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
}

/**
 * How the folder stands to its branch.
 * @param {string} dir
 * @returns {{ head: string, tip: string, why: string }}  why: what keeps the folder where it is
 */
export function standing(dir) {
  const head = commitOf(dir, "HEAD");
  const tip = commitOf(dir, MAP_REF);
  let why = "";
  if (!tip) why = restoring(dir) || `the branch ${MAP_BRANCH} is gone`;
  else if (branchOut(dir) === MAP_REF)
    why = `${MAP_DIR}/ has the branch ${MAP_BRANCH} out by name, and a save from another checkout would look like an edit here: \`git -C "${dir}" checkout --detach\``;
  else if (!holds(dir, head, tip))
    why = `${MAP_DIR}/ has commits that the branch ${MAP_BRANCH} does not, so it stays at them: \`git -C "${dir}" log ${MAP_BRANCH}..HEAD\` lists them, and \`git -C "${dir}" checkout --detach ${MAP_BRANCH}\` leaves them`;
  return { head, tip, why };
}

/**
 * Moves the folder to its branch, if everything in it is saved there.
 * @param {string} dir
 * @returns {{ moved: boolean, toolChanged: boolean, notes: string[] }}
 */
export function forward(dir) {
  /** @param {string} [why] */
  const stay = (why) => ({
    moved: false,
    toolChanged: false,
    notes: why ? [why] : [],
  });
  const { head, tip, why } = standing(dir);
  if (why || head === tip) return stay(why);
  const behind = `so it stays behind the branch ${MAP_BRANCH}`;
  try {
    if (treeOf(dir) !== idOf(dir, `${head}^{tree}`))
      return stay(`${MAP_DIR}/ has edits that are not saved, ${behind}`);
    mapGit(dir, ["checkout", "--quiet", "--detach", tip]);
  } catch (e) {
    return stay(`${words(e)}, ${behind}`); // a file that cannot be read, or was edited just now
  }
  return {
    moved: true,
    toolChanged: idOf(dir, `${head}:tool`) !== idOf(dir, `${tip}:tool`),
    notes: [],
  };
}
