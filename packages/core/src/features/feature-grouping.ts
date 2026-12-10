export interface OrderedRowGroup<T> {
  key: string;
  rows: T[];
}

/** Group already-ordered rows using the caller's explicit group order. */
export function groupRowsByOrder<T>(
  rows: readonly T[],
  groupOrder: readonly string[],
  groupKey: (row: T) => string,
): OrderedRowGroup<T>[] {
  return groupOrder
    .map((key) => ({
      key,
      rows: rows.filter((row) => groupKey(row) === key),
    }))
    .filter((group) => group.rows.length > 0);
}
