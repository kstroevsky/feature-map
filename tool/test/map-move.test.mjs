// `branch`: a map that is kept in the code gets a branch of its own, and the moved map builds the same page.
// Run: node --test tool/test/map-move.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gitBytes } from "../lib/git.mjs";
import { folder, head, inFolder, tip } from "./helpers/map-repos.mjs";
import {
  BOARD,
  CFG,
  OWN,
  RECORDED,
  REF,
  code,
  contentId,
  firstOf,
  movable,
  namesIn,
  onBranch,
  refs,
} from "./helpers/map-moves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const moved = movable();
const was = code(moved);
const said = moved.run("branch", CFG, "--write");
const first = firstOf(moved);

test("without --write nothing changes, and it says what it would do", () => {
  const p = movable();
  const all = () => [
    code(p),
    fs.readdirSync(p.root),
    fs.readdirSync(path.join(p.root, ".git")).sort(),
    p.git("count-objects", "-v"),
    fs.readFileSync(path.join(p.root, ".git/info/exclude"), "utf8"),
  ];
  const before = all();
  const out = p.run("branch", CFG);
  assert.match(out, /dry run: add --write/);
  assert.match(out, new RegExp(`from +${tip(p, "main").slice(0, 7)} on main`));
  assert.match(out, /design\/app\//);
  assert.match(out, /3 old answers get the commit they were read at/);
  assert.match(out, /1 answer cites code that was not there then: mx-03/);
  assert.deepEqual(all(), before);
});

test("the branch starts with no parent, from the last committed map, and builds the same page", () => {
  const names = namesIn(moved, first);
  const top = new Set(names.map((f) => f.split("/")[0]));
  const main = tip(moved, "main");
  assert.match(moved.git("log", "-1", "--format=%B", first), new RegExp(main));
  for (const f of [
    ...[".feature-map.json", ".gitattributes", ".gitignore", "config.json"],
    ...["design", "plan", "product", "tool"],
  ])
    assert.equal(top.has(f), true, f);
  for (const f of ["app", "tools", "feature-map", ".cache", "dist"])
    assert.equal(top.has(f), false, f);
  assert.equal(names.includes("tool/bind.mjs"), true);
  assert.equal(names.includes("tool/.feature-map-vendor.json"), true);
  assert.equal(
    names.some((f) => f.startsWith("tool/test/")),
    false,
  );
  const id = contentId(moved, CFG);
  inFolder(moved, "checkout", "-q", first);
  assert.equal(contentId(moved, OWN), id);
  inFolder(moved, "checkout", "-q", "--detach", REF);
  assert.match(said, new RegExp(id));
});

test("the code stays as it was, and the folder is open, clean and hidden", () => {
  assert.deepEqual(code(moved), was);
  assert.equal(moved.git("status", "--porcelain"), "");
  assert.equal(head(moved), tip(moved));
  assert.equal(inFolder(moved, "status", "--porcelain", "--ignored"), "");
  const where = moved.run("where");
  assert.match(where, /on the branch feature-map, open in \.feature-map\//);
  assert.doesNotMatch(where, /!/);
  assert.match(moved.run("doctor", OWN), /every reference check out/);
});

test("what is about one state of the code is not taken: the last check, the cache, the built page", () => {
  const p = movable((q) => {
    for (const f of ["log/app.json", "log/evidence.json", "dist/index.html"])
      q.put(`feature-map/${f}`, "{}\n");
    q.put("feature-map/log/checks.json", "{}\n");
    q.put("feature-map/plan/.DS_Store", "x");
  });
  p.run("branch", CFG, "--write");
  const names = namesIn(p, firstOf(p));
  assert.deepEqual(
    names.filter((f) => /^(log|dist)\/|DS_Store/.test(f)),
    ["log/checks.json"],
  );
});

test("another content id: the branch and the folder are removed again, and the likely reason is named", () => {
  const p = movable((q) => {
    q.edit((c) => (c.import.app.ui = ["log/app-ui"]));
    q.put(".gitignore", ".cache/\nfeature-map/log/app-ui/\n");
  });
  p.put("feature-map/log/app-ui/mixer.txt", "Mute the drum\n");
  const before = [refs(p), code(p)];
  assert.match(p.run("branch", CFG), /not in Git[^\n]*: log\/app-ui\//);
  assert.throws(
    () => p.run("branch", CFG, "--write"),
    /builds a different page[\s\S]*not in Git: log\/app-ui\/[\s\S]*removed again/,
  );
  assert.deepEqual([refs(p), code(p)], before);
  assert.equal(fs.existsSync(folder(p)), false);
  assert.equal(p.git("worktree", "list").trim().split("\n").length, 1);
  // The reason is gone: the same command does it.
  p.put(".gitignore", ".cache/\n");
  p.commit("the captured screen is in Git");
  p.run("branch", CFG, "--write");
  assert.equal(onBranch(p, "log/app-ui/mixer.txt"), "Mute the drum\n");
});

test("a file that Git ignores and the page does not show is a note, not a reason to stop", () => {
  const p = movable((q) => q.put(".gitignore", ".cache/\n*.mov\n"));
  p.put("design/app/demo.mov", "film");
  const out = p.run("branch", CFG, "--write");
  assert.match(out, /! not in Git[^\n]*: design\/app\/demo\.mov/);
  assert.equal(tip(p), head(p));
});

test("the design copies keep their bytes, whatever this person's Git is set to", () => {
  const p = movable((q) => {
    q.git("config", "core.autocrlf", "input");
    q.put(BOARD, "<h1>Board</h1>\r\n<p>two</p>\r\n");
    q.put(".gitattributes", "*.html text eol=lf\n");
  });
  p.run("branch", CFG, "--write");
  const bytes = fs.readFileSync(path.join(p.root, BOARD));
  assert.equal(bytes.includes("\r\n"), true);
  assert.deepEqual(
    gitBytes(p.root, ["cat-file", "blob", `${firstOf(p)}:${BOARD}`]),
    bytes,
  );
  assert.deepEqual(fs.readFileSync(path.join(folder(p), BOARD)), bytes);
  assert.equal(inFolder(p, "status", "--porcelain"), "");
});

test("the ignore files of other tools are named, not edited", () => {
  const p = movable((q) => {
    for (const f of [".easignore", ".dockerignore", "eslint.config.mjs"])
      q.put(f, "// nothing\n");
    q.put(".prettierignore", ".feature-map/\n");
  });
  const out = p.run("branch", CFG, "--write");
  assert.match(
    out,
    /add \.feature-map\/ to \.dockerignore, \.easignore, eslint\.config\.mjs\b/,
  );
  assert.doesNotMatch(out, /prettierignore|\.gitignore/);
  assert.equal(p.git("status", "--porcelain"), "");
  assert.doesNotMatch(said, /add \.feature-map\/ to/);
});

test("it says what to do next", () => {
  assert.match(said, /\.feature-map\/config\.json/);
  assert.match(
    said,
    /no longer read[^\n]*feature-map\/, design\/app\/, tools\/feature-bind\//,
  );
  assert.match(said, /commit of its own/);
  assert.match(said, /nothing was pushed/i);
});

test("old answers get the commit they were read at, by their date and their branch", () => {
  const { features } = JSON.parse(onBranch(moved, "plan/app.json"));
  const old = JSON.parse(onBranch(moved, "plan/app.json", first)).features;
  /** @param {string} branch */
  const lastOn = (branch) =>
    moved
      .git(
        ...["rev-list", "-1", "--before=2026-01-03T23:59:59Z", branch],
        ...["--", "app/src"],
      )
      .trim();
  assert.notEqual(lastOn("main"), lastOn("feat/next"));
  assert.match(moved.git("log", "-1", "--format=%s", lastOn("main")), /level/);
  const line = "app/src/Mixer.tsx:2";
  const there = "feat/next:app/src/Mixer.tsx:1";
  assert.equal(features["mx-01"].commit, lastOn("main"));
  assert.deepEqual(Object.keys(features["mx-01"].code), [line]);
  assert.equal(features["mx-02"].commit, lastOn("feat/next"));
  assert.deepEqual(Object.keys(features["mx-02"].code), [there]);
  for (const id of ["mx-01", "mx-02", "mx-04"]) {
    const { commit, code: prints, match, ...rest } = features[id];
    assert.deepEqual(rest, old[id]);
    // What the automatic check found then matters only for something that was not built.
    assert.equal(match, id === "mx-04" ? "none" : undefined);
  }
  assert.equal(features["mx-04"].commit, lastOn("main"));
  assert.deepEqual(features["mx-03"], old["mx-03"]);
  assert.deepEqual(features["mx-05"], RECORDED);
  assert.match(said, /1 answer cites code that was not there then: mx-03/);
  assert.deepEqual(
    moved.git("diff", "--name-only", first, REF).trim().split("\n"),
    ["plan/app.json"],
  );
  assert.equal(moved.git("rev-list", "--count", REF).trim(), "2");
});

test("no old answers: one commit is enough", () => {
  const p = movable((q) =>
    q.put("feature-map/plan/app.json", { features: { "mx-05": RECORDED } }),
  );
  const out = p.run("branch", CFG, "--write");
  assert.equal(tip(p), firstOf(p));
  assert.doesNotMatch(out, /answer/);
});
