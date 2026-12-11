export interface FlowStep {
  n: number;
  features: string[];
}

export interface Flow {
  id: string;
  steps: FlowStep[];
}

export interface FeatureLink {
  to: string;
  kind: string;
}

export interface FeatureWithId {
  id: string;
}

/** Count unique directed pairs across visible relationship layers. */
export function relationshipDegree(
  relationships: ReadonlyArray<{ a: string; b: string }>,
): Record<string, number> {
  const degree = new Map<string, number>();
  const seen = new Set<string>();
  relationships.forEach((edge) => {
    const key = JSON.stringify([edge.a, edge.b]);
    if (seen.has(key)) return;
    seen.add(key);
    degree.set(edge.a, (degree.get(edge.a) || 0) + 1);
    degree.set(edge.b, (degree.get(edge.b) || 0) + 1);
  });
  return Object.fromEntries(degree);
}

/** Show other features on screens containing any of the selected features. */
export function screenMates(
  groups: ReadonlyArray<{ ids: readonly string[] }>,
  selected: readonly string[],
): Record<string, number> {
  const mates = new Set<string>();
  groups.forEach((group) => {
    if (selected.some((id) => group.ids.includes(id))) {
      group.ids.forEach((id) => {
        mates.add(id);
      });
    }
  });
  selected.forEach((id) => {
    mates.delete(id);
  });
  const result = Object.create(null) as Record<string, number>;
  mates.forEach((id) => {
    result[id] = 1;
  });
  return result;
}

export type RelationshipEdge =
  | {
      a: string;
      b: string;
      layer: "flows";
      group: string;
      s: string;
      dir: true;
    }
  | { a: string; b: string; layer: "links"; kind: string; dir: boolean };

export function flowEdges(
  flows: Flow[],
  isFeature: (id: string) => boolean,
): RelationshipEdge[] {
  const out: RelationshipEdge[] = [];
  const seen: Record<string, number> = {};
  flows.forEach((flow) => {
    for (let index = 0; index + 1 < flow.steps.length; index++) {
      const current = flow.steps[index]!;
      const next = flow.steps[index + 1]!;
      const a = current.features.filter(isFeature);
      const b = next.features.filter(isFeature);
      const label = "Step " + current.n + " → " + next.n;
      a.forEach((from) =>
        b.forEach((to) => {
          const key = flow.id + "|" + from + "|" + to;
          if (from === to || seen[key]) return;
          seen[key] = 1;
          out.push({
            a: from,
            b: to,
            layer: "flows",
            group: flow.id,
            s: label,
            dir: true,
          });
        }),
      );
    }
  });
  return out;
}

export function linkEdges(
  features: FeatureWithId[],
  overrides: Record<string, { links?: FeatureLink[] }>,
  isFeature: (id: string) => boolean,
): RelationshipEdge[] {
  const out: RelationshipEdge[] = [];
  features.forEach((feature) => {
    ((overrides[feature.id] || {}).links || []).forEach((link) => {
      if (isFeature(link.to) && link.to !== feature.id) {
        out.push({
          a: feature.id,
          b: link.to,
          layer: "links",
          kind: link.kind,
          dir: link.kind === "needs",
        });
      }
    });
  });
  return out;
}

export interface DecisionGroup {
  id: string;
  kind: "q" | "c" | "s";
  ids: string[];
  t: string;
}

export function decisionGroups(
  decisions: Array<{ id: string; features: string[]; question: string }>,
  conflicts: Array<{ id: string; features: string[]; title: string }>,
  suggestions: Array<{
    id: string;
    features: string[];
    title: string;
    kind: string;
  }>,
  isFeature: (id: string) => boolean,
): DecisionGroup[] {
  const out: DecisionGroup[] = [];
  decisions.forEach((decision) =>
    out.push({
      id: decision.id,
      kind: "q",
      ids: decision.features,
      t: decision.question,
    }),
  );
  conflicts.forEach((conflict) =>
    out.push({
      id: conflict.id,
      kind: "c",
      ids: conflict.features,
      t: conflict.title,
    }),
  );
  suggestions.forEach((suggestion) => {
    if (suggestion.kind === "improve")
      out.push({
        id: suggestion.id,
        kind: "s",
        ids: suggestion.features,
        t: suggestion.title,
      });
  });
  return out
    .map((group) => {
      const filtered = group.ids.filter(isFeature);
      return {
        ...group,
        ids: filtered.filter((id, index) => filtered.indexOf(id) === index),
      };
    })
    .filter((group) => group.ids.length > 1);
}

export interface ScreenGroup {
  id: string;
  canvas: string;
  board: string;
  ids: string[];
  t: string;
}

export function screenGroups(
  features: FeatureWithId[],
  bindings: Record<string, Array<{ canvas: string; board: string }>>,
  canvases: Array<{
    id: string;
    boards: Array<{ file: string; title: string }>;
  }>,
): ScreenGroup[] {
  const by: Record<string, Omit<ScreenGroup, "t">> = {};
  const order: string[] = [];
  features.forEach((feature) => {
    (bindings[feature.id] || []).forEach((binding) => {
      const key = binding.canvas + "\n" + binding.board;
      if (!by[key]) {
        by[key] = {
          id: key,
          canvas: binding.canvas,
          board: binding.board,
          ids: [],
        };
        order.push(key);
      }
      if (!by[key]!.ids.includes(feature.id)) by[key]!.ids.push(feature.id);
    });
  });
  return order
    .map((key) => {
      const group = by[key]!;
      const canvas = canvases.find((entry) => entry.id === group.canvas);
      const board =
        canvas && canvas.boards.find((entry) => entry.file === group.board);
      return { ...group, t: board ? board.title : group.board };
    })
    .filter((group) => group.ids.length > 1);
}
