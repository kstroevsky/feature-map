import { describe, expect, it } from "vitest";
import {
  layoutTileMap,
  TILE,
  TILE_BOX_PAD,
  TILE_PITCH,
  type TileMapArea,
} from "./layout";

const area = (name: string, count: number): TileMapArea => ({
  area: name,
  ids: Array.from({ length: count }, (_, i) => `${name}-${i}`),
  // Seven pixels a letter; the count stands with the last word.
  words: name
    .split(" ")
    .map((word, i, all) => word.length * 7 + (i === all.length - 1 ? 44 : 0)),
  space: 7,
  noteWidth: 68,
});
/** 42 features need 354 pixels for their tiles; this title needs 440 on one line and 232 on two. */
const wordy = (name: string): TileMapArea => ({
  ...area(name, 42),
  words: [100, 100, 100, 100],
  space: 4,
});
/** Fifteen areas and 336 features: the size the grid was drawn for. */
const big = [21, 44, 14, 42, 42, 25, 8, 19, 28, 10, 4, 26, 7, 27, 19].map(
  (count, i) => area(`Area ${String.fromCharCode(65 + i)}`, count),
);
const apart = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) =>
  a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe("tile map layout", () => {
  it("packs 336 features of 15 areas into three rows of a laptop screen", () => {
    const map = layoutTileMap(big, 1162);
    const rows = [...new Set(map.boxes.map((box) => box.y))].map((y) =>
      map.boxes.filter((box) => box.y === y).map((box) => box.area.slice(-1)),
    );
    // Biggest first; the row of small areas starts with a large one and fills its spare width.
    expect(rows).toEqual([
      ["B", "D", "E"],
      ["I", "L", "F", "A", "H"],
      ["N", "O", "C", "J", "G", "M", "K"],
    ]);
    expect(map.height).toBe(3 * 235 + 2 * 8);
    expect(Object.keys(map.tiles)).toHaveLength(336);
    // Full rows end at the right edge.
    for (const y of new Set(map.boxes.map((box) => box.y))) {
      const row = map.boxes.filter((box) => box.y === y);
      expect(Math.max(...row.map((box) => box.x + box.w))).toBe(1162);
    }
  });

  it.each([320, 620, 900, 1162, 1500])(
    "keeps every tile inside its own box and off the others at %i pixels",
    (width) => {
      const map = layoutTileMap(big, width);
      const spots = new Set<string>();
      for (const { area: name, ids } of big) {
        const box = map.boxes.find((candidate) => candidate.area === name)!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(width);
        for (const id of ids) {
          const tile = map.tiles[id]!;
          expect(tile.x).toBeGreaterThanOrEqual(box.x + TILE_BOX_PAD);
          expect(tile.x + TILE).toBeLessThanOrEqual(box.x + box.w);
          expect(tile.y + TILE).toBeLessThanOrEqual(box.y + box.h);
          spots.add(tile.x + ":" + tile.y);
        }
      }
      expect(spots.size).toBe(336);
      map.boxes.forEach((a, i) =>
        map.boxes.slice(i + 1).forEach((b) => expect(apart(a, b)).toBe(true)),
      );
    },
  );

  it("fills a box column by column in the order of the feature list", () => {
    const { tiles } = layoutTileMap([area("One", 6)], 400);
    const at = (i: number) => tiles[`One-${i}`]!;
    expect(at(1)).toEqual({ x: at(0).x, y: at(0).y + TILE_PITCH });
    expect(at(3)).toEqual({ x: at(0).x + TILE_PITCH, y: at(0).y });
  });

  it("moves the note to the line of the bar rather than widen a box for a long title", () => {
    const wide = { ...area("One", 44), words: [300], noteWidth: 80 };
    const short = { ...area("Two", 44), words: [120], noteWidth: 80 };
    const { boxes } = layoutTileMap([wide, short], 720);
    expect(boxes.map((box) => [box.y, box.long])).toEqual([
      [0, true],
      [0, false],
    ]);
  });

  it("breaks long titles when that saves a row, and starts all tiles of the row at one height", () => {
    const map = layoutTileMap([wordy("One"), area("Two", 42)], 740);
    expect(map.boxes.map((box) => [box.y, box.lines])).toEqual([
      [0, 2],
      [0, 1],
    ]);
    expect(map.height).toBe(235 + 18);
    expect(map.tiles["One-0"]!.y).toBe(45 + 18);
    expect(map.tiles["Two-0"]!.y).toBe(45 + 18);
  });

  it("keeps titles on one line when breaking them saves no row", () => {
    const both = [wordy("One"), wordy("Two")];
    const wide = layoutTileMap(both, 900);
    expect(wide.boxes.map((box) => box.lines)).toEqual([1, 1]);
    expect(wide.height).toBe(235);
    // One box a row either way: a broken title would only add to the height.
    expect(layoutTileMap(both, 600).height).toBe(235 * 2 + 8);
  });

  it("gives spare width to a long title before it breaks one", () => {
    const four = [wordy("A"), area("B", 42), wordy("C"), wordy("D")];
    const { boxes, height } = layoutTileMap(four, 810);
    expect(boxes.map((box) => box.lines)).toEqual([1, 1, 2, 2]);
    expect(boxes[0]!.w).toBeGreaterThanOrEqual(440);
    expect(height).toBe(235 + 8 + 235 + 18);
  });

  it("makes room for every line of a title on a narrow screen", () => {
    const map = layoutTileMap([wordy("One")], 200);
    expect(map.boxes[0]!.lines).toBe(4);
    expect(map.tiles["One-0"]!.y).toBe(45 + 3 * 18);
    // A word wider than the box takes lines of its own.
    const word = { ...wordy("One"), words: [60, 400] };
    expect(layoutTileMap([word], 200).boxes[0]!.lines).toBe(4);
  });

  it("does not stretch a few features across a wide screen", () => {
    const { boxes } = layoutTileMap([area("One", 4), area("Two", 3)], 1300);
    expect(boxes.map((box) => box.w < 220)).toEqual([true, true]);
  });

  it("leaves out an area without features and takes an empty map", () => {
    expect(layoutTileMap([area("One", 0)], 900)).toEqual({
      width: 900,
      height: 0,
      boxes: [],
      tiles: {},
    });
  });
});
