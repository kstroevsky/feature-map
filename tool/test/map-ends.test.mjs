// The ways a command can end that has changed the map: what is not saved is always said, and stays in the folder.
// Run: node --test tool/test/map-ends.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { folder, inFolder, tip } from "./helpers/map-repos.mjs";
import { asCommand, one } from "./helpers/map-saves.mjs";

const HALF = `fs.writeFileSync(".feature-map/plan/half.json", "[]");`;
/** A repository with no commit in the map's folder: Git cannot make a tree of the folder then. */
const UNREADABLE = `const { execFileSync } = await import("node:child_process");
  execFileSync("git", ["init", "-q", ".feature-map/nested"]);`;

test("a command that fails after it changed files: the change stays in the folder, and is said", () => {
  for (const [end, code, why] of /** @type {const} */ ([
    [`throw new Error("no luck");`, 1, /^feature-bind: no luck$/m],
    [`process.exit(0);`, 1, /./],
    [`process.exit(3);`, 3, /./],
    [`await new Promise(() => {});`, 1, /./],
  ])) {
    const p = one();
    const before = tip(p);
    const r = asCommand(
      p,
      `fs.writeFileSync(".feature-map/plan/half.json", "[]"); ${end}`,
    );
    assert.equal(r.status, code, end + r.stderr);
    assert.match(r.stderr, why);
    assert.match(r.stderr, /plan\/half\.json/);
    assert.match(r.stderr, / save /);
    assert.equal(tip(p), before);
    assert.equal(inFolder(p, "status", "--porcelain"), "?? plan/half.json");
    // One that failed with nothing changed has only its own words.
    fs.rmSync(path.join(folder(p), "plan/half.json"));
    const plain = asCommand(p, `throw new Error("no luck");`);
    assert.equal(plain.stderr, "feature-bind: no luck\n");
  }
});

test("a command's own error is what it ends with, also when Git cannot read what it left", () => {
  const p = one();
  const before = tip(p);
  const r = asCommand(
    p,
    `${HALF} ${UNREADABLE} throw new Error("the reason");`,
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^feature-bind: the reason$/m);
  assert.match(r.stderr, /^not saved: .*nested.*\n {2}cd .* save /m);
  assert.doesNotMatch(r.stderr, /Command failed/);
  assert.equal(tip(p), before);
});

test("a command that has ended well, and Git cannot read the folder: it says that the change is not saved", () => {
  const p = one();
  const before = tip(p);
  const r = asCommand(p, `${HALF} ${UNREADABLE} console.log("done");`);
  assert.deepEqual([r.status, r.stdout], [1, "done\n"]);
  assert.match(
    r.stderr,
    /^not saved, it stays in \.feature-map\/: .*nested.*\n {2}cd .* save done\n$/,
  );
  assert.equal(tip(p), before);
  // As it says: mended, then saved.
  fs.rmSync(path.join(folder(p), "nested"), { recursive: true });
  assert.equal(asCommand(p, `console.log("x");`).status, 0);
  assert.equal(inFolder(p, "status", "--porcelain"), "?? plan/half.json");
});
