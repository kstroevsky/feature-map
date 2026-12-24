// @ts-check
// The folder a map of its own is opened in, `.feature-map/`: a checkout of the map's branch inside the code's checkout.
// It is detached, so the branch stays free and every checkout of the code can have the map open; and the code's Git does
// not see it. Nothing here changes the code, its branches or its settings.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, MARKER, marksOwnMap } from "../paths.mjs";
import { holds } from "../ref.mjs";
import { marked } from "./cut.mjs";
import { MAP_BRANCH, MAP_REF, commonOf, mapGit } from "./git.mjs";
import { unfinished } from "./move-started.mjs";

/**
 * Whether a commit is of a map alone: its marker and its config at the root. unread: a clone made without the contents
 * of its files cannot tell yet. Nothing is fetched to find out.
 * @param {string} top
 * @param {string} rev
 * @returns {"yes" | "no" | "unread"}
 */
export function mapAt(top, rev) {
  const env = { GIT_NO_LAZY_FETCH: "1" };
  if (!rev) return "no";
  try {
    const wanted = ["config.json", MARKER];
    const files = git(
      top,
      ["ls-tree", "--full-tree", "--name-only", rev, ...wanted],
      { env },
    ).split("\n");
    if (!wanted.every((name) => files.includes(name))) return "no";
    const marker = git(top, ["cat-file", "blob", `${rev}:${MARKER}`], { env });
    return marksOwnMap(marker) ? "yes" : "no";
  } catch {
    return commitOf(top, rev) ? "unread" : "no";
  }
}

/** The repository's checkouts, those whose folder is gone included. @param {string} top */
export const checkouts = (top) =>
  git(top, ["worktree", "list", "--porcelain"])
    .split(/\n\n+/)
    .map((entry) => ({
      dir: /^worktree (.+)$/m.exec(entry)?.[1] || "",
      head: /^HEAD (\w+)$/m.exec(entry)?.[1] || "",
      branch: /^branch (.+)$/m.exec(entry)?.[1] || "",
      locked: /^locked/m.test(entry),
    }));

/**
 * The checkout that has the map's branch out by name, or "": when the branch moves, its files look like an edit that
 * undoes the save. A locked one may be on a disk that is not connected now.
 * @param {string} top
 */
export const byName = (top) =>
  checkouts(top).find(
    (c) => c.branch === MAP_REF && (c.locked || fs.existsSync(c.dir)),
  )?.dir || "";

/** What the repository still has of a folder that is gone. @param {string} top @param {string} dir */
export const listed = (top, dir) =>
  checkouts(top).find((c) => c.dir.normalize("NFC") === dir.normalize("NFC"));

/**
 * The commit a deleted folder was at, when the branch does not hold it: nothing else names it, and opening the folder at
 * the branch would drop it. Else "".
 * @param {string} top
 * @param {string} dir
 * @param {string} tip
 */
export function leftAt(top, dir, tip) {
  const head = listed(top, dir)?.head || "";
  return head && !holds(top, head, tip) && mapAt(top, head) !== "no"
    ? head
    : "";
}

/**
 * The command that brings a deleted branch back, when a checkout still has it, else "". Never for what a stopped move
 * left, wherever that is or was: its branch was never made, and nobody has shown that it is the map.
 * @param {string} top
 */
export function restoring(top) {
  const open = unfinished(top, commonOf(top));
  const heads = checkouts(top)
    .filter(
      (c) =>
        path.basename(c.dir) === MAP_DIR &&
        mapAt(top, c.head) !== "no" &&
        !open.some(({ first }) => holds(top, first, c.head)),
    )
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
 * Opens the map's folder at a commit. In two commands: a `worktree add` that fails while it writes files deletes the
 * whole folder, and it may outlive the command that started it.
 * @param {string} top
 * @param {string} dir
 * @param {string} commit
 */
export function open(top, dir, commit) {
  mapGit(top, [
    // A person's setting for relative links would be written into the code's own settings.
    ...["-c", "worktree.useRelativePaths=false"],
    "worktree",
    "add",
    "--quiet",
    // Only over a folder that Git still lists and that is gone: it would also pass other refusals.
    // Twice: also when it was locked by a checkout that was cut short.
    ...(listed(top, dir) ? ["--force", "--force"] : []),
    ...["--detach", "--no-checkout"],
    MAP_DIR,
    commit,
  ]);
  const entry = git(dir, ["rev-parse", "--absolute-git-dir"]);
  marked(entry, { from: commit, to: commit }, () =>
    mapGit(dir, ["read-tree", "-m", "-u", commit]),
  );
}

/** What to say when the code's own ignore files undo the line of `hide`, else "". @param {string} top */
export function shown(top) {
  try {
    git(top, ["check-ignore", "--quiet", MAP_DIR]);
    return "";
  } catch {
    return `a .gitignore shows ${MAP_DIR}/ again to the code's Git: add the line /${MAP_DIR}/ at its end`;
  }
}
