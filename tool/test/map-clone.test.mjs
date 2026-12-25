// A map in a clone that does not have all of the repository: no branch of its own yet, or no contents of the files.
// Run: node --test tool/test/map-clone.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { findMap } from "../lib/map/branch.mjs";
import {
  copy,
  filesIn,
  folder,
  gone,
  head,
  inCodeAndMoved,
  inFolder,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import { at } from "./helpers/repo.mjs";

test("a clone that fetched only the remote copy gets the branch from it", () => {
  const clone = at(place());
  execFileSync("git", ["clone", "-q", gone.root, clone.root], {
    stdio: "pipe",
  });
  assert.throws(() => clone.git("rev-parse", "--verify", "-q", "feature-map"));
  const config = fs.readFileSync(path.join(clone.root, ".git", "config"));
  assert.equal(findMap(clone.root, { checkout: true }).kind, "own");
  assert.equal(tip(clone), tip(clone, "origin/feature-map"));
  assert.equal(head(clone), tip(clone));
  assert.deepEqual(
    fs.readFileSync(path.join(clone.root, ".git", "config")),
    config,
    "the code's own settings are not written",
  );
});

test("a clone without the files' contents: `where` fetches nothing, and a map it cannot read is still the map", () => {
  const source = copy(inCodeAndMoved);
  source.git("config", "uploadpack.allowFilter", "true");
  source.git("config", "uploadpack.allowAnySHA1InWant", "true");
  const partial = () => {
    const clone = at(place());
    execFileSync(
      "git",
      [
        ...["clone", "-q", "--filter=blob:none"],
        ...["file://" + source.root, clone.root],
      ],
      { stdio: "pipe" },
    );
    return clone;
  };
  const objects = (/** @type {string} */ root) =>
    filesIn(path.join(root, ".git", "objects"));
  const near = partial();
  const far = partial();
  far.git("remote", "set-url", "origin", "file:///nowhere");
  for (const clone of [far, near]) {
    const before = objects(clone.root);
    const s = findMap(clone.root);
    assert.deepEqual([s.kind, s.config], ["own", ""], "not the old copy");
    assert.deepEqual(objects(clone.root), before);
    assert.match(s.notes.join(), /`where --checkout` fetches/);
  }
  const s = findMap(near.root, { checkout: true });
  assert.deepEqual([s.kind, s.made, s.notes], ["own", true, []]);
  assert.equal(inFolder(near, "status", "--porcelain"), "");
  const cut = findMap(far.root, { checkout: true });
  assert.deepEqual([cut.kind, cut.config, cut.made], ["own", "", false]);
  assert.match(cut.notes.join(), /could not be fetched: .*nowhere/);
  assert.equal(fs.existsSync(folder(far)), false);
  // The marker alone is there, from an earlier look: the rest still has to come.
  far.git("remote", "set-url", "origin", "file://" + source.root);
  far.git("cat-file", "blob", "origin/feature-map:.feature-map.json");
  far.git("remote", "set-url", "origin", "file:///nowhere");
  assert.equal(findMap(far.root).kind, "own");
  // The folder stays, not finished, and the next run goes on in it.
  for (let i = 0; i < 2; i += 1) {
    const half = findMap(far.root, { checkout: true });
    assert.deepEqual([half.kind, half.config, half.made], ["own", "", false]);
    assert.match(
      half.notes.join(),
      /cut short.*nowhere.*`where --checkout` finishes it/,
    );
  }
  assert.match(findMap(far.root).notes.join(), /cut short/);
  far.git("remote", "set-url", "origin", "file://" + source.root);
  const done = findMap(far.root, { checkout: true });
  assert.deepEqual([done.made, !!done.config, done.notes], [true, true, []]);
  assert.equal(head(far), tip(far));
  assert.equal(inFolder(far, "status", "--porcelain"), "");
  // The same for a newer save: Git deletes files before it finds that it cannot fetch the others.
  source.commitTo("feature-map", "newer", {
    "README.md": null,
    "plan/new.json": '["only here"]\n',
  });
  far.git("fetch", "-q");
  far.git("branch", "-qf", "feature-map", "origin/feature-map");
  far.git("remote", "set-url", "origin", "file:///nowhere");
  for (let i = 0; i < 2; i += 1) {
    const s = findMap(far.root, { checkout: true });
    assert.deepEqual([s.config, s.moved], ["", false]);
    assert.match(s.notes.join(), /cut short.*nowhere/);
  }
  far.git("remote", "set-url", "origin", "file://" + source.root);
  assert.equal(findMap(far.root, { checkout: true }).moved, true);
  assert.equal(head(far), tip(far));
  assert.equal(inFolder(far, "status", "--porcelain"), "");
});
