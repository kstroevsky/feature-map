// A map on a branch of its own that names something outside: nobody reviews that branch, and a session builds and
// publishes from it by itself. What leads out of the map's folder, or of the project, is refused.
// Run: node --test tool/test/map-bounds.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "../lib/build.mjs";
import { doctor } from "../lib/layout.mjs";
import { loadConfig } from "../lib/project.mjs";
import { copy, folder, inCode, inFolder, place } from "./helpers/map-repos.mjs";
import { CONFIG, command, isLevel, one } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const p = one();
const file = path.join(p.root, CONFIG);
const plain = fs.readFileSync(file, "utf8");
const SECRET = "not of this project";
const away = place();
fs.mkdirSync(away);
fs.writeFileSync(path.join(away, "key"), SECRET);
p.put(".env", SECRET);

/** The map with another config. @param {(c: any) => void} change */
const named = (change) => {
  const c = JSON.parse(plain);
  change(c);
  fs.writeFileSync(file, JSON.stringify(c, null, 1));
};
/** @param {string} cmd @param {...string} args */
const run = (cmd, ...args) => command(p.root, [cmd, CONFIG, ...args]);
/** Everything the tool made or changed outside the map's folder, and what a page would be made of. */
const outside = () => p.git("status", "--porcelain", "--untracked-files=all");
const page = () => {
  const dist = path.join(folder(p), "dist");
  return fs.existsSync(dist)
    ? fs
        .readdirSync(dist, { recursive: true, encoding: "utf8" })
        .filter((f) => fs.statSync(path.join(dist, f)).isFile())
        .map((f) => fs.readFileSync(path.join(dist, f), "utf8"))
        .join()
    : "";
};

const OUT = path.relative(folder(p), away);
/** @type {Array<[string, (c: any) => void]>} */
const LEADS_OUT = [
  ["canvases.runtime: ../.env", (c) => (c.canvases[0].runtime = "../.env")],
  ["canvases.dir: ../.git/hooks", (c) => (c.canvases[0].dir = "../.git/hooks")],
  [
    `canvases.canvas: ${path.join("../..", OUT, "key")}`,
    (c) => (c.canvases[0].canvas = path.join("../..", OUT, "key")),
  ],
  [
    `canvases.regions: ${path.join("../..", OUT, "key")}`,
    (c) => (c.canvases[0].regions = path.join("../..", OUT, "key")),
  ],
  ["out: ../dist", (c) => (c.out = "../dist")],
  [`cache: ${away}`, (c) => (c.cache = away)],
  ["historyDir: ../h", (c) => (c.historyDir = "../h")],
  ["plan: ..", (c) => (c.plan = "..")],
  ["features.file: ../f.json", (c) => (c.features.file = "../f.json")],
  [
    "import.app.code: ../../code",
    (c) => (c.import = { app: { code: ["../../code"] } }),
  ],
  [
    `import.checklist: ${OUT}/l.md`,
    (c) => (c.import = { checklist: `${OUT}/l.md` }),
  ],
  [
    "import.evidence.root: ../..",
    (c) => (c.import = { evidence: { root: "../.." } }),
  ],
];

test("a path that leads out is refused by name, and nothing is written there", async () => {
  const before = outside();
  for (const [said, change] of LEADS_OUT) {
    named(change);
    assert.throws(() => loadConfig(file), {
      message: new RegExp(said.replace(/[.*+?^$()|[\]\\]/g, "\\$&")),
    });
    const problems = doctor(loadConfig(file, { any: true }));
    assert.ok(problems.join().includes(said), problems.join());
  }
  for (const cmd of ["build", "check", "doctor"]) {
    named((c) => (c.canvases[0].runtime = `${OUT}/key`));
    const r = await run(cmd);
    assert.equal(r.code, 1);
    assert.ok((r.out + r.err).includes(`canvases.runtime: ${OUT}/key`), cmd);
  }
  assert.equal(outside(), before);
  assert.doesNotMatch(page(), new RegExp(SECRET));
});

test("the page's template takes in only files of the map, whoever wrote the line that names them", async () => {
  const own = path.join(folder(p), "tool/panel");
  const panel = fs.readFileSync(path.join(own, "panel.html"), "utf8");
  const mine = path.join(own, "mine.html");
  const settings = path.join(folder(p), "product/project.json");
  const project = fs.readFileSync(settings, "utf8");
  const link = path.join(own, "linked.js");
  const wanted = path.join(away, "key");
  const line = (/** @type {string} */ to) => `<!-- @inline ${to} -->`;
  named((c) => (c.page = "tool/panel/mine.html"));
  for (const to of [wanted, path.relative(own, wanted), "../../../.env"]) {
    fs.writeFileSync(mine, panel + line(to));
    assert.throws(() => loadConfig(file), /page, @inline: /);
    const r = await run("build", "--no-save");
    assert.equal(r.code, 1);
    assert.ok(r.err.includes(`page, @inline: ${to}`), r.err);
  }
  fs.writeFileSync(mine, panel + line("./linked.js"));
  fs.symlinkSync(wanted, link);
  assert.notEqual((await run("build", "--no-save")).code, 0);
  fs.unlinkSync(link);
  // The project's own words are put into the template before that.
  fs.writeFileSync(mine, panel);
  const said = { ...JSON.parse(project), boardsIntro: line(wanted) };
  fs.writeFileSync(settings, JSON.stringify(said));
  const r = await run("build", "--no-save");
  assert.equal(r.code, 1, "the intro");
  assert.match(r.err, /page, @inline: /);
  assert.doesNotMatch(page(), new RegExp(SECRET));
  fs.writeFileSync(settings, project);
  fs.writeFileSync(path.join(own, "more.js"), "// of the map\n");
  fs.writeFileSync(mine, panel + line("./more.js"));
  assert.equal((await run("build", "--no-save")).code, 0);
  for (const f of [mine, path.join(own, "more.js")]) fs.unlinkSync(f);
});

test("a canvas id that is no plain name is refused", () => {
  for (const id of ["../../../esc", "..", ".", "", "a/b", "a b"]) {
    named((c) => (c.canvases[0].id = id));
    assert.throws(() => loadConfig(file), /canvases\.id: /, id);
  }
  for (const id of ["app", "app-2", "App_v1.2"]) {
    named((c) => (c.canvases[0].id = id));
    assert.equal(loadConfig(file).canvases?.[0].id, id);
  }
});

test("a link counts as the place it leads to", () => {
  for (const [name, to] of [
    ["design/app/key.html", path.join(away, "key")],
    ["plan/linked", away],
    ["log/later.json", path.join(away, "not-there-yet")],
  ]) {
    named(() => {});
    const link = path.join(folder(p), name);
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(to, link);
    assert.throws(() => loadConfig(file), new RegExp(`${name} is a link`));
    fs.unlinkSync(link);
  }
  const near = path.join(folder(p), "plan/near.json");
  fs.symlinkSync("app.json", near);
  assert.ok(loadConfig(file));
  fs.unlinkSync(near);
});

test("a board, or what a board loads, that is outside the design is not read into the page", async () => {
  fs.mkdirSync(path.join(folder(p), "design/pics"), { recursive: true });
  for (const canvas of [
    { kind: "images", boards: [{ file: "../../../.env" }] },
    { kind: "html", boards: ["b.html"] },
  ]) {
    fs.writeFileSync(
      path.join(folder(p), "design/pics/b.html"),
      '<html><link rel="stylesheet" href="../../../.env"></html>',
    );
    named((c) => {
      c.canvases.push({
        id: "pics",
        title: "P",
        dir: "design/pics",
        ...canvas,
      });
      if (canvas.kind === "images") c.canvases[1].regions = "regions.json";
    });
    if (canvas.kind === "images")
      fs.writeFileSync(
        path.join(folder(p), "design/pics/regions.json"),
        JSON.stringify({ "../../../.env": { title: "k", regions: [] } }),
      );
    const r = await run("build", "--no-save");
    assert.notEqual(r.code, 0, canvas.kind);
    assert.match(r.err, /the design "pics" uses a file outside its folder/);
  }
  assert.doesNotMatch(page(), new RegExp(SECRET));
  fs.rmSync(path.join(folder(p), "design/pics"), { recursive: true });
});

test("a design's file cannot be pulled to a place outside the design", async () => {
  named(() => {});
  const r = await run(
    "pull",
    ...["--canvas", "app", "--path", "../../../post-commit"],
    ...["--from", path.join(away, "key"), "--no-save"],
  );
  assert.equal(r.code, 1);
  assert.match(r.err, /outside the design/);
  assert.equal(fs.existsSync(path.join(p.root, "post-commit")), false);
});

test("the commands that mend a map work on one that leads out, and say so", async () => {
  named((c) => (c.out = "../dist"));
  const status = JSON.parse((await command(p.root, ["where", "--json"])).out);
  assert.match(status.hold, /out: \.\.\/dist/);
  assert.match(status.edits, /unsaved/);
  const r = await command(p.root, ["save", "a wrong path"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^saved \w+ .*[^]*out: \.\.\/dist/);
  fs.writeFileSync(file, plain);
  inFolder(p, "clean", "-fdq");
  assert.match((await command(p.root, ["save", "right again"])).out, /^saved/);
  isLevel(p);
  assert.ok(loadConfig(file));
});

test("a map in the code may keep its designs and its pages where it likes", () => {
  const q = copy(inCode);
  q.edit((c) => {
    c.out = "../../dist";
    c.canvases[0].id = "a design";
  });
  assert.equal(q.load().out, "../../dist");
  const panel = path.join(q.root, "tools/feature-bind/panel");
  const own = fs.readFileSync(path.join(panel, "panel.html"), "utf8");
  q.put("shared/more.js", "// of the project\n");
  q.put(
    "tools/feature-bind/panel/mine.html",
    `${own}<!-- @inline ../../../shared/more.js -->`,
  );
  q.edit((c) => {
    c.out = "dist";
    c.canvases[0].id = "app";
    c.page = "../tools/feature-bind/panel/mine.html";
  });
  assert.match(build(q.load()).page, /index\.html$/);
});
