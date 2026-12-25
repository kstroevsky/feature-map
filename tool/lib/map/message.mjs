// @ts-check
// The commits of the map's branch: whose they are, and what they say.

import { commitOf, git } from "../git.mjs";
import { FETCHED_REF, MAP_REF, mapGit } from "./git.mjs";

/** @typedef {Record<string, string>} Person  the variables that tell Git */

/** How long the first line can be, and how many more there can be. */
const LENGTH = 100;
const LINES = 20;

/**
 * Who works here, as Git is told; null when it is not. Git's own guess from the computer's name is nobody's name, and
 * in a hook of the code it is told who wrote that commit, which is not who saves the map.
 * @param {string} dir
 * @returns {Person | null}
 */
export function whoSaves(dir) {
  const only = ["-c", "user.useConfigOnly=true"];
  /** @type {string} */
  let ident;
  try {
    ident = mapGit(dir, [...only, "var", "GIT_COMMITTER_IDENT"]);
  } catch {
    return null;
  }
  const [, name, email, date] = /^(.*) <(.*)> (\d+ [-+]\d+)$/.exec(ident) || [];
  if (!name) return null;
  /** @type {Person} */
  const who = {};
  for (const as of ["AUTHOR", "COMMITTER"])
    Object.assign(who, {
      [`GIT_${as}_NAME`]: name,
      [`GIT_${as}_EMAIL`]: email,
      [`GIT_${as}_DATE`]: date,
    });
  return who;
}

/** One line of text without what a terminal or an editor would act on. @param {string} line @param {number} length */
function plain(line, length) {
  const text = line
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069\s]+/gu, " ")
    .trim();
  const all = [...text];
  return all.length > length
    ? all
        .slice(0, length - 1)
        .join("")
        .trimEnd() + "…"
    : text;
}

/** A commit's message from any words: a first line, and up to 20 more. @param {string} words */
export function cleaned(words) {
  const lines = words
    .split(/\r?\n/)
    .map((line) => plain(line, 4 * LENGTH))
    .filter(Boolean);
  const first = plain(lines[0] || "a save of the map", LENGTH);
  const more = lines.slice(1, 1 + LINES);
  return more.length ? `${first}\n\n${more.join("\n")}` : first;
}

/**
 * Makes a commit; no ref names it yet.
 * @param {string} dir
 * @param {Person} who
 * @param {string} message
 * @param {string} tree
 * @param {string[]} parents
 */
export const commit = (dir, who, message, tree, parents) =>
  mapGit(
    dir,
    [
      // The message is UTF-8, whatever a person's settings say of theirs.
      ...["-c", "i18n.commitEncoding=UTF-8"],
      // Git does not sign here by itself: said, so that it stays so. It could ask for a password.
      ...["commit-tree", "--no-gpg-sign", tree],
      ...parents.flatMap((p) => ["-p", p]),
      ...["-F", "-"],
    ],
    { env: who, input: message + "\n" },
  );

/** Where a moved map is from, for the message of its first commit: its folder, then the designs'. @param {string} from @param {string} branch @param {string[]} folders */
export const fromLine = (from, branch, folders) =>
  `From the commit ${from}${branch ? ` of ${branch}` : ""}: ${folders.join(", ")}.`;

/**
 * The folder of the code that the map's branch was made from, as its first commit says; null when it does not say.
 * @param {string} top
 */
export function cameFrom(top) {
  try {
    const ref = commitOf(top, MAP_REF) || commitOf(top, FETCHED_REF);
    const args = ["log", "--max-parents=0", "--format=%B", ref];
    const said = /^From the commit [0-9a-f]{40,}(?: of [^:]+)?: (.+?)\/[,.]/m;
    const folder = said.exec(git(top, args))?.[1];
    return folder ? { folder } : null;
  } catch {
    return null;
  }
}
