// What is known of a stopped move does not go away with the checkout it ran in, and does not outlive the move: whose
// commits are never the map's branch, and whose folder is the map.
// Run: node --test tool/test/map-move-mark.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  copy,
  folder,
  head,
  inFolder,
  linked,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import {
  CFG,
  OWN,
  REF,
  WRITE,
  attempts,
  firstOf,
  killedAt,
  movable,
  settled,
} from "./helpers/map-moves.mjs";
import { command } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** Everything a command says, and how it ended. @param {Repo} p @param {...string} args */
const said = async (p, ...args) => {
  const { code, out, err } = await command(p.root, args);
  assert.doesNotMatch(err, /\n {4}at |ENOENT/);
  return { code, text: out + err };
};
/** @param {Repo} p @param {...string} args */
const where = async (p, ...args) =>
  JSON.parse((await said(p, "where", ...args, "--json")).text);
/** A project whose linked checkout has a captured screen that is not in Git, so that the pages there differ. */
const differing = () => {
  const p = movable((q) => {
    q.edit((c) => (c.import.app.ui = ["log/app-ui"]));
    q.put(".gitignore", ".cache/\nfeature-map/log/app-ui/\n");
  });
  const q = linked(p, "other");
  q.put("feature-map/log/app-ui/mixer.txt", "Mute the drum\n");
  return { p, q };
};
/** A commit by hand. @param {Repo} p @param {string} file */
const byHand = (p, file) => {
  p.put(`.feature-map/${file}`, "mine\n");
  inFolder(p, "add", file);
  inFolder(p, "commit", "-qm", "by hand");
  return head(p);
};

test("the checkout of a stopped move is gone: what it left is never the map's branch, and a new move is made", async () => {
  for (const gone of ["moved away", "removed"]) {
    const { p, q } = differing();
    await killedAt(q, "worktree remove ");
    const left = head(q);
    const away = place();
    if (gone === "removed") p.git("worktree", "remove", q.root);
    else fs.renameSync(q.root, away);
    // Git still has the folder on its list.
    assert.match(p.git("worktree", "list"), new RegExp(left.slice(0, 7)));
    for (const args of [[], ["--checkout"]]) {
      const now = await where(p, ...args);
      assert.deepEqual(
        [now.kind, now.config, now.notes],
        ["code", path.join(p.root, CFG), []],
        gone,
      );
    }
    const save = await said(p, "save", "mine");
    assert.match(save.text, /this map is in the code/);
    const dry = await said(p, "branch", CFG);
    assert.match(dry.text, /can get a branch of its own/);
    for (const { text } of [save, dry])
      assert.doesNotMatch(text, /git branch|half-way/);
    const made = await said(p, ...WRITE);
    assert.equal(made.code, 0, made.text);
    assert.notEqual(firstOf(p), left);
    assert.equal(head(p), tip(p, REF));
    // Nobody but the person clears Git's list: another checkout on it may be on a disk that is away.
    assert.match(p.git("worktree", "list"), new RegExp(left.slice(0, 7)));
    // This branch can be brought back, and the other commit still cannot be meant.
    p.git("update-ref", "-d", REF);
    const { text } = await said(p, "where");
    assert.match(text, new RegExp(`git branch feature-map ${head(p)}`));
    p.git("branch", "feature-map", head(p));
    if (gone === "removed") continue;

    // The disk is back.
    fs.renameSync(away, q.root);
    const back = await where(q);
    assert.deepEqual([back.kind, back.config], ["own", ""]);
    assert.match(back.notes.join(), /not the map: `branch [^`]+` removes it/);
    const again = await said(q, ...WRITE);
    assert.match(again.text, /already has a branch[\s\S]*removed first/);
    assert.equal(
      (await where(q, "--checkout")).config,
      `${folder(q)}/config.json`,
    );
    settled(p);
  }
});

test("a checkout is made again in the place of the one that is gone: the same command starts anew", async () => {
  const p = movable();
  const q = linked(p, "other");
  await killedAt(q, " diff-tree ");
  p.git("worktree", "remove", q.root);
  p.git("worktree", "add", "-q", q.root, "other");
  assert.match((await said(q, "where")).text, /stopped half-way: run/);
  const r = await said(q, ...WRITE);
  assert.equal(r.code, 0, r.text);
  assert.equal(head(q), tip(p, REF));
  settled(p);
});

test("the branch was made, and the end of the move is missing: the folder is the map, also with commits by hand", async () => {
  for (const [linkedOne, looked] of [
    [false, true],
    [true, true],
    [false, false],
  ]) {
    const p = movable();
    const q = linkedOne ? linked(p, "other") : p;
    await killedAt(q, " checkout --quiet ");
    assert.equal(attempts(q).length, 1);
    if (looked) {
      const now = await where(q, "--checkout");
      assert.deepEqual([now.kind, now.notes], ["own", []]);
      // The first command that has the folder to itself clears it.
      settled(q);
    }
    const mine = byHand(q, "notes.md");
    const about = await said(q, "where");
    assert.match(about.text, /on the branch feature-map, open in/);
    const check = await said(q, "check", OWN);
    assert.equal(check.code, 0, check.text);
    const answer = ["app", "--verdict", "mx-05", "--state", "missing"];
    const app = await said(q, ...answer, "--note", "looked for");
    const save = await said(q, "save", "mine");
    for (const { text } of [about, check, app, save])
      assert.doesNotMatch(text, /not the map|half-way/);
    assert.equal(save.code, 0, save.text);
    q.git("merge-base", "--is-ancestor", mine, REF);
    assert.equal(q.git("show", `${REF}:notes.md`), "mine\n");
    assert.match(q.git("show", `${REF}:plan/app.json`), /looked for/);
    settled(q);
  }
});

test("the branch of a move that was stopped at its very end is deleted: nothing offers it, and the move is made anew", async () => {
  const p = movable();
  await killedAt(p, " checkout --quiet ");
  p.git("update-ref", "-d", REF);
  const now = await said(p, "where");
  assert.match(now.text, /stopped half-way: run/);
  assert.doesNotMatch(now.text, /git branch/);
  const r = await said(p, ...WRITE);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /removed first/);
  assert.equal(head(p), tip(p, REF));
  settled(p);
});

test("two moves were stopped, in two checkouts: each says its own, and one is made", async () => {
  const p = movable();
  const q = linked(p, "other");
  const r = linked(p, "third");
  await killedAt(q, `update-ref --no-deref ${REF} `);
  // Its disk is away while the second one is tried.
  const away = place();
  fs.renameSync(q.root, away);
  await killedAt(p, " diff-tree ");
  fs.renameSync(away, q.root);
  assert.equal(attempts(p).length, 2);
  for (const at of [p, q])
    for (const args of [["where"], ["save", "x"], ["check", OWN]]) {
      const { text } = await said(at, ...args);
      assert.match(text, /stopped half-way: run `branch [^`]+ --write` again/);
      assert.doesNotMatch(text, /git branch|half-way in/);
    }
  assert.match(
    (await said(r, "where")).text,
    /half-way in [^:]+: run .* there/,
  );
  // The one here is taken back, and the other one is not forgotten.
  const first = await said(p, ...WRITE);
  assert.equal(first.code, 1);
  assert.ok(first.text.includes(`half-way in ${q.root}: run`), first.text);
  assert.match(first.text, /Before that: [^\n]* removed first/);
  assert.equal(attempts(p).length, 1);
  assert.equal((await said(q, ...WRITE)).code, 0);
  assert.equal(head(q), tip(p, REF));
  settled(p);
  assert.equal(
    (await where(p, "--checkout")).config,
    `${folder(p)}/config.json`,
  );
});

test("commits by hand in what a stopped move left are not lost when the folder is deleted, and are no map", async () => {
  const p = movable();
  await killedAt(p, `update-ref --no-deref ${REF} `);
  const mine = byHand(p, "notes.md");
  fs.rmSync(folder(p), { recursive: true });
  assert.doesNotMatch((await said(p, "where")).text, /git branch/);
  const r = await said(p, ...WRITE);
  assert.equal(r.code, 1);
  assert.match(r.text, /has commits made since/);
  assert.doesNotMatch(r.text, /git branch/);
  const [list, clear] = [...r.text.matchAll(/`git -C (\S+) ([^`]+)`/g)];
  assert.match(p.git("-C", list[1], ...list[2].split(" ")), /by hand/);
  assert.equal(clear[2], "worktree prune");
  assert.match(p.git("worktree", "list"), new RegExp(mine.slice(0, 7)));
  p.git("-C", clear[1], ...clear[2].split(" "));
  const next = await said(p, ...WRITE);
  assert.equal(next.code, 0, next.text);
  settled(p);
});

test("somebody locked the folder of a stopped move, and it is gone: their lock stays, and it is said what to do", async () => {
  const p = movable();
  await killedAt(p, " diff-tree ");
  p.git("worktree", "lock", ".feature-map");
  fs.rmSync(folder(p), { recursive: true });
  const r = await said(p, ...WRITE);
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.text, /git branch/);
  const unlock = /`git -C (\S+) (worktree unlock) ([^`]+)`/.exec(r.text) || [];
  assert.match(p.git("worktree", "list", "--porcelain"), /^locked/m);
  assert.equal(attempts(p).length, 1);
  p.git("-C", unlock[1], ...unlock[2].split(" "), unlock[3]);
  const next = await said(p, ...WRITE);
  assert.equal(next.code, 0, next.text);
  settled(p);
});

test("the folder of a stopped move is moved away with Git, as it was told: it is still never offered", async () => {
  const { q: p } = differing();
  await killedAt(p, "worktree remove ");
  p.put(".feature-map/notes.md", "mine\n");
  assert.match((await said(p, ...WRITE)).text, /Move that folder away/);
  const aside = place();
  fs.mkdirSync(aside);
  p.git("worktree", "move", ".feature-map", aside);
  assert.ok(fs.existsSync(path.join(aside, ".feature-map/notes.md")));
  for (let i = 0; i < 2; i++) {
    const r = await said(p, ...WRITE);
    assert.match(r.text, /builds a different page/);
    assert.doesNotMatch(r.text, /git branch/);
    const now = await where(p);
    assert.deepEqual([now.kind, now.notes], ["code", []]);
  }
});

test("the folder of a stopped move is deleted, and a colleague's branch comes: only that one is opened", async () => {
  const p = movable();
  const theirs = copy(p);
  theirs.put("feature-map/product/extra.md", "x\n");
  theirs.commit("more");
  theirs.run(...WRITE);
  await killedAt(p, `update-ref --no-deref ${REF} `);
  const left = head(p);
  fs.rmSync(folder(p), { recursive: true });
  p.git("fetch", "-q", theirs.root, `${REF}:${REF}`);
  const now = await said(p, "where", "--checkout");
  assert.match(now.text, /not the map: `branch [^`]+` removes it/);
  assert.ok(!fs.existsSync(folder(p)));
  assert.match((await said(p, ...WRITE)).text, /already has a branch/);
  settled(p);
  assert.ok((await where(p, "--checkout")).config);
  assert.equal(head(p), tip(p, REF));
  assert.notEqual(head(p), left);
});
