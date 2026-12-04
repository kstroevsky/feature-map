export interface QueuedRow {
  id: string;
  i: number;
}

export interface RankOverride {
  rank?: unknown;
}

export function rankOf(override: RankOverride): number | null {
  const rank = override.rank;
  return typeof rank === "number" && Number.isFinite(rank) ? rank : null;
}

export function queue<T extends QueuedRow>(
  features: T[],
  overrides: Record<string, RankOverride>,
): T[] {
  return features
    .filter((row) => rankOf(overrides[row.id] || {}) != null)
    .sort(
      (a, b) =>
        rankOf(overrides[a.id] || {})! - rankOf(overrides[b.id] || {})! ||
        a.i - b.i,
    );
}

export function queuePos(id: string, rows: QueuedRow[]): number {
  const index = rows.findIndex((row) => row.id === id);
  return index < 0 ? 0 : index + 1;
}
