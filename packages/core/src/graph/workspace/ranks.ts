import type { FeatureLink } from "../relationships";

export interface DirectedFeatureEdge {
  a: string;
  b: string;
}

export interface WorkspaceRankFeature {
  id: string;
  links?: readonly FeatureLink[];
}

/** Combine flow transitions and incoming "needs" links for hierarchy ranking. */
export function buildWorkspaceRankEdges(
  flowEdges: readonly DirectedFeatureEdge[],
  features: readonly WorkspaceRankFeature[],
): DirectedFeatureEdge[] {
  const edges = flowEdges.map(({ a, b }) => ({ a, b }));

  features.forEach(({ id, links }) => {
    links?.forEach(({ to, kind }) => {
      if (kind === "needs") edges.push({ a: to, b: id });
    });
  });

  return edges;
}

/** Compact topological lanes for flow order and feature prerequisites. */
export function workspaceRanks(
  ids: readonly string[],
  edges: readonly DirectedFeatureEdge[],
): Record<string, number> {
  const included: Record<string, number> = {};
  const predecessors: Record<string, string[]> = {};
  const successors: Record<string, string[]> = {};
  const inDegree: Record<string, number> = {};
  const ranks: Record<string, number> = {};
  ids.forEach((id) => {
    included[id] = 1;
    predecessors[id] = [];
    successors[id] = [];
    inDegree[id] = 0;
    ranks[id] = 0;
  });

  const seen: Record<string, number> = {};
  edges.forEach(({ a, b }) => {
    const key = a + ">" + b;
    if (a === b || !included[a] || !included[b] || seen[key]) return;
    seen[key] = 1;
    successors[a]!.push(b);
    predecessors[b]!.push(a);
    inDegree[b]!++;
  });

  const queue = ids.filter((id) => !inDegree[id]);
  const done: Record<string, number> = {};
  while (queue.length) {
    const id = queue.shift()!;
    done[id] = 1;
    successors[id]!.forEach((next) => {
      ranks[next] = Math.max(ranks[next]!, ranks[id]! + 1);
      if (--inDegree[next]! === 0) queue.push(next);
    });
  }
  ids.forEach((id) => {
    if (!done[id]) {
      ranks[id] = predecessors[id]!.reduce(
        (maximum, predecessor) =>
          done[predecessor]
            ? Math.max(maximum, ranks[predecessor]! + 1)
            : maximum,
        0,
      );
    }
  });

  const used = Array.from(new Set(ids.map((id) => ranks[id]!))).sort(
    (a, b) => a - b,
  );
  const compact = new Map(used.map((rank, index) => [rank, index]));
  ids.forEach((id) => {
    ranks[id] = compact.get(ranks[id]!)!;
  });
  return ranks;
}
