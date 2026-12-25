// @ts-check
// One command at a time in a map's folder. The lock is in the Git directory of the code's checkout around it, and names
// the process that has it.

import os from "node:os";
import path from "node:path";
import { git } from "../git.mjs";
import { real } from "./git.mjs";
import { clearing, freeLock, makeStore, readLock, swapLock } from "./store.mjs";

const REF = "refs/lock";
/** How long a command waits for another one, and how often it looks, in milliseconds. */
const WAIT = 120_000;
const PAUSE = 50;

/** Where a checkout has its lock: each has its own. @param {string} top */
const storeOf = (top) =>
  path.resolve(top, git(top, ["rev-parse", "--git-path", "feature-map-lock"]));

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
  const [pid, taken] = /^[1-9]\d* \d+ \d+$/.test(held)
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
  const held = readLock(storeOf(path.dirname(dir)), REF);
  return runs(held) ? held.split(" ")[0] : "";
}

/** Waits, with nothing else going on meanwhile. @param {number} ms */
export const pause = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** How often this process has tried to take a lock. */
let turns = 0;
/** The checkouts it is in, and how many times: what is inside a command does not wait for it. */
const entered =
  /** @type {Map<string, { times: number, leave: () => void }>} */ (new Map());

/**
 * Takes the lock of a checkout. It stops at each `yield` for the caller to wait, in its own way.
 * @param {string} top
 * @param {number} wait
 * @returns {Generator<void, () => void>}  the end of it: gives the lock back
 */
function* enter(top, wait) {
  const until = Date.now() + wait;
  const store = entered.has(top) ? "" : storeOf(top);
  const clear = clearing(store, REF);
  let failed = false;
  while (!entered.has(top)) {
    // Anew at every look: what it replaces is deleted, and must never be the same.
    const mine = `${process.pid} ${Date.now()} ${(turns += 1)}`;
    try {
      makeStore(store);
      if (swapLock(store, REF, mine, (held) => !runs(held))) {
        const leave = () => freeLock(store, REF, mine);
        entered.set(top, { times: 0, leave });
        break;
      }
      failed = false;
    } catch (e) {
      // Once is no reason to stop: a person may be deleting it at this moment, as they are told below.
      if (failed) throw e;
      failed = true;
      yield;
      continue;
    }
    if (Date.now() > until) {
      const pid = readLock(store, REF).split(" ")[0];
      throw new Error(
        `another command (process ${pid || "unknown"}) is still working on the map of ${top}: try again when it has ended. If there is no such command, delete ${store}`,
      );
    }
    clear();
    yield;
  }
  const here = /** @type {{ times: number, leave: () => void }} */ (
    entered.get(top)
  );
  here.times += 1;
  return () => {
    here.times -= 1;
    if (here.times) return;
    entered.delete(top);
    try {
      here.leave();
    } catch {
      // The lock names a process that is about to end.
    }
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
