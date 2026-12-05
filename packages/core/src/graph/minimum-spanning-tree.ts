export interface Point {
  x: number;
  y: number;
}

/** Connect a group with the same nearest-neighbor tie breaking as the legacy graph. */
export function minimumSpanningTree(
  ids: string[],
  positions: Record<string, Point>,
): Array<[string, string]> {
  const inTree: string[] = [ids[0]!];
  const remaining = ids.slice(1);
  const edges: Array<[string, string]> = [];

  while (remaining.length) {
    let best: { a: string; b: string; distance: number } | null = null;
    inTree.forEach((a) => {
      remaining.forEach((b) => {
        const distance = Math.hypot(
          positions[a]!.x - positions[b]!.x,
          positions[a]!.y - positions[b]!.y,
        );
        if (!best || distance < best.distance) {
          best = { a, b, distance };
        }
      });
    });
    const nearest = best! as { a: string; b: string; distance: number };
    edges.push([nearest.a, nearest.b]);
    inTree.push(nearest.b);
    remaining.splice(remaining.indexOf(nearest.b), 1);
  }
  return edges;
}
