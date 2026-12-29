export type WorkspaceRelationshipLayer =
  | "flow"
  | "decision"
  | "screen"
  | "needs"
  | "related";

export interface WorkspaceDecisionGroup {
  ids: readonly string[];
  t: string;
}

export interface WorkspaceRelationshipReason {
  flow?: string;
  s?: string;
  g?: WorkspaceDecisionGroup;
  board?: string;
}

export interface WorkspaceRelationship {
  layer: WorkspaceRelationshipLayer;
  a: string;
  b: string;
  dir: boolean;
  why: WorkspaceRelationshipReason[];
}

/** Project the visible feature relationships, preserving every reason for a pair. */
export function projectWorkspaceRelationships(
  shown: readonly { id: string }[],
  flows: readonly { a: string; b: string; group: string; s: string }[],
  decisionGroups: readonly WorkspaceDecisionGroup[],
  features: readonly { id: string }[],
  linksFor: (id: string) => readonly { to: string; kind: string }[],
): WorkspaceRelationship[] {
  const visible: Record<string, number> = {};
  shown.forEach((row) => {
    visible[row.id] = 1;
  });
  const raw: WorkspaceRelationship[] = [];
  const add = (
    layer: WorkspaceRelationshipLayer,
    a: string,
    b: string,
    dir: boolean,
    reason: WorkspaceRelationshipReason,
  ) => {
    if (!visible[a] || !visible[b] || a === b) return;
    let source = a;
    let target = b;
    if (!dir && source > target) {
      source = b;
      target = a;
    }
    raw.push({ layer, a: source, b: target, dir, why: [reason] });
  };

  flows.forEach((edge) =>
    add("flow", edge.a, edge.b, true, { flow: edge.group, s: edge.s }),
  );
  decisionGroups.forEach((group) => {
    for (let i = 0; i < group.ids.length; i++) {
      for (let j = i + 1; j < group.ids.length; j++) {
        add("decision", group.ids[i]!, group.ids[j]!, false, { g: group });
      }
    }
  });
  features.forEach((feature) => {
    linksFor(feature.id).forEach((link) =>
      add(
        link.kind === "needs" ? "needs" : "related",
        feature.id,
        link.to,
        link.kind === "needs",
        {},
      ),
    );
  });

  const byKey: Record<string, WorkspaceRelationship> = {};
  const projected: WorkspaceRelationship[] = [];
  raw.forEach((edge) => {
    const key = edge.layer + "|" + edge.a + "|" + edge.b;
    if (!byKey[key]) {
      byKey[key] = { ...edge, why: [] };
      projected.push(byKey[key]);
    }
    byKey[key]!.why.push(...edge.why);
  });
  return projected;
}
