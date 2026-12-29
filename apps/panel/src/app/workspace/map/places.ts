// Where every area and every tile stands.
import { T } from "../../dom";
import { fmCore } from "../../globals";
import { AREAS, feats } from "../../project-data";

export type Point = { x: number; y: number };
export type Layout = ReturnType<ReturnType<typeof fmCore>["layoutTileMap"]>;

export const TILE = 30;

let ruler: CanvasRenderingContext2D | null = null;
export function textWidth(text: string, font: string): number {
  ruler ||= document.createElement("canvas").getContext("2d");
  if (!ruler) return text.length * 7;
  ruler.font = `${font} ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(ruler.measureText(text).width);
}

const TITLE_FONT = "500 13.5px";
const COUNT_GAP = 8;

/** The name of an area as its title shows it: a dash stays with the word before it when the title breaks. */
export const titleOf = (area: string): string =>
  T(area)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ (?=[—–-] )/g, "\u00a0");

/** The words of a title as the map measures them: the count never leaves the last word. */
function titleWords(title: string, count: number): number[] {
  const words = title.split(" ").map((word) => textWidth(word, TITLE_FONT));
  // The count is drawn with digits of one width, that of a zero.
  const digits = `${count}/${count}`.replace(/\d/g, "0");
  words[words.length - 1]! += COUNT_GAP + textWidth(digits, "400 12.5px");
  return words;
}

let placed: { key: string; layout: Layout } | null = null;

/** The same width always gives the same places: filters, lists, approvals and open cards never move a tile. */
export function layoutFor(width: number): Layout {
  const byArea = new Map<string, string[]>();
  for (const r of feats) {
    const ids = byArea.get(r.area) || [];
    byArea.set(r.area, ids);
    ids.push(r.id);
  }
  const names = [...new Set([...AREAS, ...byArea.keys()])];
  // The words are part of the key: another title, or another language, needs another box.
  const key = [
    width,
    feats.length,
    T("No decisions"),
    ...names.map(titleOf),
  ].join("|");
  if (placed?.key === key) return placed.layout;
  const note = Math.max(
    textWidth(T("No decisions"), "400 12px"),
    textWidth(T("99 waiting"), "400 12px"),
  );
  const layout = fmCore().layoutTileMap(
    names.map((area) => {
      const ids = byArea.get(area) || [];
      return {
        area,
        ids,
        words: titleWords(titleOf(area), ids.length),
        space: textWidth(" ", TITLE_FONT),
        noteWidth: note,
      };
    }),
    width,
  );
  placed = { key, layout };
  return layout;
}

const center = (p: Point): Point => ({
  x: p.x + TILE / 2,
  y: p.y + TILE / 2,
});

export function centersOf(layout: Layout): Record<string, Point> {
  return Object.fromEntries(
    Object.entries(layout.tiles).map(([id, p]) => [id, center(p)]),
  );
}

/** Measure again on the next draw. */
export function forgetPlaces(): void {
  placed = null;
}
