// Two commits of the map made into one: records of what is a record, bytes of everything else, and random pairs of saves
// through real repositories.
// Run: node --test tool/test/map-merge.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findMap } from "../lib/map/branch.mjs";
import { withIndex } from "../lib/map/files.mjs";
import { mapGit } from "../lib/map/git.mjs";
import { mergeCommits, saveMap, unsavedSaves } from "../lib/map/save.mjs";
import { folder, linked, opened, tip } from "./helpers/map-repos.mjs";
import { answered, isLevel, one, two } from "./helpers/map-saves.mjs";
import { KINDS, randomPair } from "./helpers/random-edits.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const p = one();
let made = 0;
/** A commit with these files changed. @param {string} from @param {Record<string, string | null>} files */
const commit = (from, files) => {
  const name = `c${(made += 1)}`;
  p.git("update-ref", `refs/heads/${name}`, from);
  return p.commitTo(name, name, files);
};
/** @param {string} base @param {string} mine @param {string} branch @param {Parameters<typeof mergeCommits>[2]} [keep] */
const merge = (base, mine, branch, keep) =>
  mergeCommits(folder(p), { base, mine, branch }, keep);
/** @param {string} tree @param {string} file */
const blob = (tree, file) => p.git("rev-parse", `${tree}:${file}`).trim();
/** @param {string} tree */
const files = (tree) =>
  p.git("ls-tree", "-r", "--name-only", tree).trim().split("\n");

test("each side's files are taken; those both changed are merged; what both removed is gone", () => {
  const base = commit(tip(p), {
    "plan/a.md": "a\n",
    "plan/b.md": "b\n",
    "plan/c.md": "c\n",
    "plan/app.json": answered({ "mx-01": { state: "in" } }),
  });
  const mine = commit(base, {
    "plan/a.md": "mine\n",
    "plan/c.md": null,
    "plan/mine.md": "new\n",
    "plan/app.json": answered({
      "mx-01": { state: "in" },
      "mx-02": { state: "in" },
    }),
  });
  const branch = commit(base, {
    "plan/b.md": null,
    "plan/c.md": null,
    "plan/theirs.md": "new\n",
    "plan/app.json": answered({
      "mx-01": { state: "missing" },
    }),
  });
  const r = merge(base, mine, branch);
  assert.deepEqual([r.clashes, r.problems], [[], []]);
  assert.equal(blob(r.tree, "plan/a.md"), blob(mine, "plan/a.md"));
  assert.deepEqual(
    files(r.tree).filter((f) => /^plan\/\w+\.md$/.test(f)),
    ["plan/a.md", "plan/mine.md", "plan/theirs.md"],
  );
  assert.deepEqual(
    JSON.parse(p.git("show", `${r.tree}:plan/app.json`)).features,
    { "mx-01": { state: "missing" }, "mx-02": { state: "in" } },
  );
  assert.equal(merge(base, base, branch).tree, tree(branch));
  assert.equal(merge(base, mine, base).tree, tree(mine));
});
/** @param {string} rev */
const tree = (rev) => p.git("rev-parse", `${rev}^{tree}`).trim();

test("design copies and the tool are one record each, byte for byte, whatever is in them", () => {
  const put = (/** @type {string} */ name, /** @type {Buffer} */ bytes) => {
    const file = path.join(folder(p), name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  };
  /** A commit of files as they are on disk. @param {string} from @param {Record<string, Buffer>} list */
  const bytes = (from, list) => {
    p.git("-C", ".feature-map", "checkout", "-qf", "--detach", from);
    for (const [name, body] of Object.entries(list)) put(name, body);
    p.git("-C", ".feature-map", "add", "-A");
    p.git("-C", ".feature-map", "commit", "-qm", "bytes");
    return p.git("-C", ".feature-map", "rev-parse", "HEAD").trim();
  };
  const at = tip(p);
  // JSON, but with a byte that is no UTF-8: written anew it would be another one.
  const odd = (/** @type {string} */ rest) =>
    Buffer.from(`{"name": "\xff", ${rest}}`, "latin1");
  // Not UTF-8, and the same text once they are read as if they were.
  const picture = 'design/app/\u0444 "x" #1.png';
  const base = bytes(at, {
    [picture]: Buffer.from([0x89, 0xff, 0x00]),
    "design/app/data.json": Buffer.from('{"a": 1, "b": 1}'),
    "tool/x.json": Buffer.from('{"a": 1, "b": 1}'),
    "plan/notes.md": Buffer.from("a\r\nb\r\n"),
    "plan/odd.json": odd('"a": 1, "b": 1'),
  });
  const mine = bytes(base, {
    [picture]: Buffer.from([0x89, 0xfe, 0x00]),
    "design/app/data.json": Buffer.from('{"a": 2, "b": 1}'),
    "tool/x.json": Buffer.from('{"a": 2, "b": 1}'),
    "plan/notes.md": Buffer.from("a\r\nmine\r\n"),
    "plan/odd.json": odd('"a": 2, "b": 1'),
  });
  const branch = bytes(base, {
    [picture]: Buffer.from([0x89, 0xfd, 0x00]),
    "design/app/data.json": Buffer.from('{"a": 1, "b": 2}'),
    "tool/x.json": Buffer.from('{"a": 1, "b": 2}'),
    "plan/notes.md": Buffer.from("theirs\r\nb\r\n"),
    "plan/odd.json": odd('"a": 1, "b": 2'),
  });
  const names = [
    ...[picture, "design/app/data.json", "plan/notes.md", "tool/x.json"],
    "plan/odd.json",
  ];
  const r = merge(base, mine, branch);
  assert.deepEqual(
    r.clashes.sort((a, b) => (a.file < b.file ? -1 : 1)),
    names
      .map((file) => ({ file, record: "" }))
      .sort((a, b) => (a.file < b.file ? -1 : 1)),
  );
  for (const [side, rev] of /** @type {const} */ ([
    ["mine", mine],
    ["branch", branch],
  ])) {
    const kept = merge(base, mine, branch, () => side);
    assert.deepEqual(kept.clashes, []);
    for (const name of names)
      assert.equal(blob(kept.tree, name), blob(rev, name));
  }
  p.git("-C", ".feature-map", "checkout", "-qf", "--detach", "feature-map");
});

test("a link stays a link and a file a file, and one that became runnable is", () => {
  /** @param {string} from @param {Record<string, [string, string]>} list  mode and words */
  const as = (from, list) => {
    const at = commit(
      from,
      Object.fromEntries(Object.entries(list).map(([f, [, w]]) => [f, w])),
    );
    const lines = Object.entries(list).map(
      ([f, [mode]]) => `${mode} ${blob(at, f)}\t${f}\n`,
    );
    return withIndex((_, env) => {
      mapGit(folder(p), ["read-tree", at], { env });
      const input = lines.join("");
      mapGit(folder(p), ["update-index", "--index-info"], { env, input });
      const made = mapGit(folder(p), ["write-tree"], { env });
      return p.git("commit-tree", made, "-p", from, "-m", "modes").trim();
    });
  };
  const [plain, run, link] = ["100644", "100755", "120000"];
  const base = as(tip(p), {
    "plan/run.md": [plain, "a"],
    "plan/both.json": [plain, answered({})],
    "plan/link.md": [plain, "a"],
  });
  const mine = as(base, {
    "plan/run.md": [plain, "b"],
    "plan/both.json": [run, answered({ "mx-01": { state: "in" } })],
    "plan/link.md": [link, "run.md"],
  });
  const branch = as(base, {
    "plan/run.md": [run, "b"],
    "plan/both.json": [plain, answered({ "mx-02": { state: "in" } })],
    "plan/link.md": [plain, "words"],
  });
  for (const side of /** @type {const} */ (["mine", "branch"])) {
    const r = merge(base, mine, branch, () => side);
    const modes = p.git("ls-tree", r.tree, "plan/");
    const of = (/** @type {string} */ f) =>
      modes
        .split("\n")
        .find((l) => l.endsWith(`plan/${f}`))
        ?.slice(0, 6);
    assert.deepEqual(
      [of("run.md"), of("both.json"), of("link.md")],
      [run, run, side === "mine" ? link : plain],
    );
  }
});

test("a file that is no JSON on one side is taken whole; a folder on one side and a file on the other is said", () => {
  const base = commit(tip(p), { "plan/x.json": '{"a": 1}\n' });
  const broken = commit(base, { "plan/x.json": '{"a": 2,\n' });
  const branch = commit(base, { "plan/x.json": '{"a": 3}\n' });
  const r = merge(base, broken, branch);
  assert.deepEqual(r.clashes, [{ file: "plan/x.json", record: "" }]);
  const asFile = commit(base, { "plan/y": "a file\n" });
  const asFolder = commit(base, { "plan/y/z.md": "in a folder\n" });
  assert.throws(() => merge(base, asFile, asFolder));
});

const FILES = /** @type {Array<keyof typeof KINDS>} */ (Object.keys(KINDS));
/**
 * Two checkouts edit one map, each in its way, and save.
 * @param {[Repo, Repo]} checkouts
 * @param {number} seed
 * @param {number} [shared]
 */
const pair = (checkouts, seed, shared) => {
  const [q, other] = checkouts;
  const all = FILES.map((file, i) => ({
    file,
    ...randomPair(file, seed * FILES.length + i, shared),
  }));
  q.commitTo(
    "feature-map",
    `base ${seed}`,
    Object.fromEntries(all.map((x) => [x.file, x.base])),
  );
  for (const x of checkouts)
    assert.deepEqual(findMap(x.root, { checkout: true }).notes, []);
  for (const { file, mine, branch } of all) {
    q.put(`.feature-map/${file}`, branch);
    other.put(`.feature-map/${file}`, mine);
  }
  assert.equal(saveMap(folder(q), "the branch's").state, "saved");
  return { all, r: saveMap(folder(other), "mine") };
};
/** @param {Repo} q @param {string} rev @param {keyof typeof KINDS} file */
const read = (q, rev, file) =>
  KINDS[file].read(q.git("show", `${rev}:${file}`));

test("20 random pairs of saves from two checkouts keep both sides", () => {
  const checkouts = two();
  const [q, other] = checkouts;
  for (let seed = 1; seed <= 20; seed += 1) {
    const { all, r } = pair(checkouts, seed);
    assert.deepEqual([r.state, r.clashes], ["saved", []], `${seed}: ${r.text}`);
    for (const { file, expected } of all)
      assert.deepEqual(read(q, "feature-map", file), expected, `seed ${seed}`);
    isLevel(other);
  }
});

test("10 random pairs that touch one record on both sides: it is named, and neither side is dropped", () => {
  const p = one();
  const checkouts = /** @type {[Repo, Repo]} */ ([
    p,
    opened(linked(p, "other")),
  ]);
  const [q, other] = checkouts;
  for (let seed = 31; seed <= 40; seed += 1) {
    const { all, r } = pair(checkouts, seed, 1 + (seed % 3));
    assert.equal(r.state, "stopped");
    const named = all.flatMap(({ file, both }) =>
      [...both.keys()].map((record) => `${file}#${record}`),
    );
    assert.deepEqual(
      r.clashes.map((c) => `${c.file}#${c.record}`).sort(),
      named.sort(),
    );
    const [kept] = unsavedSaves(folder(q));
    for (const { file, both } of all)
      for (const [record, says] of both)
        for (const [rev, side] of /** @type {const} */ ([
          [kept.commit, "mine"],
          ["feature-map", "branch"],
        ]))
          assert.deepEqual(read(q, rev, file).get(record), says[side]);
    // Half of them settled one way, half the other.
    const [mine, branch] = [0, 1].map((k) =>
      named.filter((_, i) => i % 2 === k),
    );
    const s = saveMap(folder(other), "settled", { mine, branch });
    assert.equal(s.state, "saved", s.text);
    for (const { file, expected, both } of all) {
      const want = new Map(expected);
      for (const [record, says] of both)
        if (mine.includes(`${file}#${record}`))
          if (says.mine) want.set(record, says.mine);
          else want.delete(record);
      assert.deepEqual(read(q, "feature-map", file), want, `seed ${seed}`);
    }
    assert.deepEqual(unsavedSaves(folder(q)), []);
    isLevel(other);
  }
});
