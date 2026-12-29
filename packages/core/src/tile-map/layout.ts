import type { Point } from "../graph/minimum-spanning-tree";
import { titleLines, titleWidth, type TitleWords } from "./titles";

/** Geometry of the tile map: one tile size, areas packed in rows, tiles column by column in list order. */
export const TILE = 30;
export const TILE_PITCH = 37;
export const TILE_BOX_PAD = 14;
const GAP = 10;
const ROW_GAP = 8;
/** The bar of a normal box and the space between it and a note on its line. */
const BAR = 108;
const NOTE_GAP = 10;
const SMALL_AREA = 15;
/** From the top of a box to its first tile: a small area stacks its title, bar and note. */
const HEAD = { normal: 45, small: 78 };
const FOOT = { normal: 5, small: 9 };
/** A box may take spare width up to this many times what it needs, so a short row does not stretch out of shape. */
const MAX_STRETCH = 1.5;
/** Height of one line of a title, and into how many a title may break to make its box narrower. */
export const TITLE_LINE = 18;
const TITLE_BREAKS = [1, 2, 3];

/** The last word of a title carries its count. No width may depend on statuses, or approving would move tiles. */
export interface TileMapArea extends TitleWords {
  area: string;
  ids: readonly string[];
  /** Width of the widest note beside the title ("No decisions"). */
  noteWidth: number;
}

export interface TileMapBox {
  area: string;
  x: number;
  y: number;
  w: number;
  h: number;
  small: boolean;
  /** Lines of the title, and of the longest title in the same row: all tiles of a row start at one height. */
  lines: number;
  rowLines: number;
  /** Title and note do not fit in one line: the note goes to the line of the bar. */
  long: boolean;
}

export interface TileMapLayout {
  width: number;
  height: number;
  boxes: TileMapBox[];
  /** Top left corner of each tile. */
  tiles: Record<string, Point>;
}

interface Measured extends TileMapArea {
  small: boolean;
  columns: number;
  rows: number;
  /** Width the tiles, the bar and the note need, whatever the title does. */
  base: number;
  need: number;
}

const INSET = 2 * TILE_BOX_PAD;

const rowWidth = (row: readonly Measured[]) =>
  row.reduce((sum, box) => sum + box.need, 0) + GAP * (row.length - 1);

/** The same box with room for its title in so many lines. */
const withTitle = (box: Measured, lines: number, width: number): Measured => ({
  ...box,
  need: Math.min(
    width,
    Math.ceil(Math.max(box.base, titleWidth(box, lines) + INSET)),
  ),
});

function measure(area: TileMapArea, width: number): Measured {
  const count = area.ids.length;
  const small = count < SMALL_AREA;
  const inner = Math.max(TILE, width - INSET);
  const fit = Math.max(1, Math.floor((inner + TILE_PITCH - TILE) / TILE_PITCH));
  const columns = Math.min(
    fit,
    Math.max(2, Math.ceil(count / (small ? 4 : 5))),
  );
  const tiles = columns * TILE_PITCH - (TILE_PITCH - TILE) - 4;
  // A title may take the whole line; the note then stands beside the bar.
  const head = small ? 0 : BAR + NOTE_GAP + area.noteWidth;
  const base = Math.max(tiles, head) + INSET;
  return {
    ...area,
    small,
    columns,
    rows: Math.ceil(count / columns),
    base,
    need: base,
  };
}

/** Fill rows in order; a box that does not fit starts the next one. */
function wrap(boxes: readonly Measured[], width: number): Measured[][] {
  const rows: Measured[][] = [];
  for (const box of boxes) {
    const last = rows[rows.length - 1];
    if (last && rowWidth([...last, box]) <= width) last.push(box);
    else rows.push([box]);
  }
  return rows;
}

/**
 * Put the last large areas beside the small ones when that saves a row. The row of small areas starts with a large
 * one, so the left edge of the map stays strong.
 */
function shareLastRow(
  large: readonly Measured[],
  small: readonly Measured[],
  width: number,
): Measured[][] | null {
  const smallRows = wrap(small, width);
  const largeRows = wrap(large, width);
  if (!smallRows.length || largeRows.length < 2) return null;
  const rows = largeRows.slice(0, largeRows.length - 2);
  const rest = large.slice(rows.reduce((sum, row) => sum + row.length, 0));
  const upper: Measured[] = [rest[0]!];
  const lower: Measured[] = [rest[1]!];
  const tail = smallRows[0]!;
  if (rowWidth([...lower, ...tail]) > width) return null;
  for (const box of rest.slice(2)) {
    if (rowWidth([...upper, box]) <= width) upper.push(box);
    else if (rowWidth([...lower, box, ...tail]) <= width) lower.push(box);
    else return null;
  }
  return [...rows, upper, [...lower, ...tail], ...smallRows.slice(1)];
}

/** Titles stay whole as long as the row has room; otherwise they break into as few lines as fit. */
function fitTitles(
  row: readonly Measured[],
  most: number,
  width: number,
): Measured[] {
  const fits = TITLE_BREAKS.filter((lines) => lines < most)
    .map((lines) => row.map((box) => withTitle(box, lines, width)))
    .find((boxes) => rowWidth(boxes) <= width);
  return fits || [...row];
}

function arrange(
  boxes: readonly Measured[],
  most: number,
  width: number,
): TileMapLayout {
  const measured = boxes.map((box) => withTitle(box, most, width));
  const large = measured.filter((box) => !box.small);
  const small = measured.filter((box) => box.small);
  const rows = shareLastRow(large, small, width) || [
    ...wrap(large, width),
    ...wrap(small, width),
  ];

  const placed: TileMapBox[] = [];
  const tiles: Record<string, Point> = {};
  let y = 0;
  for (const packed of rows) {
    const row = fitTitles(packed, most, width);
    const count = row.reduce((sum, box) => sum + box.ids.length, 0);
    const spare = Math.max(0, width - rowWidth(row));
    let end = 0;
    const widths = row.map((box, index) => {
      const widest = Math.round(Math.min(width, box.need * MAX_STRETCH));
      // Rounded down, so the last box never gets less than its title needs.
      const share = Math.floor(box.need + (spare * box.ids.length) / count);
      const last = index === row.length - 1;
      const w = Math.min(widest, last ? width - end : share);
      end += w + GAP;
      return w;
    });
    const lines = row.map((box, i) =>
      titleLines(box, Math.max(TILE, widths[i]! - INSET)),
    );
    const rowLines = Math.max(...lines);
    const more = (rowLines - 1) * TITLE_LINE;
    const height = Math.max(
      ...row.map((box) => {
        const kind = box.small ? "small" : "normal";
        return HEAD[kind] + more + box.rows * TILE_PITCH + FOOT[kind];
      }),
    );
    let x = 0;
    row.forEach((box, index) => {
      const w = widths[index]!;
      const line = titleWidth(box, 1) + NOTE_GAP + box.noteWidth;
      placed.push({
        area: box.area,
        x,
        y,
        w,
        h: height,
        small: box.small,
        lines: lines[index]!,
        rowLines,
        long: !box.small && line > w - INSET,
      });
      const top = y + more + (box.small ? HEAD.small : HEAD.normal);
      // Whole columns first; the last row is the short one, so every column starts at the top.
      const full = box.ids.length - (box.rows - 1) * box.columns;
      let at = 0;
      for (let column = 0; column < box.columns; column++) {
        const rowsHere = column < full ? box.rows : box.rows - 1;
        for (let line = 0; line < rowsHere; line++) {
          tiles[box.ids[at++]!] = {
            x: x + TILE_BOX_PAD + column * TILE_PITCH,
            y: top + line * TILE_PITCH,
          };
        }
      }
      x += w + GAP;
    });
    y += height + ROW_GAP;
  }
  return { width, height: Math.max(0, y - ROW_GAP), boxes: placed, tiles };
}

/** The lowest map wins. Breaking titles makes heads taller, so they break only where that saves a row. */
export function layoutTileMap(
  areas: readonly TileMapArea[],
  width: number,
): TileMapLayout {
  const boxes = areas
    .filter((area) => area.ids.length)
    .map((area) => measure(area, width))
    .sort((a, b) => b.ids.length - a.ids.length);
  return TITLE_BREAKS.map((most) => arrange(boxes, most, width)).reduce(
    (best, map) => (map.height < best.height ? map : best),
  );
}
