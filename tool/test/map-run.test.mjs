// The tool's commands on a map that has a branch of its own: what one changes is saved with its result, one at a time.
// Run: node --test tool/test/map-run.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copy,
  empty,
  folder,
  gone,
  head,
  hold,
  holding,
  inCode,
  inCodeAndMoved,
  inFolder,
  linked,
  lockStore,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import { findMap } from "../lib/map/branch.mjs";
import { withFolderLock } from "../lib/map/lock.mjs";
import { digestOf } from "../lib/map/releases.mjs";
import { ownedFiles } from "../lib/setup.mjs";
import { at, ownMap, project } from "./helpers/repo.mjs";
import {
  CONFIG,
  TOOL,
  answers,
  asCommand,
  command,
  isLevel,
  many,
  note,
  one,
  say,
  subject,
  two,
  verdict,
} from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const ALL = Array.from(
  { length: 12 },
  (_, i) => `mx-${String(i + 1).padStart(2, "0")}`,
);
test("a command that changes the map is one commit with its result; one that reads makes none", async () => {
  const p = one();
  const before = tip(p);
  const r = await verdict(p, "mx-01", "bow only");
  assert.deepEqual([r.code, r.out], [0, "mx-01: partial · bow only\n"]);
  assert.equal(r.err, `saved ${tip(p).slice(0, 7)} to feature-map\n`);
  assert.equal(subject(p), "mx-01: partial · bow only");
  assert.equal(p.git("rev-parse", "feature-map~1").trim(), before);
  const now = tip(p);
  for (const args of [["check", CONFIG], ["list"], ["context", CONFIG]]) {
    const read = await command(p.root, args);
    assert.deepEqual([read.code, read.err, tip(p)], [0, "", now], args.join());
  }
  // The summary of a build is what it is about.
  assert.equal((await command(p.root, ["build", CONFIG])).code, 0);
  const lines = p.git("log", "-1", "--format=%B", "feature-map").split("\n");
  assert.doesNotMatch(lines[0], /^\s|»|features bound/);
  assert.match(lines.slice(2).join("\n"), /features bound/);
  isLevel(p);
});

test("JSON on stdout stays JSON when the command also saves", async () => {
  const p = one();
  const r = await command(p.root, [
    ...["propose", CONFIG, "--kind", "improve", "--title", "Louder click"],
    ...["--feature", "mx-01", "--write", "--json"],
  ]);
  assert.doesNotThrow(() => JSON.parse(r.stdout ?? r.out));
  assert.match(r.err, /saved [0-9a-f]{7}/);
  assert.match(subject(p), /^propose .*Louder click/);
});

test("a feature added from the code is saved under its name, without the row that was printed", async () => {
  const p = one();
  p.put("src/Undo.tsx", "export const Undo = () => <Text>Undo</Text>;\n");
  p.commit("undo");
  const r = await command(p.root, [
    ...["app", CONFIG, "--code", "src", "--add", "undo-tap", "--write"],
    ...["--title", "Undo a tap", "--area", "Editor"],
    ...["--files", "src/Undo.tsx:1"],
  ]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^\{\n "id": "undo-tap"/, "the row is still shown");
  assert.equal(
    p.git("log", "-1", "--format=%B", "feature-map").trim(),
    'added "Undo a tap" to .feature-map/product/features.json\n\napp check: in, read in src/Undo.tsx:1',
  );
  isLevel(p);
});

test("a command that names no map works on the project's own, also when it is not open yet", async () => {
  const p = copy(many);
  const r = await command(path.join(p.root, "app"), [
    ...["app", "--verdict", "mx-01", "--state", "partial", "--note", "here"],
  ]);
  assert.equal(r.code, 0, r.err);
  assert.equal(note(p, "mx-01", "feature-map"), "here");
  isLevel(p);
});

test("two checkouts save different records at once: both are on the branch, and both folders have them", async () => {
  const [p, other] = two();
  const done = await Promise.all([
    verdict(p, "mx-01", "here"),
    verdict(other, "mx-02", "there"),
  ]);
  assert.deepEqual(
    done.map((r) => r.code),
    [0, 0],
  );
  for (const q of [p, other]) {
    await command(q.root, ["where", "--checkout"]);
    for (const ref of ["feature-map", head(q), undefined])
      assert.deepEqual(Object.keys(answers(q, ref)).sort(), ["mx-01", "mx-02"]);
    isLevel(q);
  }
});

test("twelve commands at once in one folder: every answer is on the branch and in the folder", async () => {
  const p = one();
  const done = await Promise.all(ALL.map((id) => verdict(p, id, id)));
  assert.deepEqual(
    done.map((r) => r.code),
    Array(12).fill(0),
  );
  for (const ref of ["feature-map", undefined])
    assert.deepEqual(Object.keys(answers(p, ref)).sort(), ALL);
  isLevel(p);
});

test("the folder is held until an async command has finished; a lock left by a process that is gone is taken over", async () => {
  const p = one();
  const slow = asCommand(
    p,
    `await new Promise((r) => setTimeout(r, 100));
     const { execFileSync } = await import("node:child_process");
     const store = ${JSON.stringify(lockStore(p))};
     console.log("held by", execFileSync("git", ["--git-dir=" + store, "cat-file", "blob", "refs/lock"], { encoding: "utf8" }).split(" ")[0] === String(process.pid));`,
  );
  assert.equal(slow.stdout, "held by true\n", slow.stderr);
  assert.equal(holding(p), "");
  const dead = execFileSync("sh", ["-c", "echo $$"], { encoding: "utf8" });
  hold(p, `${dead.trim()} ${Date.now()} 1`);
  const six = ALL.slice(0, 6);
  await Promise.all(six.map((id) => verdict(p, id, id)));
  assert.deepEqual(Object.keys(answers(p, "feature-map")).sort(), six);
});

test("a save started from the code's pre-commit hook in a linked checkout goes to the map, and no hook runs", () => {
  const p = one();
  const other = opened(linked(p, "other"));
  say(other, "mx-01", "from a hook");
  const hooks = path.join(p.root, ".git/hooks");
  fs.mkdirSync(hooks, { recursive: true });
  /** @param {string} name @param {string} body */
  const hook = (name, body) =>
    fs.writeFileSync(path.join(hooks, name), `#!/bin/sh\n${body}\n`, {
      mode: 0o755,
    });
  // The code's own commit runs these too: only for the map do they fail.
  const forMap = `case "$(git log -1 --format=%s 2>/dev/null)$(cat "$1" 2>/dev/null)" in *"by the hook"*) exit 1;; esac`;
  hook(
    "pre-commit",
    `node "${path.join(TOOL, "bind.mjs")}" save "by the hook"`,
  );
  hook("commit-msg", forMap);
  hook("post-commit", forMap);
  other.put("app/src/Mixer.tsx", "// new\n");
  const before = tip(p);
  other.git("add", "-A");
  other.git(
    ...["commit", "-qm", "the code's own commit"],
    ...["--author", "Somebody Else <else@example.invalid>"],
  );
  assert.equal(p.git("rev-parse", "feature-map~1").trim(), before);
  assert.equal(subject(p), "by the hook");
  assert.equal(note(p, "mx-01", "feature-map"), "from a hook");
  const files = p.git("ls-tree", "-r", "--name-only", "feature-map");
  assert.equal(files.includes("app/src/Mixer.tsx"), false);
  assert.equal(subject(other, "HEAD"), "the code's own commit");
  // Git tells a hook who wrote the code: that is not who saves the map.
  const who = p.git("log", "-1", "--format=%an <%ae>", "feature-map").trim();
  assert.equal(who, "t <t@example.invalid>");
  isLevel(other);
});

test("the tool in the folder changes while moving forward: the command runs once, on the new copy", async () => {
  // With all of the tool in the map, which the other tests leave out.
  const p = ownMap(project());
  opened(p);
  const tool = path.join(folder(p), "tool");
  const text = fs.readFileSync(path.join(tool, "bind.mjs"), "utf8");
  const files = ownedFiles(tool);
  /** A tool that says a word first, saved elsewhere. @param {string} word @param {boolean} [accepted] */
  const newTool = (word, accepted = true) => {
    const newer = text.replace(
      "async function main() {",
      `async function main() {\n  console.log("${word}");`,
    );
    assert.notEqual(newer, text);
    p.commitTo("feature-map", word, { "tool/bind.mjs": newer });
    const hash = createHash("sha256").update(newer).digest("hex");
    const digest = digestOf({ ...files, "bind.mjs": hash });
    if (accepted) p.git("config", "feature-map.trusted-tool", digest);
  };
  newTool("NEW TOOL");
  const r = await command(p.root, ["build", CONFIG], { tool });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.match(/build id:/g)?.length, 1);
  assert.match(r.out, /^NEW TOOL\n/);
  // The exit code of the command is that of the new process.
  newTool("NEWER");
  const bad = await command(p.root, ["bind", CONFIG], { tool });
  assert.deepEqual([bad.code, bad.out], [1, "NEWER\n"]);
  // Another command moves the folder while this one waits for it.
  const waiting = await withFolderLock(folder(p), async () => {
    const one = command(p.root, ["check", CONFIG], { tool });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    newTool("NEWEST");
    assert.equal(findMap(p.root, { checkout: true }).toolChanged, true);
    return { one };
  });
  assert.match((await waiting.one).out, /^NEWEST\n/);
  // A copy that nobody knows and nobody accepted is not started, though the one that runs is where it now lies.
  newTool("UNKNOWN", false);
  const before = tip(p);
  const stopped = await command(p.root, ["build", CONFIG], { tool });
  assert.deepEqual([stopped.code, stopped.out], [1, ""]);
  assert.match(
    stopped.err,
    /build.*was not run.*\.feature-map\/tool.*bind\.mjs.*where --trust/s,
  );
  assert.equal(tip(p), before);
  fs.rmSync(p.root, { recursive: true });
});

test("--no-save: the command holds the folder, and neither moves it nor saves; `save` then saves all", async () => {
  const [p, other] = two();
  await verdict(other, "mx-02", "there");
  const before = [head(p), tip(p)];
  const r = await command(p.root, [
    ...["app", CONFIG, "--no-save", "--verdict", "mx-01"],
    ...["--state", "partial", "--note", "here"],
  ]);
  assert.deepEqual([r.code, r.err], [0, ""]);
  assert.deepEqual([head(p), tip(p)], before);
  assert.equal(note(p, "mx-01"), "here");
  const s = await command(p.root, ["save", "both", "of", "them"]);
  assert.deepEqual([s.code, s.err], [0, ""]);
  assert.match(s.out, /^saved [0-9a-f]{7}/);
  assert.equal(subject(p), "both of them");
  assert.deepEqual(Object.keys(answers(p, "feature-map")).sort(), [
    "mx-01",
    "mx-02",
  ]);
  const none = await command(p.root, ["save", "again"]);
  assert.deepEqual([none.code, /^nothing to save/.test(none.out)], [0, true]);
  isLevel(p);
});

test("a command does not begin where it could not be saved: the folder is not the map's, or is not whole", async () => {
  const p = copy(many);
  fs.mkdirSync(folder(p));
  fs.writeFileSync(path.join(folder(p), "mine.txt"), "mine\n");
  const r = await command(p.root, ["check"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /is not the map's folder/);
});

test("a map in the code makes no commit, takes no lock, and prints what it did", async () => {
  const p = copy(inCode);
  const before = p.git("for-each-ref");
  const cfg = "feature-map/config.json";
  const words = ["--verdict", "mx-01", "--state", "partial", "--note", "x"];
  for (const more of [[], ["--no-save"]]) {
    const r = await command(p.root, ["app", cfg, ...words, ...more]);
    assert.deepEqual(r, { code: 0, out: "mx-01: partial · x\n", err: "" });
  }
  assert.equal(p.git("for-each-ref"), before);
  assert.equal(fs.existsSync(lockStore(p)), false);
  assert.match(p.git("status", "--porcelain"), /feature-map\/plan/);
  // The old copy in the code, named, once the map has moved.
  const old = copy(gone);
  old.git("checkout", "-q", "feat/next");
  const at = tip(old);
  const r = await command(old.root, ["app", cfg, ...words]);
  assert.deepEqual([r.code, r.out, tip(old)], [1, "", at]);
  assert.equal(fs.existsSync(folder(old)), false);
  for (const q of [p, copy(empty), at_(place())]) {
    const s = await command(q.root, ["save", "x"]);
    assert.deepEqual([s.code, s.out], [1, ""]);
    assert.match(s.err, /^feature-bind: .*branch/);
  }
});
/** A folder outside any repository. @param {string} root */
const at_ = (root) => {
  fs.mkdirSync(root);
  return at(root);
};

test("the copy that the move left in the code: writing to it is refused with the config to use, reading says so", async () => {
  const p = copy(inCodeAndMoved);
  const OLD = "feature-map/config.json";
  const before = p.git("status", "--porcelain", "--ignored");
  for (const args of [
    ["app", OLD, "--verdict", "mx-01", "--state", "missing"],
    ["build", path.join(p.root, OLD)],
    ["import", OLD, "--write"],
  ]) {
    const r = await command(p.root, args);
    assert.deepEqual([r.code, r.out], [1, ""], args.join(" "));
    assert.match(r.err, /old copy.*use \.feature-map\/config\.json/, r.err);
  }
  assert.equal(p.git("status", "--porcelain", "--ignored"), before);
  const read = await command(p.root, ["inventory", OLD, "--json"]);
  assert.equal(read.code, 0, read.err);
  assert.ok(JSON.parse(read.out));
  assert.match(read.err, /old copy.*\.feature-map\/config\.json/);
  // Another map of the same repository is no copy of it.
  const file = path.join(p.root, OLD);
  p.put(
    "apps/other/feature-map/config.json",
    fs.readFileSync(file, "utf8").replaceAll('"../', '"../../../'),
  );
  fs.cpSync(
    path.join(p.root, "feature-map"),
    path.join(p.root, "apps/other/feature-map"),
    { recursive: true, force: false },
  );
  const OTHER = "apps/other/feature-map/config.json";
  const other = await command(p.root, ["build", OTHER]);
  assert.equal(other.code, 0, other.err);
  assert.doesNotMatch(other.err, /is an old copy/);
  // The branch names no folder and the marker is gone: that cannot be told, so it is only said.
  fs.rmSync(path.join(p.root, ".feature-map.json"));
  const unsure = await command(p.root, ["build", OLD]);
  assert.equal(unsure.code, 0, unsure.err);
  assert.match(
    unsure.err,
    /^note: .*may be an old copy.*\.feature-map\/config/,
  );
  // Without a branch of its own it is the map.
  const code = copy(inCode);
  const r = await command(code.root, ["build", OLD]);
  assert.deepEqual([r.code, r.err], [0, ""]);
});
