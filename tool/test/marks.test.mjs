// The canvas's own marks: coloured areas behind the boards, the legend that explains them, and the notes beside them.
// Run: node --test tool/test/marks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { countStandings, readMarks, standingOf } from "../lib/marks.mjs";

/** @param {number} x @param {string} title */
const board = (x, title) => ({ x, y: 0, w: 100, h: 200, title });
/** @param {number} x @param {string} color @param {string} name @param {object} [more] */
const area = (x, color, name, more) => ({
  kind: "section",
  x: x - 10,
  y: -10,
  w: 120,
  h: 220,
  color,
  name,
  ...more,
});

test("the words a team marks a board with, in English and Russian", () => {
  for (const [words, k] of /** @type {const} */ ([
    ["In the app", "done"],
    ["Есть в приложении", "done"],
    ["Частично", "partial"],
    ["Согласовано, не сделано", "agreed"],
    ["Approved", "agreed"],
    ["Обсуждаем", "discuss"],
    ["Proposal", "discuss"],
    ["Отложено: ждём референсы", "later"],
    ["Отказались", "refused"],
    ["Rejected", "refused"],
  ]))
    assert.equal(standingOf(words), k, words);
  for (const words of ["Editor", "Настройки", "Not in the app", ""])
    assert.notEqual(standingOf(words), "done", words);
});

test("a board takes the mark of the smallest area around it", () => {
  const { standings, unknown, notes } = readMarks({
    boards: {
      "A.dc.html": board(0, "A"),
      "B.dc.html": board(300, "B"),
      "C.dc.html": board(600, "C"),
    },
    notes: {
      big: area(0, "blue", "Agreed", { w: 800 }),
      small: area(300, "red", "Refused · replaced by A"),
      out: area(600, "gray", "Group of screens", { x: 5000 }),
    },
  });
  assert.equal(standings["A.dc.html"].k, "agreed");
  assert.deepEqual(
    [
      standings["B.dc.html"].k,
      standings["B.dc.html"].t,
      standings["B.dc.html"].why,
    ],
    ["refused", "Refused", "replaced by A"],
  );
  assert.equal(standings["C.dc.html"].k, "agreed");
  assert.deepEqual([unknown, notes], [[], []]);
});

test("the legend explains a colour, and a colour it leaves out is reported", () => {
  const manifest = {
    boards: {
      "A.dc.html": board(0, "A"),
      "B.dc.html": board(300, "B"),
    },
    notes: {
      green: {
        x: 0,
        y: -900,
        w: 200,
        text: "Built\n\nChecked in code",
        fill: "green",
      },
      a: area(0, "green", "Editor"),
      b: area(300, "pink", "Mixer"),
    },
  };
  const read = readMarks(manifest);
  assert.equal(read.standings["A.dc.html"].k, "done");
  assert.equal(read.standings["B.dc.html"], undefined);
  assert.deepEqual(read.unknown, [
    { color: "pink", name: "Mixer", boards: ["B.dc.html"] },
  ]);
  assert.deepEqual(read.notes, [], "the legend is not a note to read");

  const given = readMarks(manifest, {
    colors: { pink: "discuss" },
    boards: { "A.dc.html": { k: "partial", why: "no undo" } },
  });
  assert.equal(given.standings["B.dc.html"].k, "discuss");
  assert.deepEqual(
    [given.standings["A.dc.html"].k, given.standings["A.dc.html"].why],
    ["partial", "no undo"],
  );
  assert.deepEqual(given.unknown, []);
});

test("a note beside an unmarked board can say where it stands; a heading cannot", () => {
  const { standings, notes } = readMarks({
    boards: { "A.dc.html": board(0, "A"), "B.dc.html": board(900, "B") },
    notes: {
      n: { x: 0, y: 220, w: 100, text: "Deferred: waiting for references" },
      h: { kind: "title1", x: 900, y: -60, w: 100, text: "Rejected ideas" },
      far: { x: 400, y: 5000, w: 100, text: "Refused, all of it" },
    },
  });
  assert.equal(standings["A.dc.html"].k, "later");
  assert.equal(standings["B.dc.html"], undefined);
  assert.deepEqual(
    notes.map((n) => [n.id, n.near, n.heading]),
    [
      ["n", "A.dc.html", false],
      ["h", undefined, true],
      ["far", undefined, false],
    ],
  );
});

test("a canvas with neither areas nor notes marks nothing", () => {
  assert.deepEqual(readMarks({ boards: { "A.dc.html": board(0, "A") } }), {
    standings: {},
    unknown: [],
    notes: [],
  });
  assert.deepEqual(
    countStandings([
      { k: "refused", t: "Refused", from: "" },
      undefined,
      { k: "done", t: "Built", from: "" },
      { k: "done", t: "Built", from: "" },
    ]).map((x) => [x.k, x.n]),
    [
      ["done", 2],
      ["refused", 1],
    ],
  );
});
