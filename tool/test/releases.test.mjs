// Which copies of the tool are known, which a person accepted, and replacing the one on the map's branch.
// Run: node --test tool/test/releases.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  VERSION,
  localEdits,
  ownedFiles,
  vendor,
  versionAt,
} from "../lib/setup.mjs";
import { legacyVendorHashes } from "../lib/legacy-vendor-hashes.mjs";
import { RELEASES, copyIn, digestOf, toolCheck } from "../lib/map/releases.mjs";
import { withOriginalTool } from "./helpers/original-panel.mjs";
import {
  copy,
  folder,
  inFolder,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import { command, isLevel, subject } from "./helpers/map-saves.mjs";
import { ownMap, project } from "./helpers/repo.mjs";

const MANIFEST = ".feature-map-vendor.json";
/** A copy of this tool in a folder of its own. */
const copied = () => {
  const root = place();
  fs.mkdirSync(root);
  return vendor(root).dir;
};
/** @param {string} dir */
const change = (dir) =>
  fs.appendFileSync(path.join(dir, "lib/build.mjs"), "\n//\n");
/** @param {string} dir @param {string} name */
const sha = (dir, name) =>
  crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(dir, name)))
    .digest("hex");

/** A project whose map, with the whole tool, is on a branch of its own. */
const first = ownMap(project());
first.git("rm", "-rq", "feature-map", "design", "tools", ".feature-map.json");
first.commit("the map has a branch of its own");
const moved = copy(first);
fs.rmSync(first.root, { recursive: true });
/** @param {import("./helpers/repo.mjs").Repo} p */
const toolIn = (p) => path.join(folder(p), "tool");

/** The same project with an older version on the branch, whose manifest names its files. */
const older = () => {
  const p = opened(copy(moved));
  const bind = path.join(toolIn(p), "bind.mjs");
  const text = fs.readFileSync(bind, "utf8");
  fs.writeFileSync(
    bind,
    text.replace(`VERSION = "${VERSION}"`, 'VERSION = "0.0.9"'),
  );
  const file = path.join(toolIn(p), MANIFEST);
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  manifest.version = "0.0.9";
  manifest.files["bind.mjs"] = sha(toolIn(p), "bind.mjs");
  fs.writeFileSync(file, JSON.stringify(manifest));
  p.run("save", "an older tool");
  assert.equal(versionAt(toolIn(p)), "0.0.9");
  return p;
};

test("this copy and the stored 0.11.0 one are known; one changed file is named", async () => {
  const dir = copied();
  const { digest, ...check } = toolCheck(dir);
  assert.equal(digest, digestOf(ownedFiles(dir)));
  assert.deepEqual(check, {
    version: VERSION,
    known: true,
    trusted: false,
    changed: [],
  });
  change(dir);
  assert.deepEqual(
    [toolCheck(dir).known, toolCheck(dir).changed],
    [false, ["lib/build.mjs"]],
  );
  await withOriginalTool(async ({ tool }) => {
    const root = place();
    fs.mkdirSync(root);
    const old = tool.vendor(root).dir;
    const { version, known } = toolCheck(old);
    assert.deepEqual([version, known], ["0.11.0", true]);
    change(old);
    assert.deepEqual(
      [toolCheck(old).known, toolCheck(old).changed],
      [false, ["lib/build.mjs"]],
    );
  });
  assert.equal(RELEASES["0.11.0"], digestOf(legacyVendorHashes["0.11.0"]));
});

test("each copy that main had while it said 0.13.0 is known, since any of them may be on a map's branch", () => {
  const repo = path.resolve(import.meta.dirname, "../..");
  for (const commit of [
    ...["25ff3df", "9c80301", "d610547", "5a4850e"],
    ...["2b29aec", "09f27f5", "902ec41", "df70f09"],
  ]) {
    const dir = place();
    fs.mkdirSync(dir);
    const tar = execFileSync("git", ["archive", commit, "tool"], {
      cwd: repo,
      maxBuffer: 64 * 1024 * 1024,
    });
    execFileSync("tar", ["-xf", "-", "-C", dir], { input: tar });
    const { version, known, changed } = toolCheck(path.join(dir, "tool"));
    assert.deepEqual([version, known, changed], ["0.13.0", true, []], commit);
  }
});

test("a manifest rewritten to match the change does not help", () => {
  const dir = copied();
  change(dir);
  const file = path.join(dir, MANIFEST);
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  manifest.files["lib/build.mjs"] = sha(dir, "lib/build.mjs");
  fs.writeFileSync(file, JSON.stringify(manifest));
  assert.deepEqual(
    [toolCheck(dir).known, toolCheck(dir).changed],
    [false, ["lib/build.mjs"]],
  );
});

test("a file more, a link, or no copy at all is not known, and nothing is thrown", () => {
  const dir = copied();
  fs.writeFileSync(path.join(dir, "lib/more.mjs"), "");
  assert.deepEqual(toolCheck(dir).changed, ["lib/more.mjs"]);
  fs.rmSync(path.join(dir, "lib/more.mjs"));
  fs.rmSync(path.join(dir, "viewer.js"));
  fs.symlinkSync(path.join(dir, "viewer.css"), path.join(dir, "viewer.js"));
  assert.deepEqual(
    [toolCheck(dir).known, toolCheck(dir).changed],
    [false, ["viewer.js"]],
  );
  assert.equal(toolCheck(place("nowhere")).known, false);
});

test("a file of the Finder in a copy, or in the copy that runs, changes nothing", async () => {
  const finder = (/** @type {string} */ dir) =>
    fs.writeFileSync(path.join(dir, "lib/.DS_Store"), "");
  const p = opened(copy(moved));
  finder(toolIn(p));
  const { digest: _, ...check } = toolCheck(toolIn(p));
  assert.deepEqual(check, {
    version: VERSION,
    known: true,
    trusted: false,
    changed: [],
  });
  fs.rmSync(path.join(toolIn(p), "lib/.DS_Store"));
  const running = copied();
  finder(running);
  const r = await command(p.root, ["where", "--json"], { tool: running });
  assert.equal(JSON.parse(r.out).tool.known, true);
});

test("a marker can only name a bind.mjs in a folder below it", () => {
  const home = place();
  fs.mkdirSync(home);
  /** @param {string} tool */
  const named = (tool) => {
    fs.writeFileSync(
      path.join(home, ".feature-map.json"),
      JSON.stringify({ tool }),
    );
    return copyIn(home, "tool/bind.mjs");
  };
  assert.equal(copyIn(home, "tool/bind.mjs"), "tool");
  assert.equal(named("./my/copy/bind.mjs"), "my/copy");
  for (const tool of [
    "tool/other.mjs",
    "../tool/bind.mjs",
    "a/../tool/bind.mjs",
    "/tool/bind.mjs",
    "bind.mjs",
    "tool\\bind.mjs",
  ])
    assert.equal(named(tool), "", tool);
});

test("`where --json` says which file it looked at, and none for a name that is another file elsewhere", () => {
  const p = opened(copy(moved));
  const where = () => JSON.parse(p.run("where", p.root, "--json")).tool;
  assert.equal(where().file, path.join(toolIn(p), "bind.mjs"));
  // One name to a program that takes the marker as it is, two folders to one that reads `\\` as `/`.
  const marker = path.join(folder(p), ".feature-map.json");
  const said = JSON.parse(fs.readFileSync(marker, "utf8"));
  fs.writeFileSync(marker, JSON.stringify({ ...said, tool: "tool\\bind.mjs" }));
  fs.writeFileSync(path.join(folder(p), "evil.mjs"), "");
  fs.symlinkSync("evil.mjs", path.join(folder(p), "tool\\bind.mjs"));
  assert.deepEqual(where(), {
    file: "",
    version: "",
    known: false,
    trusted: false,
    changed: [".feature-map.json"],
    digest: "",
  });
});

test("trust is for these exact files and this repository, and is not on the branch", () => {
  const p = opened(copy(moved));
  const clone = copy(p);
  change(toolIn(p));
  change(toolIn(clone));
  const before = tip(p);
  const where = () => JSON.parse(p.run("where", p.root, "--json")).tool;
  const shown = where();
  assert.match(shown.digest, /^[0-9a-f]{64}$/);
  assert.deepEqual(shown, {
    digest: shown.digest,
    file: path.join(toolIn(p), "bind.mjs"),
    version: VERSION,
    known: false,
    trusted: false,
    changed: ["lib/build.mjs"],
  });
  assert.match(p.run("where"), /lib\/build\.mjs.*where --trust.*plugin/);
  // The command that is shown is for what is shown.
  const files = /where --trust --files ([0-9a-f]{12})`/.exec(p.run("where"));
  assert.equal(files?.[1], shown.digest.slice(0, 12));
  change(toolIn(p));
  assert.throws(
    () => p.run("where", p.root, "--trust", "--files", files[1]),
    /not accepted: .*changed since/,
  );
  assert.throws(
    () => p.run("where", p.root, "--trust", "--files", ""),
    /not accepted/,
  );
  assert.equal(where().trusted, false);
  assert.match(
    p.run("where", p.root, "--trust", "--files", where().digest),
    /accepted/,
  );
  change(toolIn(p));
  assert.match(p.run("where", p.root, "--trust"), /accepted/);
  assert.equal(toolCheck(toolIn(p), { root: p.root }).trusted, true);
  // Given again, as the plugin does it with nothing to show, and in a terminal.
  for (const more of [["--files", ""], ["--files", "0".repeat(64)], []])
    assert.match(
      p.run("where", p.root, "--trust", ...more),
      /is accepted already/,
    );
  assert.equal(where().trusted, true);
  assert.doesNotMatch(p.run("where"), /--trust/);
  assert.equal(
    toolCheck(toolIn(clone), { root: clone.root }).trusted,
    false,
    "another repository",
  );
  assert.equal(tip(p), before);
  assert.equal(inFolder(p, "status", "--porcelain"), "M tool/lib/build.mjs");
  change(toolIn(p));
  assert.equal(toolCheck(toolIn(p), { root: p.root }).trusted, false);
});

test("upgrade follows the marker's tool, in the code or on the branch", async () => {
  const p = older();
  const before = tip(p);
  const r = await command(p.root, ["upgrade", p.root]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^\.feature-map\/tool: 0\.0\.9 → /);
  assert.equal(versionAt(toolIn(p)), VERSION);
  assert.equal(toolCheck(toolIn(p)).known, true);
  assert.equal(fs.existsSync(path.join(p.root, "tools")), false);
  // It is saved like the result of any command.
  assert.equal(p.git("rev-parse", "feature-map~1").trim(), before);
  assert.match(subject(p), /tool: 0\.0\.9 → /);
  isLevel(p);

  const code = place();
  fs.mkdirSync(path.join(code, "my"), { recursive: true });
  fs.renameSync(copied(), path.join(code, "my/copy"));
  fs.writeFileSync(
    path.join(code, ".feature-map.json"),
    JSON.stringify({ config: "map/config.json", tool: "my/copy/bind.mjs" }),
  );
  fs.rmSync(path.join(code, "my/copy/viewer.css"));
  const refused = await command(code, ["upgrade"]);
  assert.equal(refused.code, 1);
  assert.match(refused.err, /local changes in my\/copy: viewer\.css/);
  assert.equal((await command(code, ["upgrade", "--force"])).code, 0);
  assert.equal(toolCheck(path.join(code, "my/copy")).known, true);
  assert.equal(fs.existsSync(path.join(code, "tools")), false);
});

test("upgrade on the branch keeps a person's own files, and refuses to lose an edit", async () => {
  const p = older();
  fs.writeFileSync(path.join(toolIn(p), "notes.txt"), "mine");
  change(toolIn(p));
  p.run("save", "an edit in the tool");
  const before = tip(p);
  const refused = await command(p.root, ["upgrade"]);
  assert.equal(refused.code, 1);
  assert.match(
    refused.err,
    /local changes in \.feature-map\/tool: lib\/build\.mjs/,
  );
  assert.equal(tip(p), before);
  assert.equal(versionAt(toolIn(p)), "0.0.9");
  assert.equal((await command(p.root, ["upgrade", "--force"])).code, 0);
  assert.equal(p.git("show", "feature-map:tool/notes.txt"), "mine");
  isLevel(p);
});

test("upgrade names a person's files in the folder of tests that it takes away, and keeps them", async () => {
  const p = older();
  const mine = path.join(toolIn(p), "test/deep/mine.test.mjs");
  // The releases before 0.9.0 brought their tests: those go without a word.
  const theirs = path.join(toolIn(p), "test/ui.test.mjs");
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(theirs, "");
  fs.writeFileSync(mine, "mine");
  const refused = await command(p.root, ["upgrade"]);
  assert.equal(refused.code, 1);
  assert.match(
    refused.err,
    /local changes in \.feature-map\/tool: test\/deep\/mine\.test\.mjs\. /,
  );
  assert.equal(fs.readFileSync(mine, "utf8"), "mine");
  fs.rmSync(mine);
  assert.equal((await command(p.root, ["upgrade"])).code, 0);
  assert.equal(fs.existsSync(theirs), false);
});

test("a file of the Finder in an old copy's own list does not keep it from being upgraded", () => {
  const dir = copied();
  const file = path.join(dir, MANIFEST);
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  manifest.files["lib/.DS_Store"] = "0".repeat(64);
  fs.writeFileSync(file, JSON.stringify(manifest));
  assert.deepEqual(localEdits(dir), []);
  manifest.files["lib/gone.mjs"] = "0".repeat(64);
  fs.writeFileSync(file, JSON.stringify(manifest));
  assert.deepEqual(localEdits(dir), ["lib/gone.mjs"]);
});
