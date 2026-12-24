// `branch --write` that does not come to its end: the next one finishes it or takes back what it left, and nothing else.
// Run: node --test tool/test/map-move-cut.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  folder,
  head,
  holding,
  inFolder,
  linked,
  tip,
} from "./helpers/map-repos.mjs";
import { CFG, REF, code, movable, refs } from "./helpers/map-moves.mjs";
import { command } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const WRITE = ["branch", CFG, "--write"];
/**
 * A process of the tool with something in the way of its Git commands.
 * @param {Repo} p
 * @param {string} body  what to do with `words`, the command, before it is run
 */
const meddled = (p, body) => {
  const text = `import cp from "node:child_process";
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const run = cp.execFileSync;
    cp.execFileSync = (file, args, o) => {
      const words = args.join(" ");
      ${body}
      return run(file, args, o);
    };
    syncBuiltinESMExports();`;
  const NODE_OPTIONS = `--import=data:text/javascript,${encodeURIComponent(text)}`;
  return command(p.root, WRITE, { env: { NODE_OPTIONS } });
};
/** Killed right before it starts this Git command. @param {Repo} p @param {string} git */
const killedAt = async (p, git) => {
  const r = await meddled(
    p,
    `if (words.includes(${JSON.stringify(git)})) process.kill(process.pid, "SIGKILL");`,
  );
  assert.equal(r.code, null, `it was not killed at ${git}: ${r.out}${r.err}`);
};
/** Nothing is left of any run. @param {Repo} p */
const settled = (p) => {
  const own = p.git("rev-parse", "--absolute-git-dir").trim();
  assert.equal(fs.existsSync(path.join(own, "feature-map-move")), false);
  assert.equal(holding(p), "");
};
/** @param {Repo} p */
const whole = (p) => {
  assert.equal(tip(p, REF), head(p));
  assert.equal(p.git("rev-list", "--count", REF).trim(), "2");
  assert.equal(inFolder(p, "status", "--porcelain", "--ignored"), "");
  settled(p);
};
/** @param {Repo} p */
const none = (p) => {
  assert.equal(p.git("for-each-ref", REF), "");
  assert.equal(fs.existsSync(folder(p)), false);
  assert.doesNotMatch(p.git("worktree", "list"), /\.feature-map/);
};

const STEPS = /** @type {const} */ ([
  // Before the folder is there, half of it, all of it, and with the answers' commit.
  ["worktree add ", ""],
  [" read-tree -m -u ", "removed first"],
  [" diff-tree ", "removed first"],
  [`update-ref --no-deref ${REF} `, "removed first"],
  // The branch is there, and the folder does not know yet.
  [" checkout --quiet ", "this one finished it"],
]);

test("killed at any step: the code is as it was, and the same command brings it to a good end", async () => {
  for (const [git, said] of STEPS) {
    const p = movable();
    const before = code(p);
    await killedAt(p, git);
    assert.deepEqual(code(p), before, git);
    assert.equal(p.git("for-each-ref", REF) !== "", /finished/.test(said), git);
    const plan = await command(p.root, ["branch", CFG]);
    assert.equal(plan.code, 0, plan.err);
    assert.match(plan.out, /! an earlier run was stopped before its end/);
    const next = await command(p.root, WRITE);
    assert.equal(next.code, 0, git + next.err);
    assert.match(next.out, new RegExp(said), git);
    assert.deepEqual(code(p), before, git);
    whole(p);
  }
});

test("killed while the pages differ, before the folder is removed: the next one removes it", async () => {
  const p = movable((q) => {
    q.edit((c) => (c.import.app.ui = ["log/app-ui"]));
    q.put(".gitignore", ".cache/\nfeature-map/log/app-ui/\n");
  });
  p.put("feature-map/log/app-ui/mixer.txt", "Mute the drum\n");
  await killedAt(p, "worktree remove ");
  assert.equal(fs.existsSync(folder(p)), true);
  const next = await command(p.root, WRITE);
  assert.match(next.err, /builds a different page/);
  assert.match(next.err, /earlier run was stopped half-way.* removed first/);
  none(p);
  settled(p);
});

test("the map was changed after a run was stopped: the next one removes the folder and says so, and why it stops", async () => {
  for (const [change, why] of /** @type {const} */ ([
    ["not committed", /not committed yet: feature-map\/plan\/app\.json/],
    ["committed", /the map in the code builds no page/],
  ])) {
    const p = movable();
    await killedAt(p, `update-ref --no-deref ${REF} `);
    if (change === "committed") p.edit((c) => (c.page = "gone/panel.html"));
    else p.put("feature-map/plan/app.json", "{}\n");
    if (change === "committed") p.commit("no page");
    const r = await command(p.root, WRITE);
    assert.equal(r.code, 1);
    assert.match(r.err, why);
    assert.match(r.err, /earlier run was stopped half-way.* removed first/);
    assert.doesNotMatch(r.err, /nothing was changed/i);
    none(p);
    settled(p);
  }
});

test("somebody worked in the folder that a stopped run left: it stays, and it is said what to do", async () => {
  for (const [file, change] of /** @type {const} */ ([
    ["product/notes.md", "mine\n"],
    ["config.json", "{}\n"],
    // Git ignores this one, and would delete it with the folder.
    [".cache/mine.txt", "mine\n"],
  ])) {
    const p = movable();
    await killedAt(p, `update-ref --no-deref ${REF} `);
    p.put(`.feature-map/${file}`, change);
    const r = await command(p.root, WRITE);
    assert.equal(r.code, 1);
    assert.match(r.err, new RegExp(`not as it was made: ${file}\\. Move that`));
    assert.equal(fs.readFileSync(path.join(folder(p), file), "utf8"), change);
    fs.renameSync(
      folder(p),
      path.join(p.root, "..", `kept-${tip(p, "main")}-${file.length}`),
    );
    const next = await command(p.root, WRITE);
    assert.equal(next.code, 0, next.err);
    whole(p);
  }
});

test("a commit made in the folder that a stopped run left is a map's, and never removed", async () => {
  const p = movable();
  await killedAt(p, `update-ref --no-deref ${REF} `);
  inFolder(p, "commit", "-q", "--allow-empty", "-m", "mine");
  const mine = head(p);
  const r = await command(p.root, WRITE);
  assert.match(r.err, new RegExp(`git branch feature-map ${mine}`));
  assert.equal(head(p), mine);
  // As it was told: the branch is there, and that is all there is to do.
  p.git("branch", "feature-map", mine);
  assert.match((await command(p.root, WRITE)).err, /already has a branch/);
  assert.match(p.run("where"), /on the branch feature-map, open in/);
  settled(p);
});

test("a run that was stopped in another checkout is finished there", async () => {
  const p = movable();
  const q = linked(p, "other");
  await killedAt(q, `update-ref --no-deref ${REF} `);
  const r = await command(p.root, WRITE);
  assert.equal(r.code, 1);
  assert.ok(r.err.includes(`stopped in another checkout, ${q.root}: `), r.err);
  assert.doesNotMatch(r.err, /git branch feature-map/);
  assert.equal((await command(q.root, WRITE)).code, 0);
  whole(q);
});

test("somebody makes the branch while the pages are compared: theirs stays, and this run takes its folder back", async () => {
  const p = movable();
  const before = [refs(p), code(p)];
  const theirs = tip(p, "main");
  const r = await meddled(
    p,
    `if (words.includes("update-ref --no-deref ${REF} "))
       run("git", ["-C", ${JSON.stringify(p.root)}, "update-ref", "${REF}", "${theirs}"]);`,
  );
  assert.equal(r.code, 1);
  assert.match(
    r.err,
    /another command made a branch feature-map[\s\S]*removed/,
  );
  assert.equal(tip(p, REF), theirs);
  p.git("update-ref", "-d", REF);
  none(p);
  settled(p);
  assert.deepEqual([refs(p), code(p)], before);
});

test("an edit of the map in the code while it is read: nothing is made", async () => {
  const p = movable();
  const r = await meddled(
    p,
    `if (words.includes(" commit-tree "))
       fs.appendFileSync(${JSON.stringify(path.join(p.root, "feature-map/plan/app.json"))}, "\\n");`,
  );
  assert.equal(r.code, 1);
  assert.match(r.err, /was changed while it was read/);
  none(p);
  settled(p);
});

test("Git fails in the middle: its own words, and no command line", async () => {
  const p = movable();
  const r = await meddled(
    p,
    `if (words.includes(" commit-tree "))
       args = ["-C", ${JSON.stringify(p.root)}, "cat-file", "blob", "HEAD:gone"];`,
  );
  assert.equal(r.code, 1);
  assert.match(r.err, /^feature-bind: path 'gone' does not exist in 'HEAD'$/m);
  assert.doesNotMatch(r.err, /Command failed|\n {4}at /);
  none(p);
  settled(p);
});

test("two at the same time: one makes the branch, the other says that it is there", async () => {
  const p = movable();
  const before = code(p);
  const all = await Promise.all([1, 2].map(() => command(p.root, WRITE)));
  assert.deepEqual(all.map((r) => r.code).sort(), [0, 1]);
  assert.match(all.map((r) => r.err).join(""), /already has a branch/);
  assert.deepEqual(code(p), before);
  whole(p);
  assert.match((await command(p.root, WRITE)).err, /already has a branch/);
});
