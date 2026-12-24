// The folder of a map that has a branch of its own: level with the branch, never losing an edit, with the project above
// it, and with the old copy in the code left alone.
// Run: node --test tool/test/map-folder.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { appPath } from "../lib/app.mjs";
import { evidencePath, gatherEvidence } from "../lib/evidence.mjs";
import { gatherJourneys } from "../lib/journeys.mjs";
import { doctor } from "../lib/layout.mjs";
import { findMap, forward, treeOf } from "../lib/map/branch.mjs";
import { readCode } from "../lib/map/code.mjs";
import { evidenceRoot, isOwnMap } from "../lib/paths.mjs";
import { loadConfig } from "../lib/project.mjs";
import {
  FOLDER,
  copy,
  filesIn,
  folder,
  gone,
  head,
  inCode,
  inCodeAndMoved,
  inFolder,
  linked,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import { at } from "./helpers/repo.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

test("the project of a map in .feature-map/ is the folder above; its reports go to .cache/", () => {
  const q = opened(copy(gone));
  const file = path.join(folder(q), "config.json");
  const cfg = loadConfig(file);
  assert.equal(isOwnMap(cfg), true);
  assert.equal(evidenceRoot(cfg), q.root);
  assert.deepEqual(
    [appPath(cfg), evidencePath(cfg)].map((f) => path.relative(cfg.__dir, f)),
    [".cache/app.json", ".cache/evidence.json"].map(path.normalize),
  );
  assert.deepEqual(doctor(cfg), []);
  q.run("build", file);
  const reports = ["areas.json", "changelog.json"];
  assert.deepEqual(filesIn(path.join(folder(q), "log")), reports);
  // The build saved them with the pages it wrote: what is in .cache/ is not among them.
  assert.deepEqual(
    inFolder(q, "show", "--format=", "--name-only", "feature-map").split("\n"),
    ["DESIGNS.md", "FEATURES.md", ...reports.map((name) => `log/${name}`)],
  );
  assert.equal(inFolder(q, "status", "--porcelain"), "");
  fs.writeFileSync(path.join(cfg.__dir, "notes.txt"), "");
  assert.match(doctor(cfg).join(), /outside the layout: notes\.txt/);
});

test("a project that has a folder of that name has no map of its own by it", () => {
  const dir = (/** @type {string} */ name) => place(path.join(name, FOLDER));
  const put = (
    /** @type {string} */ root,
    /** @type {Record<string, object>} */ files,
  ) => {
    for (const [name, body] of Object.entries(files)) at(root).put(name, body);
    return { __dir: root };
  };
  // The code's marker names the folder; a marker of something else is in it; the project itself is called that.
  const byMarker = dir("by-marker");
  at(path.dirname(byMarker)).put(FOLDER + ".json", {
    config: ".feature-map/config.json",
  });
  assert.equal(isOwnMap(put(byMarker, { "config.json": {} })), false);
  const elsewhere = { ".feature-map.json": { config: "map/config.json" } };
  assert.equal(isOwnMap(put(dir("elsewhere"), elsewhere)), false);
  const itself = dir("itself");
  const files = { ".feature-map.json": { config: "config.json" } };
  assert.equal(isOwnMap(put(itself, files)), true, "until it has a .git");
  fs.mkdirSync(path.join(itself, ".git"));
  assert.equal(isOwnMap({ __dir: itself }), false);
  assert.equal(isOwnMap(inCode.load()), false);
});

test("forward: a clean folder moves to the branch; one with edits stays", () => {
  const clean = opened(copy(gone));
  const edited = linked(clean, "edited");
  opened(edited);
  const before = head(edited);
  edited.put(".feature-map/plan/mine.json", "[]\n");
  clean.commitTo("feature-map", "a save", { "plan/new.json": "[]\n" });
  assert.deepEqual(forward(folder(clean)), {
    moved: true,
    toolChanged: false,
    notes: [],
  });
  assert.equal(head(clean), tip(clean));
  assert.equal(fs.existsSync(path.join(folder(clean), "plan/new.json")), true);
  const stayed = forward(folder(edited));
  assert.deepEqual([stayed.moved, head(edited)], [false, before]);
  assert.match(stayed.notes.join(), /not saved/);
  fs.rmSync(path.join(folder(edited), "plan", "mine.json"));
  clean.commitTo("feature-map", "a newer tool", { "tool/new.mjs": "//\n" });
  const s = findMap(edited.root, { checkout: true });
  assert.deepEqual([s.moved, s.toolChanged, s.notes], [true, true, []]);
  assert.equal(head(edited), tip(clean));
  assert.equal(forward(folder(edited)).moved, false);
});

test("forward: a file here that Git ignores is not replaced by one of that name in a newer save", () => {
  const q = copy(gone);
  const hidden = place("hidden");
  fs.writeFileSync(hidden, "*.local.json\n");
  q.git("config", "core.excludesFile", hidden);
  opened(q);
  const before = head(q);
  // By the map's own .gitignore, and by a person's own list.
  for (const name of ["dist/mine.txt", "plan/notes.local.json"]) {
    q.put(`.feature-map/${name}`, "my own words\n");
    q.commitTo("feature-map", "a save", { [name]: "theirs\n" });
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.moved, head(q)], [false, before]);
    assert.ok(s.notes.join().includes(name), s.notes.join());
    assert.match(s.notes.join(), /stays behind the branch/);
    const file = path.join(folder(q), name);
    assert.equal(fs.readFileSync(file, "utf8"), "my own words\n");
    fs.rmSync(file);
    q.commitTo("feature-map", "without it", { [name]: null });
  }
  assert.equal(findMap(q.root, { checkout: true }).moved, true);
});

test("forward: commits the branch does not have stay in the folder, and are said", () => {
  const q = opened(copy(gone));
  q.put(".feature-map/plan/mine.json", "[]\n");
  q.git("-C", FOLDER, "add", "-A");
  q.git("-C", FOLDER, "commit", "-qm", "by hand");
  const mine = head(q);
  for (const moveOn of [false, true]) {
    if (moveOn) q.commitTo("feature-map", "a save", { "plan/new.json": "[]" });
    const r = forward(folder(q));
    assert.deepEqual([r.moved, head(q)], [false, mine]);
    assert.match(r.notes.join(), /log feature-map\.\.HEAD/);
  }
  q.git("-C", FOLDER, "checkout", "-q", "feature-map");
  assert.match(
    findMap(q.root, { checkout: true }).notes.join(),
    /git -C ".*\.feature-map" checkout --detach`/,
  );
  q.git("-C", FOLDER, "checkout", "-q", "--detach", "main");
  const shown = findMap(q.root, { checkout: true });
  assert.deepEqual([shown.kind, shown.config], ["own", ""]);
  assert.match(shown.notes.join(), /checkout --detach feature-map`/);
});

test("a commit made by hand is still there when the folder was deleted and is opened again", () => {
  for (const wayOut of ["clean", "rm"]) {
    const q = opened(copy(gone));
    q.put(".feature-map/plan/mine.json", "[]\n");
    inFolder(q, "add", "-A");
    inFolder(q, "commit", "-qm", "by hand");
    const mine = head(q);
    q.commitTo("feature-map", "a save", { "plan/new.json": "[]" });
    if (wayOut === "clean") q.git("clean", "-ffdxq");
    else fs.rmSync(folder(q), { recursive: true });
    assert.equal(fs.existsSync(folder(q)), false);
    assert.match(findMap(q.root).notes.join(), /commits that the branch/);
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.made, s.moved, head(q)], [true, false, mine]);
    assert.match(s.notes.join(), /log feature-map\.\.HEAD/);
    assert.ok(fs.existsSync(path.join(folder(q), "plan/mine.json")));
    // Once the branch has them, the folder is opened at the branch.
    q.git("update-ref", "refs/heads/feature-map", mine);
    q.commitTo("feature-map", "a newer save", { "plan/new.json": "[]" });
    fs.rmSync(folder(q), { recursive: true });
    assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
    assert.equal(head(q), tip(q));
  }
});

test("the folder's files as a tree: every edit counts, and only its own ignore file", () => {
  const q = opened(copy(gone));
  const dir = folder(q);
  const committed = tip(q, "feature-map^{tree}");
  assert.equal(treeOf(dir), committed);
  q.put(".feature-map/.cache/x.json", "{}");
  q.put(".feature-map/.DS_Store", "");
  assert.equal(treeOf(dir), committed);
  // The code's list of files to ignore is that of every checkout, the map's folder included.
  fs.appendFileSync(path.join(q.root, ".git/info/exclude"), "design/\n:*\n");
  q.put(".feature-map/design/app/New board.dc.html", "<x-dc></x-dc>");
  q.put(".feature-map/:(top) [ё]*.md", "");
  const names = q.git("ls-tree", "-r", "-z", "--name-only", treeOf(dir));
  for (const name of [":(top) [ё]*.md", "design/app/New board.dc.html"])
    assert.ok(names.split("\0").includes(name), name);
  assert.equal(inFolder(q, "diff", "--cached", "--name-only"), "");
  inFolder(q, "clean", "-fdxq", "-e", ".cache");
  // What a person's own settings hide everywhere, as an editor's files, stays out.
  const mine = place("ignore");
  fs.writeFileSync(mine, ".idea/\n");
  q.git("config", "core.excludesFile", mine);
  q.put(".feature-map/.idea/x.xml", "");
  assert.equal(treeOf(dir), committed);

  // As long as before and in the same second as the checkout: only the time of the index tells Git to look inside.
  q.git("config", "core.trustctime", "false");
  const file = path.join(dir, "product", "features.json");
  const index = path.join(q.root, ".git/worktrees/-feature-map/index");
  const then = new Date(Math.floor(Date.now() / 1000) * 1000 - 5000);
  fs.utimesSync(file, then, then);
  inFolder(q, "update-index", "--refresh");
  fs.writeFileSync(
    file,
    fs.readFileSync(file, "utf8").replace("Mute a drum", "Loud a drum"),
  );
  for (const f of [file, index]) fs.utimesSync(f, then, then);
  assert.notEqual(treeOf(dir), committed);
  assert.throws(() => treeOf(path.join(q.root, "app")), /not .*map's folder/);
});

test("the branch is gone and this folder still has it: the restoring command is printed", () => {
  const q = opened(copy(inCodeAndMoved));
  const second = linked(q, "second");
  const sha = tip(q);
  q.git("branch", "-qD", "feature-map");
  const command = new RegExp(`git branch feature-map ${sha}`);
  // The checkout that never opened it says so too, and does not fall back to the old copy.
  for (const [repo, checkout] of /** @type {Array<[Repo, boolean]>} */ ([
    [q, false],
    [q, true],
    [second, false],
    [second, true],
  ])) {
    const s = findMap(repo.root, { checkout });
    assert.equal(s.kind, "own");
    assert.match(s.notes.join(), command);
  }
  assert.equal(q.git("branch", "--list", "feature-map"), "");
  assert.match(forward(folder(q)).notes.join(), command);
  // A fetched copy that has all of it brings the branch back; one that lacks a save does not.
  const newer = q.commitTo("side", "a save", { "plan/new.json": "[]\n" }, [
    [sha],
  ]);
  q.git("update-ref", "refs/remotes/origin/feature-map", newer);
  assert.match(findMap(q.root, { checkout: true }).notes.join(), command);
  q.git("update-ref", "refs/remotes/origin/feature-map", sha);
  assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
  assert.equal(tip(q), sha);
});

test("the code's sparse checkout does not thin out the map, and stays as it was", () => {
  const q = copy(gone);
  q.git("sparse-checkout", "set", "app");
  const code = () => [
    ...["config", "config.worktree", "info/sparse-checkout"].map((f) =>
      fs.readFileSync(path.join(q.root, ".git", f), "utf8"),
    ),
    q.git("ls-files", "-t"),
    q.git("status", "--porcelain"),
  ];
  const before = code();
  const files = () =>
    q
      .git("ls-tree", "-r", "-z", "--name-only", "feature-map")
      .split("\0")
      .filter(Boolean)
      .map(path.normalize)
      .sort();
  const onDisk = () => filesIn(folder(q)).filter((f) => f !== ".git");
  opened(q);
  assert.deepEqual(onDisk(), files());
  assert.equal(treeOf(folder(q)), tip(q, "feature-map^{tree}"));
  q.commitTo("feature-map", "a save", { "log/history/deep/new.json": "{}" });
  assert.equal(forward(folder(q)).moved, true);
  assert.deepEqual(onDisk(), files());
  assert.deepEqual(code(), before);
});

test("the old copy in the code is not the project's documents or code, in this checkout and on a branch", () => {
  const q = copy(inCodeAndMoved);
  const chart = "MX-01\n```mermaid\ngraph TD\n  A --> B\n```\n";
  /** @param {string[]} dirs */
  const fill = (...dirs) => {
    for (const d of [...dirs, "docs"]) q.put(`${d}/words.md`, chart);
    q.put("scripts/make.js", "// MX-01\n");
  };
  fill("feature-map", "design/app", "tools/feature-bind");
  q.commit("documents");
  // On the branch the old copy is elsewhere, and a folder called feature-map is the project's own.
  q.git("checkout", "-q", "feat/next");
  q.git("mv", "feature-map", "old");
  q.git("mv", "design", "art");
  q.git("mv", "tools/feature-bind", "fm");
  const old = JSON.parse(fs.readFileSync(`${q.root}/old/config.json`, "utf8"));
  old.canvases[0].dir = "../art/app";
  old.page = "../fm/panel/panel.html";
  q.put("old/config.json", old);
  q.put(".feature-map.json", { config: "old/config.json" });
  fill("old", "art/app", "fm", "feature-map");
  q.commit("moved about");
  q.git("checkout", "-q", "main");

  const { config } = findMap(q.root, { checkout: true });
  const read = (/** @type {string} */ ref) => {
    const cfg = loadConfig(config);
    const app = { code: ["../app/src"], ...(ref ? { ref } : {}) };
    cfg.import = { ...cfg.import, app };
    const found = gatherEvidence(cfg).byFeature["mx-01"];
    return {
      docs: found.docs.map((d) => d.path).sort(),
      code: found.code.map((c) => c.path),
      charts: gatherJourneys(cfg)
        .navigation.map((n) => n.path)
        .sort(),
    };
  };
  const here = ["docs/words.md"];
  assert.deepEqual(read(""), {
    docs: here,
    code: ["scripts/make.js"],
    charts: here,
  });
  const there = ["docs/words.md", "feature-map/words.md"];
  assert.deepEqual(read("feat/next"), {
    docs: there,
    code: ["scripts/make.js"],
    charts: there,
  });

  for (const d of ["feature-map", "design/app", "tools/feature-bind"])
    q.put(`${d}/more.md`, "not committed\n");
  assert.equal(readCode(loadConfig(config))?.changed, undefined);
  q.put("docs/more.md", "not committed\n");
  assert.equal(readCode(loadConfig(config))?.changed, true);
});
