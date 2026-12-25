// @ts-check
// feature-bind · What the records of the map's files are called, for merging them: a file's text read into named ones.

/**
 * Records that stand together, by key: a list, whose order is part of it, or the keys of an object.
 * @typedef {{ list: boolean, prefix: string, records: Map<string, unknown> }} Group
 */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
export const isObject = (v) =>
  !!v && typeof v === "object" && !Array.isArray(v);

/** A value's content as text, the same whatever the order of an object's keys. @param {unknown} v @returns {string} */
export function content(v) {
  if (v === undefined) return "";
  if (Array.isArray(v)) return "[" + v.map(content).join(",") + "]";
  if (!isObject(v)) return JSON.stringify(v);
  const keys = Object.keys(v).sort();
  return (
    "{" +
    keys.map((k) => JSON.stringify(k) + ":" + content(v[k])).join(",") +
    "}"
  );
}

/** What a binding rule points at, which is what makes it that rule. @param {object} rule @returns {string} */
export function bindingKey(rule) {
  const r = /** @type {Record<string, unknown>} */ (rule);
  // A script rule's place is `after`. `view`, like `label`, is what a rule says, and can be edited.
  const place = ["canvas", "file", "find", "live", "after"]
    .filter((k) => r[k] !== undefined)
    .map((k) => [k, r[k]]);
  // `evidence --bind` keeps rules of its own beside a person's on the same element.
  if (String(r.note ?? "").startsWith("evidence: "))
    place.push(["evidence", true]);
  return content(Object.fromEntries(place));
}

/** A list's items by name, or null when one has none or two share one. */
export function listed(
  /** @type {unknown} */ value,
  /** @type {(item: Record<string, unknown>) => unknown} */ nameOf,
) {
  if (!Array.isArray(value)) return null;
  /** @type {Map<string, unknown>} */
  const out = new Map();
  for (const item of value) {
    const name = isObject(item) ? nameOf(item) : undefined;
    if ((typeof name !== "string" || !name) && typeof name !== "number")
      return null;
    if (out.has(String(name))) return null;
    out.set(String(name), item);
  }
  return out;
}

/**
 * The records under one top-level key, when the file has them there.
 * @param {string} file @param {string} key @param {unknown} value @returns {Group | null}
 */
export function inside(file, key, value) {
  const keyed = (/** @type {string} */ prefix) =>
    isObject(value)
      ? { list: false, prefix, records: new Map(Object.entries(value)) }
      : null;
  const list = (
    /** @type {string} */ prefix,
    /** @type {(item: Record<string, unknown>) => unknown} */ nameOf,
  ) => {
    const records = listed(value, nameOf);
    return records && { list: true, prefix, records };
  };
  if (file === "plan/app.json" && key === "features") return keyed("");
  if (file === "bindings/bindings.json" && key === "rules")
    return list("", bindingKey);
  if (file === "plan/coverage.json") return keyed(key + ":");
  if (file !== "log/changelog.json") return null;
  if (key === "entries") return list("entries:", (e) => e.at);
  return ["prints", "rows", "boards", "marks", "notes"].includes(key)
    ? keyed(key + ":")
    : null;
}

/** How many keys the objects of a parsed value have, all together. @param {unknown} v @returns {number} */
function keysIn(v) {
  if (!v || typeof v !== "object") return 0;
  return Object.values(v).reduce(
    (n, x) => n + keysIn(x),
    Array.isArray(v) ? 0 : Object.keys(v).length,
  );
}

// Every string of a JSON text in turn, so that nothing inside one is read as another; a colon after it makes it a key.
const STRING = /"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?/g;

/**
 * The value of a JSON text; undefined when it is not JSON, or repeats a key, of which `JSON.parse` would keep only the
 * last without a word.
 * @param {string} text @returns {unknown}
 */
export function parsed(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  let keys = 0;
  for (const [, colon] of text.matchAll(STRING)) if (colon) keys++;
  return keys === keysIn(value) ? value : undefined;
}
