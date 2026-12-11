export interface DirectionalNavigationPoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

const DIRECTIONS = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
} as const;

export type DirectionalNavigationKey = keyof typeof DIRECTIONS;

/** Select the nearest forward node using the legacy directional-navigation score. */
export function findDirectionalTarget(
  current: DirectionalNavigationPoint,
  candidates: readonly DirectionalNavigationPoint[],
  direction: DirectionalNavigationKey,
): string | null {
  const [directionX, directionY] = DIRECTIONS[direction];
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
