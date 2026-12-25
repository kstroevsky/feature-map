// Random pairs of edits of one map, of different records and, when asked, of the same ones too, for the tests of the merge
// and of saving.
import { featureRowsJson } from "../../lib/layout.mjs";
import { bindingKey } from "../../lib/map/merge-records.mjs";

const WORDS = ["звук", "темп", "такт", "слой", "грув", "ёлка", "щётка"];

/** A small seeded generator (mulberry32): a failing pair is found again by its seed. */
function seeded(seed) {
  let a = seed >>> 0;
  return (/** @type {number} */ n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/**
 * How each file is made from its records, and read back as records by name. The tool leaves only `b3` of an id like
 * `звук-b3`, and those are different too: the merged map is a good one.
 */
export const KINDS = {
  "plan/app.json": {
    make: (id, note) => ({ state: "partial", note, by: id }),
    name: (r) => r.by,
    write: (list) =>
      JSON.stringify(
        { features: Object.fromEntries(list.map((r) => [r.by, r])) },
        null,
        1,
      ) + "\n",
    read: (text) => new Map(Object.entries(JSON.parse(text).features)),
  },
  "product/features.json": {
    make: (id, name) => ({ id, name }),
    name: (r) => r.id,
    write: featureRowsJson,
    read: (text) => new Map(JSON.parse(text).map((r) => [r.id, r])),
  },
  "bindings/bindings.json": {
    make: (id, label) => ({
      canvas: "холст",
      file: id + ".dc.html",
      find: { tag: "button", nth: 1 },
      label,
    }),
    name: bindingKey,
    write: (rules) => JSON.stringify({ rules }, null, 1) + "\n",
    read: (text) =>
      new Map(JSON.parse(text).rules.map((r) => [bindingKey(r), r])),
  },
};

/**
 * One base and two edits of it, 1–20 changes, additions and removals a side, never of one record on both.
 * `expected` is every record the merge must hold, by name.
 * @param {keyof typeof KINDS} file @param {number} seed
 * @param {number} [shared]  how many records both sides change besides, each in its own way, or one removes: `both` has
 *   what each of them says, by name (undefined: removed), and `expected` the branch's
 */
export function randomPair(file, seed, shared = 0) {
  const kind = KINDS[file],
    next = seeded(seed),
    word = () => WORDS[next(WORDS.length)];
  const base = Array.from({ length: 45 }, (_, i) =>
    kind.make(`${word()}-b${i}`, word()),
  );
  const free = base.slice(),
    expected = new Map(base.map((r) => [kind.name(r), r]));
  /** @param {object} old @param {string} who */
  const edited = (old, who) => {
    const key = "note" in old ? "note" : "name" in old ? "name" : "label";
    return { ...old, [key]: `${who}: ${word()}` };
  };
  const side = (/** @type {string} */ who, /** @type {string} */ tag) => {
    const list = base.slice();
    for (let i = 1 + next(20); i > 0; i--) {
      const what = next(5);
      if (what < 2) {
        const r = kind.make(`${who}-${word()}-${tag}${i}`, word());
        list.splice(next(list.length + 1), 0, r);
        expected.set(kind.name(r), r);
        continue;
      }
      const [old] = free.splice(next(free.length), 1);
      const at = list.indexOf(old);
      if (what === 2) {
        list.splice(at, 1);
        expected.delete(kind.name(old));
      } else {
        list[at] = edited(old, who);
        expected.set(kind.name(old), list[at]);
      }
    }
    return list;
  };
  const mine = side("моё", "m"),
    branch = side("ветка", "t");
  /** @type {Map<string, { mine: unknown, branch: unknown }>} */
  const both = new Map();
  for (let i = 0; i < shared && free.length; i++) {
    const [old] = free.splice(next(free.length), 1),
      name = kind.name(old),
      gone = next(4); // 0: mine removes it, 1: the branch does
    /** @param {object[]} list @param {string} who @param {boolean} removes */
    const change = (list, who, removes) => {
      const to = removes ? [] : [edited(old, who)];
      list.splice(list.indexOf(old), 1, ...to);
      return to[0];
    };
    const says = {
      mine: change(mine, "моё", gone === 0),
      branch: change(branch, "ветка", gone === 1),
    };
    both.set(name, says);
    if (says.branch) expected.set(name, says.branch);
    else expected.delete(name);
  }
  return {
    base: kind.write(base),
    mine: kind.write(mine),
    branch: kind.write(branch),
    expected,
    both,
  };
}
