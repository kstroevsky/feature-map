// A checkout that did not come to its end leaves a map's folder with some of its files: never taken for the map,
// finished when nothing can be lost by it, and otherwise explained.
// Run: node --test tool/test/map-cut.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findMap, forward } from "../lib/map/branch.mjs";
import { patience } from "../lib/map/cut.mjs";
import {
  copy,
  filesIn,
  folder,
  gone,
  head,
  hold,
  inFolder,
  opened,
  tip,
} from "./helpers/map-repos.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const BIND = fileURLToPath(new URL("../bind.mjs", import.meta.url));
const WAIT = patience.ms;
patience.ms = 100;

/** Git's own side of the folder. @param {Repo} p @param {string} [file] */
const side = (p, file = "") =>
  path.join(p.root, ".git/worktrees/-feature-map", file);
/** @param {Repo} p @param {string} command @param {...string} args */
const shell = (p, command, ...args) =>
  spawnSync("/bin/sh", ["-c", command, "sh", ...args], {
    cwd: p.root,
    stdio: "ignore",
  });

/** Kills it with all it started, or alone. Not in the shell: that of Linux has no process groups without a terminal. */
const KILL = `
  const [alone, bind] = process.argv.slice(1);
  const it = require("node:child_process").spawn(
    process.execPath, [bind, "where", "--checkout"], { detached: true, stdio: "ignore" });
  it.on("exit", (code, signal) => { process.stdout.write(String(signal)); process.exit(); });
  setInterval(() => {
    if (require("node:fs").existsSync(".git/slow"))
      process.kill(alone === "true" ? it.pid : -it.pid, "SIGKILL");
  }, 20);
`;

/**
 * `where --checkout`, killed at a moment that is certain: Git writes `m.txt` until the file `go` is there. The files
 * before it are written, those after it are not. Its Git command is killed with it, or goes on.
 * @param {Repo} p
 * @param {boolean} alone
 */
const killed = (p, alone) => {
  const slow =
    "touch ../.git/slow; for i in $(seq 200); do [ -e ../.git/go ] && break; sleep 0.05; done; cat";
  p.git("config", "filter.slow.smudge", slow);
  const end = spawnSync(process.execPath, ["-e", KILL, String(alone), BIND], {
    cwd: p.root,
    encoding: "utf8",
  });
  assert.equal(end.stdout, "SIGKILL", end.stderr);
  p.git("config", "--unset", "filter.slow.smudge");
  assert.equal(fs.existsSync(side(p, "index.lock")), true, "it was killed");
};
/** Lets the Git command of a killed one go on, in a moment. @param {Repo} p @param {number} [seconds] */
const goOn = (p, seconds = 0) =>
  shell(p, `(sleep ${seconds}; touch .git/go) >/dev/null 2>&1 &`);
/** Whether a Git command is working on a project. @param {Repo} p */
const running = (p) =>
  shell(p, 'ps -Awwo args | grep -v grep | grep -qF -- "-C $1"', `${p.root}/`)
    .status === 0;
/** @param {Repo} p */
const ended = (p) => {
  while (running(p)) shell(p, "sleep 0.05");
};

const SAVE = {
  ".gitattributes": "* -text\nm.txt filter=slow\n",
  "a.txt": "new\n",
  "m.txt": "m\n",
  "z.txt": "z\n",
};
/** The first checkout, killed. */
const cutOpen = (alone = false) => {
  const q = copy(gone);
  q.commitTo("feature-map", "a save", SAVE);
  killed(q, alone);
  assert.equal(fs.existsSync(path.join(folder(q), "z.txt")), false);
  return q;
};
/** A move to a newer save, killed. */
const cutForward = (alone = false) => {
  const q = opened(copy(gone));
  q.commitTo("feature-map", "a save", {
    ...SAVE,
    "README.md": null,
    "design/app/canvas.json": "{}\n",
    "dist/page.html": "in the save, though Git ignores it\n",
    "tool/new.mjs": "\n",
  });
  killed(q, alone);
  assert.equal(fs.existsSync(path.join(folder(q), "a.txt")), true);
  return q;
};
/** The folder's lock, as another process holds it. @param {Repo} q @param {number} pid */
const held = (q, pid) => hold(q, `${pid} ${Date.now()} 1`);
/** @param {Repo} q */
const level = (q) => {
  assert.equal(head(q), tip(q));
  assert.equal(inFolder(q, "status", "--porcelain", "--ignored"), "");
  assert.deepEqual(
    fs.readdirSync(side(q)).filter((f) => /lock|next|feature/.test(f)),
    [],
  );
};

test("a first checkout that was killed is not open; `where --checkout` finishes it", () => {
  const q = cutOpen();
  const before = filesIn(folder(q));
  for (let i = 0; i < 2; i += 1) {
    const s = findMap(q.root);
    assert.deepEqual([s.kind, s.config], ["own", ""]);
    assert.match(s.notes.join(), /cut short.*`where --checkout` finishes it/);
  }
  assert.deepEqual(filesIn(folder(q)), before);
  // While another command is at it, that is what is said.
  held(q, process.ppid);
  const now = findMap(q.root);
  assert.deepEqual([now.config, now.notes.length], ["", 1]);
  assert.match(now.notes[0], /another command is opening/);
  hold(q, "");
  // A file somebody has already added is kept.
  q.put(".feature-map/plan/mine.json", "[]\n");
  q.commitTo("feature-map", "a newer save", { "plan/new.json": "[]\n" });
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.made, !!s.config], [true, true]);
  assert.match(s.notes.join(), /not saved/);
  assert.equal(inFolder(q, "status", "--porcelain"), "?? plan/mine.json");
  fs.rmSync(path.join(folder(q), "plan/mine.json"));
  assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
  level(q);
});

test("a killed first checkout with a file of somebody's in it: nothing is replaced, and the way out works", () => {
  const q = cutOpen();
  q.put(".feature-map/config.json", "my own words\n");
  for (let i = 0; i < 2; i += 1) {
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.kind, s.config, s.made], ["own", "", false]);
    assert.match(s.notes.join(), /config\.json.*Move the folder away/);
  }
  const file = path.join(folder(q), "config.json");
  assert.equal(fs.readFileSync(file, "utf8"), "my own words\n");
  fs.renameSync(folder(q), path.join(q.root, "away"));
  assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
  level(q);
});

test("a killed first checkout whose folder was then deleted, or has nothing in it yet, is opened again", () => {
  const q = cutOpen();
  fs.rmSync(folder(q), { recursive: true });
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([s.made, s.notes], [true, []]);
  level(q);
  // Killed while Git was making the folder: it has only the link, and Git has it locked.
  const early = cutOpen();
  for (const name of fs.readdirSync(folder(early)))
    if (name !== ".git")
      fs.rmSync(path.join(folder(early), name), { recursive: true });
  fs.writeFileSync(side(early, "HEAD"), "0".repeat(40) + "\n");
  fs.writeFileSync(side(early, "locked"), "initializing\n");
  for (const left of ["index.lock", "feature-map-checkout"])
    fs.rmSync(side(early, left));
  assert.match(findMap(early.root).notes.join(), /cut short/);
  assert.deepEqual(findMap(early.root, { checkout: true }).notes, []);
  level(early);
  // Locked by a person: Git is not overruled.
  q.git("worktree", "lock", folder(q));
  fs.rmSync(folder(q), { recursive: true });
  for (const checkout of [false, true])
    assert.match(
      findMap(q.root, { checkout }).notes.join(),
      /locked.*worktree unlock .*`where --checkout`/,
    );
});

test("a killed move forward is not open; `where --checkout` finishes it, also when the branch has gone on", () => {
  for (const later of [false, true]) {
    const q = cutForward();
    const s = findMap(q.root);
    assert.deepEqual([s.kind, s.config], ["own", ""]);
    assert.match(s.notes.join(), /cut short/);
    assert.equal(forward(folder(q)).moved, false);
    // Git was killed at another moment: while it moved HEAD.
    fs.writeFileSync(side(q, "HEAD.lock"), "");
    if (later)
      q.commitTo("feature-map", "later", { "a.txt": null, "z.txt": "zz" });
    const done = findMap(q.root, { checkout: true });
    assert.deepEqual([done.made, done.moved, done.notes], [false, true, []]);
    assert.equal(done.toolChanged, true, "by the part that was killed");
    level(q);
  }
});

test("a file that Git was writing when it was killed, with a part of its text or none, is written again", () => {
  for (const make of [cutOpen, cutForward]) {
    const q = make();
    // The first is in every save, the other two only in the newer one or changed by it.
    for (const [name, size] of /** @type {Array<[string, number]>} */ ([
      ...(make === cutOpen ? [["config.json", 40]] : []),
      ["a.txt", 0],
      ["design/app/canvas.json", 1],
    ]))
      fs.truncateSync(path.join(folder(q), name), size);
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([!!s.config, s.notes], [true, []]);
    level(q);
  }
});

test("a killed move forward with edits in the folder: nothing is replaced, and the way out works", () => {
  const q = cutForward();
  const edits = /** @type {Array<[string, string | null]>} */ ([
    ["config.json", "my own words\n"],
    ["a.txt", "my own words\n"], // new in that save
    ["z.txt", "my own words\n"], // the same, and Git had not come to it
    ["config.json", null],
    ["config.json", "{"], // its beginning, but no save was writing it
  ]);
  const lock = side(q, "index.lock");
  const mark = side(q, "feature-map-checkout");
  const refusal = (/** @type {string} */ name) => {
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.config, s.moved], ["", false]);
    for (const part of [name, `delete ${fs.existsSync(lock) ? lock : mark}`])
      assert.ok(s.notes.join().includes(part), s.notes.join());
    assert.equal(fs.existsSync(mark), true);
  };
  // Said at once, with the lock of the killed command still there.
  patience.ms = WAIT;
  const start = Date.now();
  for (const [name, words] of edits) {
    const file = path.join(folder(q), name);
    const read = () =>
      fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    const write = (/** @type {string | null} */ text) =>
      text === null ? fs.rmSync(file) : fs.writeFileSync(file, text);
    const before = read();
    write(words);
    refusal(name);
    assert.equal(read(), words);
    write(before);
  }
  assert.ok(Date.now() - start < WAIT);
  patience.ms = 100;
  fs.rmSync(lock);
  // Staged and then put back: only the index has it.
  const text = path.join(folder(q), "config.json");
  const was = fs.readFileSync(text, "utf8");
  fs.writeFileSync(text, "my own words\n");
  inFolder(q, "add", "config.json");
  fs.writeFileSync(text, was);
  refusal("config.json");
  assert.equal(inFolder(q, "show", ":config.json"), "my own words");
  // Without the mark it is a folder like any other, with edits.
  fs.rmSync(mark);
  const s = findMap(q.root, { checkout: true });
  assert.deepEqual([!!s.config, s.moved], [true, false]);
  assert.match(s.notes.join(), /not saved/);
});

test("a move forward in which Git could not write a file: the missing file is not taken for a deletion", (t) => {
  if (process.getuid?.() === 0) return t.skip("root may write everywhere");
  for (const more of [{}, { "a.txt": "new\n" }]) {
    const q = opened(copy(gone));
    q.commitTo("feature-map", "a save", { "plan/new.json": "[]\n", ...more });
    const plan = path.join(folder(q), "plan");
    t.after(() => fs.chmodSync(plan, 0o755));
    fs.chmodSync(plan, 0o555);
    for (let i = 0; i < 2; i += 1) {
      const s = findMap(q.root, { checkout: true });
      assert.equal(s.moved, false);
      assert.match(s.notes.join(), /plan\/new\.json/);
      // With nothing else in the save, the folder is as it was.
      assert.equal(!s.config, "a.txt" in more);
      assert.notEqual(head(q), tip(q));
    }
    fs.chmodSync(plan, 0o755);
    const s = findMap(q.root, { checkout: true });
    assert.deepEqual([s.moved, s.notes], [true, []]);
    level(q);
  }
});

test("a file that Git could not delete, in a move forward or at the end of a killed one, is not taken for a new one", (t) => {
  if (process.getuid?.() === 0) return t.skip("root may write everywhere");
  for (const cut of [false, true])
    for (const more of [{}, { "a.txt": "new\n" }]) {
      const q = copy(gone);
      q.commitTo("feature-map", "a save", { "plan/old.md": "old\n" });
      opened(q);
      const from = tip(q);
      q.commitTo("feature-map", "newer", { "plan/old.md": null, ...more });
      if (cut)
        fs.writeFileSync(
          side(q, "feature-map-checkout"),
          `${tip(q)}\n${from}\n`,
        );
      const plan = path.join(folder(q), "plan");
      t.after(() => fs.chmodSync(plan, 0o755));
      fs.chmodSync(plan, 0o555);
      for (let i = 0; i < 2; i += 1) {
        const s = findMap(q.root, { checkout: true });
        assert.deepEqual([s.moved, head(q)], [false, from]);
        assert.match(s.notes.join(), /plan\/old\.md could not be deleted/);
        assert.equal(!s.config, cut || "a.txt" in more);
      }
      fs.chmodSync(plan, 0o755);
      const s = findMap(q.root, { checkout: true });
      assert.deepEqual([s.moved, s.notes], [true, []]);
      assert.equal(fs.existsSync(path.join(plan, "old.md")), false);
      level(q);
    }
  // Both at once, and a file somebody makes in the meantime is not one of them.
  const q = copy(gone);
  q.commitTo("feature-map", "a save", { "plan/old.md": "old\n" });
  opened(q);
  const plan = path.join(folder(q), "plan");
  const hook = `cat; echo mine > "${folder(q)}/mine.txt"`;
  q.git("config", "filter.slow.smudge", hook);
  q.commitTo("feature-map", "newer", {
    ...SAVE,
    "plan/old.md": null,
    "plan/new.json": "[]\n",
  });
  t.after(() => fs.chmodSync(plan, 0o755));
  fs.chmodSync(plan, 0o555);
  assert.match(
    findMap(q.root, { checkout: true }).notes.join(),
    /: plan\/new\.json could not be written, and plan\/old\.md could not be deleted\. /,
  );
});

test("only the tool was killed, by a time limit, and its Git goes on: it is waited for, and nothing is lost", () => {
  patience.ms = WAIT;
  for (const make of [cutOpen, cutForward]) {
    const q = make(true);
    q.commitTo("feature-map", "later", { "z.txt": "newer\n" });
    goOn(q, 1);
    assert.equal(running(q), true);
    const s = findMap(q.root, { checkout: true });
    assert.equal(running(q), false, "it was waited for");
    assert.deepEqual([!!s.config, s.notes], [true, []]);
    level(q);
  }
  patience.ms = 100;
  // It takes longer than anybody waits.
  const q = cutOpen(true);
  assert.deepEqual(findMap(q.root, { checkout: true }).notes, []);
  level(q);
  q.put(".feature-map/plan/mine.json", "[]\n");
  inFolder(q, "add", "-A");
  inFolder(q, "commit", "-qm", "by hand");
  const mine = head(q);
  q.put(".feature-map/plan/unsaved.json", "[]\n");
  assert.equal(running(q), true);
  goOn(q);
  ended(q);
  assert.equal(head(q), mine);
  assert.equal(inFolder(q, "status", "--porcelain"), "?? plan/unsaved.json");
  assert.ok(findMap(q.root, { checkout: true }).config);
  // It has ended well, and nobody was there to say so: what was edited since is not taken for its work.
  const r = cutForward(true);
  goOn(r);
  ended(r);
  fs.rmSync(path.join(folder(r), "design/app/canvas.json"));
  const s = findMap(r.root, { checkout: true });
  assert.deepEqual([s.moved, s.toolChanged, s.notes], [true, true, []]);
  assert.equal(
    inFolder(r, "status", "--porcelain"),
    "D design/app/canvas.json",
  );
});

test("a lock of a moment ago, or of a command of the tool that is running, is not worth a word", () => {
  const q = opened(copy(gone));
  const lock = side(q, "index.lock");
  fs.writeFileSync(lock, "");
  shell(q, `(sleep 0.1; rm '${lock}') >/dev/null 2>&1 &`);
  const s = findMap(q.root);
  assert.deepEqual([!!s.config, s.notes], [true, []]);
  // Another command of the tool is saving or moving the folder: it is open all the same.
  fs.writeFileSync(lock, "");
  fs.utimesSync(lock, new Date(0), new Date(0));
  held(q, process.ppid);
  const now = findMap(q.root);
  assert.deepEqual([!!now.config, now.notes], [true, []]);
});
