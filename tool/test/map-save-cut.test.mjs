// A save that does not come to its end, or that somebody edits into: the next command finishes it, with every edit.
// Run: node --test tool/test/map-save-cut.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findMap } from "../lib/map/branch.mjs";
import { patience } from "../lib/map/cut.mjs";
import { saveMap, unsavedSaves } from "../lib/map/save.mjs";
import { folder, head, inFolder, tip } from "./helpers/map-repos.mjs";
import {
  APP,
  command,
  elsewhere,
  isLevel,
  note,
  one,
  say,
} from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** @param {Repo} p @param {string} [message] */
const save = (p, message = "a save") => saveMap(folder(p), message);

/**
 * Saves in a process that is killed right before it starts this Git command.
 * @param {Repo} p
 * @param {string} git
 * @param {string[]} [more]
 */
const killedAt = async (p, git, more = []) => {
  const body = `import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    const run = cp.execFileSync;
    cp.execFileSync = (file, args, o) => {
      if (args.join(" ").includes(${JSON.stringify(git)})) process.kill(process.pid, "SIGKILL");
      return run(file, args, o);
    };
    syncBuiltinESMExports();`;
  const NODE_OPTIONS = `--import=data:text/javascript,${encodeURIComponent(body)}`;
  const r = await command(p.root, ["save", "killed", ...more], {
    env: { NODE_OPTIONS },
  });
  assert.equal(r.code, null, `it was not killed at ${git}: ${r.out}${r.err}`);
};

test("a save killed at any step: the edits are in the folder or on the branch, and the next command goes on from there", async () => {
  for (const [git, saved] of /** @type {const} */ ([
    [" commit-tree ", false],
    ["update-ref --no-deref refs/heads/feature-map ", false],
    // The branch has it, and the folder does not know yet.
    ["update-ref --no-deref HEAD ", true],
    [" checkout --quiet ", true],
  ]))
    for (const further of [false, true]) {
      const p = one();
      say(p, "mx-01", "first");
      elsewhere(p, "mx-02", "there");
      const before = tip(p);
      await killedAt(p, git);
      assert.equal(tip(p) !== before, saved, git);
      const words = further ? "second" : "first";
      if (further) say(p, "mx-01", words);
      const next = await command(p.root, ["check"]);
      // An edit in a file that Git was about to write: whose it is, only the person knows. They are told what to do.
      const theirs = further && git === " checkout --quiet ";
      assert.equal(next.code, theirs ? 1 : 0, git + next.err);
      if (theirs) {
        assert.match(next.err, /files there are changed: plan\/app\.json/);
        const [, mark] = /and delete (\S+), then/.exec(next.err) || [];
        fs.rmSync(mark);
      }
      assert.equal(note(p, "mx-01"), words, git);
      if (saved && !further) isLevel(p);
      const at = tip(p);
      const r = save(p);
      const nothing = saved && !further;
      assert.equal(r.state, nothing ? "nothing" : "saved", git + r.text);
      if (nothing) assert.equal(tip(p), at);
      for (const ref of ["feature-map", undefined])
        assert.deepEqual(
          [note(p, "mx-01", ref), note(p, "mx-02", ref)],
          [words, "there"],
          git,
        );
      isLevel(p);
      assert.deepEqual(unsavedSaves(folder(p)), []);
    }
});

test("a save that settles a stopped one is killed: the stopped one is not said to be there any more, and its ref goes", async () => {
  for (const git of [
    "update-ref --no-deref HEAD ",
    "update-ref -d refs/feature-map/unsaved/",
  ]) {
    const p = one();
    say(p, "mx-01", "mine");
    elsewhere(p, "mx-01", "there");
    assert.equal(save(p).state, "stopped");
    await killedAt(p, git, ["--mine", "all"]);
    assert.deepEqual(unsavedSaves(folder(p)), [], git);
    assert.equal(save(p).state, "nothing");
    assert.equal(p.git("for-each-ref", "refs/feature-map"), "");
    assert.equal(note(p, "mx-01", "feature-map"), "mine");
    isLevel(p);
  }
});

test("a person put the folder back by hand to the commit before a save, and works on there: the save stays", () => {
  const p = one();
  say(p, "mx-02", "x");
  save(p);
  const before = head(p);
  say(p, "mx-01", "saved");
  assert.equal(save(p).state, "saved");
  inFolder(p, "checkout", "-q", "--detach", before);
  say(p, "mx-03", "since");
  assert.equal(save(p).state, "saved");
  assert.deepEqual(
    ["mx-01", "mx-02", "mx-03"].map((id) => note(p, id, "feature-map")),
    ["saved", "x", "since"],
  );
  isLevel(p);
});

test("a lock that a killed Git left on the branch or on the folder's HEAD is waited for, then removed", (t) => {
  const { ms } = patience;
  patience.ms = 300;
  t.after(() => (patience.ms = ms));
  for (const lock of [
    "refs/heads/feature-map.lock",
    "worktrees/-feature-map/HEAD.lock",
  ]) {
    const p = one();
    say(p, "mx-01", "here");
    const file = path.join(p.root, ".git", lock);
    fs.writeFileSync(file, "");
    assert.equal(save(p).state, "saved", lock);
    assert.equal(fs.existsSync(file), false);
    isLevel(p);
  }
});

test("an edit made while a save runs stays, is saved next, and does not clash with that save", () => {
  const p = one();
  const dir = folder(p);
  elsewhere(p, "mx-02", "there");
  say(p, "mx-01", "first");
  // Git's first look at the merged files is after the save has read the folder: the edit is made then.
  const real = fs.mkdtempSync;
  fs.mkdtempSync = /** @type {typeof fs.mkdtempSync} */ (
    (/** @type {string} */ prefix) => {
      if (/feature-merge-/.test(prefix)) say(p, "mx-01", "second");
      return real(prefix);
    }
  );
  try {
    const r = save(p);
    assert.equal(r.state, "saved");
    assert.match(r.text, /edits that are not saved/);
  } finally {
    fs.mkdtempSync = real;
  }
  assert.deepEqual(
    [note(p, "mx-01"), note(p, "mx-01", "feature-map")],
    ["second", "first"],
  );
  assert.notEqual(head(p), tip(p));
  assert.equal(saveMap(dir, "again").state, "saved");
  assert.equal(note(p, "mx-01", "feature-map"), "second");
  assert.equal(note(p, "mx-02"), "there");
  isLevel(p);
});

test("a file that Git ignores is in the way of a newer save: it stays, and so does the folder", () => {
  const p = one();
  elsewhere(p, "mx-02", "there");
  p.commitTo("feature-map", "a page", { "dist/mine.txt": "theirs\n" });
  p.put(".feature-map/dist/mine.txt", "my own words\n");
  say(p, "mx-01", "here");
  const r = save(p);
  assert.equal(r.state, "saved");
  assert.match(r.text, /dist\/mine\.txt/);
  const file = path.join(folder(p), "dist/mine.txt");
  assert.equal(fs.readFileSync(file, "utf8"), "my own words\n");
  fs.rmSync(file);
  say(p, "mx-01", "again");
  assert.equal(save(p).state, "saved");
  assert.equal(note(p, "mx-01", "feature-map"), "again");
  isLevel(p);
});

test("the folder cannot be moved to a newer save, and has a part of it: that part is not saved as an edit made here", (t) => {
  if (process.getuid?.() === 0) return t.skip("root may write everywhere");
  const p = one();
  const [first, second] = ["aa/x.md", "plan/zz/y.md"];
  p.commitTo("feature-map", "old", { [first]: "old\n", [second]: "old\n" });
  findMap(p.root, { checkout: true });
  p.commitTo("feature-map", "new", { [first]: "new\n", [second]: "new\n" });
  const before = tip(p);
  const locked = path.join(folder(p), "plan/zz");
  fs.chmodSync(locked, 0o555);
  try {
    const r = save(p, "not theirs");
    assert.deepEqual([r.state, tip(p)], ["stopped", before], r.text);
    assert.match(
      r.text,
      /^not saved: a checkout was cut short in .*y\.md.*`where --checkout` finishes it/,
    );
    assert.equal(inFolder(p, "status", "--porcelain"), `M ${first}`);
  } finally {
    fs.chmodSync(locked, 0o755);
  }
  findMap(p.root, { checkout: true });
  isLevel(p);
  say(p, "mx-01", "mine");
  assert.equal(save(p).state, "saved");
  assert.equal(p.git("show", `feature-map:${first}`), "new\n");
});

test("nothing to save, and the folder has to stay behind the branch: `save` says why", () => {
  const p = one();
  elsewhere(p, "mx-01", "there");
  // Taken with Git and then deleted: Git takes it for one that is there already, and does not write it.
  inFolder(p, "checkout", "feature-map", "--", APP);
  fs.rmSync(path.join(folder(p), APP));
  const r = save(p);
  assert.equal(r.state, "nothing");
  assert.match(
    r.text,
    /^nothing to save\nplan\/app\.json .*stays behind the branch/,
  );
  assert.equal(save(p).text, "nothing to save");
  isLevel(p);
});
