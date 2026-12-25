// Two saves of the map's files put together record by record.
// Run: node --test tool/test/merge-records.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { featureRowsJson } from "../lib/layout.mjs";
import { bindingKey, mergeFile, sameIn } from "../lib/map/merge-records.mjs";
import { KINDS, randomPair } from "./helpers/random-edits.mjs";

const json = (value, indent = 1) => JSON.stringify(value, null, indent) + "\n";
const note = (text) => ({ state: "partial", note: text, by: "claude" });
const FEATURES = {
  "ed-01": note("a"),
  "ed-02": note("b"),
  "ed-15": note("base"),
};
const app = (features, rest = {}) => json({ $schema: "s", features, ...rest });
const base = app(FEATURES);
const with_ = (id, value) => app({ ...FEATURES, [id]: value });
const without = (id) => {
  const { [id]: _, ...rest } = FEATURES;
  return app(rest);
};
const noteChanged = with_("ed-15", { ...FEATURES["ed-15"], note: "mine" });
const byChanged = with_("ed-15", { ...FEATURES["ed-15"], by: "anna" });

const row = (id, name = id) => ({ id, name });
const rows = (...list) =>
  featureRowsJson(list.map((r) => (typeof r === "string" ? row(r) : r)));
const ids = (text) => JSON.parse(text).map((r) => r.id);

test("each side's records are kept", () => {
  const r = mergeFile("plan/app.json", {
    base,
    mine: with_("a", 1),
    branch: with_("b", 2),
  });
  assert.deepEqual(
    [r.clashes, JSON.parse(r.text).features.a, JSON.parse(r.text).features.b],
    [[], 1, 2],
  );
});

test("two edits of one record stop, even in different fields; nothing is mixed", () => {
  const r = mergeFile("plan/app.json", {
    base,
    mine: noteChanged,
    branch: byChanged,
  });
  assert.deepEqual(r.clashes, ["ed-15"]);
  assert.equal(r.text, byChanged);
});

test("removed on one side and changed on the other stops; removed on both is removed", () => {
  const one = mergeFile("plan/app.json", {
    base,
    mine: without("ed-15"),
    branch: noteChanged,
  });
  assert.deepEqual(one.clashes, ["ed-15"]);
  const both = mergeFile("plan/app.json", {
    base,
    mine: without("ed-15"),
    branch: without("ed-15"),
  });
  assert.equal("ed-15" in JSON.parse(both.text).features, false);
});

test("a new feature stands where its side put it, and the file keeps its form", () => {
  const r = mergeFile("product/features.json", {
    base: rows("ed-01", "ed-02", "ed-03"),
    mine: rows("ed-01", "ed-02", "x", "ed-03"),
    branch: rows("ed-01", "ed-02", "ed-03", "y"),
  });
  assert.deepEqual(ids(r.text), ["ed-01", "ed-02", "x", "ed-03", "y"]);
  assert.equal(r.text, featureRowsJson(JSON.parse(r.text)));
});

test("an order only mine changed is taken; otherwise the branch's order stands", () => {
  const three = rows("a", "b", "c");
  const moved = mergeFile("product/features.json", {
    base: three,
    mine: rows("c", "a", "b"),
    branch: rows("a", "b", "c", "d"),
  });
  assert.deepEqual(ids(moved.text), ["c", "d", "a", "b"]);
  const both = mergeFile("product/features.json", {
    base: three,
    mine: rows("c", "a", "b"),
    branch: rows("b", "a", "c"),
  });
  assert.deepEqual(ids(both.text), ["b", "a", "c"]);
});

test("merged records that equal one side's are that side's text, byte for byte", () => {
  const branch = '{"features":{"a":1,"b":2}}\n';
  const mine = '{\n    "features": { "b": 1, "a": 1 }\n}';
  const same = mergeFile("plan/app.json", {
    base: '{"features":{"a":1,"b":1}}',
    mine,
    branch,
  });
  assert.equal(same.text, branch);
  const only = mergeFile("plan/app.json", {
    base: '{"features":{"a":1,"b":1}}',
    mine: '{"features":{"a":2,"b":2}}',
    branch: '{\n "features": {"b":2,"a":1}\n}',
  });
  assert.equal(only.text, '{"features":{"a":2,"b":2}}');
});

const clashing = (file) => {
  if (file.endsWith(".md"))
    return { base: "base\n", mine: "mine\n", branch: "branch\n" };
  const at = (v) => json({ value: v });
  return { base: at("base"), mine: at("mine"), branch: at("branch") };
};

test("logs and generated files take the branch's record instead of stopping", () => {
  for (const f of [
    "FEATURES.md",
    "DESIGNS.md",
    "log/sync.json",
    "log/changelog.json",
    "decisions/snapshot.json",
    "bindings/fixes.json",
  ]) {
    const r = mergeFile(f, clashing(f));
    assert.deepEqual(r.clashes, []);
    assert.equal(r.text, clashing(f).branch);
  }
});

test("every log directly in log/ is generated; what is in a folder under it is data", () => {
  const sides = (a, b) => ({
    base: json({ score: 0, history: 0, checkedAt: "0" }),
    mine: json({ score: a, history: a, checkedAt: "0" }),
    branch: json({ score: b, history: 0, checkedAt: "0" }),
  });
  for (const f of ["areas", "designs", "checks", "journeys", "app"]) {
    const r = mergeFile(`log/${f}.json`, sides(1, 2));
    assert.deepEqual(r.clashes, [], f);
    assert.deepEqual(JSON.parse(r.text), {
      score: 2,
      history: 1,
      checkedAt: "0",
    });
  }
  const data = mergeFile("log/app-ui/screens.json", sides(1, 2));
  assert.deepEqual(data.clashes, ["score"]);
});

test("two entries of the build log both stay; one print changed twice is the branch's", () => {
  const log = (print, ...at) =>
    json({ prints: { "ed-01": print }, entries: at.map((a) => ({ at: a })) });
  const r = mergeFile("log/changelog.json", {
    base: log("0", "t1"),
    mine: log("1", "t1", "t2"),
    branch: log("2", "t1", "t3"),
  });
  assert.equal(r.text, log("2", "t1", "t2", "t3"));
});

test("a key of each part of the coverage and of the build log is a record", () => {
  const cover = (notes, map) => json({ notes, map });
  const sides = {
    base: cover({ "c/s1": 0 }, { "nt-09": 0 }),
    mine: cover({ "c/s1": 1 }, { "nt-09": 1 }),
    branch: cover({ "c/s1": 2, "c/s2": 2 }, { "nt-09": 0 }),
  };
  const r = mergeFile("plan/coverage.json", sides);
  assert.deepEqual(r.clashes, ["notes:c/s1"]);
  assert.equal(r.text, cover({ "c/s1": 2, "c/s2": 2 }, { "nt-09": 1 }));
});

const RULE = { canvas: "c", file: "Main.dc.html", find: { tag: "b", nth: 1 } };

test("a binding is known by where it points, not by what it binds", () => {
  const again = { find: { nth: 1, tag: "b" }, file: RULE.file, canvas: "c" };
  assert.equal(bindingKey({ ...again, feature: "x" }), bindingKey(RULE));
  for (const other of [{ live: true }, { file: "B.dc.html" }])
    assert.notEqual(bindingKey({ ...RULE, ...other }), bindingKey(RULE));
  const at = (feature) => json({ rules: [{ ...RULE, feature }] });
  const r = mergeFile("bindings/bindings.json", {
    base: at("a"),
    mine: at("b"),
    branch: at("c"),
  });
  assert.deepEqual(r.clashes, [bindingKey(RULE)]);
});

const rules = (...list) => json({ rules: list });

test("the view is what a rule says, not where it points: two views of one rule clash", () => {
  const at = (view) => rules({ ...RULE, view });
  const sides = {
    base: rules(RULE),
    mine: at("mixer"),
    branch: at("player"),
  };
  const r = mergeFile("bindings/bindings.json", sides);
  assert.deepEqual(r, { text: sides.branch, clashes: [bindingKey(RULE)] });
});

/** Both sides add something else beside two rules that share their place: every rule has a name, so all stay. */
const addBeside = (...pair) => {
  const more = (file) => ({ ...RULE, file, feature: file });
  const r = mergeFile("bindings/bindings.json", {
    base: rules(...pair),
    mine: rules(...pair, more("m.dc.html")),
    branch: rules(...pair, more("b.dc.html")),
  });
  assert.deepEqual(r.clashes, []);
  assert.equal(JSON.parse(r.text).rules.length, 4);
};

test("an evidence rule and a person's rule on one element are two rules", () => {
  const person = { ...RULE, feature: "a", note: "by hand" };
  const evidence = { ...RULE, feature: "b", note: "evidence: the list" };
  assert.notEqual(bindingKey(person), bindingKey(evidence));
  addBeside(person, evidence);
});

test("script rules are told apart by the place they add after", () => {
  const script = (after) => ({
    canvas: "c",
    file: RULE.file,
    after,
    insert: ' data-feature="a"',
  });
  assert.notEqual(bindingKey(script("<b")), bindingKey(script("<i")));
  addBeside(script("<b"), script("<i"));
});

const twins = {
  base: rows("a"),
  mine: rows("a", row("a", "twin")),
  branch: rows("a", "b"),
};

test("two entries with one id make the whole file one record", () => {
  assert.deepEqual(mergeFile("product/features.json", twins).clashes, [""]);
});

test("a list with an item that has no id is one record, in a file or under its key", () => {
  const flows = (...list) => json(list);
  const r = mergeFile("plan/flows.json", {
    base: flows({ id: "a" }),
    mine: flows({ id: "a" }, { title: "no id" }),
    branch: flows({ id: "a" }, { id: "b" }),
  });
  assert.deepEqual(r.clashes, [""]);
  const b = mergeFile("bindings/bindings.json", {
    base: rules(RULE),
    mine: rules(RULE, RULE),
    branch: rules(RULE, { ...RULE, live: true }),
  });
  assert.deepEqual(b.clashes, ["rules"]);
});

test("a side that does not parse, or has another shape, makes the file one record", () => {
  for (const mine of ['[{"id": "a",', "{}", "null"]) {
    const r = mergeFile("plan/flows.json", {
      base: json([{ id: "a" }]),
      mine,
      branch: json([{ id: "a" }, { id: "b" }]),
    });
    assert.deepEqual(r.clashes, [""]);
  }
});

test("a side that repeats a key is one record: nothing of it is dropped unseen", () => {
  const sides = {
    base: '{"a":{"n":"old"},"b":1}',
    mine: '{"a":{"n":"MINE"},"a":{"n":"old"},"b":1}',
    branch: '{"a":{"n":"old"},"b":2}',
  };
  assert.deepEqual(mergeFile("plan/app.json", sides), {
    text: sides.branch,
    clashes: [""],
  });
  assert.equal(
    mergeFile("plan/app.json", sides, () => "mine").text,
    sides.mine,
  );
  // Deep down, spelled two ways, on the branch or in the base.
  const deep = '{"features":{"x":{"note":1,"n\\u006fte":2}}}';
  const fine = (n) => `{"features":{"x":{"note":${n}}}}`;
  for (const [base, mine, branch] of [
    [fine(0), fine(3), deep],
    [deep, fine(3), fine(4)],
  ])
    assert.deepEqual(
      mergeFile("plan/app.json", { base, mine, branch }).clashes,
      [""],
    );
});

test("colons and quotes inside values and keys are not taken for keys", () => {
  const at = (a, b) => json({ 'q": "k': a, b, c: ['": ', "\\", { d: ":" }] });
  const r = mergeFile("plan/links.json", {
    base: at('x": 1', 0),
    mine: at('y": 2', 0),
    branch: at('x": 1', "\\"),
  });
  assert.deepEqual(r, { text: at('y": 2', "\\"), clashes: [] });
});

test("design copies and the tool keep their bytes and are never merged inside", () => {
  const sides = {
    base: '{"a":1,"b":1}',
    mine: '{"a":2,"b":1}',
    branch: '{"a":1,"b":2}',
  };
  for (const f of ["design/app/canvas.json", "tool/schemas/app.schema.json"]) {
    assert.deepEqual(mergeFile(f, sides), {
      text: sides.branch,
      clashes: [""],
    });
    assert.equal(mergeFile(f, sides, () => "mine").text, sides.mine);
    // Even a change of spacing is a change of a copy.
    const spaced = { ...sides, mine: '{"a": 1, "b": 1}' };
    assert.deepEqual(mergeFile(f, spaced).clashes, [""]);
  }
  const page = { base: "<p>", mine: "<p>", branch: "<p>new" };
  assert.equal(mergeFile("product/reference.html", page).text, "<p>new");
});

test("a file added on both sides is merged against an empty base", () => {
  const r = mergeFile("plan/flows.json", {
    base: null,
    mine: json([{ id: "a" }]),
    branch: json([{ id: "b" }]),
  });
  assert.deepEqual([r.clashes, ids(r.text)], [[], ["a", "b"]]);
});

test("a file removed on one side goes if the other left it alone, else stops", () => {
  const old = json({ a: 1, b: 1 }),
    changed = json({ a: 2, b: 1 });
  const gone = mergeFile("plan/links.json", {
    base: old,
    mine: null,
    branch: '{"b":1,"a":1}',
  });
  assert.deepEqual(gone, { text: null, clashes: [] });
  const sides = { base: old, mine: null, branch: changed };
  assert.deepEqual(mergeFile("plan/links.json", sides), {
    text: changed,
    clashes: [""],
  });
  assert.deepEqual(
    mergeFile("plan/links.json", sides, (r) => (r === "" ? "mine" : null)),
    { text: null, clashes: [] },
  );
});

test("a named record is kept as asked", () => {
  const s = { base, mine: noteChanged, branch: byChanged };
  const kept = mergeFile("plan/app.json", s, () => "mine");
  assert.equal(JSON.parse(kept.text).features["ed-15"].note, "mine");
  assert.deepEqual(kept.clashes, []);
  assert.deepEqual(mergeFile("plan/app.json", s, () => null).clashes, [
    "ed-15",
  ]);
});

test("other top-level keys are records, named apart from an entry of the same name", () => {
  const at = (schema, entry) =>
    json({ $schema: schema, features: { $schema: entry } });
  const r = mergeFile("plan/app.json", {
    base: at("0", 0),
    mine: at("1", 1),
    branch: at("2", 2),
  });
  assert.deepEqual(r.clashes, ["key:$schema", "$schema"]);
});

test("special names are plain names", () => {
  const at = (...names) =>
    `{"features":{${names.map((n) => `"${n}":{"note":"${n}"}`).join(",")}}}`;
  const r = mergeFile("plan/app.json", {
    base: at("constructor"),
    mine: at("constructor", "__proto__"),
    branch: at("constructor", "toString"),
  });
  assert.deepEqual(r.clashes, []);
  assert.deepEqual(Object.keys(JSON.parse(r.text).features).sort(), [
    "__proto__",
    "constructor",
    "toString",
  ]);
});

test("200 random pairs: every change of either side is there", () => {
  const files = Object.keys(KINDS);
  for (let seed = 1; seed <= 200; seed++) {
    const file = files[seed % files.length];
    const { expected, ...sides } = randomPair(file, seed);
    const r = mergeFile(file, sides);
    assert.deepEqual(r.clashes, [], `seed ${seed}`);
    assert.deepEqual(KINDS[file].read(r.text), expected, `seed ${seed}`);
  }
});

test("200 random pairs with records that both sides changed: each is named, and is whose it is said to be", () => {
  const files = Object.keys(KINDS);
  for (let seed = 1; seed <= 200; seed++) {
    const file = files[seed % files.length];
    const { expected, both, ...sides } = randomPair(file, seed, 1 + (seed % 4));
    const read = (keep) => {
      const r = mergeFile(file, sides, keep);
      return { ...r, records: KINDS[file].read(r.text) };
    };
    const names = [...both.keys()].sort();
    const open = read();
    assert.deepEqual(open.clashes.sort(), names, `seed ${seed}`);
    assert.deepEqual(open.records, expected, `seed ${seed}`);
    // By the same names: whether a record is the same in two versions.
    for (const name of names) {
      const same = (a, b) => sameIn(file, name, sides[a], sides[b]);
      assert.equal(same("mine", "branch"), false, `seed ${seed}, ${name}`);
      assert.equal(same("branch", "branch"), true);
      const kept = mergeFile(file, sides, () => "mine").text;
      assert.equal(sameIn(file, name, kept, sides.mine), true);
      assert.equal(sameIn(file, name, kept, sides.branch), false);
    }
    for (const side of ["mine", "branch"]) {
      const r = read(() => side);
      assert.deepEqual(r.clashes, [], `seed ${seed}`);
      const said = new Map(expected);
      for (const [name, says] of both)
        if (says[side]) said.set(name, says[side]);
        else said.delete(name);
      assert.deepEqual(r.records, said, `seed ${seed}, ${side}`);
    }
  }
});

test("an empty part that one side added stays; one that a side took away goes", () => {
  for (const [file, key, empty] of [
    ["log/changelog.json", "notes", {}],
    ["log/changelog.json", "entries", []],
    ["bindings/bindings.json", "rules", []],
    ["plan/app.json", "features", {}],
  ]) {
    const was = json({ a: 1 });
    const added = json({ a: 1, [key]: empty });
    const other = json({ a: 2 });
    for (const [mine, branch] of [
      [added, other],
      [other, added],
    ])
      assert.deepEqual(
        JSON.parse(mergeFile(file, { base: was, mine, branch }).text),
        { a: 2, [key]: empty },
        `${file} ${key}`,
      );
    const changed = json({ a: 2, [key]: empty });
    const { text } = mergeFile(file, {
      base: added,
      mine: was,
      branch: changed,
    });
    assert.deepEqual(JSON.parse(text), { a: 2 });
  }
});
