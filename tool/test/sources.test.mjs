// Whether the map is built from everything there is: a branch with newer app code, boards missing locally, designs
// nobody compared lately, and other designs of the product that the config does not name.
// Run: node --test tool/test/sources.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { appOptions, gatherApp } from "../lib/app.mjs";
import { loadConfig } from "../lib/project.mjs";
import {
  newerBranches,
  recordDesigns,
  relatedDesigns,
  sourceWarnings,
} from "../lib/sources.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "bind.mjs",
);

/** A repository whose map is on `main` while the app went on, on `feat/next`. */
function project() {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-sources-")),
  );
  /** @param {string} rel @param {string | object} body */
  const put = (rel, body) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      typeof body === "string" ? body : JSON.stringify(body, null, 1),
    );
  };
  let day = 1;
  /** @param {...string} args */
  const git = (...args) => {
    const at = `2026-01-${String(day).padStart(2, "0")}T12:00:00Z`;
    return execFileSync(
      "git",
      [
        "-C",
        root,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.invalid",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at },
      },
    );
  };
  const commit = (/** @type {string} */ message) => {
    git("add", "-A");
    git("commit", "-qm", message);
    day += 1;
  };
  git("init", "-qb", "main");
  B.init("feature-map", {
    name: "Drum Kit",
    canvases: [
      { id: "app", url: "https://example.invalid/artifact/AAAAAAAAAAAAAAAAAA" },
    ],
    phases: ["MVP"],
    current: "MVP",
    root,
  });
  put("design/app/Main.dc.html", "<x-dc><h1>Mixer</h1></x-dc>");
  put("design/app/canvas.json", {
    boards: { "Main.dc.html": { x: 0, y: 0, w: 400, h: 800, title: "Mixer" } },
  });
  put("feature-map/product/features.json", [
    {
      id: "mx-01",
      area: "Mixer",
      name: "Mute a drum",
      desc: "«Mute the drum» silences it.",
      src: "list.md MX-01",
      phase: "mvp",
      status: "drawn",
    },
  ]);
  const file = path.join(root, "feature-map", "config.json");
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  cfg.canvases[0].title = "Drum Kit · Structure";
  cfg.import = { app: { code: ["../app/src"] } };
  put("feature-map/config.json", cfg);
  put("app/src/Mixer.tsx", "export const Mixer = () => <Text>Volume</Text>;\n");
  commit("the map");
  git("checkout", "-qb", "feat/next");
  put(
    "app/src/Mixer.tsx",
    "export const Mixer = () => <Text>Mute the drum</Text>;\n",
  );
  commit("mute");
  git("checkout", "-q", "main");
  const load = () => loadConfig(file);
  /** @param {(c: any) => void} change */
  const edit = (change) => {
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    change(c);
    put("feature-map/config.json", c);
  };
  return { root, put, git, commit, load, edit };
}
/** @param {ReturnType<typeof sourceWarnings>} list @param {string} kind */
const of = (list, kind) =>
  list.filter((w) => w.kind === kind).map((w) => w.text);

test("a branch with newer app code is named; one without, or left out on purpose, is not", () => {
  const p = project();
  assert.deepEqual(newerBranches(p.load()), {
    from: "main",
    at: "2026-01-01T12:00:00Z",
    newer: [{ ref: "feat/next", commits: 1, at: "2026-01-02T12:00:00Z" }],
  });
  assert.match(
    of(sourceWarnings(p.load()), "app")[0],
    /read from main .*1 branch has newer code: feat\/next \(1 commit, 2026-01-02\)/,
  );
  // Newer, but nothing in the app's folders changed there.
  p.git("checkout", "-qb", "docs", "main");
  p.put("README.md", "words");
  p.commit("docs");
  p.git("checkout", "-q", "main");
  assert.equal(newerBranches(p.load())?.newer.length, 1);
  p.edit((c) => (c.import.app.skipRefs = ["feat/*"]));
  assert.deepEqual(newerBranches(p.load())?.newer, []);
});

test("the app is read as a branch has it, and the checkout stays as it was", () => {
  const p = project();
  /** @param {string} [ref] */
  const read = (ref) => {
    const cfg = p.load();
    const options = appOptions(cfg);
    return gatherApp(cfg, {
      options: options && { ...options, ...(ref ? { ref } : {}) },
    })?.byFeature["mx-01"];
  };
  assert.equal(read()?.state, "none");
  const there = read("feat/next");
  assert.equal(there?.state, "code");
  assert.deepEqual(
    [...new Set(there?.hits.map((h) => h.path))],
    ["app/src/Mixer.tsx"],
    "a file keeps its path in the project",
  );
  assert.equal(p.git("status", "--short", "app"), "");
  assert.throws(() => read("feat/gone"), /no such branch or commit/);
  assert.throws(() => read("--output=x"), /no such branch or commit/);
  p.edit((c) => (c.import.app.ref = "feat/next"));
  assert.equal(read()?.state, "code");
  assert.deepEqual(newerBranches(p.load())?.newer, []);
});

test("a look at other code leaves the saved report alone, until --save makes it the project's own", () => {
  const p = project();
  /** @param {...string} args */
  const app = (...args) =>
    execFileSync(
      "node",
      [BIND, "app", path.join("feature-map", "config.json"), ...args],
      { cwd: p.root, encoding: "utf8" },
    );
  const report = path.join(p.root, "feature-map", "log", "app.json");
  const state = () =>
    JSON.parse(fs.readFileSync(report, "utf8")).byFeature["mx-01"].state;
  assert.match(app(), /wrote .*app\.json/);
  assert.equal(state(), "none");

  const look = app("--ref", "feat/next");
  assert.match(look, /in the app: 1 of 1 features/, "it shows that branch");
  assert.match(look, /not saved/);
  assert.equal(state(), "none", "and keeps the report of the project's code");
  JSON.parse(app("--ref", "feat/next", "--json"));
  app("--ref", "feat/next", "--feature", "mx-01");
  app("--code", "docs");
  assert.equal(state(), "none");

  app("--ref", "feat/next", "--save");
  assert.equal(state(), "code");
  fs.rmSync(report);
  app("--ref", "feat/next", "--code", path.join("app", "src"));
  assert.equal(state(), "code", "the project's own settings, spelled out");
});

test("a project outside git, or with no app to read, has no branch to warn about", () => {
  const p = project();
  fs.rmSync(path.join(p.root, ".git"), { recursive: true });
  assert.equal(newerBranches(p.load()), null);
  p.edit((c) => delete c.import);
  assert.equal(newerBranches(p.load()), null);
  assert.deepEqual(of(sourceWarnings(p.load()), "app"), []);
});

test("a board missing locally and a copy nobody compared are said", () => {
  const p = project();
  p.put("design/app/canvas.json", {
    boards: {
      "Main.dc.html": { x: 0, y: 0, w: 400, h: 800, title: "Mixer" },
      "Kits.dc.html": { x: 500, y: 0, w: 400, h: 800, title: "Kits" },
    },
  });
  let w = sourceWarnings(p.load());
  assert.match(of(w, "boards")[0], /1 board of .* is not .*: Kits\.dc\.html/);
  assert.match(of(w, "sync")[0], /never compared/);
  const sync = (/** @type {string} */ checkedAt) =>
    p.put("feature-map/log/sync.json", {
      checkedAt,
      canvases: [{ id: "app", version: "v1", files: {} }],
    });
  const now = Date.parse("2026-02-20T00:00:00Z");
  sync("2026-02-19T00:00:00Z");
  assert.deepEqual(of(sourceWarnings(p.load(), { now }), "sync"), []);
  sync("2026-01-01T00:00:00Z");
  w = sourceWarnings(p.load(), { now });
  assert.match(of(w, "sync")[0], /last compared 50 days ago/);
});

test("other designs of the product are found in a list of artifacts, until each has a place", () => {
  const p = project();
  assert.match(
    of(sourceWarnings(p.load()), "designs")[0],
    /nobody has looked for other designs/,
  );
  const listing = {
    artifacts: [
      {
        title: "Drum Kit · Structure",
        url: "https://claude.ai/artifact/AAAAAAAAAAAAAAAAAA",
      },
      {
        title: "DrumKit experiments",
        url: "https://claude.ai/artifact/BBBBBBBBBBBBBBBBBB",
      },
      {
        title: "Holiday plan",
        url: "https://claude.ai/artifact/CCCCCCCCCCCCCCCCCC",
      },
      {
        title: "Drum kit, deleted",
        url: "https://claude.ai/artifact/DDDDDDDDDDDDDDDDDD",
        soft_deleted: true,
      },
    ],
  };
  assert.deepEqual(
    relatedDesigns(p.load(), listing).map((d) => d.title),
    ["DrumKit experiments"],
  );
  recordDesigns(p.load(), listing);
  assert.match(
    of(sourceWarnings(p.load()), "designs")[0],
    /1 other design of this product is not on the map: “DrumKit experiments”/,
  );
  p.edit(
    (c) =>
      (c.skipDesigns = [
        {
          url: "https://claude.ai/artifact/BBBBBBBBBBBBBBBBBB",
          why: "an old try",
        },
      ]),
  );
  assert.deepEqual(of(sourceWarnings(p.load()), "designs"), []);
});
