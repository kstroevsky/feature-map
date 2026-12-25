// @ts-check
// Whether what a folder saved before is still in its files. A person who took it out again had a reason to think it was
// kept: neither may the only copy of it go then, nor what others settled be undone.

import { commitOf } from "../git.mjs";
import { changes, changesIn } from "./files.mjs";
import { FETCHED_REF, MAP_REF, idOf, mapGit } from "./git.mjs";
import {
  contentsOf,
  isNone,
  mergeFiles,
  nameOf,
  textsOf,
} from "./merge-commits.mjs";
import { isCopy, sameIn } from "./merge-records.mjs";

/** @typedef {import("./merge-commits.mjs").Clash} Clash */

/**
 * What these files were on the branch since the folder left it, also in the commits that others made on the way there.
 * @param {string} dir
 * @param {string} base  the folder's commit
 * @param {Set<string>} names
 * @returns {Map<string, Set<string>>}
 */
function versionsOf(dir, base, names) {
  const fetched = commitOf(dir, FETCHED_REF);
  const starts = mapGit(dir, ["merge-base", "--all", base, MAP_REF]);
  const commits = mapGit(dir, [
    ...["rev-list", base, MAP_REF, ...(fetched ? [fetched] : [])],
    ...["--not", ...starts.split("\n")],
  ]);
  /** @type {Map<string, Set<string>>} */
  const found = new Map([...names].map((name) => [name, new Set()]));
  for (const c of changesIn(dir, commits.split("\n").filter(Boolean)))
    found.get(nameOf(c.file))?.add(c.was).add(c.id);
  return found;
}

/**
 * The records that say something else now than they did, and nothing new: what they had on the branch already.
 * @param {string} dir
 * @param {string} base
 * @param {string} later
 * @param {Clash[]} changed
 */
function putBack(dir, base, later, changed) {
  const versions = versionsOf(dir, base, new Set(changed.map((c) => c.file)));
  const now = new Map(
    changes(dir, "diff-tree", base, later).map((c) => [nameOf(c.file), c.id]),
  );
  const contents = contentsOf(
    dir,
    [...versions]
      .filter(([file]) => !isCopy(file))
      .flatMap(([file, ids]) => [...ids, now.get(file) ?? ""])
      .filter((id) => id && !isNone(id)),
  );
  // A version is read once, however many records are asked about.
  /** @type {Map<string, Array<(record: string) => boolean>>} */
  const same = new Map();
  /** @param {string} file */
  const sames = (file) => {
    const known = same.get(file);
    if (known) return known;
    const found = [...(versions.get(file) ?? [])].map((id) => {
      const [then, is] = textsOf(contents, [id, now.get(file) ?? id]);
      return sameIn(file, then, is);
    });
    same.set(file, found);
    return found;
  };
  return changed.filter(({ file, record }) =>
    sames(file).some((is) => is(record)),
  );
}

/**
 * Whether later files of a folder still have all that an earlier commit of it changed. A record that says something
 * else is there when that is new: an edit of the person's own, made on top. It is not when the record has a version of
 * the branch, whoever put it there.
 * @param {string} dir
 * @param {string} base  the commit the folder was at both times
 * @param {string} earlier
 * @param {string} later  a commit or a tree
 */
export function stillThere(dir, base, earlier, later) {
  const tree = idOf(dir, `${later}^{tree}`);
  if (idOf(dir, `${earlier}^{tree}`) === tree) return true;
  try {
    const sides = { base, mine: earlier, branch: later };
    const { tree: both, clashes } = mergeFiles(dir, sides);
    // Something is what it was in the folder's commit.
    if (both !== tree) return false;
    return !clashes.length || !putBack(dir, base, later, clashes).length;
  } catch {
    return false; // a file has the name of a folder now
  }
}
