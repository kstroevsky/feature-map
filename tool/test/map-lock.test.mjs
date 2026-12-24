// One command at a time in a map's folder: several at once open it once, and one that was killed does not stop the rest.
// Run: node --test tool/test/map-lock.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findMap } from "../lib/map/branch.mjs";
import {
  swapLock,
  withFolderLock,
  withFolderLockSync,
} from "../lib/map/lock.mjs";
import {
  copy,
  folder,
  gone,
  head,
  inFolder,
  linked,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const LIB = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../lib/map",
);
const REF = "refs/worktree/map-command";
/** @param {Repo} p */
const held = (p) => p.git("for-each-ref", REF) !== "";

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
    assert.equal(held(second), false, "every checkout has its own");
    const text = q.git("cat-file", "blob", REF);
    assert.equal(text, String(process.pid));
  });
  assert.deepEqual(steps, ["async", "sync"]);
  assert.equal(held(q), false);
  const fails = async () => {
    throw new Error("no luck");
  };
  await assert.rejects(withFolderLock(dir, fails), /no luck/);
  assert.equal(held(q), false);
  assert.equal(
    swapLock(q.root, REF, "1", () => false),
    true,
    "it was free",
  );
  assert.equal(
    swapLock(q.root, REF, "2", () => false),
    false,
  );
  assert.equal(
    swapLock(q.root, REF, "2", (by) => by === "1"),
    true,
  );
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
  const named = new RegExp(`process ${pid}\\b.*update-ref -d ${REF}`);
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
