export type WorkspaceLinkLayer =
  | "flow"
  | "decision"
  | "screen"
  | "needs"
  | "related";

export interface WorkspaceAreaLink {
  a: string;
  b: string;
  layer: WorkspaceLinkLayer;
  dir: boolean;
}

export interface WorkspaceAreaEdgeProjection {
  sourceArea: string;
  targetArea: string;
  layer: WorkspaceLinkLayer;
  count: number;
  weight: number;
  directed: boolean;
  label: string;
}

/** Aggregate visible feature links across area boundaries. */
export function workspaceAreaEdges(
  links: readonly WorkspaceAreaLink[],
  areaFor: (id: string) => string,
  showAll: boolean,
  hasActiveFlow: boolean,
  translate: (text: string) => string,
): WorkspaceAreaEdgeProjection[] {
  if (!showAll && !hasActiveFlow) return [];
  const names: Record<WorkspaceLinkLayer, readonly [string, string]> = {
    flow: ["flow link", "flow links"],
    decision: ["decision", "decisions"],
    screen: ["screen link", "screen links"],
    needs: ["need", "needs"],
    related: ["link", "links"],
  };
  type Group = {
    layer: WorkspaceLinkLayer;
    a: string;
    b: string;
    n: number;
    balance: number;
  };
  const pairs = new Map<string, Group>();
  links.forEach((edge) => {
    if (!showAll && edge.layer !== "flow") return;
    const a = areaFor(edge.a);
    const b = areaFor(edge.b);
    if (a === b) return;
    const ends = [a, b].sort();
    const key = edge.layer + "\n" + ends.join("\n");
    if (!pairs.has(key)) {
      pairs.set(key, {
        layer: edge.layer,
        a: ends[0]!,
        b: ends[1]!,
        n: 0,
        balance: 0,
      });
    }
    const pair = pairs.get(key)!;
    pair.n++;
    if (edge.dir) pair.balance += a === pair.a ? 1 : -1;
  });
  const values = Array.from(pairs.values());
  const max = values.reduce((maximum, pair) => Math.max(maximum, pair.n), 1);
  return values.map((pair) => {
    const reverse = pair.balance < 0;
    const label = translate(
      pair.n + " " + names[pair.layer][pair.n === 1 ? 0 : 1],
    );
    return {
      sourceArea: reverse ? pair.b : pair.a,
      targetArea: reverse ? pair.a : pair.b,
      layer: pair.layer,
      count: pair.n,
      weight: pair.n / max,
      directed: Math.abs(pair.balance) === pair.n,
      label,
    };
  });
}
