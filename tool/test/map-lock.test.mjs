// One command at a time in a map's folder: several at once open it once, and one that was killed does not stop the rest.
// Somebody's own Git in it is left alone.
// Run: node --test tool/test/map-lock.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { once } from "node:events";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findMap } from "../lib/map/branch.mjs";
import { withFolderLock, withFolderLockSync } from "../lib/map/lock.mjs";
import { makeStore, swapLock } from "../lib/map/store.mjs";
import {
  copy,
  folder,
  gone,
  head,
  hold,
  holding,
  inFolder,
  linked,
  lockStore,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const LIB = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../lib/map",
);
const TOOL = path.resolve(LIB, "../../bind.mjs");
/** @param {Repo} p */
const held = (p) => holding(p) !== "";

/** Another process that runs a module's text, with `lib` and `args` in it. @param {string} text @param {...string} args */
const other = (text, ...args) => {
  const child = spawn(
    process.execPath,
    [
      ...["--input-type=module", "-e"],
      `import fs from "node:fs";
      const args = process.argv.slice(1);
      const { findMap } = await import(${JSON.stringify(path.join(LIB, "branch.mjs"))});
      const { withFolderLock } = await import(${JSON.stringify(path.join(LIB, "lock.mjs"))});
      ${text}`,
      ...args,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  let said = "";
  child.stdout.on("data", (d) => (said += d));
  const ended = once(child, "close").then(() => said);
  return { child, ended };
};

test("several first `where --checkout` at once: the folder is opened once, and every one finds it whole", async () => {
  for (const many of [8, 2, 2, 8, 2, 2]) {
    const q = copy(gone);
    const all = await Promise.all(
      Array.from(
        { length: many },
        () =>
          other(
            `const s = findMap(args[0], { checkout: true });
            JSON.parse(fs.readFileSync(s.config, "utf8"));
            console.log(JSON.stringify(s));`,
            q.root,
          ).ended,
      ),
    );
    const found = all.map((said) => JSON.parse(said));
    assert.deepEqual(
      found.flatMap((s) => s.notes),
      [],
    );
    assert.equal(found.filter((s) => s.made).length, 1);
    assert.equal(head(q), tip(q));
    assert.equal(inFolder(q, "status", "--porcelain"), "");
    assert.equal(q.git("status", "--porcelain"), "");
    const entries = fs.readdirSync(path.join(q.root, ".git", "worktrees"));
    assert.deepEqual(entries, ["-feature-map"]);
    assert.equal(held(q), false);
  }
});

test("the folder is held until the work has finished or failed; the same process does not wait for itself", async () => {
  const q = opened(copy(gone));
  const second = opened(linked(q, "second"));
  const dir = folder(q);
  const steps = [];
  await withFolderLock(dir, async () => {
    await withFolderLock(dir, async () => steps.push("async"));
    withFolderLockSync(dir, () => steps.push("sync"));
    assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(held(q), true, "still, after what was inside");
    const takes = `await withFolderLock(args[0], () => console.log("in"), 0);`;
    const said = await other(takes, folder(second)).ended;
    assert.equal(said, "in\n", "every checkout has its own");
    const text = holding(q);
    const [, pid, time] = /^(\d+) (\d+) \d+$/.exec(text) || [];
    assert.equal(pid, String(process.pid));
    assert.ok(Math.abs(Date.now() - Number(time)) < 3_600_000, text);
  });
  assert.deepEqual(steps, ["async", "sync"]);
  assert.equal(held(q), false);
  const fails = async () => {
    throw new Error("no luck");
  };
  await assert.rejects(withFolderLock(dir, fails), /no luck/);
  assert.equal(held(q), false);
});

test("a command that is still running is waited for, then named; one that was killed is not", async () => {
  const q = copy(gone);
  const busy = other(
    `await withFolderLock(args[0], () => {
      console.log("in");
      return new Promise((resolve) => setTimeout(resolve, 60000));
    });`,
    folder(q),
  );
  await once(busy.child.stdout, "data");
  const { pid } = busy.child;
  const named = new RegExp(`process ${pid}\\b.* delete ${lockStore(q)}$`);
  await assert.rejects(
    withFolderLock(folder(q), () => {}, 200),
    named,
  );
  assert.throws(() => withFolderLockSync(folder(q), () => {}, 200), named);
  assert.match(findMap(q.root).notes.join(), /`where --checkout`/, "no wait");
  busy.child.kill("SIGKILL");
  await busy.ended;
  assert.equal(held(q), true, "it is still in the way");
  // Several find it at once, and only one of them may take it over.
  const inside = place("inside");
  const all = Array.from({ length: 6 }, () =>
    other(
      `await withFolderLock(args[0], async () => {
        fs.writeFileSync(args[1], "", { flag: "wx" });
        await new Promise((resolve) => setTimeout(resolve, 20));
        fs.rmSync(args[1]);
        console.log("done");
      });`,
      folder(q),
      inside,
    ),
  );
  const said = await Promise.all(all.map((o) => o.ended));
  assert.deepEqual(said, Array(6).fill("done\n"));
  assert.equal(held(q), false);
  assert.equal(findMap(q.root, { checkout: true }).made, true);
});

test("`where --checkout` answers while another command works on, before the plugin gives up on it", async () => {
  const q = opened(copy(gone));
  const busy = other(
    `await withFolderLock(args[0], () => {
      console.log("in");
      return new Promise((resolve) => setTimeout(resolve, 60000));
    });`,
    folder(q),
  );
  await once(busy.child.stdout, "data");
  // The plugin waits for 60 seconds.
  const r = spawnSync("node", [TOOL, "where", "--checkout", "--json"], {
    cwd: q.root,
    encoding: "utf8",
    timeout: 40_000,
  });
  busy.child.kill("SIGKILL");
  await busy.ended;
  assert.equal(r.signal, null, "no answer");
  const map = JSON.parse(r.stdout);
  assert.equal(map.config, path.join(folder(q), "config.json"));
  assert.equal(map.unsure, "");
  assert.match(
    map.notes.join(),
    new RegExp(`process ${busy.child.pid}\\b.* is still working on the map`),
  );
});

test("a lock that another command took and gave back at that moment is waited for: nothing is broken", () => {
  const dir = place();
  const store = path.join(dir, "store");
  makeStore(store);
  /** @param {string[]} args @param {string} [input] */
  const git = (args, input) =>
    spawnSync("git", [`--git-dir=${store}`, ...args], {
      input,
      encoding: "utf8",
    }).stdout.trim();
  const [free, theirs] = ["", "1 2 3"].map((value) =>
    git(["hash-object", "-w", "--stdin"], value),
  );
  git(["update-ref", "refs/lock", free]);
  // A Git that lets the other command have the lock just while this one asks for it.
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" });
  const ref = path.join(store, "refs/lock");
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(
    path.join(bin, "git"),
    `#!/bin/sh
case "$*" in *update-ref*) ;; *) exec "${real.stdout.trim()}" "$@" ;; esac
echo ${theirs} > "${ref}"
"${real.stdout.trim()}" "$@"
code=$?
echo ${free} > "${ref}"
exit $code
`,
    { mode: 0o755 },
  );
  const before = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${before}`;
  try {
    assert.equal(
      swapLock(store, "refs/lock", "4 5 6", () => true),
      false,
    );
  } finally {
    process.env.PATH = before;
  }
  assert.equal(
    swapLock(store, "refs/lock", "4 5 6", () => true),
    true,
  );
});

test("a stuck lock is deleted by a person, as they are told: the commands that wait go on", async () => {
  const q = opened(copy(gone));
  for (let i = 0; i < 3; i += 1) {
    hold(q, `${process.ppid} ${Date.now()} ${i}`);
    const text = `await withFolderLock(args[0], () => console.log("in"));`;
    const all = Array.from({ length: 6 }, () => other(text, folder(q)));
    await new Promise((resolve) => setTimeout(resolve, 600));
    fs.renameSync(lockStore(q), place());
    const said = await Promise.all(all.map((o) => o.ended));
    assert.deepEqual(said, Array(6).fill("in\n"));
  }
});

/**
 * Git by hand in the folder, which stays in the middle of its work until it is let go on.
 * @param {Repo} p
 * @param {Record<string, string>} env
 * @param {...string} args
 */
const byHand = async (p, env, ...args) => {
  const child = spawn("git", ["-C", folder(p), ...args], {
    env: { ...process.env, ...env },
    stdio: "ignore",
  });
  const ended = once(child, "close");
  const git = path.join(p.root, ".git");
  while (!fs.existsSync(path.join(git, "waits")))
    await new Promise((resolve) => setTimeout(resolve, 20));
  const lock = path.join(git, "worktrees/-feature-map/index.lock");
  // As if it had been there for long: how old it is says nothing.
  fs.utimesSync(lock, new Date(0), new Date(0));
  return {
    lock,
    end: async () => {
      fs.writeFileSync(path.join(git, "go"), "");
      return (await ended)[0];
    },
  };
};
const WAITS =
  "touch ../.git/waits; for i in $(seq 200); do [ -e ../.git/go ] && break; sleep 0.05; done";

test("`git commit -a` with its editor open: the map is open, nothing in the folder is changed, and the commit is made", async () => {
  const notes = "# Notes\none\ntwo\nthree\n";
  const edits = /** @type {Array<[string | null, ...string[]]>} */ ([
    [null], // the file is deleted
    ["# Notes\none\n"], // its last lines are
    [notes, "--amend"], // no file is changed
  ]);
  for (const [text, ...more] of edits) {
    const q = copy(gone);
    q.commitTo("feature-map", "a save", { "plan/notes.md": notes });
    opened(q);
    const file = path.join(folder(q), "plan/notes.md");
    const read = () =>
      fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (text === null) fs.rmSync(file);
    else fs.writeFileSync(file, text);
    q.commitTo("feature-map", "newer", { "plan/notes.md": `${notes}four\n` });
    const before = head(q);
    const editor = `sh -c '${WAITS}; echo by hand > "$1"' sh`;
    const commit = await byHand(
      q,
      { GIT_EDITOR: editor },
      ...["commit", "-qa", ...more],
    );
    for (const checkout of [false, true]) {
      const s = findMap(q.root, { checkout });
      assert.deepEqual([!!s.config, s.moved], [true, false]);
      const said = s.notes.join();
      assert.match(said, /Git is working in \.feature-map\//);
      assert.ok(said.includes(`delete ${commit.lock}`), said);
      assert.doesNotMatch(said, /cut short/);
      assert.deepEqual([read(), head(q)], [text, before]);
      assert.equal(fs.existsSync(commit.lock), true);
    }
    assert.equal(await commit.end(), 0);
    assert.equal(inFolder(q, "log", "-1", "--format=%s"), "by hand");
    assert.deepEqual(
      [read(), inFolder(q, "status", "--porcelain")],
      [text, ""],
    );
  }
});

test("a slow `git add` or `git checkout` by hand is not disturbed, and neither is a checkout somebody begins", async () => {
  const q = opened(copy(gone));
  q.commitTo("feature-map", "a save", {
    ".gitattributes": "* -text\n*.slow filter=slow\n",
    "plan/a.slow": "a\n",
  });
  const slow = (/** @type {Repo} */ p) =>
    ["clean", "smudge"].forEach((way) =>
      p.git("config", `filter.slow.${way}`, `${WAITS}; cat`),
    );
  slow(q);
  const move = await byHand(q, {}, "checkout", "-q", "--detach", "feature-map");
  for (const checkout of [false, true]) {
    const s = findMap(q.root, { checkout });
    assert.deepEqual([!!s.config, s.moved], [true, false]);
    assert.match(s.notes.join(), /Git is working/);
  }
  assert.equal(await move.end(), 0);
  assert.equal(head(q), tip(q));
  assert.equal(inFolder(q, "status", "--porcelain"), "");

  for (const name of ["waits", "go"])
    fs.rmSync(path.join(q.root, ".git", name));
  q.commitTo("feature-map", "newer", { "plan/new.json": "[]\n" });
  q.put(".feature-map/plan/b.slow", "b\n");
  const add = await byHand(q, {}, "add", "-A");
  assert.equal(findMap(q.root, { checkout: true }).moved, false);
  assert.equal(await add.end(), 0);
  assert.equal(inFolder(q, "status", "--porcelain"), "A  plan/b.slow");

  // Not all of the map is there yet, and it is not the tool that is opening it.
  const r = copy(gone);
  r.commitTo("feature-map", "a save", {
    ".gitattributes": "* -text\n*.slow filter=slow\n",
    "plan/a.slow": "a\n",
  });
  slow(r);
  fs.mkdirSync(folder(r));
  const first = await byHand(
    r,
    {},
    ...["-C", "..", "worktree", "add", "-q", "--detach"],
    ...[".feature-map", "feature-map"],
  );
  for (const checkout of [false, true]) {
    const s = findMap(r.root, { checkout });
    assert.deepEqual([s.kind, s.config], ["own", ""]);
    assert.match(s.notes.join(), /^Git is working/);
  }
  assert.equal(await first.end(), 0);
  assert.deepEqual(findMap(r.root, { checkout: true }).notes, []);
});
