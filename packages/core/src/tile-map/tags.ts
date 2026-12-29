import type { Point } from "../graph/minimum-spanning-tree";

/** Half the step number's circle, with a little air. */
const REACH = 19;
export const STEP_TAG_HEIGHT = 23;
/** Up to this many steps there is room to name every one; a longer path names only those with free space beside them. */
const SHORT_PATH = 4;
/** Overlap, in square pixels, a long path still accepts. */
const TOLERATED = 12;

type Rect = readonly [left: number, top: number, right: number, bottom: number];

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** Places to try around a circle, the calmest first: above, below, beside, then further out. */
function places(w: number): readonly (readonly [dx: number, dy: number])[] {
  const mid = -w / 2;
  const right = 22 - w;
  return [
    [mid, -47],
    [mid, 24],
    [-22, -47],
    [right, -47],
    [-22, 24],
    [right, 24],
    [24, -12],
    [-24 - w, -12],
    [mid, -74],
    [mid, 51],
    [-22, -74],
    [right, -74],
    [-22, 51],
    [right, 51],
    [24, -38],
    [-24 - w, -38],
    [24, 14],
    [-24 - w, 14],
  ];
}

/**
 * Where to write each step's name so that names cover neither a step number nor each other. A step of a long path
 * with no room beside it gets no name: its number and the hover card still say what it is.
 */
export function stepTags(
  stops: readonly { at: Point; width: number }[],
  map: { width: number; height: number },
): (Point | null)[] {
  const long = stops.length > SHORT_PATH;
  const used: Rect[] = stops.map(({ at }) => [
    at.x - REACH,
    at.y - REACH,
    at.x + REACH,
    at.y + REACH,
  ]);
  return stops.map(({ at, width }) => {
    let best: { cost: number; x: number; y: number } | null = null;
    places(width)
      .slice(0, long ? 8 : undefined)
      .forEach(([dx, dy], order) => {
        const x = Math.max(0, Math.min(map.width - width, at.x + dx));
        const y = at.y + dy;
        const rect: Rect = [x, y, x + width, y + STEP_TAG_HEIGHT];
        const outside =
          Math.max(0, -y) + Math.max(0, y + STEP_TAG_HEIGHT - map.height);
        const cost =
          used.reduce((sum, other) => sum + overlap(rect, other), 0) +
          outside * 40 +
          order * 0.1;
        if (!best || cost < best.cost) best = { cost, x, y };
      });
    const found = best as { cost: number; x: number; y: number } | null;
    if (!found || (long && found.cost > TOLERATED)) return null;
    used.push([
      found.x - 3,
      found.y - 3,
      found.x + width + 3,
      found.y + STEP_TAG_HEIGHT + 3,
    ]);
    return { x: found.x, y: found.y };
  });
}
