// `branch`: when a map cannot be moved it says why, and changes nothing.
// Run: node --test tool/test/map-move-stops.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { planMove } from "../lib/map/move.mjs";
import { loadConfig } from "../lib/project.mjs";
import {
  copy,
  folder,
  gone,
  home,
  inCodeAndMoved,
  linked,
  opened,
  tip,
} from "./helpers/map-repos.mjs";
import {
  CFG,
  OWN,
  code,
  movable,
  refs,
  shipped,
} from "./helpers/map-moves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

/** Why, by the command that writes; the dry run says the same. @param {Repo} p @param {string} [cfg] */
const why = (p, cfg = CFG) => {
  const all = () => [refs(p), code(p), fs.existsSync(folder(p))];
  const before = all();
  const said = [["--write"], []].map((more) => {
    try {
      p.run("branch", cfg, ...more);
    } catch (e) {
      const text = String(/** @type {{ stderr: string }} */ (e).stderr);
      assert.doesNotMatch(text, /\n {4}at /, "a stack trace");
      return text;
    }
    return "it did not stop";
  });
  assert.equal(said[0], said[1]);
  assert.deepEqual(all(), before);
  return said[0];
};

test("it stops and says why", () => {
  const hasFeatureMapX = movable();
  hasFeatureMapX.git("branch", "feature-map/x");
  const uncommitted = movable();
  uncommitted.put("feature-map/plan/app.json", "{}");
  const oldLayout = movable((p) => p.edit((c) => (c.layout = 2)));
  const inPackages = movable((p) => {
    p.git("mv", "feature-map", "packages-map");
    fs.mkdirSync(path.join(p.root, "packages"));
    p.git("mv", "packages-map", "packages/feature-map");
  });
  const branchDeleted = opened(copy(inCodeAndMoved));
  const last = tip(branchDeleted);
  branchDeleted.git("update-ref", "-d", "refs/heads/feature-map");
  for (const [
    p,
    reason,
    cfg,
  ] of /** @type {Array<[Repo, RegExp, string?]>} */ ([
    [hasFeatureMapX, /branch -m feature-map\/x <new name>/],
    [copy(inCodeAndMoved), /already has a branch of its own/],
    [uncommitted, /not committed yet: feature-map\/plan\/app\.json\./],
    [oldLayout, /`migrate feature-map\/config\.json --write`/],
    [inPackages, /top folder/, "packages/feature-map/config.json"],
    [branchDeleted, new RegExp(`\`git branch feature-map ${last}\``)],
    [opened(copy(gone)), /already has a branch of its own/, OWN],
  ]))
    assert.match(why(p, cfg), reason);
});

test("what is in the way of the branch or its folder", () => {
  const fetched = movable();
  fetched.git("update-ref", "refs/remotes/origin/feature-map/x", "main");
  assert.match(why(fetched), /origin has the branch feature-map\/x/);
  const theirs = copy(inCodeAndMoved);
  theirs.git("update-ref", "refs/remotes/origin/feature-map", tip(theirs));
  theirs.git("update-ref", "-d", "refs/heads/feature-map");
  assert.match(why(theirs), /already has a branch of its own[^\n]*in origin/);
  const other = movable();
  other.git("branch", "feature-map");
  assert.match(why(other), /already has a branch feature-map, and it is not/);
  const taken = movable();
  taken.put(".feature-map/mine.txt", "mine\n");
  assert.match(why(taken), /there is a \.feature-map in the project already/);
  const tracks = movable();
  tracks.commitTo("feat/next", "tracked", { ".feature-map/a": "a\n" });
  assert.match(why(tracks), /feat\/next tracks \.feature-map\//);
});

test("what of the map is not in Git as it is on the disk", () => {
  const p = movable();
  p.put("design/app/Новый.html", "new\n");
  p.put("design/app/.DS_Store", "x");
  assert.match(why(p), /not committed yet: design\/app\/Новый\.html\./);
  const marker = movable();
  marker.put(".feature-map.json", { config: CFG });
  assert.match(why(marker), /not committed yet: \.feature-map\.json\./);
  const unseen = movable();
  unseen.git("update-index", "--assume-unchanged", "feature-map/config.json");
  assert.match(
    why(unseen),
    /does not look at[^\n]*: feature-map\/config\.json/,
  );
});

test("what a map on a branch of its own may not name is said before the move", () => {
  /** @param {(c: any) => void} change */
  const with_ = (change) => why(movable((p) => p.edit(change)));
  assert.match(
    with_((c) => (c.import = { app: { code: ["../../another"] } })),
    /import\.app\.code: \.\.\/\.\.\/another/,
  );
  assert.match(
    with_((c) => c.canvases.push({ ...c.canvases[0], id: "экран" })),
    /canvases\.id: "экран"/,
  );
  const linked = movable((p) =>
    fs.symlinkSync("../../app/src", path.join(p.root, "feature-map/plan/app")),
  );
  assert.match(
    why(linked),
    /a link out of the map[^\n]*: feature-map\/plan\/app\./,
  );
});

test("a design folder that cannot be taken is named", () => {
  /** @param {(c: any) => void} change @param {(p: Repo) => void} [more] */
  const with_ = (change, more) =>
    why(
      movable((p) => {
        p.edit(change);
        more?.(p);
      }),
    );
  const [first] = loadConfig(path.join(movable().root, CFG)).canvases || [];
  /** @param {string} dir */
  const at = (dir) => (/** @type {any} */ c) => (c.canvases[0].dir = dir);
  assert.match(
    with_(at("../design/lost")),
    /design "app" is not there: design\/lost/,
  );
  fs.mkdirSync(path.join(home, "outside"), { recursive: true });
  assert.match(
    with_(at("../../outside")),
    /design "app" is outside the repository: \S+\/outside/,
  );
  assert.match(
    with_(at("../design/hidden"), (p) => {
      p.put(".gitignore", ".cache/\ndesign/hidden/\n");
      p.put("design/hidden/canvas.json", "{}");
    }),
    /design "app" is not in Git: design\/hidden[^\n]*\.gitignore/,
  );
  assert.match(with_(at("..")), /design "app" holds more than the design: \./);
  for (const [id, reason] of /** @type {const} */ ([
    ["a/b", /"a\/b"[^\n]*cannot be one/],
    ["App", /two designs are called "App"/],
  ]))
    assert.match(
      with_((c) => c.canvases.push({ ...first, id })),
      reason,
    );
});

test("what would mean something else from the new place is named", () => {
  const p = movable((q) => {
    q.put("design/shared.css", "b {}\n");
    q.put(
      "design/plain/a.html",
      '<link rel="stylesheet" href="../shared.css">',
    );
    q.edit((c) => {
      c.canvases.push({ id: "plain", kind: "html", dir: "../design/plain" });
      c.canvases[0].runtime = "../tools/feature-bind/runtime/older.js";
    });
    q.put("tools/feature-bind/runtime/older.js", "//\n");
    shipped(q);
    for (const [to, at] of [
      ["../../app/src", "design/app/code"],
      ["../design/app", "feature-map/boards"],
    ])
      fs.symlinkSync(to, path.join(q.root, at));
    q.put("feature-map/tool/notes.md", "mine\n");
  });
  const said = why(p);
  assert.equal(said.match(/^ {2}- /gm)?.length, 5, said);
  assert.match(said, /"plain" uses a file outside its folder[^\n]*shared\.css/);
  assert.match(said, /does not have: [^\n]*feature-bind\/runtime\/older\.js/);
  assert.match(said, /a link that would lead[^\n]*: feature-map\/boards\./);
  assert.match(said, /a link out of the map[^\n]*: design\/app\/code\./);
  assert.match(said, /something else in that place: feature-map\/tool\/notes/);
});

test("a newer tool in the project is not replaced by an older one", () => {
  const p = movable((q) => {
    const file = "tools/feature-bind/bind.mjs";
    const text = q.git("show", `main:${file}`);
    q.put(file, text.replace(/VERSION = "[^"]+"/, 'VERSION = "99.0.0"'));
  });
  assert.match(
    why(p),
    /a newer tool, 99\.0\.0[^\n]*tools\/feature-bind\/bind\.mjs/,
  );
});

test("without a name for the commits, a repository or a commit it says what to do", () => {
  const nameless = movable();
  nameless.git("config", "--unset", "user.name");
  assert.match(why(nameless), /git config user\.name/);
  const loose = movable();
  fs.rmSync(path.join(loose.root, ".git"), { recursive: true });
  assert.throws(
    () => loose.run("branch", CFG, "--write"),
    /is not in a Git repository/,
  );
  loose.git("init", "-qb", "main");
  assert.throws(
    () => loose.run("branch", CFG, "--write"),
    /nothing is committed yet/,
  );
});

test("the plan has the reasons, too, for whoever calls it", () => {
  const p = linked(movable(), "other");
  const cfg = loadConfig(path.join(p.root, CFG));
  const { from, files, stops, answers } = planMove(cfg);
  assert.deepEqual([from, stops], [tip(p, "main"), []]);
  assert.equal(files > 10, true);
  assert.equal(answers.filled, 3);
  assert.match(answers.left.join(), /mx-03/);
  p.put("feature-map/new.txt", "x");
  assert.equal(planMove(cfg).stops.length, 1);
});

test("a person's files among the old tests of the tool are named; those a release brought are not", () => {
  const p = movable((q) => {
    q.put("tools/feature-bind/test/cdp.mjs", "// of an old release\n");
    shipped(q);
  });
  assert.doesNotThrow(() => p.run("branch", CFG));
  p.put("tools/feature-bind/test/mine.test.mjs", "// mine\n");
  p.commit("a test of my own");
  assert.match(
    why(p),
    /has files of its own[^\n]*: tools\/feature-bind\/test\/mine\.test\.mjs\./,
  );
});

test("a list of boards, or a part of the page, from outside the map is named before anything is made", () => {
  const p = movable((q) => {
    const panel = path.join(q.root, "tools/feature-bind/panel");
    const own = fs.readFileSync(path.join(panel, "panel.html"), "utf8");
    q.put("shared/more.js", "// of the project\n");
    q.put("shared/list.json", { boards: {} });
    q.put(
      "tools/feature-bind/panel/mine.html",
      `${own}<!-- @inline ../../../shared/more.js -->`,
    );
    q.put("design/plain/a.html", "<p>A</p>");
    q.edit((c) => {
      c.page = "../tools/feature-bind/panel/mine.html";
      const dir = "../design/plain";
      const canvas = "../../shared/list.json";
      c.canvases.push({ id: "plain", kind: "html", dir, canvas });
    });
    shipped(q);
  });
  const said = why(p);
  assert.match(said, /"plain" uses a file outside its folder[^\n]*list\.json/);
  assert.match(said, /the page's template takes in [^\n]*shared\/more\.js/);
});
