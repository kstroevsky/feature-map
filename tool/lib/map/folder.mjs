// @ts-check
// The folder a map of its own is opened in, `.feature-map/`: a checkout of the map's branch inside the code's checkout.
// It is detached, so the branch stays free and every checkout of the code can have the map open; and the code's Git does
// not see it. Nothing here changes the code, its branches or its settings.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, MARKER, marksOwnMap } from "../paths.mjs";
import { holds } from "../ref.mjs";
import {
  MAP_BRANCH,
  MAP_REF,
  branchOut,
  idOf,
  mapGit,
  refused,
  several,
  words,
} from "./git.mjs";
import { atWork, cutBy, marked, progress, unmark } from "./cut.mjs";
import { treeOf } from "./files.mjs";
import { placeOf } from "./place.mjs";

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
const checkouts = (top) =>
  git(top, ["worktree", "list", "--porcelain"])
    .split(/\n\n+/)
    .map((entry) => ({
      dir: /^worktree (.+)$/m.exec(entry)?.[1] || "",
      head: /^HEAD (\w+)$/m.exec(entry)?.[1] || "",
    }));

/** What the repository still has of a folder that is gone. @param {string} top @param {string} dir */
const listed = (top, dir) =>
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

/** The command that brings a deleted branch back, when a checkout still has it. @param {string} top */
export function restoring(top) {
  const heads = checkouts(top)
    .filter(
      (c) => path.basename(c.dir) === MAP_DIR && mapAt(top, c.head) !== "no",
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

/** Whether two commits have different versions of the tool. @param {string} dir @param {string} a @param {string} b */
export const otherTool = (dir, a, b) =>
  idOf(dir, `${a}:tool`) !== idOf(dir, `${b}:tool`);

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
  // A copied folder still names the original's entry: Git run in it would move the original.
  const { place, entry } = placeOf(dir);
  if (place !== "open")
    return stay(`${dir} is not tied to this project: see \`where\``);
  const busy = atWork(dir, entry);
  if (busy) return stay(busy);
  if (progress(dir, entry) !== "whole")
    return stay(`a checkout was cut short in ${MAP_DIR}/: see \`where\``);
  const { head, tip, why } = standing(dir);
  if (why || head === tip) return stay(why);
  const behind = `so it stays behind the branch ${MAP_BRANCH}`;
  let tree = "";
  try {
    tree = treeOf(dir);
    const saved = [head, tip].map((commit) => idOf(dir, `${commit}^{tree}`));
    if (!saved.includes(tree))
      return stay(`${MAP_DIR}/ has edits that are not saved, ${behind}`);
    // A file that Git ignores is not in the tree above: without the flag it would be replaced without a word.
    marked(entry, { from: head, to: tip }, () => {
      mapGit(dir, [
        ...["checkout", "--quiet", "--no-overwrite-ignore", "--detach"],
        tip,
      ]);
      // It ends well also when it could not write a file, and the next save would delete that file on the branch.
      const not = mapGit(dir, ["diff-files", "--name-only"]);
      if (!not) return;
      mapGit(dir, ["reset", "--quiet", head]);
      throw new Error(`${several(not.split("\n"))} could not be written`);
    });
  } catch (e) {
    const files = refused(e);
    // Refused, or failed before it wrote anything: the folder is as it was.
    if (tree && !files.length && treeOf(dir) !== tree) return stay(cutBy(e));
    unmark(entry);
    return stay(
      files.length
        ? `${MAP_DIR}/ stays behind the branch ${MAP_BRANCH}: a newer save would replace ${several(files)}, which is not saved. Move that away, then \`where --checkout\``
        : `${words(e)}, ${behind}`, // a file that cannot be read
    );
  }
  return {
    moved: true,
    toolChanged: otherTool(dir, head, tip),
    notes: [],
  };
}
