export type WorkspacePoint = readonly [number, number];
export type WorkspaceBounds = readonly [number, number, number, number];

export const WORKSPACE_MICRO_THRESHOLD = 0.744;

export type WorkspaceLevel = "macro" | "micro";

export interface WorkspaceLevelTransition {
  readonly level: WorkspaceLevel;
  readonly hideNodeIds: readonly string[];
  readonly showNodeIds: readonly string[];
}

/** Resolve the workspace's semantic zoom level at the legacy inclusive threshold. */
export function workspaceLevelForZoom(zoom: number): WorkspaceLevel {
  return zoom >= WORKSPACE_MICRO_THRESHOLD ? "micro" : "macro";
}

/** Plan the node visibility change while leaving graph rendering to the panel. */
export function planWorkspaceLevelTransition(
  level: WorkspaceLevel,
  currentLevel: WorkspaceLevel | null | undefined,
  nodeIds: readonly string[],
): WorkspaceLevelTransition | null {
  if (level === currentLevel) return null;

  const featureIds: string[] = [];
  const areaIds: string[] = [];
  for (const id of nodeIds) {
    if (id.slice(0, 2) === "f:" && id.slice(2)) featureIds.push(id);
    else if (id.slice(0, 2) === "a:") areaIds.push(id);
  }

  return level === "micro"
    ? { level, hideNodeIds: areaIds, showNodeIds: featureIds }
    : { level, hideNodeIds: featureIds, showNodeIds: areaIds };
}

export interface WorkspaceOverviewHit {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface WorkspaceOverviewGridPoint extends WorkspaceOverviewHit {
  readonly cx: number;
  readonly cy: number;
  readonly dotRadius: number;
}

export interface WorkspaceNavigationPoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

const WORKSPACE_DIRECTIONS = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
} as const;

export type WorkspaceDirection = keyof typeof WORKSPACE_DIRECTIONS;

/** Preserve the legacy centered miniature grid and its stage-space hit targets. */
export function computeWorkspaceOverviewGrid(
  featureIds: readonly string[],
  centerX: number,
  centerY: number,
  diameter: number,
): WorkspaceOverviewGridPoint[] {
  const count = featureIds.length;
  if (count === 0) return [];

  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const step = 86 / Math.max(4, Math.hypot(columns, rows));
  const scale = diameter / 100;

  return featureIds.map((id, index) => {
    const row = Math.floor(index / columns);
    const itemsInRow = Math.min(columns, count - row * columns);
    const cx = ((index % columns) - (itemsInRow - 1) / 2) * step;
    const cy = (row - (rows - 1) / 2) * step;

    return {
      id,
      x: centerX + cx * scale,
      y: centerY + cy * scale,
      r: Math.max(2.5, Math.min(7, step * scale * 0.48)),
      cx,
      cy,
      dotRadius: step * 0.34,
    };
  });
}

/** Select the nearest overview target, retaining the first target on equal distances. */
export function findWorkspaceOverviewHit(
  x: number,
  y: number,
  hits: readonly WorkspaceOverviewHit[],
): string {
  let hit = "";
  let best = Infinity;
  for (const dot of hits) {
    const distance = Math.hypot(x - dot.x, y - dot.y);
    if (distance <= dot.r && distance < best) {
      best = distance;
      hit = dot.id;
    }
  }
  return hit;
}

/** Select the nearest forward node using the legacy directional-navigation score. */
export function findWorkspaceDirectionalTarget(
  current: WorkspaceNavigationPoint,
  candidates: readonly WorkspaceNavigationPoint[],
  direction: WorkspaceDirection,
): string | null {
  const [directionX, directionY] = WORKSPACE_DIRECTIONS[direction];
  let bestId: string | null = null;
  let bestScore = Infinity;

  for (const candidate of candidates) {
    if (candidate.id === current.id) continue;

    const dx = candidate.x - current.x;
    const dy = candidate.y - current.y;
    const forward = dx * directionX + dy * directionY;
    if (forward <= 1) continue;

    const crossAxis = Math.abs(dx * directionY - dy * directionX);
    const score = forward + crossAxis * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }

  return bestId;
}

export interface WorkspaceTerritoryBounds {
  readonly area: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** Return the first territory containing a point, including its boundary. */
export function findWorkspaceTerritoryAtPoint(
  x: number,
  y: number,
  territories: readonly WorkspaceTerritoryBounds[],
): string | null {
  for (const territory of territories) {
    if (
      x >= territory.x1 &&
      x <= territory.x2 &&
      y >= territory.y1 &&
      y <= territory.y2
    ) {
      return territory.area;
    }
  }

  return null;
}

/** Enclose feature centers with the legacy card clearances used when flying to a selection. */
export function workspaceFeatureBounds(
  ids: readonly string[],
  positions: Readonly<Record<string, WorkspacePoint>> | null | undefined,
): WorkspaceBounds | null {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const id of ids) {
    const point = positions?.["f:" + id];
    if (!point) continue;
    x1 = Math.min(x1, point[0] - 60);
    y1 = Math.min(y1, point[1] - 30);
    x2 = Math.max(x2, point[0] + 60);
    y2 = Math.max(y2, point[1] + 40);
  }
  return Number.isFinite(x1) ? [x1, y1, x2, y2] : null;
}

/** Preserve the original viewport clamping, including a key occupying part of its width. */
export function workspaceZoomForBounds(
  bounds: WorkspaceBounds,
  usableWidth: number,
  height: number,
  minZoom: number,
  maxZoom: number,
  padding: number,
): number {
  const [x1, y1, x2, y2] = bounds;
  return Math.max(
    minZoom,
    Math.min(
      maxZoom,
      Math.min(
        (usableWidth - 2 * padding) / Math.max(1, x2 - x1),
        (height - 2 * padding) / Math.max(1, y2 - y1),
      ),
    ),
  );
}

/** Ray-cast in client coordinates for the workspace's freehand lasso. */
export function workspacePointInPolygon(
  x: number,
  y: number,
  polygon: readonly WorkspacePoint[],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const current = polygon[i]!;
    const previous = polygon[j]!;
    if (
      current[1] > y !== previous[1] > y &&
      x <
        ((previous[0] - current[0]) * (y - current[1])) /
          (previous[1] - current[1]) +
          current[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}
