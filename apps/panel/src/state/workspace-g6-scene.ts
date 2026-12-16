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

export interface WorkspaceG6Scene {
  nodes: WorkspaceG6SceneNode[];
  edges: WorkspaceG6SceneEdge[];
  combos: unknown[];
  areas: WorkspaceG6SceneAreaGroup[];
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
    });
    areas.push(group);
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

  return { nodes, edges, combos: [], areas };
}
