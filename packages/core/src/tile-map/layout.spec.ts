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
  titleWidth: name.length * 7 + 44,
  noteWidth: 68,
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
    const wide = { ...area("One", 44), titleWidth: 300, noteWidth: 80 };
    const short = { ...area("Two", 44), titleWidth: 120, noteWidth: 80 };
    const { boxes } = layoutTileMap([wide, short], 720);
    expect(boxes.map((box) => [box.y, box.long])).toEqual([
      [0, true],
      [0, false],
    ]);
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
