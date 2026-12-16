export interface WorkspaceG6FeatureProjection {
  id: string;
  name: string;
  status: string;
  setBy: boolean;
  calls: number;
  quality: boolean;
  isNew: boolean;
  degree: number;
  listPosition: number;
  highlighted: boolean;
  flowSteps: readonly number[];
}

export interface WorkspaceG6AreaProjection {
  area: string;
  features: readonly WorkspaceG6FeatureProjection[];
  count: number;
  statusCounts: Record<string, number>;
  approvedCount: number;
  highlightedCount: number;
  selectedCount: number;
}

export interface WorkspaceG6NodeProjection {
  highlighting: boolean;
  areas: readonly WorkspaceG6AreaProjection[];
}

export interface WorkspaceG6RelationshipProjection {
  layer: string;
  a: string;
  b: string;
  dir: boolean;
  why: readonly unknown[];
}

export interface WorkspaceG6AreaEdgeProjection {
  sourceArea: string;
  targetArea: string;
  layer: string;
  count: number;
  weight: number;
  directed: boolean;
  label: string;
}

export interface WorkspaceG6SceneNode {
  id: string;
  data: Record<string, unknown>;
  style?: Record<string, unknown>;
}

export interface WorkspaceG6SceneEdge {
  id: string;
  source: string;
  target: string;
  data: Record<string, unknown>;
}

export interface WorkspaceG6SceneAreaGroup {
  area: string;
  feats: WorkspaceG6SceneNode[];
}

export interface WorkspaceG6LayoutFeature {
  id: string;
  featureId: string;
  status: string;
}

export interface WorkspaceG6LayoutArea {
  area: string;
  features: WorkspaceG6LayoutFeature[];
}

export interface WorkspaceG6PlacementNodeInput {
  id: string;
  area: string;
  kind: "glyph" | "territory";
}

export interface WorkspaceG6Scene {
  nodes: WorkspaceG6SceneNode[];
  edges: WorkspaceG6SceneEdge[];
  combos: unknown[];
  areas: WorkspaceG6SceneAreaGroup[];
  layoutAreas: WorkspaceG6LayoutArea[];
  placementNodes: WorkspaceG6PlacementNodeInput[];
}

export type WorkspaceG6PlacementNode =
  | { id: string; kind: "glyph"; size: number }
  | { id: string; kind: "territory"; width: number; height: number };

export interface WorkspaceG6PlacementAreaBounds {
  area: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  featureCount: number;
  approvedCount: number;
}

export interface WorkspaceG6Placement {
  positions: Record<string, [number, number]>;
  nodes: readonly WorkspaceG6PlacementNode[];
  boxes: readonly WorkspaceG6PlacementAreaBounds[];
}

export interface WorkspaceG6AreaBox {
  a: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  n: number;
  ok: number;
  features: WorkspaceG6SceneNode[];
}

export interface WorkspaceG6SceneOptions {
  projection: WorkspaceG6NodeProjection;
  relationships: readonly WorkspaceG6RelationshipProjection[];
  areaEdges: readonly WorkspaceG6AreaEdgeProjection[];
  getRelationshipLabel(relationship: WorkspaceG6RelationshipProjection): string;
}

/** Map renderer-independent Workspace projections into the G6 scene format. */
export function createWorkspaceG6Scene(
  options: WorkspaceG6SceneOptions,
): WorkspaceG6Scene {
  const nodes: WorkspaceG6SceneNode[] = [];
  const areas: WorkspaceG6SceneAreaGroup[] = [];
  const layoutAreas: WorkspaceG6LayoutArea[] = [];

  options.projection.areas.forEach((area) => {
    nodes.push({
      id: `a:${area.area}`,
      data: {
        kind: "glyph",
        area: area.area,
        n: area.count,
        mix: area.statusCounts,
        ok: area.approvedCount,
        lit: area.highlightedCount,
        on: options.projection.highlighting,
        size: 80,
        sel: area.selectedCount,
      },
    });

    const group: WorkspaceG6SceneAreaGroup = { area: area.area, feats: [] };
    const layoutArea: WorkspaceG6LayoutArea = {
      area: area.area,
      features: [],
    };
    area.features.forEach((feature) => {
      const node: WorkspaceG6SceneNode = {
        id: `f:${feature.id}`,
        data: {
          kind: "feat",
          fid: feature.id,
          st: feature.status,
          by: feature.setBy,
          name: feature.name,
          deg: feature.degree,
          calls: feature.calls,
          q: feature.quality,
          pos: feature.listPosition,
          lit: feature.highlighted,
          nw: feature.isNew,
          flowSteps: feature.flowSteps,
        },
      };
      nodes.push(node);
      group.feats.push(node);
      layoutArea.features.push({
        id: node.id,
        featureId: feature.id,
        status: feature.status,
      });
    });
    areas.push(group);
    layoutAreas.push(layoutArea);
  });

  const edges: WorkspaceG6SceneEdge[] = options.relationships.map(
    (relationship) => ({
      id: `e:${relationship.layer}:${relationship.a}>${relationship.b}`,
      source: `f:${relationship.a}`,
      target: `f:${relationship.b}`,
      data: {
        kind: "rel",
        layer: relationship.layer,
        dir: relationship.dir,
        why: relationship.why,
        label: options.getRelationshipLabel(relationship),
      },
    }),
  );

  options.areaEdges.forEach((edge) => {
    const [areaA, areaB] = [edge.sourceArea, edge.targetArea].sort();
    edges.push({
      id: `ae:${edge.layer}:${areaA}>${areaB}`,
      source: `a:${edge.sourceArea}`,
      target: `a:${edge.targetArea}`,
      data: {
        kind: "area",
        layer: edge.layer,
        n: edge.count,
        w: edge.weight,
        dir: edge.directed,
        label: edge.label,
      },
    });
  });

  const placementNodes = nodes.flatMap((node) => {
    if (node.data.kind !== "glyph" && node.data.kind !== "terr") return [];
    return [
      {
        id: node.id,
        area: String(node.data.area || ""),
        kind:
          node.data.kind === "terr"
            ? ("territory" as const)
            : ("glyph" as const),
      },
    ];
  });

  return { nodes, edges, combos: [], areas, layoutAreas, placementNodes };
}

/** Apply core placement results to G6 nodes and prepare the territory underlay data. */
export function applyWorkspaceG6Placement(
  scene: WorkspaceG6Scene,
  placement: WorkspaceG6Placement,
): WorkspaceG6AreaBox[] {
  const nodePlacements = new Map(
    placement.nodes.map((node) => [node.id, node]),
  );

  scene.nodes.forEach((node) => {
    const geometry = nodePlacements.get(node.id);
    if (geometry?.kind === "glyph") node.data.size = geometry.size;
    if (geometry?.kind === "territory") {
      node.data.w = geometry.width;
      node.data.h = geometry.height;
    }
    const position = placement.positions[node.id];
    if (position) {
      node.style = Object.assign({}, node.style, {
        x: position[0],
        y: position[1],
      });
    }
  });

  const areas = new Map(scene.areas.map((area) => [area.area, area]));
  return placement.boxes.map((box) => ({
    a: box.area,
    x1: box.x1,
    y1: box.y1,
    x2: box.x2,
    y2: box.y2,
    n: box.featureCount,
    ok: box.approvedCount,
    features: areas.get(box.area)?.feats || [],
  }));
}
