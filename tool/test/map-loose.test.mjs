// The map's folder where its branch is out of reach: a copy without a repository, one in another repository, no Git.
// Run: node --test tool/test/map-loose.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  folder,
  inFolder,
  place,
  repository,
  tip,
} from "./helpers/map-repos.mjs";
import { CONFIG, TOOL, command, one, verdict } from "./helpers/map-saves.mjs";

test("the map's folder is a copy with no repository, or in another one: commands run as without a branch", async () => {
  const p = one();
  const loose = place("loose");
  const within = path.join(repository().root, "sub");
  for (const to of [loose, within]) {
    fs.cpSync(folder(p), path.join(to, ".feature-map"), { recursive: true });
    fs.rmSync(path.join(to, ".feature-map/.git"));
    const before = tip(p);
    const lines = [
      ["check", CONFIG],
      ["check", CONFIG, "--no-save"],
    ];
    if (to === loose) lines.push(["check"]);
    for (const args of lines) {
      const r = await command(to, args);
      assert.deepEqual([r.code, r.err], [0, ""], `${to} ${args.join(" ")}`);
      assert.match(r.out, /0 of 12 features/);
    }
    const r = await verdict({ ...p, root: to }, "mx-01", "loose");
    assert.deepEqual([r.code, r.err], [0, ""]);
    const app = fs.readFileSync(path.join(to, ".feature-map/plan/app.json"));
    assert.match(String(app), /"loose"/);
    assert.equal(tip(p), before);
  }
  const r = await command(loose, ["save", "x"]);
  assert.equal(r.code, 1);
  assert.match(
    r.err,
    /^feature-bind: not saved, .*is not in a Git repository$/m,
  );
  assert.doesNotMatch(r.err, /Command failed/);
});

test("a checkout of the map in a repository without files: what is written there is said not to be saved", async () => {
  const p = one();
  const before = tip(p);
  p.git("config", "core.bare", "true");
  const r = await verdict(p, "mx-01", "bare");
  assert.equal(r.code, 0, r.err);
  assert.match(
    r.err,
    /^this change is not saved, it stays in \.feature-map\/: .*no files checked out/,
  );
  const read = await command(p.root, ["check", CONFIG]);
  assert.deepEqual([read.code, read.err], [0, ""]);
  p.git("config", "core.bare", "false");
  assert.equal(tip(p), before);
});

test("Git is not there: a command runs, and one that writes says that it is not saved", () => {
  const p = one();
  const before = tip(p);
  /** @param {string[]} args */
  const run = (...args) =>
    spawnSync(process.execPath, [path.join(TOOL, "bind.mjs"), ...args], {
      cwd: p.root,
      env: { PATH: "/nowhere" },
      encoding: "utf8",
    });
  const read = run("check", CONFIG);
  assert.deepEqual([read.status, read.stderr], [0, ""]);
  const wrote = run("app", CONFIG, "--verdict", "mx-01", "--state", "in");
  assert.equal(wrote.status, 0, wrote.stderr);
  assert.match(
    wrote.stderr,
    /^this change is not saved, it stays in \.feature-map\/: Git is not installed, or not on the PATH\n$/,
  );
  assert.equal(run("save", "x").status, 1);
  assert.equal(tip(p), before);
  assert.match(inFolder(p, "status", "--porcelain"), /plan\/app\.json/);
});
