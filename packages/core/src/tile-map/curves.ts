import type { Point } from "../graph/minimum-spanning-tree";

const SIDES: readonly Point[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

const n1 = (value: number) => Math.round(value * 10) / 10;
const pt = (x: number, y: number) => n1(x) + " " + n1(y);

export interface TileCurve {
  /** The sides it leaves and enters, as indexes to pass back as taken. */
  from: number;
  to: number;
  line: string;
  head: string;
}

/**
 * One curve with an open arrow head. It takes the sides of the two marks that give the calmest line; a side that is
 * already taken costs extra.
 */
export function tileCurve(
  p: Point,
  q: Point,
  radius: number,
  takenFrom: readonly number[] = [],
  takenTo: readonly number[] = [],
): TileCurve {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const length = Math.hypot(dx, dy) || 1;
  let best = { cost: Infinity, from: 0, to: 0 };
  SIDES.forEach((n, from) => {
    SIDES.forEach((m, to) => {
      const cost =
        1 -
        (n.x * dx + n.y * dy) / length +
        1 +
        (m.x * dx + m.y * dy) / length +
        (takenFrom.includes(from) ? 1.2 : 0) +
        (takenTo.includes(to) ? 1.2 : 0) +
        (from % 2 ? 0.12 : 0) +
        (to % 2 ? 0.12 : 0);
      if (cost < best.cost - 1e-6) best = { cost, from, to };
    });
  });
  const n = SIDES[best.from]!;
  const m = SIDES[best.to]!;
  const sx = p.x + n.x * radius;
  const sy = p.y + n.y * radius;
  const ex = q.x + m.x * (radius + 3);
  const ey = q.y + m.y * (radius + 3);
  const bend = Math.max(16, Math.min(220, Math.hypot(ex - sx, ey - sy) * 0.42));
  return {
    from: best.from,
    to: best.to,
    line:
      "M" +
      pt(sx, sy) +
      "C" +
      pt(sx + n.x * bend, sy + n.y * bend) +
      " " +
      pt(ex + m.x * bend, ey + m.y * bend) +
      " " +
      pt(ex, ey),
    head:
      "M" +
      pt(ex + m.x * 6 + m.y * 5, ey + m.y * 6 + m.x * 5) +
      "L" +
      pt(ex, ey) +
      "L" +
      pt(ex + m.x * 6 - m.y * 5, ey + m.y * 6 - m.x * 5),
  };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const along = ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y);
}

const turn = (a: Point, b: Point, p: Point) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const crosses = (a: Point, b: Point, p: Point, q: Point) =>
  turn(a, b, p) * turn(a, b, q) < 0 && turn(p, q, a) * turn(p, q, b) < 0;

const BEAM = 200;

/**
 * One tile stands for each step of a scenario: the set that keeps the path short, does not crowd two step numbers
 * and crosses itself least. A step with no feature on the map has no tile.
 */
export function scenarioStops(
  steps: readonly (readonly string[])[],
  centers: Readonly<Record<string, Point>>,
): (string | null)[] {
  interface Path {
    cost: number;
    ids: (string | null)[];
    at: Point[];
  }
  const roomy = steps.length > 4 ? 74 : 105;
  let beam: Path[] = [{ cost: 0, ids: [], at: [] }];
  for (const step of steps) {
    const known = step.filter((id) => centers[id]);
    if (!known.length) {
      beam = beam.map((path) => ({ ...path, ids: [...path.ids, null] }));
      continue;
    }
    const next: Path[] = [];
    for (const path of beam) {
      const last = path.at[path.at.length - 1];
      for (const id of known) {
        const q = centers[id]!;
        let cost = path.cost;
        if (last) {
          const step = distance(last, q);
          cost += step + Math.max(0, roomy - step) * 12;
          for (let i = 0; i < path.at.length - 1; i++) {
            const a = path.at[i]!;
            const b = path.at[i + 1]!;
            cost += Math.max(0, 74 - distance(a, q)) * 20;
            if (distanceToSegment(a, last, q) < 30) cost += 260;
            if (distanceToSegment(q, a, b) < 30) cost += 260;
            if (i < path.at.length - 2 && crosses(a, b, last, q)) cost += 260;
          }
        }
        next.push({ cost, ids: [...path.ids, id], at: [...path.at, q] });
      }
    }
    beam = next.sort((a, b) => a.cost - b.cost).slice(0, BEAM);
  }
  return beam[0]!.ids;
}

/** Join the marks of a scenario in order, never leaving and entering a mark on the same side twice. */
export function scenarioPath(
  points: readonly Point[],
  radius: number,
): { line: string; head: string } {
  const taken: number[][] = points.map(() => []);
  let line = "";
  let head = "";
  for (let i = 1; i < points.length; i++) {
    const curve = tileCurve(
      points[i - 1]!,
      points[i]!,
      radius,
      taken[i - 1],
      taken[i],
    );
    taken[i - 1]!.push(curve.from);
    taken[i]!.push(curve.to);
    line += curve.line;
    head += curve.head;
  }
  return { line, head };
}
