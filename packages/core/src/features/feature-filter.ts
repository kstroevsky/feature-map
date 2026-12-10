export interface SearchRow {
  id: string;
  kind: string;
  name: string;
  desc: string;
  area: string;
  src: string;
  pnote: string;
  boardIds: string[];
}

export interface Facet<T> {
  k: string;
  get: (row: T) => string[];
}

export interface FilterState {
  includeSuggestions: boolean;
  selected: Record<string, string[]>;
  source: string;
  onlyIds: string[] | null;
  query: string;
  note: string;
}

export function matchesRow<T extends SearchRow>(
  row: T,
  facets: readonly Facet<T>[],
  filters: FilterState,
  skip?: string,
): boolean {
  if (row.kind === "add" && !filters.includeSuggestions) return false;
  for (const facet of facets) {
    if (facet.k === skip) continue;
    const selected = filters.selected[facet.k] ?? [];
    if (
      selected.length &&
      !facet.get(row).some((value) => selected.includes(value))
    )
      return false;
  }
  if (filters.source && !row.boardIds.includes(filters.source)) return false;
  if (filters.onlyIds && !filters.onlyIds.includes(row.id)) return false;
  if (filters.query) {
    const haystack = (
      row.name +
      " " +
      row.desc +
      " " +
      row.area +
      " " +
      row.src +
      " " +
      row.pnote +
      " " +
      filters.note +
      " " +
      row.id
    ).toLowerCase();
    const words = filters.query.split(/\s+/).filter(Boolean);
    for (const word of words) if (!haystack.includes(word)) return false;
  }
  return true;
}

/** Count one facet's values after applying every other active filter. */
export function countFacetValues<T extends SearchRow>(
  rows: readonly T[],
  facets: readonly Facet<T>[],
  facet: Facet<T>,
  filters: FilterState,
  noteForRow: (row: T) => string = () => filters.note,
): Readonly<Record<string, number>> {
  const counts = Object.create(null) as Record<string, number>;

  for (const row of rows) {
    if (
      !matchesRow(row, facets, { ...filters, note: noteForRow(row) }, facet.k)
    )
      continue;

    for (const value of new Set(facet.get(row))) {
      counts[value] = (counts[value] ?? 0) + 1;
    }
  }

  return counts;
}

export function compareKeys(
  left: Array<string | number>,
  right: Array<string | number>,
): number {
  for (let index = 0; index < left.length; index++) {
    if (left[index]! < right[index]!) return -1;
    if (left[index]! > right[index]!) return 1;
  }
  return 0;
}

export function sorted<T>(
  rows: T[],
  getKey: (row: T) => Array<string | number>,
  direction: number,
): T[] {
  return rows
    .slice()
    .sort((a, b) => compareKeys(getKey(a), getKey(b)) * direction);
}
