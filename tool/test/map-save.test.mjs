// Saving a map to its branch: one commit with the edits, merged with the saves that came there meanwhile. What it cannot
// save stays in the folder, and is said.
// Run: node --test tool/test/map-save.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { findMap } from "../lib/map/branch.mjs";
import { saveMap } from "../lib/map/save.mjs";
import {
  copy,
  folder,
  head,
  inCode,
  inFolder,
  linked,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import {
  APP,
  CONFIG,
  TOOL,
  answers,
  asCommand,
  command,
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

test("the same design change pulled in two checkouts is saved from both", async () => {
  const [p, other] = two();
  const from = place();
  fs.writeFileSync(from, "<x-dc><h1>Mixer</h1><button>Mute</button></x-dc>");
  const board = ["--canvas", "app", "--path", "project/Main.dc.html"];
  for (const q of [p, other]) {
    const args = ["pull", CONFIG, ...board, "--from", from, "--no-save"];
    const r = await command(q.root, args);
    assert.deepEqual([r.code, r.err], [0, ""]);
  }
  const at = (/** @type {Repo} */ q) =>
    fs.readFileSync(path.join(folder(q), "log/history/app/.meta.json"), "utf8");
  assert.notEqual(at(p), at(other), "each notes when it pulled");
  assert.equal(save(p).state, "saved");
  const first = at(p);
  const r = save(other);
  assert.deepEqual([r.state, r.clashes], ["saved", []]);
  assert.equal(at(other), first);
  isLevel(other);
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

test("Git cannot compare the folder with the branch: its own words are said, not that they have nothing in common", () => {
  const p = one();
  say(p, "mx-01", "here");
  elsewhere(p, "mx-02", "there");
  // A commit between the two that Git has lost.
  elsewhere(p, "mx-03", "later");
  const lost = p.git("rev-parse", "feature-map~1").trim();
  const file = path.join(
    p.root,
    ".git/objects",
    lost.slice(0, 2),
    lost.slice(2),
  );
  fs.chmodSync(file, 0o600);
  fs.writeFileSync(file, "broken");
  const { state, text } = save(p);
  assert.equal(state, "stopped");
  assert.doesNotMatch(text, /nothing in common/);
  assert.equal(note(p, "mx-01"), "here");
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
  assert.ok(r.text.includes(`git -C ${byName} checkout --detach`), r.text);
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

test("several checkouts save one after the other, again and again: all of it is there", () => {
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

// ---------- which build is for publishing ----------

/**
 * Says in the map's config which code it is read from, and saves that.
 * @param {Repo} p
 * @param {object} app  import.app
 */
const reads = (p, app) => {
  const file = path.join(folder(p), "config.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  config.import = { ...config.import, app: { ...config.import?.app, ...app } };
  p.put(CONFIG, config);
  assert.equal(save(p, "which code is read").state, "saved");
  return p;
};
/** @param {Repo} p @param {...string} args */
const built = async (p, ...args) => {
  const { code, out, err } = await command(p.root, ["build", CONFIG, ...args]);
  assert.equal(code, 0, out + err);
  const file = path.join(folder(p), "dist/build.json");
  return { out, ...JSON.parse(fs.readFileSync(file, "utf8")) };
};
/** @param {Repo} p @returns {Promise<{ build: string, hold: string }>} */
const where = async (p) => {
  const r = await command(p.root, ["where", "--checkout", "--json"]);
  const { build, hold } = JSON.parse(r.out);
  return { build, hold };
};
/** What `where` says of edits that are not saved. @param {Repo} p @returns {Promise<string>} */
const edits = async (p) =>
  JSON.parse((await command(p.root, ["where", "--json"])).out).edits;
/** @param {Repo} p @param {string} branch */
const commitOn = (p, branch) =>
  p.commitTo(branch, "more", { "app/src/More.tsx": `// ${tip(p, branch)}\n` });

test("a map on its own branch that names no code branch builds, says so, and offers nothing to publish", async () => {
  const p = one();
  const { out } = await built(p);
  assert.match(out, /not for publishing: import\.app\.ref names no branch/);
  assert.match(out, /"app": \{ "code": \[\], "ref": "<branch>" \}/);
  assert.doesNotMatch(out, /publish files:/);
  const { build, hold } = await where(p);
  assert.equal(build, "current");
  assert.match(hold, /import\.app\.ref names no branch/);
  // One that is not there, and what is no branch: another checkout would read other code, or nobody would see it move.
  for (const ref of ["gone", "HEAD", tip(p, "main")])
    assert.match(
      (await where(reads(p, { ref }))).hold,
      /import\.app\.ref names no branch/,
      ref,
    );
  // A project without app code names its branch too.
  const { out: named } = await built(reads(p, { code: [], ref: "main" }));
  assert.match(named, /publish files: \{/);
  assert.doesNotMatch(named, /not for publishing/);
  assert.deepEqual(await where(p), { build: "current", hold: "" });
});

test("a folder that is behind the map's branch, or has unsaved edits, is held; one that is level is not", async () => {
  const [p, other] = two();
  reads(p, { ref: "main" });
  assert.deepEqual(await where(p), { build: "none", hold: "" });
  const level = p;
  assert.equal((await where(level)).hold, "");
  const edited = p;
  say(edited, "mx-01", "here");
  assert.match((await where(edited)).hold, /unsaved/);
  // The same answer in another checkout, saved first.
  assert.equal((await where(other)).hold, "");
  say(other, "mx-01", "there");
  assert.equal(save(other).state, "saved");
  assert.equal(save(p).state, "stopped");
  const afterStoppedSave = p;
  assert.match((await where(afterStoppedSave)).hold, /1 save stopped/);
  assert.equal((await where(other)).hold, "", "it is not this one's");
  assert.equal(save(p, "settled", { mine: ["all"] }).state, "saved");
  assert.equal((await where(p)).hold, "");
  // A commit of somebody's own in the folder, which the branch does not have.
  say(p, "mx-02", "by hand");
  inFolder(p, "add", "-A");
  inFolder(p, "commit", "-qm", "my own commit");
  assert.match((await where(p)).hold, /has commits that the branch/);
  // Behind, and nobody asked to move it forward.
  const r = await command(other.root, ["where", "--json"]);
  assert.match(JSON.parse(r.out).hold, /is behind the branch/);
});

test("answers about two branches that clash: each is said, and the one not chosen can be given again", async () => {
  for (const side of /** @type {const} */ (["mine", "branch"])) {
    const [p, other] = two();
    p.git("branch", "feat/two", "feat/next");
    p.commitTo("feat/two", "two", {
      "app/src/Two.tsx": "export const T = 2;\n",
    });
    p.commitTo("feat/next", "next", { "app/src/Next.tsx": "export {};\n" });
    reads(p, { ref: "main", branches: ["feat/next", "feat/two"] });
    await where(other);
    /** @param {Repo} q @param {string} ref @param {string} file */
    const answer = (q, ref, file) =>
      command(q.root, [
        ...["app", CONFIG, "--verdict", "mx-01", "--state", "partial"],
        ...["--files", `app/src/${file}:1`, "--ref", ref],
        ...["--note", `it's on\n${ref}`, "--by", "K", "--no-save"],
      ]);
    assert.equal((await answer(p, "feat/next", "Next.tsx")).code, 0);
    assert.equal((await answer(other, "feat/two", "Two.tsx")).code, 0);
    assert.equal(save(other).state, "saved");
    const { state, text } = save(p);
    assert.equal(state, "stopped");
    assert.match(
      text,
      /mx-01: the answer here is about feat\/next, the one on the branch about feat\/two\./,
    );
    assert.equal(save(p, "chosen", { [side]: ["all"] }).state, "saved");
    const lines = text.split("\n");
    const line = lines[lines.indexOf(`  After --${side}:`) + 1];
    execFileSync("sh", ["-c", line], { cwd: "/", stdio: "pipe" });
    const { also = [], ...first } = answers(p, "feature-map")["mx-01"];
    assert.deepEqual(
      [first, ...also].map((a) => a.note?.replace("\n", " ")).sort(),
      ["it's on feat/next", "it's on feat/two"],
    );
  }
  // About the same code, or about none that is known: there is one to choose.
  const [p, other] = two();
  say(p, "mx-01", "here");
  say(other, "mx-01", "there");
  save(other);
  assert.doesNotMatch(save(p).text, /different branches/);
});

test("a map whose fetched copy has saves that it lacks is held, and the command that is named brings them", async () => {
  const p = reads(one(), { ref: "main" });
  const FETCHED = "refs/remotes/origin/feature-map";
  const origin = copy(p);
  p.git("remote", "add", "origin", origin.root);
  p.git("fetch", "-q", "origin");
  say(p, "mx-01", "not pushed");
  assert.equal(save(p).state, "saved");
  assert.equal((await where(p)).hold, "", "a save of its own is no reason");
  /** @param {string} hold  runs its command, as a person pastes it */
  const pasted = (hold) => {
    const line = /`(.+)`/.exec(hold)?.[1] || "";
    execFileSync("sh", ["-c", line], { cwd: p.root, stdio: "pipe" });
  };
  // Both have saves: a fetch into the branch would be refused.
  elsewhere(origin, "mx-02", "on another computer");
  p.git("fetch", "-q", "origin");
  const { hold } = await where(p);
  assert.match(
    hold,
    /of origin has saves that the branch feature-map here lacks/,
  );
  pasted(hold);
  assert.equal((await where(p)).hold, "");
  assert.deepEqual(
    [note(p, "mx-01", "feature-map"), note(p, "mx-02", "feature-map")],
    ["not pushed", "on another computer"],
  );
  isLevel(p);
  // Only the other one has: it can be fetched.
  origin.git("fetch", "-q", p.root, "+feature-map:feature-map");
  const last = elsewhere(origin, "mx-03", "later");
  p.git("fetch", "-q", "origin");
  const later = (await where(p)).hold;
  assert.match(later, /fetch origin feature-map:feature-map/);
  pasted(later);
  assert.equal((await where(p)).hold, "");
  assert.equal(head(p), last);
  // Something else that origin calls feature-map is no map.
  p.git("update-ref", FETCHED, "main");
  assert.equal((await where(p)).hold, "");
});

test("a new commit on the named branch, or on one of import.app.branches, makes the build old", async () => {
  const p = reads(one(), { ref: "main", branches: ["feat/next", "gone"] });
  assert.equal((await where(p)).build, "none");
  const { from } = await built(p);
  assert.equal(from.code, `${tip(p, "main")} ${tip(p, "feat/next")} -`);
  assert.equal((await where(p)).build, "current");
  for (const branch of ["feat/next", "main"]) {
    commitOn(p, branch);
    assert.equal((await where(p)).build, "old", branch);
    await built(p);
    assert.equal((await where(p)).build, "current", branch);
  }
  // A listed branch that comes back; a branch that nobody listed.
  p.git("branch", "gone", "main");
  assert.equal((await where(p)).build, "old");
  await built(p);
  p.git("branch", "other", "main");
  commitOn(p, "other");
  assert.equal((await where(p)).build, "current");
});

test("an edit of the map makes the build old, here and where it arrives", async () => {
  const [p, other] = two();
  reads(p, { ref: "main" });
  await where(other);
  for (const q of [p, other]) await built(q);
  say(p, "mx-01", "here");
  assert.equal((await where(p)).build, "old");
  await built(p);
  // It has the edit, which is not everybody's before it is saved; the save makes no other map.
  assert.match((await where(p)).hold, /unsaved/);
  assert.equal(save(p).state, "saved");
  assert.deepEqual(await where(p), { build: "current", hold: "" });
  assert.deepEqual(await where(other), { build: "old", hold: "" });
  // A build that was not noted, by an older copy of the tool, is not known to be the newest.
  const file = path.join(folder(p), "dist/build.json");
  const { from, ...before } = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(from.map, p.git("rev-parse", "feature-map^{tree}").trim());
  for (const text of [JSON.stringify(before), "{"]) {
    fs.writeFileSync(file, text);
    assert.equal((await where(p)).build, "old");
  }
});

test("a commit that comes while the build runs leaves that build old", async () => {
  const p = reads(one(), { ref: "main" });
  const lib = (/** @type {string} */ name) =>
    JSON.stringify(path.join(TOOL, "lib", name));
  // The config is asked for the out folder after the build has begun, and before it reads the code.
  const r = asCommand(
    p,
    `const { build } = await import(${lib("build.mjs")});
    const { loadConfig } = await import(${lib("project.mjs")});
    const { git } = await import(${lib("git.mjs")});
    const cfg = loadConfig(${JSON.stringify(CONFIG)});
    Object.defineProperty(cfg, "out", { get() {
      git(".", ["update-ref", "refs/heads/main", "feat/next"]);
      return "dist";
    } });
    build(cfg);`,
  );
  assert.equal(r.status, 0, r.stderr);
  assert.equal((await where(p)).build, "old");
});

test("an edit that comes while the build runs leaves that build old; what the build writes itself does not", async () => {
  const p = reads(one(), { ref: "main" });
  const lib = (/** @type {string} */ name) =>
    JSON.stringify(path.join(TOOL, "lib", name));
  const during = (/** @type {string} */ edit) => {
    const r = asCommand(
      p,
      `const { build } = await import(${lib("build.mjs")});
      const { loadConfig } = await import(${lib("project.mjs")});
      const fs = await import("node:fs");
      let done = false;
      const cfg = loadConfig(${JSON.stringify(CONFIG)});
      Object.defineProperty(cfg, "out", { get() {
        if (!done) ${edit};
        done = true;
        return "dist";
      } });
      build(cfg);`,
    );
    assert.equal(r.status, 0, r.stderr);
  };
  during(`fs.writeFileSync(".feature-map/plan/flows.json", "[ ]\\n")`);
  assert.equal((await where(p)).build, "old");
  during(`fs.rmSync(".feature-map/log", { recursive: true, force: true })`);
  assert.equal((await where(p)).build, "current");
});

test("another folder for the page or the cache is no edit of the map, and is not saved", async () => {
  const p = reads(one(), { ref: "main" });
  const file = path.join(folder(p), "config.json");
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  const more = { out: "web/page", cache: "./own cache" };
  fs.writeFileSync(file, JSON.stringify({ ...cfg, ...more }));
  assert.equal(save(p).state, "saved");
  const { code, err } = await command(p.root, ["build", CONFIG]);
  assert.equal(code, 0, err);
  fs.mkdirSync(path.join(folder(p), "own cache"), { recursive: true });
  fs.writeFileSync(path.join(folder(p), "own cache/sync.lock"), "{}");
  assert.deepEqual(await where(p), { build: "current", hold: "" });
  const files = () => p.git("ls-tree", "-r", "--name-only", "feature-map");
  assert.doesNotMatch(files(), /^"?(web|own cache)\//m);
  // A folder that the map has files in is the map's, whatever the config calls it.
  fs.writeFileSync(file, JSON.stringify({ ...cfg, cache: "plan" }));
  fs.writeFileSync(path.join(folder(p), "plan/note.md"), "x");
  assert.equal(save(p).state, "saved");
  assert.match(files(), /^plan\/note\.md$/m);
});

test("the same map and code built in two checkouts on different branches give one build id", async () => {
  const [p, other] = two();
  reads(p, { ref: "main" });
  await where(other);
  other.put("app/src/Mixer.tsx", "// not committed\n");
  assert.equal((await built(p)).buildId, (await built(other)).buildId);
});

test("unsaved edits are said by themselves, whatever else holds the map or cannot be read", async () => {
  const p = one(); // names no branch
  assert.equal(await edits(p), "");
  say(p, "mx-01", "here");
  assert.match((await where(p)).hold, /names no branch/);
  assert.match(await edits(p), /has unsaved edits: `save "<what changed>"`/);
  assert.equal(save(p).state, "saved");
  assert.equal(await edits(p), "");
  p.put(CONFIG, "{");
  assert.match(await edits(p), /has unsaved edits/);
  assert.equal(
    JSON.parse((await command(copy(inCode).root, ["where", "--json"])).out)
      .edits,
    undefined,
  );
});

test("a config that cannot be read: `where` still answers, and holds the map", async () => {
  const p = one();
  p.put(CONFIG, "{");
  const { build, hold } = await where(p);
  assert.equal(build, "old");
  assert.match(hold, /^what is in \.feature-map\/ cannot be compared/);
  assert.doesNotMatch(hold, /\n/);
});

test("a map in the code has no such note, and `where` says nothing of it", async () => {
  const p = copy(inCode);
  const r = await command(p.root, ["build", "feature-map/config.json"]);
  assert.match(r.out, /publish files: \{/);
  const file = path.join(p.root, "feature-map/dist/build.json");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).from, undefined);
  assert.deepEqual(await where(p), { build: undefined, hold: undefined });
});
