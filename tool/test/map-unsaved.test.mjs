// Two saves that say different things about one record: the second one stops, is kept under a ref of its own, and is
// settled by name.
// Run: node --test tool/test/map-unsaved.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { findMap } from "../lib/map/branch.mjs";
import { saveMap, unsavedSaves } from "../lib/map/save.mjs";
import {
  folder,
  head,
  inFolder,
  linked,
  opened,
  tip,
} from "./helpers/map-repos.mjs";
import {
  APP,
  command,
  elsewhere,
  isLevel,
  note,
  one,
  rows,
  say,
  two,
  verdict,
} from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const RECORD = `${APP}#mx-01`;
/** @param {Repo} p @param {string} [message] @param {Parameters<typeof saveMap>[2]} [o] */
const save = (p, message = "a save", o) => saveMap(folder(p), message, o);
/** @param {Repo} p */
const names = (p) => unsavedSaves(folder(p)).map((u) => u.name);
/** A folder whose edit of mx-01 clashes with the branch's. @param {Repo} p @param {string} [words] */
const clash = (p, words = "mine") => {
  say(p, "mx-01", words);
  elsewhere(p, "mx-01", `not ${words}`);
  const r = save(p, words);
  assert.equal(r.state, "stopped");
  return r;
};

test("the same record twice stops, names it, keeps the save after the checkout is gone, and is resolved by name", () => {
  const p = one();
  const other = opened(linked(p, "other", "the, 'other' ~one"));
  const at = head(other);
  say(other, "mx-02", "also mine");
  const r = clash(other);
  assert.deepEqual(r.clashes, [{ file: APP, record: "mx-01" }]);
  assert.match(r.text, /plan\/app\.json#mx-01/);
  assert.deepEqual([head(other), note(other, "mx-01")], [at, "mine"]);
  assert.equal(note(p, "mx-01", "feature-map"), "not mine");
  const [kept] = unsavedSaves(folder(p));
  assert.match(kept.name, /^the-other-one-[0-9a-f]{6}$/);
  assert.deepEqual([kept.commit, kept.message], [r.commit, "mine"]);
  assert.ok(Date.parse(kept.at) > 0, kept.at);
  p.git("worktree", "remove", "--force", other.root);
  p.git("reflog", "expire", "--expire=now", "--all");
  p.git("gc", "-q", "--prune=now");
  assert.deepEqual(names(p), [kept.name]);
  const again = save(p, "settle", { from: kept.name });
  assert.deepEqual([again.state, names(p)], ["stopped", [kept.name]]);
  assert.ok(again.text.includes(`--from ${kept.name}`), again.text);
  const settled = save(p, "settle", { from: kept.name, mine: [RECORD] });
  assert.equal(settled.state, "saved");
  assert.deepEqual(
    [note(p, "mx-01", "feature-map"), note(p, "mx-02", "feature-map")],
    ["mine", "also mine"],
  );
  assert.deepEqual(names(p), []);
  isLevel(p);
  assert.match(save(p, "x", { from: "nobody" }).text, /nobody/);
});

test("it is settled in its own folder too, for one record, a file or all, and the ref goes", () => {
  for (const [o, words] of /** @type {const} */ ([
    [{ mine: [RECORD] }, "mine"],
    [{ branch: [RECORD] }, "not mine"],
    [{ mine: [APP] }, "mine"],
    [{ branch: ["all"] }, "not mine"],
    [{ mine: ["all"], branch: [RECORD] }, "not mine"],
  ])) {
    const p = one();
    say(p, "mx-02", "also mine");
    clash(p);
    // Everything is saved again, with what was edited since.
    say(p, "mx-03", "since");
    assert.deepEqual([save(p).state, names(p).length], ["stopped", 1]);
    const wrong = save(p, "x", { mine: [`${APP}#mx-1`] });
    assert.deepEqual([wrong.state, wrong.clashes.length], ["stopped", 1]);
    const both = save(p, "x", { mine: [RECORD], branch: [RECORD] });
    assert.equal(both.state, "stopped", "said both");
    const list = /** @type {{ mine?: string[], branch?: string[] }} */ (
      structuredClone(o)
    );
    assert.equal(save(p, "settle", list).state, "saved");
    assert.deepEqual(
      ["mx-01", "mx-02", "mx-03"].map((id) => note(p, id, "feature-map")),
      [words, "also mine", "since"],
    );
    assert.deepEqual(names(p), []);
    isLevel(p);
  }
});

test("a checkout made again at the same path does not overwrite the save the first one left", () => {
  const p = one();
  const first = opened(linked(p, "first", "again"));
  clash(first, "first");
  p.git("worktree", "remove", "--force", first.root);
  p.git("branch", "-qD", "first");
  const again = opened(linked(p, "second", "again"));
  clash(again, "second");
  const [name] = names(p);
  assert.deepEqual(names(p), [name, name + "-2"]);
  assert.deepEqual(
    names(p).map((n) => note(p, "mx-01", `refs/feature-map/unsaved/${n}`)),
    ["first", "second"],
  );
  assert.equal(save(again, "x", { mine: ["all"] }).state, "saved");
  assert.deepEqual(names(p), [name]);
});

test("a merge that would name a feature the other side removed stops; an old problem does not", () => {
  const flow = (/** @type {string} */ id, /** @type {string} */ feature) => ({
    id,
    title: id,
    steps: [{ title: "Play", features: [feature] }],
  });
  const flows = (/** @type {object[]} */ ...list) =>
    JSON.stringify(list, null, 1) + "\n";
  const p = one();
  p.put(".feature-map/plan/flows.json", flows(flow("play", "mx-02")));
  p.commitTo("feature-map", "less", { "product/features.json": rows("mx-02") });
  const before = tip(p);
  const r = save(p);
  assert.deepEqual(
    [r.state, /mx-02/.test(r.problems.join())],
    ["stopped", true],
  );
  assert.match(r.text, /mx-02/);
  assert.equal(tip(p), before);
  assert.equal(names(p).length, 1);
  // The edit is mended in the folder, and saved.
  p.put(".feature-map/plan/flows.json", flows(flow("play", "mx-03")));
  assert.equal(save(p).state, "saved");
  assert.deepEqual(names(p), []);

  // The branch has a flow with that problem, and it moves down the list.
  const q = one();
  const old = { ...flow("old", "mx-99"), odd: 1 };
  const file = "plan/flows.json";
  q.commitTo("feature-map", "an old problem", { [file]: flows(old) });
  findMap(q.root, { checkout: true });
  q.commitTo("feature-map", "there", {
    [file]: flows(flow("there", "mx-04"), old),
  });
  q.put(`.feature-map/${file}`, flows(flow("here", "mx-03"), old));
  const s = save(q, "x");
  assert.deepEqual([s.state, s.problems], ["saved", []]);
  const all = JSON.parse(q.git("show", `feature-map:${file}`));
  assert.deepEqual([all.length, all[2].id], [3, "old"]);
});

test("what no choice can settle is mended in the folder, or by hand with Git from another checkout", () => {
  const [p, other] = two();
  for (const own of [true, false]) {
    const file = `plan/notes-${own}`;
    other.put(`.feature-map/${file}`, "a file\n");
    p.commitTo("feature-map", "a folder", { [`${file}/a.md`]: "words\n" });
    const r = save(other);
    assert.equal(r.state, "stopped");
    assert.match(r.text, /notes-\w+\/a\.md is in the way/);
    const [{ name }] = unsavedSaves(folder(p));
    const [at, to] = [file, `${file}.md`].map((f) =>
      path.join(folder(other), f),
    );
    if (own) {
      fs.renameSync(at, to);
      const s = save(other);
      assert.equal(s.state, "saved");
      // The file of the old name is only in the save that was kept, and only a person can say that it may go.
      assert.deepEqual(names(p), [name]);
      const line = s.text.split("\n").find((l) => / update-ref -d /.test(l));
      execFileSync("sh", ["-c", String(line)]);
    } else {
      findMap(p.root, { checkout: true });
      const { text } = save(p, "x", { from: name });
      const line = text.split("\n").find((l) => / merge /.test(l));
      const merge = spawnSync("sh", ["-c", String(line)], { encoding: "utf8" });
      assert.equal(merge.status, 1, "the two are in each other's way");
      // Git gives the file another name; it gets a better one.
      const [given] = fs
        .readdirSync(path.join(folder(p), "plan"))
        .filter((f) => f.startsWith("notes-false~"));
      const plan = path.join(folder(p), "plan");
      fs.renameSync(path.join(plan, given), path.join(folder(p), `${file}.md`));
      inFolder(p, "add", "-A");
      inFolder(p, "commit", "-qm", "by hand");
      assert.equal(save(p).state, "saved");
    }
    const files = p.git("ls-tree", "-r", "--name-only", "feature-map");
    for (const f of [`${file}/a.md`, `${file}.md`])
      assert.ok(files.split("\n").includes(f), f);
    assert.deepEqual(names(p), []);
  }
});

test("the command that is printed for a clash works when it is pasted into a shell", async () => {
  const rule = (/** @type {string} */ label, /** @type {string} */ text) => ({
    canvas: "app",
    file: "Main.dc.html",
    find: { tag: "h1", text, nth: 1, of: 1 },
    feature: "mx-01",
    label,
  });
  const rules = (/** @type {object[]} */ ...list) =>
    JSON.stringify({ rules: list }, null, 1) + "\n";
  // A binding is named by JSON, and these words are hard on a shell.
  const text = `It's $HOME "loud" \`id\` #1 \\ !!`;
  for (const [n, words] of /** @type {const} */ ([
    [0, "mine"],
    [1, "theirs"],
  ])) {
    const [p, other] = two();
    const file = "bindings/bindings.json";
    p.commitTo("feature-map", "a rule", { [file]: rules(rule("old", text)) });
    findMap(other.root, { checkout: true });
    p.commitTo("feature-map", "elsewhere", {
      [file]: rules(rule("theirs", text)),
    });
    other.put(`.feature-map/${file}`, rules(rule("mine", text)));
    const r = await command(other.root, ["save", 'it\'s "mine" $(id)']);
    assert.equal(r.code, 1, r.err);
    const lines = (r.out + r.err)
      .split("\n")
      .filter((l) => / save .*--(mine|branch) /.test(l));
    assert.equal(lines.length, 2, r.out + r.err);
    // From wherever the person is.
    const said = execFileSync("sh", ["-c", lines[n]], {
      cwd: p.root,
      encoding: "utf8",
    });
    assert.match(said, /saved [0-9a-f]{7}/);
    const saved = JSON.parse(p.git("show", `feature-map:${file}`));
    assert.deepEqual(
      saved.rules.map((/** @type {{ label: string }} */ x) => x.label),
      [words],
    );
    assert.equal(
      p.git("log", "-1", "--format=%s", "feature-map").trim(),
      'it\'s "mine" $(id)',
    );
    isLevel(other);
  }
});

test("records are chosen one by one: the command that is printed keeps what was chosen before", () => {
  const p = one();
  for (const id of ["mx-01", "mx-02", "mx-03"]) {
    say(p, id, "mine");
    elsewhere(p, id, "theirs");
  }
  assert.equal(save(p).clashes.length, 3);
  const run = (/** @type {string} */ text) => {
    const lines = text.split("\n").filter((l) => l.includes(" --branch "));
    return spawnSync("sh", ["-c", lines[1]], { encoding: "utf8" });
  };
  const two = [`${APP}#mx-01`, `${APP}#mx-02`];
  const r = save(p, "x", { mine: [two[0], "nothing"], branch: [two[1]] });
  assert.deepEqual(r.clashes, [{ file: APP, record: "mx-03" }]);
  assert.match(r.text, /called nothing\./);
  assert.match(run(r.text).stdout, /^saved /);
  assert.deepEqual(
    ["mx-01", "mx-02", "mx-03"].map((id) => note(p, id, "feature-map")),
    ["mine", "theirs", "theirs"],
  );
});

test("a command whose save stops says so, ends with 1, and leaves its change in the folder", async () => {
  const p = one();
  elsewhere(p, "mx-01", "there");
  say(p, "mx-02", "keeps the folder where it is");
  const r = await verdict(p, "mx-01", "here");
  assert.equal(r.code, 1);
  assert.match(r.out, /^mx-01: partial · here/);
  assert.match(r.err, /plan\/app\.json#mx-01/);
  assert.equal(note(p, "mx-01"), "here");
  // A command that only reads has nothing to add.
  const read = await command(p.root, ["check"]);
  assert.deepEqual([read.code, read.err], [0, ""]);
});

test("`where` names the stopped saves of every checkout, also of one that is gone, with the command for each", async () => {
  const p = one();
  const other = opened(linked(p, "other"));
  clash(other);
  p.git("worktree", "remove", "--force", other.root);
  const [{ name }] = unsavedSaves(folder(p));
  const { out } = await command(p.root, ["where"]);
  const line = out.split("\n").find((l) => l.includes(name)) || "";
  assert.match(
    line,
    /! a save that stopped is kept, "mine" of \d{4}-\d\d-\d\d/,
  );
  const pasted = /`(.+)`/.exec(line)?.[1] || "";
  const r = spawnSync("sh", ["-c", `${pasted} --mine all`], { cwd: "/" });
  assert.equal(r.status, 0, String(r.stderr));
  assert.equal(note(p, "mx-01", "feature-map"), "mine");
  assert.doesNotMatch((await command(p.root, ["where"])).out, /stopped/);
});
