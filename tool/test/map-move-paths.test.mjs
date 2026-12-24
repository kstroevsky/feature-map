// `branch`: what the files of a moved map say about one another leads to the new places, and what they say of the code
// means the same as before.
// Run: node --test tool/test/map-move-paths.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { folder, head, inFolder, linked, tip } from "./helpers/map-repos.mjs";
import {
  BOARD,
  CFG,
  OWN,
  code,
  contentId,
  firstOf,
  movable,
  namesIn,
  onBranch,
  shipped,
} from "./helpers/map-moves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const MAIN = "Main.dc.html";
/** A second design. @param {Repo} p @param {string} dir  in the project @param {object} [more] */
const design = (p, dir, more = {}) => {
  p.put(`${dir}/${MAIN}`, "<x-dc><h1>Web</h1></x-dc>");
  p.put(`${dir}/canvas.json`, {
    boards: { [MAIN]: { x: 0, y: 0, w: 1, h: 1, title: "Web" } },
  });
  p.edit((c) =>
    c.canvases.push({ id: "web", kind: "dc", dir: `../${dir}`, ...more }),
  );
};
/** Moves the map, and gives the config the branch has. @param {Repo} p */
const move = (p) => {
  const out = p.run("branch", CFG, "--write");
  assert.equal(tip(p), head(p));
  assert.equal(inFolder(p, "status", "--porcelain", "--ignored"), "");
  return { out, config: JSON.parse(onBranch(p, "config.json")) };
};

test("design folders anywhere in the project, two of the same name: each becomes design/<canvas id>", () => {
  const p = movable((q) => {
    design(q, "packages/web/app", {
      runtime: "../packages/web/app/support.js",
    });
    q.put("packages/web/app/support.js", "// runtime\n");
    q.put("packages/web/app/deep/note.txt", "deep\n");
    q.put("list.md", "| MX-01 | Mute |\n");
    q.put("feature-map/log/shown/mixer.txt", "Mute the drum\n");
    q.edit((c) => {
      c.import.checklist = "../list.md";
      c.import.evidence = { root: ".." };
      c.import.app.ui = ["../feature-map/log/shown"];
      c.import.app.exclude = ["../feature", "/generated/"];
      c.extra = { a: "../design/app/canvas.json", b: "words ../design/app" };
    });
  });
  const id = contentId(p, CFG);
  const { config } = move(p);
  const before = JSON.parse(p.git("show", `main:${CFG}`));
  assert.deepEqual(Object.keys(config), Object.keys(before));
  assert.deepEqual(
    config.canvases.map((/** @type {any} */ c) => [c.dir, c.runtime]),
    [
      ["design/app", "tool/runtime/dc-support.js"],
      ["design/web", "design/web/support.js"],
    ],
  );
  assert.equal(config.$schema, "tool/schemas/config.schema.json");
  assert.equal(config.page, "tool/panel/panel.html");
  assert.deepEqual(config.import, {
    app: {
      code: ["../app/src"],
      ui: ["log/shown"],
      exclude: ["../feature", "/generated/"],
    },
    checklist: "../list.md",
    evidence: { root: ".." },
  });
  assert.deepEqual(config.extra, {
    a: "design/app/canvas.json",
    b: "words ../design/app",
  });
  assert.equal(onBranch(p, "design/web/deep/note.txt"), "deep\n");
  inFolder(p, "checkout", "-q", firstOf(p));
  assert.equal(contentId(p, OWN), id);
});

test("words that look like paths stay as they are: what the app check leaves out, storage keys, names in a design", () => {
  const words = ["../feature-map", "../design/app", "tool/generated"];
  const p = movable((q) => {
    // Each is a part of a file's path, wherever the project is: also a whole one can be meant.
    words.push(path.join(q.root, "feature-map/log"));
    q.edit((c) => {
      Object.assign(c.import.app, { exclude: words, skipRefs: words });
      c.import.areas = { map: { "../feature-map": "../design/app" } };
      Object.assign(c.canvases[0], { clearStorage: words, title: words[0] });
      c.skipDesigns = [{ url: words[0], why: words[1] }];
    });
    q.put("app/src/Mute.tsx", "export const A = () => <Text>Mute</Text>;\n");
  });
  const read = (/** @type {string} */ cfg) =>
    /read \d+ source files/.exec(p.run("app", cfg))?.[0];
  const before = read(CFG);
  assert.match(String(before), /read [1-9]/);
  p.git("checkout", "-q", "--", ".");
  p.git("clean", "-fdq");
  const { config } = move(p);
  assert.deepEqual(config.import.app.exclude, words);
  assert.deepEqual(config.import.app.skipRefs, words);
  assert.deepEqual(config.import.areas.map, { [words[0]]: words[1] });
  assert.deepEqual(config.canvases[0].clearStorage, words);
  assert.equal(config.canvases[0].title, words[0]);
  assert.deepEqual(config.skipDesigns, [{ url: words[0], why: words[1] }]);
  assert.equal(read(OWN), before);
});

test("a design inside the map's folder, and two designs that share one folder", () => {
  const p = movable((q) => {
    // Named from the map's folder, as a person writes them.
    design(q, "feature-map/boards", {
      ...{ dir: "boards", runtime: "boards/support.js" },
    });
    q.put("feature-map/boards/support.js", "// runtime\n");
    q.edit((c) => c.canvases.push({ ...c.canvases[1], id: "third" }));
  });
  const { config } = move(p);
  assert.deepEqual(
    config.canvases.map((/** @type {any} */ c) => c.runtime),
    [
      "tool/runtime/dc-support.js",
      "design/web/support.js",
      "design/third/support.js",
    ],
  );
  assert.equal(config.plan, "plan");
  const names = namesIn(p, firstOf(p));
  assert.deepEqual(
    names.filter((f) => f.endsWith(MAIN)),
    [`design/app/${MAIN}`, `design/third/${MAIN}`, `design/web/${MAIN}`],
  );
  assert.equal(
    names.some((f) => f.startsWith("boards/")),
    false,
  );
});

test("the marker says what the code's says, with the new paths, and names no branch of the code", () => {
  /** @param {object} more */
  const marker = (more) => {
    const p = movable((q) =>
      q.put(".feature-map.json", {
        ...{ every: 9, config: CFG, map: "https://example.invalid/m" },
        ...{ tool: "tools/feature-bind/bind.mjs", other: [1], ...more },
      }),
    );
    move(p);
    return JSON.parse(onBranch(p, ".feature-map.json"));
  };
  const said = {
    ...{ every: 9, config: "config.json", map: "https://example.invalid/m" },
    ...{ tool: "tool/bind.mjs", other: [1] },
  };
  assert.deepEqual(marker({ commit: "main" }), said);
  assert.deepEqual(marker({ commit: true }), { ...said, commit: true });
});

test("a file's line about its schema leads to the tool on the branch, whoever wrote it, and nothing else changes in it", () => {
  const list = [
    // As a copy of the tool in another place writes it.
    ["plan/links.json", "../../../../plugins/map/tool/schemas/app.schema.json"],
    [
      "product/deep/x.json",
      "../../../tools/feature-bind/schemas/app.schema.json",
    ],
    ["log/mine.json", "https://example.invalid/schemas/app.schema.json"],
    ["log/other.json", "../schemas/of-my-own.schema.json"],
  ];
  /** @param {string} schema */
  const text = (schema) =>
    `{"a": {"$schema" : "x"},\r\n  "$schema":   "${schema}", "é": 1.0}`;
  const p = movable((q) => {
    for (const [f, schema] of list) q.put(`feature-map/${f}`, text(schema));
    q.put("feature-map/log/broken.json", '{"$schema": ');
    q.put("design/app/data.json", text(list[1][1]));
  });
  const first = (move(p), firstOf(p));
  assert.deepEqual(
    list.map(([f]) => onBranch(p, f, first)),
    [
      text("../tool/schemas/app.schema.json"),
      text("../../tool/schemas/app.schema.json"),
      text(list[2][1]),
      text(list[3][1]),
    ],
  );
  assert.equal(onBranch(p, "log/broken.json"), '{"$schema": ');
  assert.equal(onBranch(p, "design/app/data.json"), text(list[1][1]));
  const project = JSON.parse(onBranch(p, "product/project.json"));
  assert.equal(project.$schema, "../tool/schemas/project.schema.json");
});

test("odd names, links and programs arrive as they are", () => {
  const odd = ['a "b" \\ c.txt', "naïve – имя.txt", ":(top) x.txt", " lead"];
  const p = movable((q) => {
    for (const name of odd) q.put(`design/app/${name}`, name);
    q.put("feature-map/plan/run.sh", "#!/bin/sh\n");
    fs.chmodSync(path.join(q.root, "feature-map/plan/run.sh"), 0o755);
    fs.symlinkSync("run.sh", path.join(q.root, "feature-map/plan/link"));
    fs.symlinkSync("../../app/src", path.join(q.root, "feature-map/plan/app"));
  });
  move(p);
  for (const name of odd)
    assert.equal(
      fs.readFileSync(path.join(folder(p), "design/app", name), "utf8"),
      name,
    );
  const plan = p.git("ls-tree", firstOf(p), "plan/");
  assert.match(plan, /100755 blob \w+\tplan\/run\.sh/);
  assert.match(plan, /120000 blob \w+\tplan\/link/);
  assert.equal(fs.existsSync(path.join(folder(p), "plan/app/Mixer.tsx")), true);
});

test("what the map's folder leaves out of Git is left out on the branch, too", () => {
  const p = movable((q) => {
    q.put("feature-map/.gitignore", "*.tmp\ndist/\n");
    q.edit((c) => Object.assign(c, { cache: "tmp/pulls", out: "built" }));
  });
  move(p);
  assert.equal(
    onBranch(p, ".gitignore"),
    "*.tmp\ndist/\n.cache/\ntmp/pulls/\nbuilt/\n.DS_Store\n",
  );
  assert.equal(onBranch(p, ".gitattributes"), "* -text\n");
});

test("another version of the tool in the project, and a change that is not in the log yet: the page is the same", () => {
  const p = movable();
  p.run("build", CFG);
  p.put(".gitignore", ".cache/\nfeature-map/dist/\n");
  p.put("tools/feature-bind/panel/panel.html", "<!-- an old page -->\n");
  // The tool's own documents name features, and are no documents of the project.
  p.put("tools/feature-bind/README.md", "MX-01 as an example\n");
  shipped(p);
  p.commit("built once");
  p.put(BOARD.replace("board", "Next"), "<p>new</p>");
  const list = "feature-map/product/features.json";
  p.put(list, p.git("show", `main:${list}`).replace("Mute drum 2", "Louder"));
  p.commit("a change that no build has seen");
  const { out } = move(p);
  assert.match(out, /the same as before the move/);
});

test("changes elsewhere in the code do not matter, and another checkout of the code can do it", () => {
  const p = movable();
  const q = linked(p, "other");
  for (const r of [p, q]) {
    r.put("app/src/Mixer.tsx", "export const Mixer = 1;\n");
    r.put("notes.txt", "mine\n");
    r.git("add", "notes.txt");
  }
  const before = [code(p), code(q)];
  assert.match(q.run("branch", CFG), /on other, the last committed map/);
  move(q);
  assert.deepEqual([code(p), code(q)], before);
  assert.equal(fs.existsSync(folder(p)), false);
  assert.match(p.run("where", "--checkout"), /open in \.feature-map\//);
});

test("Git is told to rewrite files: the branch keeps them as they are, or nothing is made", () => {
  const p = movable((q) => {
    q.put("design/app/words.txt", "words\r\n$Id$\n");
    q.commit("the words as they are");
    q.put("design/app/.gitattributes", "*.txt text ident filter=louder\n");
    q.git("config", "filter.louder.smudge", "tr a-z A-Z");
  });
  const words = fs.readFileSync(path.join(p.root, "design/app/words.txt"));
  const own = path.join(p.root, ".git/info/attributes");
  fs.mkdirSync(path.dirname(own), { recursive: true });
  fs.writeFileSync(own, "*.txt filter=louder\n");
  const before = [code(p), p.git("worktree", "list")];
  assert.throws(
    () => p.run("branch", CFG, "--write"),
    /Git would change files[^\n]*design\/app\/words\.txt[^\n]*info\/attributes/,
  );
  assert.deepEqual([code(p), p.git("worktree", "list")], before);
  assert.equal(fs.existsSync(folder(p)), false);
  fs.rmSync(own);
  const { out } = move(p);
  assert.match(out, /not taken: design\/app\/\.gitattributes/);
  assert.deepEqual(
    fs.readFileSync(path.join(folder(p), "design/app/words.txt")),
    words,
  );
});
