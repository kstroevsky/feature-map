import type { WorkspaceLayoutResult } from "./layout";

export interface WorkspacePlacementFeatureInput {
  status: string;
}

export interface WorkspacePlacementAreaInput {
  area: string;
  features: readonly WorkspacePlacementFeatureInput[];
}

export interface WorkspacePlacementNodeInput {
  id: string;
  area: string;
  kind: "glyph" | "territory";
}

export interface WorkspacePlacementOptions {
  layout: WorkspaceLayoutResult;
  areas: readonly WorkspacePlacementAreaInput[];
  manualPositions?: Readonly<Record<string, [number, number]>>;
  nodes: readonly WorkspacePlacementNodeInput[];
}

export type WorkspacePlacementNodeProjection =
  | {
      id: string;
      kind: "glyph";
      size: number;
    }
  | {
      id: string;
      kind: "territory";
      width: number;
      height: number;
    };

export interface WorkspacePlacementAreaBounds {
  area: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  featureCount: number;
  approvedCount: number;
}

export interface WorkspacePlacementResult {
  positions: Record<string, [number, number]>;
  nodes: WorkspacePlacementNodeProjection[];
  boxes: WorkspacePlacementAreaBounds[];
}

/** Project layout results into feature, glyph, and territory placement data. */
export function projectWorkspacePlacement(
  options: WorkspacePlacementOptions,
): WorkspacePlacementResult {
  const positions = Object.fromEntries(
    Object.entries(options.layout.positions),
  );
  Object.keys(options.manualPositions ?? {}).forEach((id) => {
    if (Object.hasOwn(positions, id)) {
      positions[id] = options.manualPositions![id]!;
    }
  });

  const positionEntries = new Map(Object.entries(positions));
  const nodes = options.nodes.map((node): WorkspacePlacementNodeProjection => {
    const box = options.layout.boxes.find(
      (candidate) => candidate.area === node.area,
    )!;

    if (node.kind === "glyph") {
      const position: [number, number] = [box.x, box.y + 6];
      positionEntries.set(node.id, position);
      return {
        id: node.id,
        kind: "glyph",
        size: Math.round(
          Math.max(70, Math.min(220, Math.min(box.width, box.height) * 0.62)),
        ),
      };
    }

    const position: [number, number] = [box.x, box.y];
    positionEntries.set(node.id, position);
    return {
      id: node.id,
      kind: "territory",
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  });

  const boxes = options.layout.boxes.map((box) => {
    const area = options.areas.find(
      (candidate) => candidate.area === box.area,
    )!;
    return {
      area: box.area,
      x1: box.x - box.width / 2,
      y1: box.y - box.height / 2,
      x2: box.x + box.width / 2,
      y2: box.y + box.height / 2,
      featureCount: area.features.length,
      approvedCount: area.features.filter(
        (feature) => feature.status === "approved",
      ).length,
    };
  });

  return { positions: Object.fromEntries(positionEntries), nodes, boxes };
}
