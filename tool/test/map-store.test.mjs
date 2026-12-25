// The lock of a map's folder is in a small repository of its own: the code's Git does not notice it, whatever is done
// there, and nothing that is broken in it stops the next command.
// Run: node --test tool/test/map-store.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { findMap } from "../lib/map/branch.mjs";
import { withFolderLockSync } from "../lib/map/lock.mjs";
import { freeLock, makeStore, readLock, swapLock } from "../lib/map/store.mjs";
import {
  LOCK,
  copy,
  filesIn,
  folder,
  gone,
  hold,
  holding,
  home,
  linked,
  lockStore,
  opened,
  place,
} from "./helpers/map-repos.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** A command that has to get the lock within a second. @param {Repo} p */
const next = (p) => {
  const start = Date.now();
  assert.equal(
    withFolderLockSync(folder(p), () => "in", 900),
    "in",
  );
  assert.ok(Date.now() - start < 1000, `${Date.now() - start} ms`);
  assert.equal(holding(p), "", "it was let go");
};
/** The number of a process that has ended. */
const gonePid = () =>
  Number(execFileSync("sh", ["-c", "echo $$"], { encoding: "utf8" }));
const LOCK_MODULE = new URL("../lib/map/lock.mjs", import.meta.url).href;
/** The files of the lock's repository, and how long each is. @param {Repo} p */
const stored = (p) =>
  filesIn(lockStore(p)).map(
    (file) => `${file} ${fs.statSync(path.join(lockStore(p), file)).size}`,
  );

test("`git gc` in any checkout: the code's Git and the next command go on as before, and its refs are the same", () => {
  for (const which of ["main", "linked"]) {
    const remote = copy(gone);
    const main = copy(gone);
    main.git("remote", "add", "origin", remote.root);
    main.git("fetch", "-q", "origin");
    const second = linked(main, "second");
    const code = which === "main" ? main : second;
    const refs = code.git("for-each-ref");
    opened(code);
    assert.equal(code.git("for-each-ref"), refs);
    for (const [i, dir] of [second.root, folder(code), main.root].entries()) {
      main.git("-C", dir, "gc", "-q", "--prune=now");
      remote.commitTo("feat/next", "somebody's work", { "x.txt": `${i}\n` });
      code.git("fetch", "-q", "origin");
      code.git("log", "--all", "-1");
      code.git("fsck");
      code.git("gc", "-q");
      const start = Date.now();
      assert.deepEqual(findMap(code.root, { checkout: true }).notes, []);
      assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
    }
  }
});

test("many commands leave no more in the lock's repository than one, also when they were killed", () => {
  const q = opened(copy(gone));
  // A person may have Git keep a history of every ref.
  const settings = path.join(home, "settings");
  fs.writeFileSync(settings, "[core]\n\tlogAllRefUpdates = always\n");
  const before = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = settings;
  try {
    next(q);
    const once = stored(q);
    assert.equal(once.length, 3, once.join());
    const dead = gonePid();
    for (let i = 0; i < 5; i += 1) {
      next(q);
      hold(q, `${dead} ${Date.now()} ${i}`);
      next(q);
    }
    assert.deepEqual(stored(q), once);
  } finally {
    process.env.GIT_CONFIG_GLOBAL = before;
  }
});

test("a lock is taken by one, from the value that was seen, and given back by the one that has it", () => {
  const store = place("store");
  makeStore(store);
  const never = () => false;
  assert.equal(swapLock(store, LOCK, "1", never), true, "it was free");
  assert.equal(swapLock(store, LOCK, "2", never), false);
  assert.equal(
    swapLock(store, LOCK, "2", (by) => by === "1"),
    true,
  );
  freeLock(store, LOCK, "1");
  assert.equal(swapLock(store, LOCK, "3", never), false, "2 has it");
  // Another one was faster, between the look and the change.
  assert.equal(
    swapLock(store, LOCK, "3", () => {
      freeLock(store, LOCK, "2");
      return swapLock(store, LOCK, "4", never);
    }),
    false,
  );
  assert.equal(filesIn(store).length, 3, "and nothing is left of the slower");
  freeLock(store, LOCK, "4");
  assert.equal(swapLock(store, LOCK, "5", never), true);
  // Two locks in one repository do not know of each other.
  assert.equal(swapLock(store, "refs/other", "6", never), true);
  freeLock(store, LOCK, "5");
  assert.equal(swapLock(store, "refs/other", "7", never), false);
  // Also when Git cannot change the ref at this moment.
  fs.writeFileSync(path.join(store, "refs/other.lock"), "");
  freeLock(store, "refs/other", "6");
  assert.equal(readLock(store, "refs/other"), "");
});

test("a lock's repository that is broken, by a power cut or by hand, works again with the next command", () => {
  const alive = `${process.ppid} ${Date.now()} 1`;
  const breaks =
    /** @type {Record<string, (q: Repo, store: string) => void>} */ ({
      "the empty value is gone": (_, store) =>
        fs.rmSync(path.join(store, "objects"), { recursive: true }),
      "the empty value cannot be read": (q) => {
        const file = hold(q, "");
        fs.rmSync(file);
        fs.writeFileSync(file, "");
      },
      "a value is gone": (q) => fs.rmSync(hold(q, alive)),
      "a value cannot be read": (q) => {
        const file = hold(q, alive);
        const half = fs.readFileSync(file).subarray(0, 12);
        fs.rmSync(file);
        fs.writeFileSync(file, half);
      },
      "a value says nothing": (q) => void hold(q, "words"),
      "the ref's file is empty": (_, store) =>
        fs.writeFileSync(path.join(store, LOCK), ""),
      "the ref's file has other bytes": (_, store) =>
        fs.writeFileSync(path.join(store, LOCK), "\0".repeat(41)),
      "the ref is gone": (_, store) => fs.rmSync(path.join(store, LOCK)),
      "its folder is gone": (_, store) =>
        fs.rmSync(path.join(store, "refs"), { recursive: true }),
      "HEAD is gone": (_, store) => fs.rmSync(path.join(store, "HEAD")),
      "HEAD is empty": (_, store) =>
        fs.writeFileSync(path.join(store, "HEAD"), ""),
      "HEAD has other bytes": (_, store) =>
        fs.writeFileSync(path.join(store, "HEAD"), "\0".repeat(21)),
      "all of it is gone": (_, store) => fs.rmSync(store, { recursive: true }),
    });
  const q = opened(copy(gone));
  const sound = stored(q);
  for (const [what, make] of Object.entries(breaks)) {
    make(q, lockStore(q));
    try {
      next(q);
      next(q);
      assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
      assert.deepEqual(stored(q), sound);
    } catch (e) {
      throw new Error(what, { cause: e });
    }
  }
});

test("the value of a gone holder cannot be deleted: one gets the lock, and keeps it", (t) => {
  if (process.getuid?.() === 0) return t.skip("root may write everywhere");
  const q = opened(copy(gone));
  const old = hold(q, `${gonePid()} ${Date.now()} 1`);
  // As when another user's command made it.
  fs.chmodSync(path.dirname(old), 0o555);
  try {
    withFolderLockSync(
      folder(q),
      () => {
        assert.match(holding(q), new RegExp(`^${process.pid} `));
        const second = `const { withFolderLockSync } = await import(${JSON.stringify(LOCK_MODULE)});
          try { withFolderLockSync(process.argv[1], () => console.log("in"), 300); }
          catch (e) { console.log(e.message); }`;
        const said = execFileSync(
          process.execPath,
          ["--input-type=module", "-e", second, folder(q)],
          { encoding: "utf8" },
        );
        assert.match(said, new RegExp(`process ${process.pid}\\) is still`));
      },
      2000,
    );
  } finally {
    fs.chmodSync(path.dirname(old), 0o755);
  }
  next(q);
});

test("a lock that cannot be changed is said at once, in Git's words; one that somebody is changing is waited for", (t) => {
  if (process.getuid?.() === 0) return t.skip("root may write everywhere");
  const q = opened(copy(gone));
  const refs = path.join(lockStore(q), "refs");
  fs.chmodSync(refs, 0o555);
  const start = Date.now();
  try {
    assert.throws(
      () => withFolderLockSync(folder(q), () => "in", 20_000),
      /cannot lock ref 'refs\/lock'/,
    );
    assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
  } finally {
    fs.chmodSync(refs, 0o755);
  }
  const file = path.join(lockStore(q), `${LOCK}.lock`);
  fs.writeFileSync(file, "");
  assert.equal(
    swapLock(lockStore(q), LOCK, "1", () => true),
    false,
  );
  fs.rmSync(file);
  next(q);
});

test("a lock from before the computer was started again is free, also when its number is that of another program", () => {
  const q = opened(copy(gone));
  const take = (/** @type {number} */ at) =>
    hold(q, `${process.ppid} ${Math.round(at)} 1`);
  take(Date.now() - os.uptime() * 1000 - 60_000);
  next(q);
  take(Date.now());
  let said = "";
  try {
    withFolderLockSync(folder(q), () => "in", 200);
  } catch (e) {
    said = /** @type {Error} */ (e).message;
  }
  assert.match(said, new RegExp(`process ${process.ppid}\\)`));
  // What it says lets the next one in.
  const named = / delete (.+)$/.exec(said)?.[1];
  assert.equal(named, lockStore(q));
  fs.rmSync(lockStore(q), { recursive: true });
  next(q);
});

test("a command that was killed while Git was changing the lock does not stop the rest", () => {
  const q = opened(copy(gone));
  const file = path.join(lockStore(q), `${LOCK}.lock`);
  fs.writeFileSync(file, "");
  assert.equal(
    withFolderLockSync(folder(q), () => "in", 20_000),
    "in",
  );
  assert.deepEqual([holding(q), fs.existsSync(file)], ["", false]);
});

test("a `packed-refs.lock` in the code's repository holds nothing up, and stays as it is", () => {
  const q = copy(gone);
  const file = path.join(q.root, ".git", "packed-refs.lock");
  fs.writeFileSync(file, "somebody's\n");
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.made, !!s.config, s.notes], [true, true, []]);
  assert.equal(holding(q), "", "it was let go");
  // Git waits a second for that file whenever it deletes a ref.
  next(q);
  assert.equal(fs.readFileSync(file, "utf8"), "somebody's\n");
});

test("a repository that cannot be written: what is there is the answer, at once", (t) => {
  if (process.getuid?.() === 0) return t.skip("root may write everywhere");
  for (const open of [true, false]) {
    const q = copy(gone);
    if (open) opened(q);
    const git = path.join(q.root, ".git");
    execFileSync("chmod", ["-R", "a-w", git]);
    try {
      const start = Date.now();
      const s = findMap(q.root, { checkout: true });
      assert.deepEqual([s.kind, !!s.config], ["own", open]);
      assert.match(s.notes.join(), /denied|insufficient permission/);
      assert.ok(Date.now() - start < 30_000);
    } finally {
      execFileSync("chmod", ["-R", "u+w", git]);
    }
  }
});
