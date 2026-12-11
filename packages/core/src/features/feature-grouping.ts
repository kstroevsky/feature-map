export interface OrderedRowGroup<T> {
  key: string;
  rows: T[];
}

/** Group already-ordered rows using the caller's explicit group order. */
export function groupRowsByOrder<T>(
  rows: readonly T[],
  groupOrder: readonly string[],
  groupKey: (row: T) => string,
  includeEmpty = false,
): OrderedRowGroup<T>[] {
  const groups = groupOrder.map((key) => ({
    key,
    rows: rows.filter((row) => groupKey(row) === key),
  }));
  return includeEmpty
    ? groups
    : groups.filter((group) => group.rows.length > 0);
}
