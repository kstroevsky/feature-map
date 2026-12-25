// `branch`: everything of the map goes to its branch, or the person is told what does not, before anything is made.
// Run: node --test tool/test/map-move-whole.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { layoutReadme } from "../lib/layout.mjs";
import { folder } from "./helpers/map-repos.mjs";
import {
  CFG,
  OWN,
  REF,
  WRITE,
  code,
  firstOf,
  meddled,
  movable,
  namesIn,
  settled,
  shipped,
} from "./helpers/map-moves.mjs";
import { command } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const LIST = "feature-map/product/features.json";
/** Why it stops, by the dry run and by the command that writes, which leaves everything as it was. @param {Repo} p */
const why = async (p) => {
  const before = code(p);
  const [dry, r] = [
    await command(p.root, ["branch", CFG]),
    await command(p.root, WRITE),
  ];
  assert.equal(r.code, 1, r.out);
  assert.equal(dry.err, r.err);
  assert.deepEqual(code(p), before);
  assert.equal(p.git("for-each-ref", REF), "");
  return r.err;
};

test("data of the map that the config keeps outside its folder is named, and what the map is made from is not", async () => {
  const p = movable((q) => {
    q.put("docs/features.json", q.git("show", `main:${LIST}`));
    q.git("rm", "-q", LIST);
    q.put("list.md", "| MX-01 | Mute |\n");
    q.put("docs/support.js", "// runtime\n");
    q.edit((c) => {
      c.features.file = "../docs/features.json";
      c.changelog = path.join(q.root, "fm-log.json");
      c.historyDir = "../design-history";
      c.cache = "../.cache/map";
      c.canvases[0].runtime = "../docs/support.js";
      c.import.checklist = "../list.md";
      c.import.runs = "../runs";
      c.import.evidence = { root: ".." };
    });
  });
  const said = await why(p);
  const names = [
    "features.file: docs/features.json",
    "historyDir: design-history",
    "changelog: fm-log.json",
    "cache: .cache/map",
    "canvases.runtime: docs/support.js",
  ];
  for (const name of names) assert.ok(said.includes(name), `${name}\n${said}`);
  assert.doesNotMatch(said, /list\.md|runs|evidence/);
  assert.match(
    said,
    /Put them in feature-map\/, set their paths in config\.json/,
  );
  assert.equal(said.match(/^ {2}- /gm)?.length, 1, said);
});

test("data of the map behind a link that leads out of its folder is named, too", async () => {
  const p = movable((q) => {
    q.git("mv", "feature-map/product", "docs/product");
    fs.symlinkSync("../docs/product", path.join(q.root, "feature-map/product"));
    q.put("docs/calls/readme.md", "calls\n");
    q.put("docs/log/readme.md", "log\n");
    q.git(
      "rm",
      "-rq",
      "--ignore-unmatch",
      "feature-map/log",
      "feature-map/decisions",
    );
    fs.symlinkSync("../docs/calls", path.join(q.root, "feature-map/decisions"));
    fs.symlinkSync("../docs/log", path.join(q.root, "feature-map/log"));
    // What a build makes again can be anywhere.
    fs.symlinkSync(
      path.dirname(q.root),
      path.join(q.root, "feature-map/.cache"),
    );
    q.edit((c) => (c.snapshot = "decisions/snapshot.json"));
  });
  const said = await why(p);
  assert.match(said, /features\.file: docs\/product\/features\.json/);
  assert.match(said, /snapshot: docs\/calls\/snapshot\.json/);
  assert.match(said, /log: docs\/log/);
  assert.doesNotMatch(said, /cache: |out: /);
});

const TOOL = "tools/feature-bind";
/** Does what a refusal tells to run, from where it was told. @param {string} said @param {string} dir */
const follow = (said, dir) => {
  const [, line] = /`(node [^`]+ upgrade [^`]+)`/.exec(said) || [];
  assert.ok(line, said);
  execFileSync("sh", ["-c", line], { cwd: dir, stdio: "pipe" });
};

test("a person's own files and edits in the project's copy of the tool are named, each with its way out", async () => {
  const p = movable((q) => {
    q.put(`${TOOL}/panel/panel.html`, "<!-- mine -->\n");
    q.put(`${TOOL}/my/notes.md`, "mine\n");
  });
  const said = await why(p);
  assert.match(said, /of its own[^\n]*: tools\/feature-bind\/my\/notes\.md\./);
  assert.match(said, /edited[^\n]*: tools\/feature-bind\/panel\/panel\.html/);
  assert.match(said, /by hand/);
  // The command puts the edits right, and leaves the other files to the person.
  follow(said, p.root);
  p.git("add", TOOL);
  p.commit("the tool as it was released");
  const then = await why(p);
  assert.match(then, /my\/notes\.md/);
  assert.doesNotMatch(then, /upgrade|panel\.html/);
  p.git("rm", "-rq", `${TOOL}/my`);
  p.commit("no notes there");
  assert.equal((await command(p.root, WRITE)).code, 0);
});

test("an older version of the tool that nobody edited is replaced without a word", async () => {
  const p = movable((q) => q.put(`${TOOL}/panel/panel.html`, "<!-- old -->\n"));
  shipped(p);
  p.commit("an older version");
  assert.equal((await command(p.root, WRITE)).code, 0);
});

test("the project's copy of the tool cannot be checked: it is said what to do about it, from any folder", async () => {
  for (const text of ["{ broken", '{"format":9}']) {
    const p = movable((q) => q.put(`${TOOL}/.feature-map-vendor.json`, text));
    const at = path.join(p.root, "app");
    const r = await command(at, ["branch", `../${CFG}`]);
    assert.match(r.err, /\.feature-map-vendor\.json/);
    assert.doesNotMatch(r.err, /; use --force/);
    follow(r.err, at);
    p.git("add", TOOL);
    p.commit("the tool as it was released");
    assert.equal((await command(p.root, WRITE)).code, 0);
  }
  const p = movable((q) =>
    fs.symlinkSync("panel.html", path.join(q.root, TOOL, "panel/link.html")),
  );
  const said = await why(p);
  assert.match(said, /symlink[^\n]*panel\/link\.html[^\n]*[Rr]emove it, and/);
  assert.doesNotMatch(said, /upgrad/);
});

test("the config names a file that only the project's older tool has: it is named as it is there, and can be kept", async () => {
  const p = movable((q) => {
    q.put(`${TOOL}/runtime/older.js`, "// older\n");
    shipped(q);
    q.edit((c) => (c.canvases[0].runtime = `../${TOOL}/runtime/older.js`));
  });
  const said = await why(p);
  assert.match(
    said,
    /does not have: [^\n]*\.\.\/tools\/feature-bind\/runtime\/older/,
  );
  assert.match(said, /Copy it into the map's folder/);
  p.put("feature-map/older.js", "// older\n");
  p.edit((c) => (c.canvases[0].runtime = "older.js"));
  p.commit("a runtime of our own");
  const r = await command(p.root, WRITE);
  assert.equal(r.code, 0, r.err);
  assert.equal(p.git("show", `${REF}:older.js`), "// older\n");
});

test("a file does not arrive on the branch as it was: nothing is made", async () => {
  for (const change of [
    // It is left out, or another one is in its place.
    `lines = lines.filter((l) => !l.endsWith("\\tdesign/app/words.txt"));`,
    `const other = lines.find((l) => l.endsWith("\\tplan/app.json"));
     lines = lines.map((l) => l.endsWith("\\tdesign/app/words.txt")
       ? other.split("\\t")[0] + "\\tdesign/app/words.txt" : l);`,
  ]) {
    const p = movable((q) => q.put("design/app/words.txt", "words\n"));
    const before = code(p);
    const r = await meddled(
      p,
      `if (words.includes(" update-index -z --index-info")) {
         let lines = o.input.toString("latin1").split("\\0");
         ${change}
         o = { ...o, input: Buffer.from(lines.join("\\0"), "latin1") };
       }`,
    );
    assert.equal(r.code, 1, r.out);
    assert.match(
      r.err,
      /would not have every file[^\n]*: design\/app\/words\.txt\./,
    );
    assert.deepEqual(code(p), before);
    assert.equal(p.git("for-each-ref", REF), "");
    assert.equal(fs.existsSync(folder(p)), false);
    settled(p);
  }
});

test("a config that is not called config.json is on the branch once, by the name every map has there", async () => {
  const p = movable((q) => {
    q.git("mv", CFG, "feature-map/map.json");
    q.put(".feature-map.json", {
      ...JSON.parse(q.git("show", "HEAD:.feature-map.json")),
      config: "feature-map/map.json",
    });
  });
  const write = ["branch", "feature-map/map.json", "--write"];
  p.put(CFG, "{}\n");
  p.commit("somebody's own file");
  const said = await command(p.root, write);
  assert.equal(said.code, 1, said.out);
  assert.match(
    said.err,
    /something else in that place: feature-map\/config\.json\. Rename it/,
  );
  p.git("rm", "-q", CFG);
  p.git("commit", "-qm", "it is gone");
  const r = await command(p.root, write);
  assert.equal(r.code, 0, r.err);
  const names = namesIn(p, firstOf(p));
  assert.deepEqual(
    names.filter((f) => /^[^/]*\.json$/.test(f)),
    [".feature-map.json", "config.json"],
  );
  assert.match(p.run("doctor", OWN), /every reference check out/);
});

test("the logs that every build writes anew are not taken, and are no reason to stop", async () => {
  const log = "feature-map/log/app.json";
  const p = movable((q) => q.put(log, "{}\n"));
  p.put(log, '{ "at": "later" }\n');
  p.put("feature-map/log/evidence.json", "{}\n");
  p.put("feature-map/log/checks.json", "{}\n");
  assert.match(
    (await command(p.root, WRITE)).err,
    /not committed yet: feature-map\/log\/checks\.json\./,
  );
  fs.rmSync(path.join(p.root, "feature-map/log/checks.json"));
  const before = code(p);
  const r = await command(p.root, WRITE);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(code(p), before);
  assert.deepEqual(
    namesIn(p, REF).filter((f) => f.startsWith("log/")),
    [],
  );
});

test("the README of the map's folder says where the tool is, in the code and on the branch", () => {
  const said = layoutReadme();
  assert.match(said, /`tools\/feature-bind\/` when [^\n]* project's code/);
  assert.match(said, /`tool\/` when it has the branch `feature-map`/);
});
