// @ts-check
// feature-bind · Two saves of one file of the map put together record by record, never by line: Git would join two
// people's edits of one answer into an answer nobody gave. Text in, text out; no files and no Git here.
import { featureRowsJson } from "../layout.mjs";
import {
  bindingKey,
  content,
  inside,
  isObject,
  listed,
  parsed,
} from "./record-names.mjs";

export { bindingKey };

/** @typedef {import("./record-names.mjs").Group} Group */

/** @typedef {{ base: string | null, mine: string | null, branch: string | null }} Sides  null: no such file */
/** @typedef {(record: string) => "mine" | "branch" | null} Keep */

// Written by the tool itself from what else is there: nobody is asked which of two of them to keep.
// A folder under log/ (app-ui/, history/) holds data, which can clash; when a board was replaced is only a time.
export const isGenerated = (/** @type {string} */ file) =>
  /^log\/([^/]+|history\/[^/]+\/\.meta)\.json$/.test(file) ||
  [
    "FEATURES.md",
    "DESIGNS.md",
    "decisions/snapshot.json",
    "bindings/fixes.json",
  ].includes(file);

/** Copies, not records: a design and the tool keep their bytes. */
export const isCopy = (/** @type {string} */ file) =>
  /^(design|tool)\//.test(file) || !file.endsWith(".json");

/**
 * The order of the merged records: the branch's, or mine's when only mine moved a list's records about. What only
 * the other side has goes after the nearest record before it there.
 * @param {boolean} list @param {string[]} base @param {string[]} mine @param {string[]} branch
 * @param {Map<string, unknown>} result
 * @returns {string[]}
 */
function ordered(list, base, mine, branch, result) {
  const moved = (/** @type {string[]} */ side) => {
    const was = new Set(base),
      is = new Set(side);
    return (
      content(side.filter((k) => was.has(k))) !==
      content(base.filter((k) => is.has(k)))
    );
  };
  const [first, second] =
    list && moved(mine) && !moved(branch) ? [mine, branch] : [branch, mine];
  const out = first.filter((k) => result.has(k));
  const placed = new Set(out);
  let after = -1;
  for (const k of second) {
    if (!result.has(k)) continue;
    if (placed.has(k)) after = out.indexOf(k);
    else {
      out.splice(++after, 0, k);
      placed.add(k);
    }
  }
  return out;
}

/**
 * One group of records from three. `one` decides a record; undefined is a record that is not there.
 * @param {boolean} list
 * @param {Array<Map<string, unknown>>} sides  base, mine, branch
 * @param {(key: string, base: unknown, mine: unknown, branch: unknown) => unknown} one
 * @returns {Array<[string, unknown]>}
 */
function mergeGroup(list, [base, mine, branch], one) {
  /** @type {Map<string, unknown>} */
  const result = new Map();
  for (const key of new Set([
    ...branch.keys(),
    ...mine.keys(),
    ...base.keys(),
  ])) {
    const value = one(key, base.get(key), mine.get(key), branch.get(key));
    if (value !== undefined) result.set(key, value);
  }
  const keys = ordered(
    list,
    [...base.keys()],
    [...mine.keys()],
    [...branch.keys()],
    result,
  );
  return keys.map((k) => [k, result.get(k)]);
}

/**
 * The records of three parsed sides merged, or null when the file can only be taken whole.
 * @param {string} file
 * @param {unknown[]} values  base (undefined: there was no file), mine, branch
 * @param {(name: string, base: unknown, mine: unknown, branch: unknown) => unknown} pick
 * @returns {{ value: unknown } | null}
 */
function mergeRecords(file, values, pick) {
  const there = values.filter((v) => v !== undefined);
  if (file === "product/features.json" || /^plan\/[^/]+$/.test(file))
    if (there.every(Array.isArray)) {
      const maps = values.map((v) =>
        v === undefined ? new Map() : listed(v, (item) => item.id),
      );
      if (maps.some((m) => !m)) return null;
      const merged = mergeGroup(
        true,
        /** @type {Array<Map<string, unknown>>} */ (maps),
        pick,
      );
      return { value: merged.map(([, v]) => v) };
    }
  if (!there.every(isObject)) return null;
  const tops = values.map(
    (v) => new Map(isObject(v) ? Object.entries(v) : undefined),
  );
  const keys = new Set(tops.flatMap((t) => [...t.keys()]));
  // A key holds records only if it does so on every side that has it.
  /** @type {Map<string, Array<Group | null>>} */
  const groups = new Map();
  for (const key of keys) {
    const sides = tops.map((t) =>
      t.has(key) ? inside(file, key, t.get(key)) : null,
    );
    if (tops.every((t, i) => !t.has(key) || sides[i])) groups.set(key, sides);
  }
  // A key that is a record itself is named by the key, unless an entry inside another has that name.
  const taken = new Set([""]);
  for (const sides of groups.values())
    for (const group of sides)
      for (const k of group?.records.keys() ?? []) taken.add(group?.prefix + k);
  const nameOf = (/** @type {string} */ key) => {
    let name = key;
    while (taken.has(name)) name = "key:" + name;
    return name;
  };
  const merged = mergeGroup(
    false,
    /** @type {Array<Map<string, unknown>>} */ (tops),
    (key, base, mine, branch) => {
      const sides = groups.get(key);
      if (!sides) return pick(nameOf(key), base, mine, branch);
      const some = /** @type {Group} */ (sides.find(Boolean));
      const records = mergeGroup(
        some.list,
        sides.map((g) => g?.records ?? new Map()),
        (k, b, m, br) => pick(some.prefix + k, b, m, br),
      );
      // A side removed the whole key and nothing in it is left.
      const removed = mine === undefined || branch === undefined;
      if (!records.length && base !== undefined && removed) return undefined;
      return some.list
        ? records.map(([, v]) => v)
        : Object.fromEntries(records);
    },
  );
  return { value: Object.fromEntries(merged) };
}

/** A merged value in the form of its file. */
function written(
  /** @type {string} */ file,
  /** @type {unknown} */ value,
  /** @type {string[]} */ texts,
) {
  if (file === "product/features.json" && Array.isArray(value))
    return featureRowsJson(value);
  // The branch's indentation; an empty `{}` or `[]` shows none, so then the next side's.
  const shows = texts.find((t) => !/^\s*(\{\s*\}|\[\s*\])\s*$/.test(t));
  const indent = shows === undefined ? " " : /\n([ \t]+)/.exec(shows)?.[1];
  return (
    JSON.stringify(value, null, indent) + (texts[0].endsWith("\n") ? "\n" : "")
  );
}

/** Whether two versions of a file say the same. @param {string} file @param {string | null} a @param {string | null} b */
function sameText(file, a, b) {
  if (a === b) return true;
  if (isCopy(file) || a === null || b === null) return false;
  const [x, y] = [parsed(a), parsed(b)];
  return x !== undefined && content(x) === content(y);
}

/**
 * Which records are the same in two versions of a file, by the name that `mergeFile` gave them; "" is the whole file.
 * One that is in neither is the same, and so is one that cannot be told.
 * @param {string} file
 * @param {string | null} a
 * @param {string | null} b
 * @returns {(record: string) => boolean}
 */
export function sameIn(file, a, b) {
  if (sameText(file, a, b)) return () => true;
  const [x, y] = [a, b].map((t) => (t === null ? undefined : parsed(t)));
  /** @type {Map<string, boolean>} */
  const same = new Map();
  mergeRecords(file, [x, y, y], (name, was, is) => {
    same.set(name, content(was) === content(is));
    return is;
  });
  return (record) => record !== "" && (same.get(record) ?? true);
}

/**
 * One file from the version both sides started from, this checkout's and the branch's. A record one side changed
 * is taken; one both changed is the branch's and is named in `clashes`, unless `keep` says whose.
 * @param {string} file  relative to the map's folder, with `/`
 * @param {Sides} sides
 * @param {Keep} [keep]
 * @returns {{ text: string | null, clashes: string[] }}
 */
export function mergeFile(file, { base, mine, branch }, keep = () => null) {
  if (mine === branch || mine === base) return { text: branch, clashes: [] };
  if (branch === base) return { text: mine, clashes: [] };

  /** @type {Set<string>} */
  const clashes = new Set();
  /** Whose version of a record stands, when the two differ and neither is the old one. */
  const settle = (/** @type {string} */ name) => {
    if (isGenerated(file)) return "branch";
    const side = keep(name);
    if (!side) clashes.add(name);
    return side ?? "branch";
  };
  const done = (/** @type {string | null} */ text) => ({
    text,
    clashes: [...clashes],
  });

  const same = (
    /** @type {string | null} */ a,
    /** @type {string | null} */ b,
  ) => sameText(file, a, b);
  const whole = () => {
    if (same(mine, branch) || same(mine, base)) return done(branch);
    if (same(branch, base)) return done(mine);
    return done(settle("") === "mine" ? mine : branch);
  };
  if (isCopy(file) || mine === null || branch === null) return whole();

  const values = [base, mine, branch].map((t) =>
    t === null ? undefined : parsed(t),
  );
  if (values.some((v, i) => v === undefined && (i > 0 || base !== null)))
    return whole();
  const merged = mergeRecords(file, values, (name, was, m, b) => {
    const [x, y, z] = [content(was), content(m), content(b)];
    if (y === z || y === x) return b;
    if (z === x) return m;
    return settle(name) === "mine" ? m : b;
  });
  if (!merged) return whole();
  // Only a real mixture is written anew.
  const result = content(merged.value);
  if (result === content(values[2])) return done(branch);
  if (result === content(values[1])) return done(mine);
  return done(written(file, merged.value, [branch, mine]));
}
