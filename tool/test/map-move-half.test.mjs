// A move that was stopped half-way, for the commands that are not `branch`: nobody has shown yet that its folder is the
// map, so the map in the code still is. And a mark of such a move that no longer says anything.
// Run: node --test tool/test/map-move-half.test.mjs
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
  tip,
} from "./helpers/map-repos.mjs";
import {
  CFG,
  OWN,
  REF,
  WRITE,
  killedAt,
  movable,
  refs,
  settled,
} from "./helpers/map-moves.mjs";
import { command } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const FETCHED = "refs/remotes/origin/feature-map";
/** Everything a command says. @param {Repo} p @param {...string} args */
const said = async (p, ...args) => {
  const { out, err } = await command(p.root, args);
  assert.doesNotMatch(err, /\n {4}at /, "a stack trace");
  return out + err;
};
/** @param {Repo} p @param {...string} args */
const where = async (p, ...args) =>
  JSON.parse(await said(p, "where", ...args, "--json"));

test("a move was stopped half-way: the map is the one in the code, and every command says how to go on", async () => {
  for (const git of [
    " read-tree -m -u ",
    " diff-tree ",
    `update-ref --no-deref ${REF} `,
  ]) {
    const p = movable();
    const q = linked(p, "other");
    await killedAt(p, git);
    const before = [refs(p), head(p)];
    const again = new RegExp(
      `stopped half-way: run \`branch ${CFG} --write\` again`,
    );
    const there = `stopped half-way in ${p.root}: run \`branch ${CFG} --write\` there again`;
    for (const args of [[], ["--checkout"]]) {
      const here = await where(p, ...args);
      assert.deepEqual(
        [here.kind, here.config],
        ["code", path.join(p.root, CFG)],
        git,
      );
      assert.match(here.notes.join("\n"), again);
      const other = await where(q, ...args);
      assert.deepEqual(
        [other.kind, other.config],
        ["code", path.join(q.root, CFG)],
        git,
      );
      assert.ok(other.notes.join("\n").includes(there), other.notes.join());
    }
    assert.match(await said(p, "save", "mine"), again);
    assert.ok((await said(q, "save", "mine")).includes(there));
    assert.match(await said(p, "check", OWN), again);
    // Also when the project is named through a link to it.
    const link = path.join(p.root, "..", `link-to-${path.basename(p.root)}`);
    fs.symlinkSync(p.root, link);
    assert.match(await said(p, "check", path.join(link, OWN)), again);
    for (const text of [await said(p, "where"), await said(p, "save", "x")])
      assert.doesNotMatch(text, /git branch feature-map/);

    // The map a command finds by itself is the one it changes.
    const answer = ["app", "--verdict", "mx-02", "--state", "missing"];
    await said(p, ...answer, "--note", "looked for");
    assert.match(
      p.git("status", "--porcelain"),
      /^ M feature-map\/plan\/app\.json$/m,
    );
    assert.deepEqual([refs(p), head(p)], before, git);
    p.git("checkout", "-q", "--", "feature-map");
    assert.equal((await command(p.root, WRITE)).code, 0);
    settled(p);
  }
});

test("a stopped move whose pages differ: nothing offers to make its branch", async () => {
  const p = movable((q) => {
    q.edit((c) => (c.import.app.ui = ["log/app-ui"]));
    q.put(".gitignore", ".cache/\nfeature-map/log/app-ui/\n");
  });
  p.put("feature-map/log/app-ui/mixer.txt", "Mute the drum\n");
  await killedAt(p, "worktree remove ");
  for (const args of [["where"], ["where", "--checkout"], ["save", "x"]]) {
    const text = await said(p, ...args);
    assert.match(text, /stopped half-way/);
    assert.doesNotMatch(text, /git branch/);
  }
});

/** The project, and the branch as a colleague made it, fetched. */
const withColleague = () => {
  const p = movable();
  const other = copy(p);
  other.put("feature-map/product/extra.md", "x\n");
  other.commit("more");
  other.run(...WRITE);
  p.git("remote", "add", "origin", other.root);
  return {
    p,
    fetch: () => p.git("fetch", "-q", "origin", `${REF}:${FETCHED}`),
  };
};

test("a colleague's branch comes while a stopped move is there: it is the map, and only the rest is removed", async () => {
  const { p, fetch } = withColleague();
  await killedAt(p, `update-ref --no-deref ${REF} `);
  fetch();
  const now = await where(p, "--checkout");
  assert.deepEqual([now.kind, now.config], ["own", ""]);
  assert.match(now.notes.join("\n"), /stopped half-way/);
  assert.doesNotMatch(now.notes.join("\n"), /has commits that the branch/);
  const plan = await said(p, "branch", CFG);
  assert.match(plan, /already has a branch of its own/);
  assert.match(plan, /`branch feature-map\/config\.json --write` removes it/);
  const r = await command(p.root, WRITE);
  assert.equal(r.code, 1);
  assert.match(r.err, /already has a branch of its own[\s\S]*removed first/);
  assert.equal(fs.existsSync(folder(p)), false);
  settled(p);
  assert.match(await said(p, "where", "--checkout"), /open in \.feature-map\//);
  assert.equal(head(p), tip(p, FETCHED));
});

test("the mark of a stopped move is still there, and the folder has the colleague's branch: it is the map's", async () => {
  const { p, fetch } = withColleague();
  await killedAt(p, " diff-tree ");
  p.git("worktree", "remove", "--force", ".feature-map");
  fetch();
  const now = await where(p, "--checkout");
  assert.deepEqual([now.kind, now.made, now.notes], ["own", true, []]);
  const q = linked(p, "other");
  for (const [at, args] of /** @type {Array<[Repo, string[]]>} */ ([
    [p, ["branch", CFG]],
    [q, WRITE],
    [p, WRITE],
  ])) {
    const text = await said(at, ...args);
    assert.match(text, /already has a branch of its own/);
    assert.doesNotMatch(text, /stopped|Move that folder away/);
  }
  settled(p);
  assert.equal(head(p), tip(p, FETCHED));
  // Its branch is deleted: that one can be brought back, whatever the mark said.
  p.git("update-ref", "-d", REF);
  p.git("update-ref", "-d", FETCHED);
  assert.match(await said(p, "where"), /git branch feature-map \w{40}/);
});

test("somebody made commits in the folder before the pages were compared: they stay, and it is said what to do", async () => {
  const p = movable();
  await killedAt(p, " diff-tree ");
  const first = head(p);
  inFolder(p, "commit", "-q", "--allow-empty", "-m", "mine");
  const mine = head(p);
  const r = await command(p.root, WRITE);
  assert.equal(r.code, 1);
  assert.match(r.err, /has commits made since/);
  assert.doesNotMatch(r.err, /git branch/);
  assert.equal(head(p), mine);
  const [list, back] = [...r.err.matchAll(/`git -C (\S+) ([^`]+)`/g)];
  assert.match(p.git("-C", list[1], ...list[2].split(" ")), /mine/);
  p.git("-C", back[1], ...back[2].split(" "));
  assert.equal(head(p), first);
  assert.equal((await command(p.root, WRITE)).code, 0);
  settled(p);
});
