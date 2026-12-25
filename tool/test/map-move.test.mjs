// `branch`: a map that is kept in the code gets a branch of its own, and the moved map builds the same page.
// Run: node --test tool/test/map-move.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "../lib/build.mjs";
import { gitBytes } from "../lib/git.mjs";
import { loadConfig } from "../lib/project.mjs";
import { folder, head, inFolder, place, tip } from "./helpers/map-repos.mjs";
import {
  BOARD,
  CFG,
  OWN,
  RECORDED,
  REF,
  WRITE,
  code,
  contentId,
  firstOf,
  meddled,
  movable,
  namesIn,
  onBranch,
  refs,
  settled,
} from "./helpers/map-moves.mjs";
import { command } from "./helpers/map-saves.mjs";
import { builtData } from "./helpers/page-data.mjs";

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

test("the page needs a file that is not in Git: nothing is made, and it says what to commit", () => {
  const p = movable((q) => {
    q.edit((c) => (c.import.app.ui = ["log/app-ui"]));
    q.put(".gitignore", ".cache/\nfeature-map/log/app-ui/\n");
  });
  p.put("feature-map/log/app-ui/mixer.txt", "Mute the drum\n");
  const before = [refs(p), code(p)];
  const dry = p.run("branch", CFG);
  assert.match(dry, /not in Git[^\n]*: feature-map\/log\/app-ui\/\./);
  assert.match(dry, /the move is refused if the page uses[^\n]*commit/);
  assert.doesNotMatch(dry, /copy/i);
  assert.throws(
    () => p.run("branch", CFG, "--write"),
    /builds a different page[\s\S]*not in Git[^\n]*: feature-map\/log\/app-ui\/\. Commit [^\n]*`git add -f feature-map\/log\/app-ui`[^\n]* run this again[\s\S]*removed again/,
  );
  assert.deepEqual([refs(p), code(p)], before);
  assert.equal(fs.existsSync(folder(p)), false);
  assert.equal(p.git("worktree", "list").trim().split("\n").length, 1);
  // As it says.
  p.git("add", "-f", "feature-map/log/app-ui/");
  p.git("commit", "-qm", "the captured screen is in Git");
  p.run("branch", CFG, "--write");
  assert.equal(onBranch(p, "log/app-ui/mixer.txt"), "Mute the drum\n");
});

test("a file that Git ignores and the page does not show is a note, not a reason to stop", () => {
  const p = movable((q) => {
    q.put(".gitignore", ".cache/\n*.mov\n");
    q.git("mv", "design/app", "design/old");
    q.edit((c) => (c.canvases[0].dir = "../design/old"));
  });
  // By its name of today, and where it goes.
  p.put("design/old/запись.mov", "film");
  p.put("feature-map/notes.mov", "film");
  assert.match(p.run("branch", CFG), /`git add -f <file>`/);
  const out = p.run("branch", CFG, "--write");
  assert.match(
    out,
    /! not in Git[^\n]*page does not need[^\n]*copy[^\n]*: design\/old\/запись\.mov to \.feature-map\/design\/app\/запись\.mov/,
  );
  assert.equal(tip(p), head(p));
});

test("another page and nothing to commit: it says to run it again, and when to report it", async () => {
  const p = movable();
  const r = await meddled(
    p,
    `if (words.includes(" read-tree -m -u "))
       fs.appendFileSync("docs/plan.md", "MX-02 is planned, too");`,
  );
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.err,
    /is not the same\. [^\n]*changed while[^\n]*run this again[^\n]*report/,
  );
  assert.equal((await command(p.root, WRITE)).code, 0);
});

test("the map in the code builds no page: it says how to see that, and what then", () => {
  const p = movable((q) =>
    q.edit((c) => (c.canvases[0].runtime = "../design/app/none.js")),
  );
  assert.throws(
    () => p.run("branch", CFG, "--write"),
    /builds no page[^\n]*none\.js[^\n]*`build feature-map\/config\.json`[^\n]*commit[^\n]*run this again/,
  );
  assert.throws(() => p.run("build", CFG), /none\.js/);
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

test("the branch says which folder it is from: that copy is refused, another map is not even remarked on", async () => {
  const p = movable();
  p.run(...WRITE);
  fs.rmSync(path.join(p.root, ".feature-map.json"));
  const old = await command(p.root, ["build", CFG]);
  assert.deepEqual([old.code, old.out], [1, ""]);
  assert.match(old.err, /is an old copy/);
  fs.cpSync(path.join(p.root, "feature-map"), path.join(p.root, "other-map"), {
    recursive: true,
  });
  const other = await command(p.root, ["build", "other-map/config.json"]);
  assert.deepEqual([other.code, other.err], [0, ""]);
});

const MUTE = "export const Mute = () => (\n  <Text>Mute the drum</Text>\n);\n";

test("a map with saved screens in its folder, or in a design's, is moved, and the page names their new place", () => {
  for (const [at, to, more] of /** @type {const} */ ([
    ["feature-map/log/app-ui", "log/app-ui", {}],
    ["design/app/screens", "design/app/screens", {}],
    ["feature-map/log/app-ui", "log/app-ui", { evidence: false }],
  ])) {
    const p = movable((q) => {
      q.put("app/src/Mute.tsx", MUTE);
      q.put(`${at}/mixer.txt`, "Mute the drum\n");
      q.edit((c) => {
        c.import.app.ui = [path.posix.relative("feature-map", at)];
        Object.assign(c.import, more);
      });
    });
    const said = p.run(...WRITE);
    assert.match(said, /saved screens/);
    const out = place();
    build(loadConfig(path.join(p.root, OWN)), { dry: true, out });
    const data = JSON.stringify(builtData(out));
    // Without evidence the project is the map's folder itself.
    const top = "evidence" in more ? "" : ".feature-map/";
    assert.ok(data.includes(`"${top}${to}/mixer.txt"`));
    assert.ok(!data.includes(`"${at}/mixer.txt"`));
    assert.match(onBranch(p, "config.json"), new RegExp(`"${to}"`));
    settled(p);
  }
});

test("saved screens do not hide another difference of the page", async () => {
  const p = movable((q) => {
    q.put("app/src/Mute.tsx", MUTE);
    q.put("feature-map/log/app-ui/mixer.txt", "Mute the drum\n");
    q.edit((c) => (c.import.app.ui = ["log/app-ui"]));
  });
  const r = await meddled(
    p,
    `if (words.includes("worktree add") && !globalThis.once) {
      globalThis.once = true;
      fs.appendFileSync("docs/plan.md", "MX-02 too, since now\\n");
    }`,
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.err, /builds a different page/);
});
