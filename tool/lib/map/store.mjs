// @ts-check
// Locks that say who holds them. Each is a ref, and Git decides who gets it: it changes a ref only from the value the
// caller saw, so of several commands that find the lock of a killed one, one takes it over. These refs are in a small
// repository of their own. Among the code's, a `git gc` in another checkout deletes what they name, and then the code's
// `git fetch` fails; and to delete a ref, Git locks the packed refs of the whole repository.

import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";

const HEAD = "ref: refs/heads/none\n";
/** How often a waiting command sees the file with which Git changes a ref, before that counts as left by a killed one. */
const LEFT = 40;

/** "" when it is not there. @param {string} file */
function textOf(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code === "ENOENT") return "";
    throw e;
  }
}

/**
 * Makes the repository for locks, or what is missing of it. Several commands can do it at once. Not with `git init`,
 * which follows a person's settings and templates.
 * @param {string} store  its folder, in a Git directory
 */
export function makeStore(store) {
  for (const name of ["objects", "refs"])
    fs.mkdirSync(path.join(store, name), { recursive: true });
  const head = path.join(store, "HEAD");
  if (textOf(head) === HEAD) return;
  const own = `${head}.${process.pid}`;
  fs.writeFileSync(own, HEAD);
  fs.renameSync(own, head);
}

/** @param {string} store @param {string[]} args @param {string} [input] */
const inStore = (store, args, input) =>
  git(
    store,
    // A person may have Git keep a history of every ref: here it would only grow.
    [`--git-dir=${store}`, "-c", "core.logAllRefUpdates=false", ...args],
    { input, env: { LC_ALL: "C" } }, // what it says is read below
  );

/** Makes an object of a value. @param {string} store @param {string} value */
const put = (store, value) =>
  inStore(store, ["hash-object", "-w", "--stdin"], value);
/** @param {string} store @param {string} id */
const drop = (store, id) =>
  fs.rmSync(path.join(store, "objects", id.slice(0, 2), id.slice(2)), {
    force: true,
  });

/** The object a ref names, or "": also when its file is not as Git writes it. @param {string} file */
const idIn = (file) => /^([0-9a-f]{40,})\n$/.exec(textOf(file))?.[1] || "";

/** What a lock holds, and the object that is in. @param {string} store @param {string} ref */
function read(store, ref) {
  const id = idIn(path.join(store, ref));
  if (!id) return { id, held: "" };
  try {
    const [about, ...held] = inStore(
      store,
      ["cat-file", "--batch"],
      `${id}\n`,
    ).split("\n");
    return { id, held: / blob \d+$/.test(about) ? held.join("\n") : "" };
  } catch (e) {
    const { status } = /** @type {{ status?: number | null }} */ (e);
    if (typeof status !== "number") throw e;
    return { id, held: "" }; // Git ran, and could not read it
  }
}

/**
 * What a lock holds; "" when it is free. A value that is gone or cannot be read is free too: whoever gives a lock back
 * deletes the value, and a power cut can leave half of one.
 * @param {string} store
 * @param {string} ref
 */
export const readLock = (store, ref) => read(store, ref).held;

/**
 * Git refuses to change a ref whose file a power cut left empty or garbled.
 * @param {string} file
 * @returns {boolean}  whether it was like that
 */
function mend(file) {
  if (idIn(file) || !fs.existsSync(file)) return false;
  const lock = `${file}.lock`; // Git's own: nobody else changes the ref meanwhile
  try {
    fs.writeFileSync(lock, "", { flag: "wx" });
  } catch (e) {
    return /** @type {NodeJS.ErrnoException} */ (e).code === "EEXIST";
  }
  if (!idIn(file)) fs.rmSync(file, { force: true });
  fs.rmSync(lock, { force: true });
  return true;
}

/**
 * Puts a value into a lock that is free, or whose holder is gone.
 * @param {string} store  as `makeStore` made it
 * @param {string} ref
 * @param {string} mine  never the same twice: who saw it once would take a later one for it
 * @param {(held: string) => boolean} free  whether the holder it names is gone
 * @returns {boolean}  false: somebody holds it, or was faster
 */
export function swapLock(store, ref, mine, free) {
  const file = path.join(store, ref);
  const now = () => (fs.existsSync(file) ? `: ${textOf(file)}` : "");
  const before = now();
  const { id, held } = read(store, ref);
  if (held && !free(held)) return false;
  const next = put(store, mine); // fails at once where nothing can be written
  try {
    inStore(store, ["update-ref", ref, next, id || "0".repeat(next.length)]);
  } catch (e) {
    drop(store, next);
    // A free lock always looks the same. Who was faster may have given it back by now, and only Git saw them.
    const { stderr } = /** @type {{ stderr?: Buffer }} */ (e);
    if (/ but expected /.test(String(stderr))) return false;
    if (mend(file) || now() !== before || fs.existsSync(`${file}.lock`))
      return false;
    throw e; // nobody was faster: Git cannot change it
  }
  try {
    if (id) drop(store, id);
  } catch {
    // Nothing names it any more, and the lock is had: it may stay.
  }
  return true;
}

/**
 * Gives a lock back, if it still has the value.
 * @param {string} store
 * @param {string} ref
 * @param {string} mine
 */
export function freeLock(store, ref, mine) {
  const { id, held } = read(store, ref);
  if (held !== mine) return;
  try {
    inStore(store, ["update-ref", ref, put(store, ""), id]);
  } catch {
    // Without its value the lock is free as well.
  }
  drop(store, id);
}

/**
 * Git changes a ref with a file beside it, which is there for a moment. Killed in that moment it leaves the file, and
 * nobody can change the ref any more.
 * @param {string} store
 * @param {string} ref
 * @returns {() => void}  to be called at every look: removes the file when it has stayed the same for long
 */
export function clearing(store, ref) {
  const file = path.join(store, `${ref}.lock`);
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
