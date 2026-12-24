// Saving a map to its branch: one commit with the edits, merged with the saves that came there meanwhile. What it cannot
// save stays in the folder, and is said.
// Run: node --test tool/test/map-save.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findMap } from "../lib/map/branch.mjs";
import { saveMap } from "../lib/map/save.mjs";
import {
  copy,
  folder,
  head,
  inFolder,
  linked,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import {
  APP,
  answers,
  elsewhere,
  isLevel,
  note,
  one,
  rows,
  say,
  subject,
  two,
} from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** @param {Repo} p @param {string} [message] @param {Parameters<typeof saveMap>[2]} [o] */
const save = (p, message = "a save", o) => saveMap(folder(p), message, o);

test("an edit is one commit on the branch; with nothing to save there is none", () => {
  const p = one();
  const before = tip(p);
  assert.deepEqual([save(p).state, tip(p)], ["nothing", before]);
  say(p, "mx-01", "bow only");
  p.put(".feature-map/plan/new.json", "[]\n");
  const r = save(p, "mx-01: partial · bow only");
  assert.deepEqual(
    [r.state, r.commit, r.clashes, r.problems],
    ["saved", tip(p), [], []],
  );
  assert.match(r.text, new RegExp(`saved ${tip(p).slice(0, 7)}`));
  assert.equal(p.git("rev-parse", "feature-map^@").trim(), before);
  assert.equal(subject(p), "mx-01: partial · bow only");
  assert.equal(note(p, "mx-01", "feature-map"), "bow only");
  isLevel(p);
  assert.equal(p.git("status", "--porcelain"), "", "the code sees nothing");
});

test("a save made elsewhere meanwhile: an ordinary merge with both, and the folder has both", () => {
  const [p, other] = two();
  say(p, "mx-01", "here");
  say(other, "mx-02", "there");
  const first = save(other).commit;
  assert.equal(save(p, "mine").state, "saved");
  const parents = p.git("rev-parse", "feature-map^@").trim().split("\n");
  assert.equal(parents[0], first, "the branch goes on from its own last save");
  assert.equal(parents.length, 2);
  assert.deepEqual(Object.keys(answers(p, "feature-map")).sort(), [
    "mx-01",
    "mx-02",
  ]);
  isLevel(p);
  assert.equal(findMap(other.root, { checkout: true }).moved, true);
  isLevel(other);
  // The same edit in both: there is nothing left to save.
  say(p, "mx-03", "same");
  elsewhere(p, "mx-03", "same");
  const at = tip(p);
  assert.deepEqual([save(p).state, tip(p)], ["nothing", at]);
  isLevel(p);
});

test("a commit made by hand in the folder while the branch moved on is kept, with further edits and without", () => {
  for (const further of [true, false]) {
    const p = one();
    say(p, "mx-01", "by hand");
    inFolder(p, "add", "-A");
    inFolder(p, "commit", "-qm", "my own commit");
    const own = head(p);
    elsewhere(p, "mx-02", "there");
    if (further) say(p, "mx-03", "later");
    assert.equal(save(p).state, "saved");
    assert.deepEqual(
      [1, 2, 3].map((i) => note(p, `mx-0${i}`, "feature-map")),
      ["by hand", "there", further ? "later" : undefined],
    );
    p.git("merge-base", "--is-ancestor", own, "feature-map");
    isLevel(p);
  }
  // The branch is where it was: it goes on to that commit itself.
  const p = one();
  say(p, "mx-01", "by hand");
  inFolder(p, "add", "-A");
  inFolder(p, "commit", "-qm", "my own commit");
  assert.deepEqual([save(p).commit, tip(p)], [head(p), head(p)]);
});

test("Git does not know who is saving: nothing moves, the edits stay, and the commands are printed", () => {
  const [nobody, other] = two();
  nobody.git("config", "--unset", "user.name");
  nobody.git("config", "--unset", "user.email");
  const before = tip(nobody);
  say(nobody, "mx-01", "first");
  const r = save(nobody);
  assert.equal(r.state, "stopped");
  for (const what of ["email", "name"])
    assert.match(r.text, new RegExp(`git config .*user\\.${what} "`));
  assert.deepEqual([tip(nobody), head(nobody)], [before, before]);
  assert.equal(note(nobody, "mx-01"), "first");
  other.git("config", "user.name", "t");
  other.git("config", "user.email", "t@example.invalid");
  assert.equal(save(nobody).state, "saved");
});

test("a half-written JSON file: the branch does not move, and the file is named", () => {
  const p = one();
  const before = tip(p);
  p.put(".feature-map/plan/flows.json", '[{"id": "a",');
  const r = save(p);
  assert.equal(r.state, "stopped");
  assert.match(r.text, /plan\/flows\.json/);
  assert.deepEqual([tip(p), head(p)], [before, before]);
  // Also when a person has committed it.
  inFolder(p, "add", "-A");
  inFolder(p, "commit", "-qm", "half");
  assert.match(save(p).text, /plan\/flows\.json/);
  assert.equal(tip(p), before);
  // One that is broken on the branch already does not stop other work.
  const q = one();
  q.commitTo("feature-map", "half", { "plan/flows.json": "[{" });
  findMap(q.root, { checkout: true });
  say(q, "mx-01", "here");
  assert.equal(save(q).state, "saved");
});

test("the branch checked out by name: nothing moves, and the command that detaches it is printed", () => {
  const p = one();
  const byName = place();
  p.git("worktree", "add", "-q", byName, "feature-map");
  const before = tip(p);
  say(p, "mx-01", "here");
  const r = save(p);
  assert.equal(r.state, "stopped");
  assert.ok(r.text.includes(`git -C "${byName}" checkout --detach`), r.text);
  assert.deepEqual([tip(p), head(p)], [before, before]);
  p.git("-C", byName, "checkout", "-q", "--detach");
  assert.equal(save(p).state, "saved");
  // A checkout whose folder is gone does not count.
  const q = one();
  const lost = place();
  q.git("worktree", "add", "-q", lost, "feature-map");
  fs.rmSync(lost, { recursive: true });
  say(q, "mx-01", "here");
  assert.equal(save(q).state, "saved");
});

test("somebody's own Git at work in the folder, or in the middle of a merge: nothing moves, and it is said", () => {
  /** @type {Array<[RegExp, (p: Repo, git: string) => void, string[]]>} */
  const states = [
    [
      /Git is working/,
      (_, git) => fs.writeFileSync(path.join(git, "index.lock"), ""),
      ["index.lock"],
    ],
    [
      /`git merge` is in progress/,
      (p) => inFolder(p, "merge", "-q", "--no-commit", "--no-ff", "aside"),
      ["MERGE_HEAD"],
    ],
    [
      /`git cherry-pick` is in progress/,
      (p) => {
        const pick = () => inFolder(p, "cherry-pick", "aside", "aside2");
        assert.throws(pick);
      },
      ["CHERRY_PICK_HEAD"],
    ],
    [
      /`git rebase` is in progress/,
      (p) => {
        const onto = () => inFolder(p, "rebase", "-q", "aside", "aside2");
        assert.throws(onto);
      },
      ["rebase-merge"],
    ],
  ];
  for (const [why, begin, left] of states) {
    const p = one();
    const git = path.join(p.root, ".git/worktrees/-feature-map");
    const base = tip(p);
    for (const [name, words] of [
      ["aside", "one\n"],
      ["aside2", "two\n"],
    ])
      p.git(
        ...["update-ref", `refs/heads/${name}`],
        p.commitTo("feature-map", name, { "plan/x.md": words }),
      ) || p.git("update-ref", "refs/heads/feature-map", base);
    begin(p, git);
    const at = head(p);
    elsewhere(p, "mx-02", "there");
    const before = tip(p);
    say(p, "mx-01", "here");
    const r = save(p);
    assert.equal(r.state, "stopped", String(why));
    assert.match(r.text, why);
    assert.match(findMap(p.root, { checkout: true }).notes.join(), why);
    assert.deepEqual([tip(p), head(p)], [before, at]);
    assert.equal(note(p, "mx-01"), "here");
    for (const name of left)
      assert.ok(fs.existsSync(path.join(git, name)), name);
  }
});

test("a person's own settings change nothing: no signing, no hooks, and the words are UTF-8", () => {
  const p = one();
  const called = place("called");
  const program = place("program");
  fs.writeFileSync(program, `#!/bin/sh\necho "$0" >> "${called}"\nexit 1\n`, {
    mode: 0o755,
  });
  for (const hook of [
    ...["pre-commit", "commit-msg", "post-commit", "post-checkout"],
    ...["reference-transaction", "post-index-change", "pre-merge-commit"],
  ]) {
    fs.mkdirSync(path.join(p.root, ".git/hooks"), { recursive: true });
    fs.copyFileSync(program, path.join(p.root, ".git/hooks", hook));
  }
  for (const [name, value] of [
    ...[
      ["commit.gpgSign", "true"],
      ["gpg.program", program],
    ],
    ...[
      ["i18n.commitEncoding", "ISO-8859-1"],
      ["core.fsmonitor", program],
    ],
  ])
    p.git("config", name, value);
  p.git(
    ...["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"],
    ...["update-ref", "refs/heads/feature-map", tip(p)],
  );
  say(p, "mx-01", "звук");
  assert.equal(save(p, "mx-01: звук").state, "saved");
  assert.equal(fs.existsSync(called), false);
  const commit = p.git("cat-file", "commit", "feature-map");
  assert.match(commit, /\n\nmx-01: звук\n?$/);
  assert.doesNotMatch(commit, /\n(encoding|gpgsig) /);
});

test("the message is what was said, without control characters, in one short line and at most 20 more", () => {
  const p = one();
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`);
  say(p, "mx-01", "1");
  save(p, `\u001b[31mred\u001b[0m\tand\u0007 \u202Eback\n${lines.join("\n")}`);
  const [first, blank, ...rest] = p
    .git("log", "-1", "--format=%B", "feature-map")
    .trim()
    .split("\n");
  assert.deepEqual([first, blank], ["red and back", ""]);
  assert.deepEqual(rest, lines.slice(0, 20));
  say(p, "mx-01", "2");
  save(p, "щётка ".repeat(100));
  assert.ok([...subject(p)].length <= 100, subject(p));
  say(p, "mx-01", "3");
  save(p, " \n\u0000\n");
  assert.notEqual(subject(p), "");
});

test("a folder that is not this project's is not saved", () => {
  const p = one();
  const other = copy(p);
  say(other, "mx-01", "here");
  const before = tip(p);
  // Its links still name the original.
  assert.equal(save(other).state, "stopped");
  assert.deepEqual([tip(p), head(p), tip(other)], [before, before, before]);
  assert.equal(findMap(other.root, { checkout: true }).kind, "own");
  assert.equal(save(other).state, "saved");
  assert.equal(tip(p), before);
  assert.equal(note(p, "mx-01"), undefined);
});

test("several checkouts save at the same moment, again and again: all of it is there", () => {
  const p = one();
  const others = [2, 3].map((i) => {
    const q = linked(p, `other-${i}`);
    findMap(q.root, { checkout: true });
    return q;
  });
  const real = rows();
  for (let i = 0; i < 3; i += 1)
    [p, ...others].forEach((q, k) => {
      say(q, `mx-0${k + 1}`, `round ${i}`);
      assert.equal(save(q).state, "saved");
    });
  assert.deepEqual(
    [1, 2, 3].map((k) => note(p, `mx-0${k}`, "feature-map")),
    Array(3).fill("round 2"),
  );
  assert.equal(p.git("show", "feature-map:product/features.json"), real);
  assert.ok(p.git("ls-tree", "--name-only", "feature-map", APP));
});
