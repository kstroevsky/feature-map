// @ts-check
// One command at a time in a map's folder. The lock is a ref that names a process, not a file: Git changes a ref only
// from the value the caller saw, so of several commands that find a lock left by a killed one, one takes it over.
// A free lock is an empty ref. It is not deleted: for that Git locks the packed refs of the code's whole repository.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git } from "../git.mjs";
import { real } from "./git.mjs";

/** Git keeps `refs/worktree/` for each checkout by itself. */
const REF = "refs/worktree/map-command";
/** How long a command waits for another one, and how often it looks, in milliseconds. */
const WAIT = 120_000;
const PAUSE = 50;
/** How often a waiting command sees the file with which Git changes a ref, before that counts as left by a killed one. */
const LEFT = 40;

/** What a lock holds, "" when it is free, and the object it names. @param {string} dir @param {string} ref */
function read(dir, ref) {
  const [about, ...held] = git(dir, ["cat-file", "--batch"], {
    input: `${ref}\n`,
  }).split("\n");
  const [, id = "", type] = /^(\w+) (\w+) \d+$/.exec(about) || [];
  return { id, held: type === "blob" ? held.join("\n") : "" };
}

/** An object with a value for a lock. @param {string} dir @param {string} value */
const store = (dir, value) =>
  git(dir, ["hash-object", "-w", "--stdin"], { input: value });

/**
 * Puts a value into a lock that is free, or whose holder is gone.
 * @param {string} dir  a folder of the repository
 * @param {string} ref
 * @param {string} mine
 * @param {(held: string) => boolean} free  whether the holder it names is gone
 * @returns {boolean}  false: somebody holds it, or was faster
 */
export function swapLock(dir, ref, mine, free) {
  const { id, held } = read(dir, ref);
  if (held && !free(held)) return false;
  const next = store(dir, mine); // fails at once where nothing can be written
  try {
    git(dir, ["update-ref", ref, next, id || "0".repeat(next.length)]);
    return true;
  } catch {
    return false;
  }
}

/** What this process writes into a lock: its number, and the time. */
const self = `${process.pid} ${Date.now()}`;

/** When the computer was started, or 0 where that is not told. */
function started() {
  try {
    return Date.now() - os.uptime() * 1000;
  } catch {
    return 0;
  }
}

/** Whether the other process a lock names is still there. @param {string} held */
function runs(held) {
  const [pid, taken] = /^[1-9]\d* \d+$/.test(held)
    ? held.split(" ").map(Number)
    : [];
  // After a restart its number can be that of any program; and this process knows what it holds itself.
  if (!pid || pid === process.pid || taken < started()) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // Not allowed to signal it: it is there, and somebody else's.
    return /** @type {NodeJS.ErrnoException} */ (e).code !== "ESRCH";
  }
}

/** The other process that is working in a map's folder now, or "". @param {string} dir */
export function holderOf(dir) {
  const { held } = read(path.dirname(dir), REF);
  return runs(held) ? held.split(" ")[0] : "";
}

/** Waits, with nothing else going on meanwhile. @param {number} ms */
export const pause = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** How many times this process is in each checkout: what is inside a command does not wait for it. */
const entered = /** @type {Map<string, number>} */ (new Map());

/** @param {string} top */
function release(top) {
  // Another command may be asking for the ref at this moment: Git then refuses once.
  for (let left = 3; left; left -= 1)
    try {
      const { id, held } = read(top, REF);
      if (held === self) git(top, ["update-ref", REF, store(top, ""), id]);
      return;
    } catch {
      // the last time too: the lock names a process that is about to end
    }
}

/**
 * Git changes a ref with a file beside it, which is there for a moment. Killed in that moment it leaves the file, and
 * nobody can change the ref any more. Nothing but these commands uses this ref.
 * @param {string} top
 * @returns {() => void}  to be called at every look: removes the file when it has stayed the same for long
 */
function clearing(top) {
  const file = path.resolve(
    top,
    git(top, ["rev-parse", "--git-path", `${REF}.lock`]),
  );
  let seen = "";
  let times = 0;
  return () => {
    const s = fs.statSync(file, { throwIfNoEntry: false });
    const now = s ? `${s.ino} ${s.mtimeMs}` : "";
    times = now && now === seen ? times + 1 : 0;
    seen = now;
    if (times > LEFT) fs.rmSync(file, { force: true });
  };
}

/**
 * Takes the lock of a checkout. It stops at each `yield` for the caller to wait, in its own way.
 * @param {string} top
 * @param {number} wait
 * @returns {Generator<void, () => void>}  the end of it: gives the lock back
 */
function* enter(top, wait) {
  const until = Date.now() + wait;
  /** @type {(() => void) | undefined} */
  let clear;
  while (!entered.get(top)) {
    if (swapLock(top, REF, self, (held) => !runs(held))) break;
    if (Date.now() > until) {
      const pid = read(top, REF).held.split(" ")[0];
      throw new Error(
        `another command (process ${pid || "unknown"}) is still working on the map of ${top}: try again when it has ended. If there is no such command, \`git -C "${top}" update-ref ${REF} HEAD\` lets others in`,
      );
    }
    clear ??= clearing(top);
    clear();
    yield;
  }
  entered.set(top, (entered.get(top) || 0) + 1);
  return () => {
    const left = (entered.get(top) || 1) - 1;
    entered.set(top, left);
    if (!left) release(top);
  };
}

/**
 * Runs something while no other command works in a map's folder.
 * @template T
 * @param {string} dir  the map's folder, which need not be there yet: the lock is that of the code's checkout around it
 * @param {() => T | Promise<T>} run
 * @param {number} [wait]
 * @returns {Promise<T>}
 */
export async function withFolderLock(dir, run, wait = WAIT) {
  const steps = enter(real(path.dirname(dir)), wait);
  let step = steps.next();
  while (!step.done) {
    await new Promise((resolve) => setTimeout(resolve, PAUSE));
    step = steps.next();
  }
  try {
    return await run();
  } finally {
    step.value();
  }
}

/**
 * The same for work that is done when `run` returns.
 * @template T
 * @param {string} dir
 * @param {() => T} run
 * @param {number} [wait]
 * @returns {T}
 */
export function withFolderLockSync(dir, run, wait = WAIT) {
  const steps = enter(real(path.dirname(dir)), wait);
  let step = steps.next();
  while (!step.done) {
    pause(PAUSE);
    step = steps.next();
  }
  try {
    return run();
  } finally {
    step.value();
  }
}
