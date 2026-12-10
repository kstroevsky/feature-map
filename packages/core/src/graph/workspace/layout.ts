import { workspaceCluster } from "./cluster";

export interface WorkspaceLayoutFeature {
  id: string;
  rank?: number;
}

export interface WorkspaceLayoutArea {
  area: string;
  features: readonly WorkspaceLayoutFeature[];
}

export interface WorkspaceAreaFlowEdge {
  a: string;
  b: string;
}

export interface WorkspaceLayoutOptions {
  mode: "force" | "hierarchy";
  areas: readonly WorkspaceLayoutArea[];
  flowEdges?: readonly WorkspaceAreaFlowEdge[];
  savedAreaPositions?: Readonly<
    Record<string, readonly [number, number] | undefined>
  >;
  aspectRatio?: number;
  labelWidth: number;
}

export interface WorkspaceLayoutBox {
  area: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkspaceLayoutResult {
  positions: Record<string, [number, number]>;
  boxes: WorkspaceLayoutBox[];
}

interface PositionedArea extends WorkspaceLayoutBox {
  points: Array<[string, number, number]>;
}

const FEATURE_WIDTH = 152;
const FEATURE_HEIGHT = 84;
const HIERARCHY_COLUMNS = 3;
const AREA_GAP = 46;

/** Calculate workspace feature and area positions without changing application state. */
export function computeWorkspaceLayout(
  options: WorkspaceLayoutOptions,
): WorkspaceLayoutResult {
  return options.mode === "hierarchy"
    ? computeHierarchyLayout(options)
    : computeForceWorkspaceLayout(options);
}

function computeHierarchyLayout(
  options: WorkspaceLayoutOptions,
): WorkspaceLayoutResult {
  const positions = new Map<string, [number, number]>();
  const lanes = options.areas.map(({ area, features }) => {
    const rows = new Map<number, WorkspaceLayoutFeature[]>();
    features.forEach((feature) => {
      const rank = feature.rank ?? 0;
      const row = rows.get(rank) ?? [];
      row.push(feature);
      rows.set(rank, row);
    });

    const widthInColumns = Math.max(
      1,
      ...Array.from(rows.values(), (row) =>
        Math.min(HIERARCHY_COLUMNS, row.length),
      ),
    );
    const relativePositions: Array<[string, number, number]> = [];
    let height = 64;
    Array.from(rows.keys())
      .sort((a, b) => a - b)
      .forEach((rank) => {
        const row = rows.get(rank)!;
        row.forEach((feature, index) => {
          relativePositions.push([
            feature.id,
            FEATURE_WIDTH / 2 + (index % HIERARCHY_COLUMNS) * FEATURE_WIDTH,
            height + Math.floor(index / HIERARCHY_COLUMNS) * FEATURE_HEIGHT,
          ]);
        });
        height +=
          Math.ceil(row.length / HIERARCHY_COLUMNS) * FEATURE_HEIGHT + 14;
      });

    return {
      area,
      x: 0,
      y: 0,
      width: widthInColumns * FEATURE_WIDTH,
      height,
      relativePositions,
    };
  });

  const aspectRatio = Math.max(1, options.aspectRatio ?? 1.6);
  const occupiedArea = lanes.reduce(
    (total, lane) => total + (lane.width + 60) * (lane.height + 80),
    0,
  );
  const maximumWidth = Math.max(1, ...lanes.map((lane) => lane.width));
  const rowLimit = Math.max(
    maximumWidth,
    Math.sqrt(occupiedArea * aspectRatio),
  );

  let x = 0;
  let rowY = 0;
  let rowHeight = 0;
  lanes.forEach((lane) => {
    if (x > 0 && x + lane.width > rowLimit) {
      x = 0;
      rowY += rowHeight + 90;
      rowHeight = 0;
    }
    lane.x = x + lane.width / 2;
    lane.y = rowY + lane.height / 2;
    lane.relativePositions.forEach(([id, relativeX, relativeY]) => {
      positions.set(id, [x + relativeX, rowY + relativeY]);
    });
    x += lane.width + 60;
    rowHeight = Math.max(rowHeight, lane.height);
  });

  return {
    positions: Object.fromEntries(positions),
    boxes: lanes.map(({ area, x: centerX, y: centerY, width, height }) => ({
      area,
      x: centerX,
      y: centerY,
      width,
      height,
    })),
  };
}

function computeForceWorkspaceLayout(
  options: WorkspaceLayoutOptions,
): WorkspaceLayoutResult {
  const areas: PositionedArea[] = options.areas.map(({ area, features }) => {
    const cluster = features.length
      ? workspaceCluster(
          features.map(({ id }) => ({ id })),
          options.labelWidth,
        )
      : { w: 140, h: 128, points: [] };
    return {
      area,
      x: 0,
      y: 0,
      width: cluster.w,
      height: cluster.h,
      points: cluster.points,
    };
  });
  const byArea = new Map(areas.map((area) => [area.area, area]));
  const weights = new Map<string, { a: string; b: string; weight: number }>();

  options.flowEdges?.forEach(({ a, b }) => {
    if (a === b || !byArea.has(a) || !byArea.has(b)) return;
    const left = a < b ? a : b;
    const right = a < b ? b : a;
    const key = JSON.stringify([left, right]);
    const pair = weights.get(key);
    if (pair) pair.weight++;
    else weights.set(key, { a: left, b: right, weight: 1 });
  });

  const maximumWeight = Math.max(
    1,
    ...Array.from(weights.values(), (pair) => pair.weight),
  );
  const links = Array.from(weights.values()).map((pair) => ({
    a: byArea.get(pair.a)!,
    b: byArea.get(pair.b)!,
    weight: pair.weight / maximumWeight,
  }));

  areas.forEach((area, index) => {
    const saved = options.savedAreaPositions?.[area.area];
    if (saved && Number.isFinite(saved[0]) && Number.isFinite(saved[1])) {
      area.x = saved[0];
      area.y = saved[1];
      return;
    }
    const angle = index * 2.399963;
    const radius = 130 * Math.sqrt(index + 0.5);
    area.x = Math.cos(angle) * radius * 1.5;
    area.y = Math.sin(angle) * radius;
  });

  for (let iteration = 0; iteration < 260; iteration++) {
    const alpha = 1 - iteration / 260;
    areas.forEach((area) => {
      area.x -= area.x * 0.006 * alpha;
      area.y -= area.y * 0.014 * alpha;
    });
    links.forEach((link) => {
      const dx = link.b.x - link.a.x;
      const dy = link.b.y - link.a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const desired = (link.a.width + link.b.width) / 2 + AREA_GAP * 2;
      if (distance <= desired) return;
      const movement =
        ((distance - desired) * 0.015 * link.weight * alpha) / distance;
      link.a.x += dx * movement;
      link.a.y += dy * movement;
      link.b.x -= dx * movement;
      link.b.y -= dy * movement;
    });

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < areas.length; i++) {
        for (let j = i + 1; j < areas.length; j++) {
          const a = areas[i]!;
          const b = areas[j]!;
          const overlapX =
            (a.width + b.width) / 2 + AREA_GAP - Math.abs(a.x - b.x);
          const overlapY =
            (a.height + b.height) / 2 + AREA_GAP - Math.abs(a.y - b.y);
          if (overlapX <= 0 || overlapY <= 0) continue;
          if (overlapX < overlapY * 1.8) {
            const direction = a.x < b.x ? -1 : 1;
            a.x += (direction * overlapX) / 2;
            b.x -= (direction * overlapX) / 2;
          } else {
            const direction = a.y < b.y ? -1 : 1;
            a.y += (direction * overlapY) / 2;
            b.y -= (direction * overlapY) / 2;
          }
        }
      }
    }
  }

  const positions = new Map<string, [number, number]>();
  areas.forEach((area) => {
    area.points.forEach(([id, relativeX, relativeY]) => {
      positions.set(id, [area.x + relativeX, area.y + relativeY]);
    });
  });

  return {
    positions: Object.fromEntries(positions),
    boxes: areas.map(({ area, x, y, width, height }) => ({
      area,
      x,
      y,
      width,
      height,
    })),
  };
}
