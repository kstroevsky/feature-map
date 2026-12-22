import { minimumSpanningTree, type Point } from "../minimum-spanning-tree";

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

export interface WorkspaceRelationshipLabelOptions {
  activeFlow: boolean;
  flowTitleFor: (flowId: string) => string | undefined;
  translate: (text: string) => string;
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

/** Apply layer and active-flow visibility, then derive optional screen paths. */
export function visibleWorkspaceRelationships(
  relationships: readonly WorkspaceRelationship[],
  shown: readonly { id: string }[],
  layers: Readonly<Record<string, boolean>>,
  activeFlowId: string | null,
  screenLines: boolean,
  screenGroups: readonly { ids: readonly string[]; t: string }[],
  positions: Record<string, Point>,
): WorkspaceRelationship[] {
  const links: WorkspaceRelationship[] = [];
  relationships.forEach((edge) => {
    if (!layers[edge.layer]) return;
    const why =
      activeFlowId && edge.layer === "flow"
        ? edge.why.filter((reason) => reason.flow === activeFlowId)
        : edge.why;
    if (why.length) links.push({ ...edge, why });
  });

  if (layers.screen && screenLines) {
    const valid = new Set(shown.map((row) => row.id));
    const pairs = new Map<string, WorkspaceRelationship>();
    screenGroups.forEach((board) => {
      const ids = board.ids.filter((id) => valid.has(id));
      if (ids.length < 2) return;
      minimumSpanningTree(ids, positions).forEach((pair) => {
        pair.sort();
        const key = pair.join("|");
        if (!pairs.has(key)) {
          pairs.set(key, {
            layer: "screen",
            a: pair[0]!,
            b: pair[1]!,
            dir: false,
            why: [],
          });
        }
        pairs.get(key)!.why.push({ board: board.t });
      });
    });
    links.push(...pairs.values());
  }
  return links;
}

/** Project a visible relationship's reasons into its concise graph label. */
export function workspaceRelationshipLabel(
  relationship: Pick<WorkspaceRelationship, "layer" | "why">,
  options: WorkspaceRelationshipLabelOptions,
): string {
  const suffix =
    relationship.why.length > 1 ? " +" + (relationship.why.length - 1) : "";

  if (relationship.layer === "flow") {
    if (options.activeFlow) {
      const labels = new Set<string>();
      relationship.why.forEach(({ s }) => {
        if (s !== undefined) labels.add(s);
      });
      return Array.from(labels).join(" · ");
    }

    const flowId = relationship.why[0]?.flow;
    const title = flowId ? options.flowTitleFor(flowId) : undefined;
    return (title || "Flow") + suffix;
  }

  if (relationship.layer === "decision") {
    const title = relationship.why[0]?.g?.t || "";
    return (title.length > 34 ? title.slice(0, 33) + "…" : title) + suffix;
  }

  if (relationship.layer === "screen") {
    return (relationship.why[0]?.board || "") + suffix;
  }

  return options.translate(
    relationship.layer === "needs" ? "needs" : "related",
  );
}
