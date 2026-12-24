// Finding a map: on a branch of its own, opened in `.feature-map/` without the code noticing, or in the code.
// Run: node --test tool/test/map-branch.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findMap } from "../lib/map/branch.mjs";
import {
  FOLDER,
  copy,
  empty,
  filesIn,
  folder,
  gone,
  head,
  home,
  inCode,
  inCodeAndMoved,
  inFolder,
  linked,
  opened,
  place,
  repository,
  tip,
} from "./helpers/map-repos.mjs";
import { at } from "./helpers/repo.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "bind.mjs",
);

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const p = copy(gone);
const other = linked(p, "work");

/** Everything in the project's folder, its repository included, with sizes and times. @param {Repo} p */
const everything = (p) =>
  filesIn(p.root).map((f) => {
    const s = fs.lstatSync(path.join(p.root, f));
    return [f, s.size, s.mtimeMs];
  });
/** @param {string} dir @param {string[]} args @param {Record<string, string>} [env] */
const bind = (dir, args, env = {}) => {
  const r = spawnSync(process.execPath, [BIND, ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.doesNotMatch(r.stdout + r.stderr, /\n\s+at .*:\d+/, "a stack trace");
  return r;
};

test("the folder, then the branch, then a map in the code", () => {
  const closed = findMap(p.root);
  assert.deepEqual(
    [closed.kind, closed.config, closed.made],
    ["own", "", false],
  );
  assert.match(closed.notes.join(), /where --checkout/);
  const s = findMap(p.root, { checkout: true });
  assert.deepEqual(s, {
    kind: "own",
    root: p.root,
    dir: folder(p),
    config: path.join(folder(p), "config.json"),
    made: true,
    moved: false,
    toolChanged: false,
    unsure: "",
    notes: [],
  });
  assert.deepEqual(findMap(p.root, { checkout: true }), { ...s, made: false });
  assert.deepEqual(findMap(p.root), { ...s, made: false });
  const code = findMap(inCode.root, { checkout: true });
  assert.deepEqual(
    [code.kind, code.config, code.notes],
    ["code", path.join(inCode.root, "feature-map", "config.json"), []],
  );
  const moved = findMap(inCodeAndMoved.root);
  assert.deepEqual([moved.kind, moved.config], ["own", ""], "not the old copy");
  assert.equal(findMap(empty.root, { checkout: true }).kind, "none");
  assert.equal(empty.git("status", "--porcelain"), "");
});

test("the code's Git leaves the folder alone, in every checkout, and the branch stays free", () => {
  findMap(p.root, { checkout: true });
  opened(other);
  for (const repo of [p, other]) {
    repo.git("add", "-A");
    repo.git("clean", "-fdxq");
    repo.git("checkout", "-q", "--detach", "feat/next");
    assert.equal(repo.git("status", "--porcelain"), "");
    assert.equal(fs.existsSync(path.join(folder(repo), "config.json")), true);
    assert.equal(inFolder(repo, "rev-parse", "--abbrev-ref", "HEAD"), "HEAD");
  }
  p.git("checkout", "-q", "main");
  other.git("checkout", "-q", "work");
});

test("the line in info/exclude is added once, after what is there", () => {
  const q = copy(gone);
  const second = linked(q, "second");
  const file = path.join(q.root, ".git", "info", "exclude");
  const before = "# mine\r\nnotes/\r\n*.local"; // no last line end
  fs.writeFileSync(file, before);
  for (const repo of [q, second]) opened(repo);
  findMap(q.root, { checkout: true });
  assert.equal(
    fs.readFileSync(file, "utf8"),
    before + "\n/.feature-map/\n",
    "one line, for every checkout",
  );
  assert.equal(q.git("check-ignore", "a.local").trim(), "a.local");

  // A folder somebody opened without the line gets it too.
  fs.writeFileSync(file, "");
  assert.equal(q.git("status", "--porcelain"), "?? .feature-map/\n");
  findMap(q.root, { checkout: true });
  assert.equal(q.git("status", "--porcelain"), "");

  // Written by hand as people do, and a repository without the file.
  const byHand = copy(gone);
  const own = path.join(byHand.root, ".git", "info", "exclude");
  fs.writeFileSync(own, ".feature-map\n");
  opened(byHand);
  assert.equal(fs.readFileSync(own, "utf8"), ".feature-map\n");
  const without = copy(gone);
  fs.rmSync(path.join(without.root, ".git", "info"), { recursive: true });
  opened(without);
  assert.equal(without.git("status", "--porcelain"), "");
});

test("a .gitignore of the code that shows the folder again is said", () => {
  const q = copy(gone);
  q.put(".gitignore", "*\n!*/\n!app/**\n");
  q.commit("a list of what is kept");
  const s = findMap(q.root, { checkout: true });
  assert.equal(s.made, true);
  assert.match(s.notes.join(), /\.gitignore shows \.feature-map\/ again/);
});

test("without checkout nothing changes, on disk or in Git", () => {
  const closed = copy(gone);
  const fetched = copy(gone);
  fetched.git("update-ref", "refs/remotes/origin/feature-map", tip(fetched));
  fetched.git("branch", "-qD", "feature-map");
  const removed = opened(copy(gone));
  fs.rmSync(folder(removed), { recursive: true });
  const behind = opened(copy(gone));
  behind.commitTo("feature-map", "a save", { "plan/new.json": "[]\n" });
  behind.put(".feature-map/plan/mine.json", "[]\n");
  const was = opened(copy(gone));
  const renamed = at(place());
  fs.renameSync(was.root, renamed.root);
  for (const [repo, note] of /** @type {Array<[Repo, RegExp]>} */ ([
    [closed, /not open in this checkout yet/],
    [fetched, /not open in this checkout yet/],
    [removed, /not open in this checkout yet/],
    [behind, /newer saves/],
    [renamed, /moved or copied from/],
  ])) {
    const before = everything(repo);
    const s = findMap(repo.root);
    assert.deepEqual([s.kind, s.made, s.moved], ["own", false, false]);
    assert.match(s.notes.join(), note);
    assert.match(s.notes.join(), /`where --checkout`/);
    assert.deepEqual(everything(repo), before);
  }
});

test("branches named feature-map/… leave no room for the branch: said, and nothing is made", () => {
  const q = copy(gone);
  q.git("update-ref", "refs/remotes/origin/feature-map", tip(q));
  q.git("branch", "-qD", "feature-map");
  q.git("branch", "feature-map/x");
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
  assert.match(s.notes.join(), /feature-map\/x' exists/);
  assert.equal(fs.existsSync(folder(q)), false);
});

test("not a map: a branch without the marker, and one that holds the code too", () => {
  const plain = copy(empty);
  plain.git("branch", "feature-map");
  const s = findMap(plain.root, { checkout: true });
  assert.equal(s.kind, "none");
  assert.match(s.notes.join(), /the branch feature-map is not a map/);
  // Today's `"commit": "feature-map"`: the branch starts from the code, with the map in its folder or at the root.
  const fixedBranch = copy(inCode);
  fixedBranch.git("branch", "feature-map");
  const atRoot = repository();
  atRoot.put("config.json", "{}");
  atRoot.put(".feature-map.json", {
    config: "config.json",
    commit: "feature-map",
  });
  atRoot.commit("a map at the project's root");
  atRoot.git("branch", "feature-map");
  for (const repo of [fixedBranch, atRoot]) {
    const s = findMap(repo.root, { checkout: true });
    assert.deepEqual([s.kind, s.notes], ["code", []]);
    assert.equal(fs.existsSync(folder(repo)), false);
  }
});

test("a code branch that tracks files in .feature-map/ is named, and nothing is checked out over them", () => {
  const tracks = copy(gone);
  tracks.git("checkout", "-q", "feat/next");
  tracks.put(".feature-map/notes.md", "the code's own\n");
  tracks.commit("a folder of that name");
  for (const branch of ["feat/next", "main"]) {
    tracks.git("checkout", "-q", branch);
    const s = findMap(tracks.root, { checkout: true });
    assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
    assert.match(s.notes.join(), /feat\/next tracks \.feature-map\//);
    assert.equal(tracks.git("status", "--porcelain"), "");
    assert.equal(fs.existsSync(folder(tracks)), branch === "feat/next");
  }
  // Only fetched, it is in nobody's way yet.
  tracks.git("update-ref", "refs/remotes/origin/feat/next", "feat/next");
  tracks.git("branch", "-qD", "feat/next");
  tracks.git(
    ...["symbolic-ref", "refs/remotes/origin/HEAD"],
    "refs/remotes/origin/feat/next",
  );
  const s = findMap(tracks.root, { checkout: true });
  assert.equal(s.made, true);
  assert.match(s.notes.join(), /origin\/feat\/next tracks \.feature-map\//);
});

test("a folder of that name that is not the map's stays as it is, and is said", () => {
  const q = copy(gone);
  q.put(".feature-map/mine.txt", "words\n");
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
  assert.match(s.notes.join(), /is not the map's folder/);
  assert.deepEqual(filesIn(folder(q)), ["mine.txt"]);
  // A map in the code whose folder has that name is a map in the code.
  const named = copy(inCode);
  named.git("mv", "feature-map", FOLDER);
  named.put(".feature-map.json", { config: ".feature-map/config.json" });
  named.commit("renamed");
  assert.equal(findMap(named.root, { checkout: true }).kind, "code");
  assert.equal(named.git("status", "--porcelain"), "");
});

test("a folder deleted by hand is checked out again, and the code's checkout hooks do not run", () => {
  const q = opened(copy(gone));
  const hookRan = path.join(q.root, ".git", "hook-ran");
  for (const hook of ["post-checkout", "reference-transaction"]) {
    const file = path.join(q.root, ".git", "hooks", hook);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\necho ran > '${hookRan}'\n`, {
      mode: 0o755,
    });
  }
  fs.rmSync(folder(q), { recursive: true });
  assert.equal(findMap(q.root, { checkout: true }).made, true);
  assert.equal(inFolder(q, "status", "--porcelain"), "");
  assert.equal(fs.existsSync(hookRan), false);
  q.git("checkout", "-q", "--detach");
  assert.equal(fs.existsSync(hookRan), true, "the hooks do work");
});

test("any folder of a project, whatever its path and wherever Git keeps its data", () => {
  const q = copy(gone, "Проект ё 2 [x]");
  q.git("init", "-q", "--separate-git-dir", place("git data"));
  const side = linked(q, "side", "ещё один");
  for (const repo of [q, side]) {
    const below = path.join(repo.root, "app", "src");
    const s = findMap(below, { checkout: true });
    assert.deepEqual(
      [s.kind, s.made, s.root, s.dir, s.notes],
      ["own", true, repo.root, folder(repo), []],
    );
    // From inside the map's folder it is the same map, not one more in it.
    const inside = path.join(folder(repo), "plan");
    assert.deepEqual(findMap(inside, { checkout: true }), {
      ...s,
      made: false,
    });
    assert.equal(repo.git("status", "--porcelain"), "");
  }
  const code = findMap(path.join(inCode.root, "app", "src"));
  assert.deepEqual([code.kind, code.root], ["code", inCode.root]);
});

test("the map is that of the repository holding the folder, not of one inside it", () => {
  const outer = repository();
  outer.put(".gitignore", "app/\n");
  outer.commit("the app has its own repository");
  const app = copy(gone, path.relative(home, path.join(outer.root, "app")));
  assert.equal(findMap(outer.root, { checkout: true }).kind, "none");
  assert.equal(findMap(app.root).kind, "own");
  opened(app);
  assert.equal(findMap(outer.root, { checkout: true }).kind, "none");
  // And the other way round: the project has the map, the repository inside it does not.
  const around = opened(copy(gone));
  copy(empty, path.relative(home, path.join(around.root, "lib")));
  const lib = findMap(path.join(around.root, "lib"), { checkout: true });
  assert.equal(lib.kind, "none");
});

test("no repository, no checkout, no folder, no Git: a plain sentence", () => {
  const loose = place();
  fs.mkdirSync(loose);
  assert.match(findMap(loose).notes.join(), /not in a Git repository/);
  assert.match(findMap(place("nowhere")).notes.join(), /there is no folder/);
  const broken = place();
  fs.mkdirSync(path.join(broken, ".git"), { recursive: true });
  assert.match(findMap(broken).notes.join(), /Git cannot open .*: not a git/);
  const bare = place();
  execFileSync("git", ["clone", "-q", "--bare", p.root, bare]);
  const s = findMap(bare, { checkout: true });
  assert.equal(s.kind, "none");
  assert.match(s.notes.join(), /no files checked out/);

  const noGit = { PATH: loose };
  const code = JSON.parse(bind(inCode.root, ["where", "--json"], noGit).stdout);
  assert.equal(code.kind, "code");
  assert.match(code.notes.join(), /Git is not installed/);
  const own = bind(other.root, ["where", "--checkout"], noGit);
  assert.equal(own.status, 0);
  assert.match(own.stdout, /\.feature-map\/[\s\S]*Git is not installed/);
  assert.match(bind(loose, ["where"], noGit).stdout, /no feature map/);
});

test("a repository that Git cannot be asked about: the answer says that it is not sure, whatever the files show", () => {
  const loose = place();
  fs.mkdirSync(loose);
  const where = (/** @type {Repo} */ q, env = {}) =>
    JSON.parse(bind(q.root, ["where", "--checkout", "--json"], env).stdout);
  // The map has moved, and its old copy is still in the code.
  const moved = copy(inCodeAndMoved);
  const git = where(moved, { PATH: loose });
  assert.deepEqual(
    [git.kind, git.unsure],
    ["code", "Git is not installed, or not on the PATH"],
  );
  const config = path.join(moved.root, ".git/config");
  const text = fs.readFileSync(config, "utf8");
  fs.writeFileSync(config, "[core\n" + text);
  assert.match(where(moved).unsure, /Git cannot open .*config/);
  fs.writeFileSync(config, text.replace("bare = false", "bare = true"));
  assert.match(where(moved).unsure, /no files checked out/);
  fs.writeFileSync(config, text);
  // Something else goes wrong on the way.
  const mark = path.join(moved.root, ".git/feature-map-move");
  fs.writeFileSync(mark, "");
  const failed = where(moved);
  assert.equal(failed.kind, "none");
  assert.match(failed.unsure, /not a directory/);
  fs.rmSync(mark);
  assert.deepEqual([where(moved).kind, where(moved).unsure], ["own", ""]);
  // Without a repository there is nothing to ask.
  const plain = copy(inCode);
  fs.rmSync(path.join(plain.root, ".git"), { recursive: true });
  assert.deepEqual([where(plain).kind, where(plain).unsure], ["code", ""]);
});

test("where: a few plain lines, or one JSON object and nothing else", () => {
  const q = copy(inCodeAndMoved);
  const closed = bind(q.root, ["where"]);
  assert.equal(closed.status, 0);
  assert.match(
    closed.stdout,
    /^the map is on the branch feature-map\n {2}commit {2}[0-9a-f]{7,} · 2026-01-01 · the map on a branch of its own\n {2}! .*`where --checkout`.*\n$/,
  );
  const json = bind(home, ["where", q.root, "--checkout", "--json"]);
  const { tool, build, hold, edits, ...map } = JSON.parse(json.stdout);
  assert.deepEqual(map, { ...findMap(q.root), made: true });
  assert.equal(build, "none");
  assert.equal(edits, "");
  assert.match(hold, /^import\.app\.ref names no branch/);
  assert.equal(json.stderr, "");
  // The copy in these repositories has no lib/: it is no release, until somebody accepts it.
  assert.equal(tool.known, false);
  bind(q.root, ["where", "--trust"]);
  assert.match(
    bind(q.root, ["where"]).stdout,
    /^the map is on the branch feature-map, open in \.feature-map\/\n {2}commit .*\n$/,
  );
  q.commitTo("feature-map", "a newer tool", { "tool/new.mjs": "//\n" });
  assert.match(
    bind(q.root, ["where", "--checkout"]).stdout,
    /a newer tool\n {2}moved forward to the branch, with another version of the tool\n$/,
  );
  assert.match(
    bind(inCode.root, ["where"]).stdout,
    /^the map is in the code: feature-map\/config\.json\n {2}commit {2}[0-9a-f]{7,} · 2026-01-\d\d · the map\n$/,
  );
  assert.match(bind(empty.root, ["where"]).stdout, /^no feature map/);
});

test("a command with no config named works on the map's own folder, never on the old copy", () => {
  const q = copy(inCodeAndMoved);
  // Not open yet: it is opened, unless the folder is to stay as it is.
  const closed = bind(q.root, ["list", "--no-save"]);
  assert.equal(closed.status, 1);
  assert.match(closed.stderr, /`where --checkout`/);
  assert.equal(fs.existsSync(folder(q)), false);
  assert.equal(bind(q.root, ["search", "--json"]).status, 0);
  assert.ok(fs.existsSync(folder(q)));
  q.put(".feature-map/product/features.json", [
    { id: "own-01", area: "Mixer", name: "Only on the branch", phase: "mvp" },
  ]);
  for (const dir of [q.root, path.join(q.root, "app"), folder(q)])
    assert.match(bind(dir, ["search", "--json"]).stdout, /own-01/);
  // A map in the code is found as before.
  assert.match(bind(inCode.root, ["search", "--json"]).stdout, /mx-01/);
});
