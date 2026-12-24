// @ts-check
// Two commits of the map put together in Git's storage: the files in the folder are not touched. Files that one side
// changed are taken, those that both changed go through `mergeFile`, and `doctor` reads what comes out.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gitBytes, unpackTree } from "../git.mjs";
import { doctor } from "../layout.mjs";
import { MAP_DIR } from "../paths.mjs";
import { loadConfig } from "../project.mjs";
import { changes, withIndex } from "./files.mjs";
import { idOf, mapGit, several, words } from "./git.mjs";
import { isCopy, mergeFile } from "./merge-records.mjs";

/** @typedef {import("./files.mjs").Change} Change */
/** @typedef {{ file: string, record: string }} Clash  record: "" when it is the whole file */
/** @typedef {(file: string, record: string) => "mine" | "branch" | null} Choose */

/** @param {string} id  as Git writes it: all zeros where there is no file */
const isNone = (id) => /^0+$/.test(id);
/** Names are read byte by byte: they are not always UTF-8. @param {string} file */
export const nameOf = (file) => Buffer.from(file, "latin1").toString();

/** What is in the files with these ids. @param {string} dir @param {string[]} ids */
export function contentsOf(dir, ids) {
  const all = [...new Set(ids)];
  /** @type {Map<string, Buffer>} */
  const found = new Map();
  if (!all.length) return found;
  const input = all.join("\n") + "\n";
  const bytes = gitBytes(dir, ["cat-file", "--batch"], { input });
  let at = 0;
  for (const id of all) {
    const end = bytes.indexOf("\n", at);
    const size = Number(bytes.toString("latin1", at, end).split(" ")[2]);
    if (!Number.isInteger(size)) throw new Error(`Git does not have ${id}`);
    found.set(id, bytes.subarray(end + 1, end + 1 + size));
    at = end + 2 + size;
  }
  return found;
}

/**
 * One file that both sides changed, each in its own way.
 * @param {string} dir
 * @param {Change} mine
 * @param {Change} branch
 * @param {Map<string, Buffer>} contents
 * @param {(record: string) => "mine" | "branch" | null} keep
 */
function together(dir, mine, branch, contents, keep) {
  const name = nameOf(mine.file);
  const ids = { base: mine.was, mine: mine.id, branch: branch.id };
  // Only words can be put together. Of anything else the ids say whether it is the same, and "#" that it is no JSON.
  const plain = [ids.base, ids.mine, ids.branch].every((id) => {
    const bytes = contents.get(id);
    return isNone(id) || (bytes && Buffer.from(bytes.toString()).equals(bytes));
  });
  const textOf = (/** @type {string} */ id) =>
    isNone(id) ? null : plain ? String(contents.get(id)) : `#${id}`;
  const sides = {
    base: textOf(ids.base),
    mine: textOf(ids.mine),
    branch: textOf(ids.branch),
  };
  const { text, clashes } = mergeFile(name, sides, keep);
  const id =
    text === sides.branch
      ? ids.branch
      : text === sides.mine
        ? ids.mine
        : mapGit(dir, ["hash-object", "-w", "--stdin"], { input: text ?? "" });
  // It is the kind of file that the side it is from has; whether it can be run may be a change of the other one.
  const [side, other] =
    id === ids.mine && id !== ids.branch ? [mine, branch] : [branch, mine];
  const files = [side.mode, other.mode, mine.wasMode];
  const run = files.every((m) => /^100/.test(m)) && side.mode === mine.wasMode;
  return {
    entry: { mode: run ? other.mode : side.mode, id, file: mine.file },
    clashes: clashes.map((record) => ({ file: name, record })),
  };
}

/** What `doctor` finds in a tree. @param {string} dir @param {string} tree */
function problemsOf(dir, tree) {
  const own = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-merge-")),
  );
  const at = path.join(own, MAP_DIR);
  /** @type {string[]} */
  let found;
  try {
    unpackTree(dir, tree, at, (f) => !f.path.startsWith("tool/"));
    found = doctor(loadConfig(path.join(at, "config.json")));
  } catch (e) {
    found = [words(e)];
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
  return found.map((text) => text.replaceAll(at + path.sep, ""));
}

/** A problem without its place in a list, which a merge moves. @param {string} text */
const placeless = (text) => text.replace(/\[\d+\]/g, "[]");

/**
 * What is wrong with a merged tree that is wrong on neither side.
 * @param {string} dir
 * @param {string} tree
 * @param {string[]} sides
 */
function newProblems(dir, tree, sides) {
  // It is one of the two as it was.
  if (sides.some((side) => idOf(dir, `${side}^{tree}`) === tree)) return [];
  const found = problemsOf(dir, tree);
  if (!found.length) return [];
  const old = new Set(
    sides.flatMap((side) => problemsOf(dir, side)).map(placeless),
  );
  return found.filter((text) => !old.has(placeless(text)));
}

/** @typedef {{ base: string, mine: string, branch: string }} Sides  base: the commit both go on from */

/**
 * Two commits as one tree. Where both changed a record it is the branch's and named in `clashes`, unless `keep` says
 * whose it is.
 * @param {string} dir
 * @param {Sides} sides
 * @param {Choose} [keep]
 * @returns {{ tree: string, clashes: Clash[] }}
 */
export function mergeFiles(dir, { base, mine, branch }, keep = () => null) {
  const theirs = new Map(
    changes(dir, "diff-tree", base, branch).map((c) => [c.file, c]),
  );
  /** @type {Array<Pick<Change, "mode" | "id" | "file">>} */
  const entries = [];
  /** @type {Array<[Change, Change]>} */
  const both = [];
  for (const c of changes(dir, "diff-tree", base, mine)) {
    const other = theirs.get(c.file);
    if (!other) entries.push(c);
    else if (other.id !== c.id || other.mode !== c.mode) both.push([c, other]);
  }
  const contents = contentsOf(
    dir,
    both
      .filter(([c]) => !isCopy(nameOf(c.file)))
      .flatMap(([c, other]) => [c.was, c.id, other.id])
      .filter((id) => !isNone(id)),
  );
  /** @type {Clash[]} */
  const clashes = [];
  for (const [c, other] of both) {
    const one = together(dir, c, other, contents, (record) =>
      keep(nameOf(c.file), record),
    );
    entries.push(one.entry);
    clashes.push(...one.clashes);
  }
  // Removals first: a folder can take the place of a file.
  entries.sort((a, b) => Number(isNone(b.id)) - Number(isNone(a.id)));
  const tree = withIndex((_, env) => {
    mapGit(dir, ["read-tree", branch], { env });
    if (entries.length)
      mapGit(dir, ["update-index", "-z", "--index-info"], {
        env,
        input: Buffer.from(
          entries
            .map(({ mode, id, file }) => `${mode} ${id}\t${file}\0`)
            .join(""),
          "latin1",
        ),
      });
    return mapGit(dir, ["write-tree"], { env });
  });
  // Git makes room for a file without a word: all of a folder of that name would go.
  const known = new Set(entries.map((c) => c.file));
  const lost = changes(dir, "diff-tree", branch, tree)
    .map((c) => c.file)
    .filter((file) => !known.has(file));
  if (lost.length)
    throw new Error(
      `${several(lost.map(nameOf))} is in the way of a file or a folder of the same name`,
    );
  return { tree, clashes };
}

/**
 * Whether later files of a folder still have all that an earlier commit of it changed. They do, unless a person took
 * something out again; a record that was edited once more is there.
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
    return mergeFiles(dir, sides).tree === tree;
  } catch {
    return false; // a file has the name of a folder now
  }
}

/**
 * The same as `mergeFiles`, and whether what comes out is a good map.
 * @param {string} dir
 * @param {Sides} sides
 * @param {Choose} [keep]
 * @returns {{ tree: string, clashes: Clash[], problems: string[] }}  problems: what `doctor` finds in it and in neither
 *   side; not looked for while there are clashes
 */
export function mergeCommits(dir, sides, keep) {
  const { tree, clashes } = mergeFiles(dir, sides, keep);
  const problems = clashes.length
    ? []
    : newProblems(dir, tree, [sides.mine, sides.branch]);
  return { tree, clashes, problems };
}
