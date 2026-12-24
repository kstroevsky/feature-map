// The project's files in the checkout and at any commit, read without touching the checkout.
// Run: node --test tool/test/code-view.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codeView } from "../lib/code-view.mjs";
import { loadConfig } from "../lib/project.mjs";
import { project } from "./helpers/repo.mjs";

const MIXER = "app/src/Mixer.tsx";

test("a commit is read without touching the checkout, whatever its files are called", () => {
  const p = project();
  p.git("checkout", "-q", "feat/next");
  p.put("app/src/[id]/Экран звука.tsx", "one\n");
  p.put("docs/notes.sql", "select 1\n");
  p.commit("names");
  p.git("checkout", "-q", "main");
  const v = codeView(p.load(), { ref: "feat/next" });
  assert.equal(v.commit, p.git("rev-parse", "feat/next").trim());
  assert.equal(v.branch, "feat/next");
  assert.equal(v.read("app/src/[id]/Экран звука.tsx"), "one\n");
  assert.equal(v.read("docs/notes.sql"), "select 1\n"); // not unpacked: read from Git
  assert.equal(fs.existsSync(v.at(path.join(p.root, "docs/notes.sql"))), false);
  assert.equal(v.read("app/src/None.tsx"), null);
  assert.equal(v.read("app/src"), null);
  assert.match(String(v.read(MIXER)), /Mute the drum/);
  assert.equal(
    v.real(v.at(path.join(p.root, MIXER))),
    path.join(p.root, MIXER),
  );
  assert.equal(v.root, p.root);
  assert.equal(v.at(p.root), v.dir);
  assert.equal(v.real(v.dir), p.root);
  assert.equal(v.at("/elsewhere/x.ts"), "/elsewhere/x.ts");
  assert.equal(p.git("status", "--porcelain"), "");
});

test("the checkout is its own view: its files, its branch, its uncommitted changes", () => {
  const p = project();
  const v = codeView(p.load());
  assert.deepEqual(
    [v.dir, v.commit, v.branch],
    [p.root, p.git("rev-parse", "HEAD").trim(), "main"],
  );
  assert.equal(v.at(path.join(p.root, MIXER)), path.join(p.root, MIXER));
  assert.equal(v.changed([MIXER]), false);
  p.put(MIXER, "two\n");
  p.put("app/src/New [1].tsx", "new\n");
  assert.equal(v.read(MIXER), "two\n");
  assert.equal(v.changed([MIXER]), true);
  assert.equal(v.changed(["app/src/New [1].tsx"]), true);
  assert.equal(v.changed(["docs/none.md"]), false);
  assert.equal(v.changed([]), false);
  assert.equal(
    codeView(p.load(), { ref: "feat/next" }).changed([MIXER]),
    false,
  );
  p.git("checkout", "-qf", "--detach");
  assert.equal(codeView(p.load()).branch, "");
  assert.equal(codeView(p.load(), { ref: v.commit }).branch, "");
});

test("kept on disk: known files that are not huge, all of the app's folders, the three used last", () => {
  const p = project();
  p.git("checkout", "-q", "feat/next");
  p.put("docs/big.md", "x".repeat(2 * 1024 * 1024 + 1));
  p.put("app/src/sound.bin", "x");
  p.commit("big");
  const shas = [p.git("rev-parse", "HEAD").trim()];
  for (const n of [1, 2, 3]) {
    p.put("docs/n.md", String(n));
    p.commit("n" + n);
    shas.push(p.git("rev-parse", "HEAD").trim());
  }
  p.git("checkout", "-q", "main");
  const at = (/** @type {string} */ ref) => codeView(p.load(), { ref });
  const first = at(shas[0]);
  const on = (/** @type {string} */ file) =>
    fs.existsSync(first.at(path.join(p.root, file)));
  assert.deepEqual(
    [on(MIXER), on("app/src/sound.bin"), on("docs/big.md")],
    [true, true, false],
  );
  assert.equal(first.read("docs/big.md")?.length, 2 * 1024 * 1024 + 1);
  const home = path.join(p.root, "feature-map", ".cache", "ref");
  const kept = () => fs.readdirSync(home).map((n) => n.slice(0, 12));
  // Used in turn, each at a time of its own: the clock of a file system is coarse.
  [shas[0], shas[1], shas[2]].forEach((sha, i) => {
    const dir = at(sha).dir;
    fs.utimesSync(dir, 1000 + i, 1000 + i);
  });
  at(shas[0]); // used again, so it is not the oldest
  at(shas[3]);
  assert.deepEqual(
    kept().sort(),
    [shas[0], shas[2], shas[3]].map((s) => s.slice(0, 12)).sort(),
  );
  // Other folders of the app keep other files.
  const before = at(shas[3]).dir;
  p.edit((c) => (c.import.app.code = ["../docs"]));
  assert.notEqual(at(shas[3]).dir, before);
  assert.equal(kept().length, 3);
});

test("links in a commit are left out: they could point outside the folder", () => {
  const p = project();
  p.git("checkout", "-q", "feat/next");
  fs.symlinkSync("/etc", path.join(p.root, "app/src/out"));
  p.commit("a link");
  p.git("checkout", "-q", "main");
  const v = codeView(p.load(), { ref: "feat/next" });
  assert.equal(fs.existsSync(v.at(path.join(p.root, "app/src/out"))), false);
  assert.equal(v.read("app/src/out"), null);
  assert.equal(v.read("app/src/out/hosts"), null);
});

test("history: held here, held elsewhere, gone after a squash", () => {
  const p = project();
  const first = p.git("rev-parse", "HEAD").trim();
  const next = p.git("rev-parse", "feat/next").trim();
  const v = codeView(p.load());
  assert.deepEqual([v.has(next), v.onABranch(next)], [false, true]);
  assert.deepEqual([v.has(first), v.onABranch(first)], [true, true]);
  p.git("branch", "-D", "feat/next");
  assert.deepEqual(
    [codeView(p.load()).has(next), codeView(p.load()).onABranch(next)],
    [false, false],
  );
  assert.equal(codeView(p.load()).has("0".repeat(40)), false); // not an error, nor is a clone made with --depth 1
  p.put("README.md", "words");
  p.commit("words");
  const clone = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-shallow-")),
    "c",
  );
  p.git("clone", "-q", "--depth", "1", "file://" + p.root, clone);
  const shallow = codeView(
    loadConfig(path.join(clone, "feature-map", "config.json")),
  );
  assert.equal(shallow.has(shallow.commit), true);
  assert.equal(shallow.has(first), false);
});

test("started inside a hook of another checkout, it still reads its own repository", () => {
  const p = project();
  const other = project();
  other.put("other.md", "words");
  other.commit("more");
  const env = {
    GIT_DIR: path.join(other.root, ".git"),
    GIT_INDEX_FILE: path.join(other.root, ".git", "index"),
    GIT_WORK_TREE: other.root,
  };
  const index = fs.readFileSync(env.GIT_INDEX_FILE);
  Object.assign(process.env, env);
  try {
    assert.equal(
      codeView(p.load()).commit,
      fs.readFileSync(path.join(p.root, ".git/refs/heads/main"), "utf8").trim(),
    );
    const v = codeView(p.load(), { ref: "feat/next" });
    assert.match(String(v.read(MIXER)), /Mute the drum/);
  } finally {
    for (const name of Object.keys(env)) delete process.env[name];
  }
  assert.deepEqual(fs.readFileSync(env.GIT_INDEX_FILE), index);
});

test("reading runs no program the repository names: no hook, monitor or filter", () => {
  const p = project();
  const ran = path.join(p.root, ".git", "ran");
  const script = `#!/bin/sh\necho "$0" >> "${ran}"\nexit 1\n`;
  for (const name of ["hooks/post-index-change", "monitor"]) {
    const file = path.join(p.root, ".git", name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, script, { mode: 0o755 });
  }
  p.put(".git/info/attributes", "*.tsx filter=lfs\n");
  for (const key of ["smudge", "process", "clean"])
    p.git("config", "filter.lfs." + key, path.join(p.root, ".git/monitor"));
  p.git("config", "filter.lfs.required", "true");
  p.git("config", "core.fsmonitor", path.join(p.root, ".git/monitor"));
  fs.rmSync(ran, { force: true });
  const v = codeView(p.load(), { ref: "feat/next" });
  assert.match(String(v.read(MIXER)), /Mute the drum/);
  assert.equal(codeView(p.load()).changed(["docs/none.md"]), false);
  assert.equal(fs.existsSync(ran), false);
});

test("outside git there is no commit, and files are still read", () => {
  const p = project();
  fs.rmSync(path.join(p.root, ".git"), { recursive: true });
  const v = codeView(p.load());
  assert.deepEqual(
    [v.commit, v.branch, v.read(MIXER) !== null],
    ["", "", true],
  );
  assert.deepEqual(
    [v.changed([MIXER]), v.has("0".repeat(40)), v.onABranch("0".repeat(40))],
    [false, false, false],
  );
  assert.throws(
    () => codeView(p.load(), { ref: "feat/next" }),
    /not in one git repository/,
  );
});
