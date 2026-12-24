// `branch`: whose line ends the branch gets when Git has a file with others than the disk.
// Run: node --test tool/test/map-move-eol.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sha256 } from "../lib/build.mjs";
import {
  BOARD,
  CFG,
  WRITE,
  code,
  firstOf,
  movable,
} from "./helpers/map-moves.mjs";
import { command } from "./helpers/map-saves.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const LF = '<h1 id="mute">Mute drum</h1>\n<p>two</p>\n';
const CRLF = LF.replaceAll("\n", "\r\n");
const PAGE = "feature-map/product/reference.html";
const LIST = "feature-map/product/features.json";
const SYNC = "feature-map/log/sync.json";

/** A project with texts of more than one line. @param {(p: Repo) => void} [change] */
const texts = (change) =>
  movable((q) => {
    q.put(BOARD, LF);
    q.put(PAGE, LF);
    q.put("feature-map/boards/in.html", LF);
    q.edit((c) => {
      c.reference = "product/reference.html";
      // One in the map's own folder, and a second one that shares it.
      for (const id of ["in", "too"])
        c.canvases.push({ id, kind: "html", dir: "boards" });
    });
    change?.(q);
  });
/** Git writes every file again, as in a fresh clone. @param {Repo} p */
const checkedOut = (p) => {
  p.git("rm", "-rq", "--cached", ".");
  p.git("reset", "-q", "--hard");
};
/** @param {Repo} p @param {string} file */
const onDisk = (p, file) => fs.readFileSync(path.join(p.root, file), "utf8");
/** Moves the map, and gives what it said. @param {Repo} p */
const moved = async (p) => {
  assert.equal(p.git("status", "--porcelain"), "");
  const before = code(p);
  const r = await command(p.root, WRITE);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(code(p), before);
  return r.out;
};
/** The same bytes on the branch as in the code's commit? @param {Repo} p @param {string} from @param {string} to */
const asInGit = (p, from, to) =>
  p.git("rev-parse", `HEAD:${from}`) ===
  p.git("rev-parse", `${firstOf(p)}:${to}`);

test("Git writes other line ends into every checkout: the branch has the files as Git has them", async () => {
  for (const change of [
    (/** @type {Repo} */ q) => q.git("config", "core.autocrlf", "true"),
    (/** @type {Repo} */ q) =>
      q.put(".gitattributes", "*.html text eol=crlf\n*.json text eol=crlf\n"),
    (/** @type {Repo} */ q) => {
      q.put(".gitattributes", "* text=auto\n");
      q.git("config", "core.eol", "crlf");
    },
  ]) {
    const p = texts(change);
    checkedOut(p);
    assert.equal(onDisk(p, BOARD), CRLF);
    assert.match(onDisk(p, LIST), /\r\n/);
    const said = await moved(p);
    for (const [from, to] of [
      [BOARD, "design/app/board.html"],
      ["feature-map/boards/in.html", "design/in/in.html"],
      ["feature-map/boards/in.html", "design/too/in.html"],
      [PAGE, "product/reference.html"],
      [LIST, "product/features.json"],
    ])
      assert.ok(asInGit(p, from, to), `${change}: ${to}`);
    // A file with a line of its own changed has the line ends of Git, too.
    const answers = p.git("show", `${firstOf(p)}:plan/app.json`);
    assert.match(answers, /"\.\.\/tool\/schemas\/app\.schema\.json"/);
    assert.doesNotMatch(answers, /\r/);
    assert.match(said, /as Git has them[^\n]*\(and \d+ more\)/);
    assert.match(said, /the same as before the move/);
  }
});

test("Git only takes the line ends away on the way in: the branch has the files as they are on the disk", async () => {
  const p = texts((q) => {
    q.git("config", "core.autocrlf", "input");
    q.put(BOARD, CRLF);
  });
  assert.equal(p.git("show", `HEAD:${BOARD}`), LF);
  const said = await moved(p);
  assert.equal(p.git("show", `${firstOf(p)}:design/app/board.html`), CRLF);
  assert.doesNotMatch(said, /as Git has them/);
});

test("it is on record what was pulled from the design: the branch has those bytes, whatever Git does", async () => {
  /** @param {string} setting @param {string} pulled */
  const board = async (setting, pulled) => {
    const p = texts((q) => {
      q.put(SYNC, {
        syncedAt: "2026-01-05T00:00:00.000Z",
        canvases: [{ id: "app", files: { "board.html": sha256(pulled) } }],
      });
      q.git("config", "core.autocrlf", setting);
      if (setting === "input") q.put(BOARD, CRLF);
    });
    if (setting === "true") checkedOut(p);
    assert.equal(onDisk(p, BOARD), CRLF);
    assert.equal(p.git("show", `HEAD:${BOARD}`), LF);
    await moved(p);
    return p.git("show", `${firstOf(p)}:design/app/board.html`);
  };
  assert.equal(await board("true", CRLF), CRLF);
  assert.equal(await board("input", LF), LF);
  // An older record says nothing of either.
  assert.equal(await board("true", "older"), LF);
  assert.equal(await board("input", "older"), CRLF);
});
