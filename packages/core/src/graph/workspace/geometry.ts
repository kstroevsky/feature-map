export type WorkspacePoint = readonly [number, number];
export type WorkspaceBounds = readonly [number, number, number, number];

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
