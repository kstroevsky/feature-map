// @ts-check
// Numbers: a feature that promises "from 0 to 100" matches the app by its words even where the slider goes to 200.
// This reads the limits of the control beside each place a feature was found, and compares them with the list's.

import fs from "node:fs";

/** @typedef {import("./app.mjs").SourceFile} SourceFile */
/** @typedef {import("./app.mjs").AppHit} AppHit */
/** @typedef {[number, number]} Range */
/** @typedef {{ path: string, line: number, range: Range }} Control */
/**
 * @typedef {object} Limit
 * @property {Range} says  what the list promises
 * @property {"match" | "differ" | "unseen"} how  unseen: no control with limits stands beside the feature's places
 * @property {Range} [app]  what the app's control allows
 * @property {string} [path]
 * @property {number} [line]
 */

/** How far from a feature's words its control may be: a label stands just above it, or is one of its properties. */
const BELOW = 16,
  ABOVE = 5;
/** Lines between the two limits of one control. */
const APART = 4;

const NUM = "[−–-]?\\d[\\d_  ]*(?:[.,]\\d+)?";
const SAYS = [
  // "от 0 до 100", "from −20 to +20", "between 1 and 5"
  new RegExp(
    `(?:^|[^\\p{L}])(?:от|с|from|between)\\s+\\+?(${NUM})\\s*%?\\s+(?:до|по|to|and)\\s+\\+?(${NUM})`,
    "giu",
  ),
  // "40–250": a dash made for ranges, or a hyphen between numbers that are not a date, a code or a version
  new RegExp(
    `(?<![\\p{L}\\p{N}.,/:#-])(${NUM})\\s*(?:–|—|…|\\.\\.\\.?)\\s*\\+?(${NUM})(?![\\p{L}\\p{N}/:-]*[-/:]\\d)`,
    "gu",
  ),
  /(?<![\p{L}\p{N}.,/:#-])(\d{1,3})-(\d{1,4})(?![\p{N}\p{L}/:.-])/gu,
];

/** @param {string} s */
const number = (s) =>
  Number(s.replace(/[−–]/g, "-").replace(/[_  ]/g, "").replace(",", "."));

/** The ranges a description promises. @param {string} text @returns {Range[]} */
export function rangesIn(text) {
  /** @type {Map<string, Range>} */
  const out = new Map();
  for (const re of SAYS)
    for (const m of text.matchAll(re)) {
      const a = number(m[1]),
        b = number(m[2]);
      if (Number.isFinite(a) && Number.isFinite(b) && a < b)
        out.set(a + ":" + b, [a, b]);
    }
  return [...out.values()];
}

/** `const VOLUME_MAX = 200` anywhere in the app; a name with two values says nothing. @param {Iterable<string>} sources */
export function constantsIn(sources) {
  /** @type {Map<string, number>} */
  const out = new Map();
  /** @type {Set<string>} */
  const twice = new Set();
  for (const src of sources)
    for (const m of src.matchAll(
      /\b(?:const|let|val|var|static|final)\s+(?:(?:val|let|int|double|float|Int|Double|Float|number)\s+)*([A-Za-z_]\w*)\s*(?::\s*\w+\s*)?=\s*(-?\d[\d_]*(?:\.\d+)?)f?\s*(?:;|,|$|as\b|\/\/)/gm,
    )) {
      const v = number(m[2]);
      if (out.has(m[1]) && out.get(m[1]) !== v) twice.add(m[1]);
      out.set(m[1], v);
    }
  for (const name of twice) out.delete(name);
  return out;
}

const VALUE = "(-?[\\w.]+)";
const ONE = new RegExp(
  `\\b(min|max|minimum|maximum|minValue|maxValue|minimumValue|maximumValue)\\s*(?:=\\s*\\{|=\\s*"|:|=)\\s*${VALUE}\\s*["},;)\\n]`,
  "g",
);
const PAIR = [
  // clamp(value, 40, 250)
  new RegExp(
    `\\b\\w*[cC]lamp\\w*\\([^,()]+(?:\\([^()]*\\))?,\\s*${VALUE}\\s*,\\s*${VALUE}\\s*\\)`,
    "g",
  ),
  // Math.min(250, Math.max(40, …)) and the other way round
  new RegExp(
    `\\bmax\\(\\s*${VALUE}\\s*,\\s*(?:Math\\.)?min\\(\\s*${VALUE}\\s*,`,
    "g",
  ),
  new RegExp(
    `\\bmin\\(\\s*${VALUE}\\s*,\\s*(?:Math\\.)?max\\(\\s*${VALUE}\\s*,`,
    "g",
  ),
  // Swift `in: 0...100`, Kotlin `0f..100f`
  /(?<![\w.])(-?\d[\d.]*?)f?\.\.\.?<?(-?\d[\d.]*)f?\b/g,
];

/**
 * The limits a file's controls state.
 * @param {string} src
 * @param {string} path
 * @param {Map<string, number>} constants
 * @returns {Control[]}
 */
export function controlsIn(src, path, constants) {
  /** @param {string} s */
  const value = (s) =>
    /^-?\d/.test(s)
      ? number(s.replace(/f$/, ""))
      : constants.get(s.replace(/^.*\./, ""));
  /** @param {number} at */
  const lineAt = (at) => src.slice(0, at).split("\n").length;
  /** @type {Control[]} */
  const out = [];
  /** @param {number | undefined} a @param {number | undefined} b @param {number} line */
  const add = (a, b, line) => {
    if (a === undefined || b === undefined || a === b) return;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    out.push({ path, line, range: [Math.min(a, b), Math.max(a, b)] });
  };
  /** @type {{ low: boolean, v: number | undefined, line: number } | null} */
  let last = null;
  for (const m of src.matchAll(ONE)) {
    const now = {
      low: m[1].startsWith("min"),
      v: value(m[2]),
      line: lineAt(m.index),
    };
    if (last && last.low !== now.low && now.line - last.line <= APART) {
      add(last.v, now.v, last.line);
      last = null;
    } else last = now;
  }
  for (const re of PAIR)
    for (const m of src.matchAll(re))
      add(value(m[1]), value(m[2]), lineAt(m.index));
  return out;
}

/** 0–1 in the code is 0–100 on the screen. @param {Range} says @param {Range} app */
const same = (says, app) =>
  [1, 100].some((by) => says.every((v, i) => Math.abs(v - app[i] * by) < 1e-9));

/**
 * Compares the ranges in each feature's words with the controls beside the places it was found.
 * @param {Array<{ id: string, name: string, desc?: string }>} features
 * @param {(id: string) => Array<{ path: string, line: number }>} placesOf
 * @param {SourceFile[]} files
 * @returns {Map<string, Limit[]>}
 */
export function compareLimits(features, placesOf, files) {
  const promised = features.flatMap((f) => {
    const says = rangesIn([f.name, f.desc].filter(Boolean).join(" · "));
    return says.length ? [{ id: f.id, says }] : [];
  });
  /** @type {Map<string, Limit[]>} */
  const out = new Map();
  if (!promised.length) return out;
  /** @type {Map<string, string>} */
  const text = new Map();
  for (const f of files)
    if (f.kind === "source") text.set(f.path, fs.readFileSync(f.abs, "utf8"));
  const constants = constantsIn(text.values());
  /** @type {Map<string, Control[]>} */
  const cache = new Map();
  /** @param {string} path */
  const controls = (path) => {
    let list = cache.get(path);
    if (!list)
      cache.set(
        path,
        (list = controlsIn(text.get(path) || "", path, constants)),
      );
    return list;
  };
  for (const { id, says } of promised) {
    const near = placesOf(id)
      .filter((p) => p.line && text.has(p.path))
      .flatMap((p) =>
        controls(p.path)
          .map((c) => ({ c, d: c.line - p.line }))
          .filter(({ d }) => d <= BELOW && d >= -ABOVE)
          .map(({ c, d }) => ({ c, d: d < 0 ? -d * 3 : d })),
      )
      .sort((a, b) => a.d - b.d)
      .map(({ c }) => c);
    out.set(
      id,
      says.map((range) => {
        const hit = near.find((c) => same(range, c.range));
        // Another promise of this feature may be what the nearest control is about.
        const other =
          hit ||
          near.find((c) => !says.some((r) => r !== range && same(r, c.range)));
        return other
          ? {
              says: range,
              how: hit ? "match" : "differ",
              app: other.range,
              path: other.path,
              line: other.line,
            }
          : { says: range, how: "unseen" };
      }),
    );
  }
  return out;
}

/** @param {Range} r */
const shown = (r) => `${r[0]}–${r[1]}`.replace(/-/g, "−");
/** @param {Limit} l */
export const limitText = (l) =>
  l.how === "unseen"
    ? `the list says ${shown(l.says)}, and no control beside it states its limits`
    : `the list says ${shown(l.says)}, the app's control at ${l.path}:${l.line} goes ${shown(/** @type {Range} */ (l.app))}`;
