// The code a page and an agent are answered from: a published page names the commit it was read from, `build --here`
// makes a local page from this checkout, and agents are answered from this checkout whatever the map reads.
// Run: node --test tool/test/map-code.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gatherCoverage } from "../lib/coverage.mjs";
import { readCode } from "../lib/map/code.mjs";
import { builtData } from "./helpers/page-data.mjs";
import { project } from "./helpers/repo.mjs";

const CONFIG = path.join("feature-map", "config.json");

/** The project with what the tests read of a build. */
function mapped() {
  const p = project();
  /** @param {...string} args */
  const build = (...args) => p.run("build", CONFIG, ...args);
  /** @param {string} [dir] */
  const out = (dir = "dist") => path.join(p.root, "feature-map", dir);
  const built = () => {
    build();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(out(), "build.json"), "utf8"),
    );
    return {
      ...manifest,
      code: builtData(out()).FEATURE_BIND.code,
      html: fs.readFileSync(path.join(out(), "index.html"), "utf8"),
      recorded: manifest.code,
    };
  };
  const head = (ref = "HEAD") => p.git("rev-parse", ref).trim();
  return { ...p, build, out, built, head };
}

/** Every file of the map's folder but its cache, as bytes. @param {string} dir @returns {Record<string, string>} */
function filesOf(dir, under = "") {
  /** @type {Record<string, string>} */
  const found = {};
  for (const e of fs.readdirSync(path.join(dir, under), {
    withFileTypes: true,
  })) {
    const rel = path.join(under, e.name);
    if (rel === ".cache") continue;
    if (e.isDirectory()) Object.assign(found, filesOf(dir, rel));
    else found[rel] = fs.readFileSync(path.join(dir, rel)).toString("base64");
  }
  return found;
}

test("the page names the commit it read, and a new commit that changes nothing shown is no new content", () => {
  const p = mapped();
  const shaBefore = p.head();
  const a = p.built();
  assert.deepEqual(a.code, {
    branch: "main",
    commit: shaBefore,
    at: "2026-01-01T12:00:00Z",
  });
  assert.deepEqual(a.recorded, { branch: "main", commit: shaBefore });
  const again = p.built();
  assert.equal(again.html, a.html, "two builds of one state are the same");
  p.git("commit", "--allow-empty", "-qm", "nothing");
  const b = p.built();
  assert.equal(b.code.commit, p.head());
  assert.notEqual(b.code.commit, shaBefore);
  assert.equal(a.contentId, b.contentId);
  assert.notEqual(a.buildId, b.buildId);
});

test("the page says when what it read was not committed, and the map's own folder does not count", () => {
  const p = mapped();
  p.build(); // writes into the map's folder, which is not committed
  assert.equal(p.built().code.changed, undefined);
  p.put("design/app/notes.js", "// a design copy\n");
  p.put("picture.png", "not read");
  p.put("node_modules/x/index.js", "// not read\n");
  assert.equal(p.built().code.changed, undefined);
  p.put("docs/new.md", "words\n");
  assert.equal(p.built().code.changed, true);
  fs.rmSync(path.join(p.root, "docs"), { recursive: true });
  p.put("app/src/strings.txt", "words\n");
  assert.equal(p.built().code.changed, true, "anything in the app's folders");
  fs.rmSync(path.join(p.root, "app", "src", "strings.txt"));
  fs.rmSync(path.join(p.root, "app", "src", "Mixer.tsx"));
  assert.equal(p.built().code.changed, true, "a file that is gone");
});

test("Git cannot say what is not committed: the page still names the commit, and says that there may be more", () => {
  const p = mapped();
  assert.equal(readCode(p.load())?.changed, undefined);
  // `status` reads the index, and what names the commit does not.
  fs.writeFileSync(path.join(p.root, ".git/index"), "no index");
  const { commit, changed } = readCode(p.load()) || {};
  assert.deepEqual([commit, changed], [p.head(), true]);
});

test("the tool's own copy in the project is not what the build read", () => {
  const p = mapped();
  p.edit((c) => (c.page = "../tools/feature-bind/panel/panel.html"));
  p.put("tools/feature-bind/lib/build.mjs", "// upgraded, not committed\n");
  p.put("tools/feature-bind/README.md", "the tool\n");
  assert.equal(readCode(p.load())?.changed, undefined);
  p.put("tools/other.mjs", "// the project's own\n");
  assert.equal(readCode(p.load())?.changed, true);
});

test("with no documents to read, only the app and the named sources count", () => {
  for (const off of [
    (/** @type {ReturnType<typeof mapped>} */ p) =>
      p.edit((c) => (c.import.evidence = false)),
    (/** @type {ReturnType<typeof mapped>} */ p) =>
      fs.rmSync(path.join(p.root, ".feature-map.json")),
  ]) {
    const p = mapped();
    off(p);
    p.edit((c) => (c.import.checklist = "../list.md"));
    p.put("feature-map/notes.md", "the map's own\n");
    p.put("docs/new.md", "nobody reads this\n");
    assert.equal(readCode(p.load())?.changed, undefined);
    p.put("list.md", "- [ ] a source the config names\n");
    assert.equal(readCode(p.load())?.changed, true);
    fs.rmSync(path.join(p.root, "list.md"));
    p.put("app/src/strings.txt", "in the app's folder\n");
    assert.equal(readCode(p.load())?.changed, true);
  }
});

test("a map of a named branch names it and its commit, whatever this checkout holds", () => {
  const p = mapped();
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.put("app/src/Mixer.tsx", "export const Mixer = () => null;\n");
  assert.deepEqual(p.built().code, {
    branch: "feat/next",
    commit: p.head("feat/next"),
    at: "2026-01-02T12:00:00Z",
  });
});

test("a detached checkout has no branch name, and a folder outside git has no line", () => {
  const p = mapped();
  p.git("checkout", "-q", "--detach");
  assert.equal(p.built().code.branch, "");
  fs.rmSync(path.join(p.root, ".git"), { recursive: true });
  const bare = p.built();
  assert.equal(bare.code, null);
  assert.equal(bare.recorded, undefined);
  p.git("init", "-qb", "main");
  assert.equal(p.built().code, null, "no commit yet");
});

test("build --here shows the code in front of you and never looks like a build to publish", () => {
  const p = mapped();
  p.put(
    "design/app/Main.dc.html",
    '<x-dc><h1 data-feature="mx-01">Mixer</h1></x-dc>',
  );
  p.put("design/app/canvas.json", {
    boards: { "Main.dc.html": { x: 0, y: 0, w: 400, h: 800, title: "Mixer" } },
    notes: {
      a: {
        kind: "section",
        ...{ x: -20, y: -20, w: 440, h: 840 },
        color: "blue",
        name: "Agreed",
      },
    },
  });
  p.commit("the board");
  p.edit((c) => (c.import.app.ref = "feat/next"));
  // Read on the branch the map describes; this checkout is other code, so it does not hold here.
  p.run(
    ...["app", CONFIG, "--verdict", "mx-01", "--state", "in"],
    ...["--ref", "feat/next"],
  );
  const published = p.build();
  assert.match(published, /between the sources: 1 disagreement/);
  p.put("app/src/Mixer.tsx", "export const Mixer = () => <Text>Loud</Text>;\n");
  p.put("docs/here.md", "MX-01 only here, and MX-77\n");
  // A board that leads nowhere on the map.
  const canvas = path.join(p.root, "design/app/canvas.json");
  const { boards, ...rest } = JSON.parse(fs.readFileSync(canvas, "utf8"));
  const lost = { x: 900, y: 0, w: 400, h: 800, title: "Lost" };
  p.put("design/app/canvas.json", {
    ...rest,
    boards: { ...boards, "Lost.dc.html": lost },
  });
  p.put("design/app/Lost.dc.html", "<x-dc><h1>Lost</h1></x-dc>");
  const before = filesOf(p.out(""));

  const out = p.build("--here");
  assert.match(out, /local page: .*\.cache\/here\/index\.html/);
  assert.doesNotMatch(out, /publish files:|build id:|summary:/);
  assert.doesNotMatch(out, /disagreement/, "the answer is judged here");
  // Without --here those commands read the map's branch, and say something else.
  assert.match(out, /coverage: /);
  assert.match(out, /bind\.mjs app <config> --here/);
  assert.doesNotMatch(out, /`(coverage|evidence|sources|areas) <config>`/);
  assert.doesNotMatch(out, /bind\.mjs evidence/);
  assert.deepEqual(filesOf(p.out("")), before, "nothing else is written");

  const page = builtData(p.out(".cache/here")).FEATURE_BIND;
  assert.deepEqual(page.code, {
    branch: "main",
    commit: p.head(),
    at: page.code.at,
    here: true,
    changed: true,
  });
  assert.equal(page.app.by["mx-01"]?.s || "none", "none");
  assert.match(JSON.stringify(page.evidence), /docs\/here\.md/);
  // Opened from disk, the page cannot fetch the boards beside it: they travel inside it.
  const html = fs.readFileSync(
    path.join(p.out(".cache/here"), "index.html"),
    "utf8",
  );
  assert.match(html, /data-fm-file="boards\/app\.json"/);
  assert.match(html, /<script src="data\/feature-bind\.js">/);
});

test("the coverage of this checkout reads its documents here, not on the map's branch", () => {
  const p = mapped();
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.put("docs/here.md", "MX-07 is only here\n");
  const codes = (/** @type {Parameters<typeof gatherCoverage>[1]} */ o) =>
    gatherCoverage(p.load(), o).docs.map((d) => d.key);
  assert.ok(!codes({}).includes("MX-7"));
  assert.ok(codes({ here: true }).includes("MX-7"));
  // With no app to check, the documents are still this checkout's.
  p.edit((c) => delete c.import.app.code);
  assert.ok(!codes({}).includes("MX-7"));
  assert.ok(codes({ here: true }).includes("MX-7"));
});
