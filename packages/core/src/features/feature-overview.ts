export interface FeatureOverviewCategory {
  k: string;
  t: string;
  sw: string;
  s?: string;
}

export interface FeatureOverviewPhase {
  k: string;
  t: string;
  s?: string;
}

export interface FeatureOverviewRow {
  id: string;
  area: string;
  name: string;
  desc?: string | null;
  steps?: number;
  bound?: number;
  quality?: boolean;
}

export interface FeatureOverviewProjectionOptions<
  T extends FeatureOverviewRow,
> {
  rows: readonly T[];
  areaOrder: readonly string[];
  phases: readonly FeatureOverviewPhase[];
  currentPhase: string;
  categories: readonly FeatureOverviewCategory[];
  selectedCategory: string | null;
  filtersActive: boolean;
  matchesFilters: (row: T) => boolean;
  categoryOf: (row: T) => string;
  phaseOf: (row: T) => string;
  isExcluded: (row: T) => boolean;
  blockersOf: (row: T) => readonly string[] | null;
  isNew: (row: T) => boolean;
}

export interface FeatureOverviewFeature<T extends FeatureOverviewRow> {
  row: T;
  categoryKey: string;
  highlighted: boolean;
  isNew: boolean;
}

export interface FeatureOverviewCategorySummary {
  category: FeatureOverviewCategory;
  count: number;
}

export interface FeatureOverviewPhaseSummary {
  phase: FeatureOverviewPhase;
  count: number;
  categoryCounts: ReadonlyMap<string, number>;
  maxAreaCount: number;
}

export interface FeatureOverviewAreaCell<T extends FeatureOverviewRow> {
  phase: FeatureOverviewPhase;
  features: FeatureOverviewFeature<T>[];
}

export interface FeatureOverviewAreaSummary<T extends FeatureOverviewRow> {
  area: string;
  count: number;
  categoryCounts: ReadonlyMap<string, number>;
  cells: FeatureOverviewAreaCell<T>[];
}

export interface FeatureOverviewProjection<T extends FeatureOverviewRow> {
  totalCount: number;
  categories: FeatureOverviewCategorySummary[];
  phaseSummaries: FeatureOverviewPhaseSummary[];
  areas: FeatureOverviewAreaSummary<T>[];
  plannedPhaseCount: number;
  highlightedCount: number;
  highlightedRows: T[];
  currentPhaseCount: number;
  currentPhaseReadyCount: number;
  newCount: number;
}

interface MutablePhaseSummary {
  phase: FeatureOverviewPhase;
  count: number;
  categoryCounts: Map<string, number>;
  maxAreaCount: number;
}

interface MutableAreaCell<T extends FeatureOverviewRow> {
  phase: FeatureOverviewPhase;
  features: FeatureOverviewFeature<T>[];
}

interface MutableAreaSummary<T extends FeatureOverviewRow> {
  area: string;
  count: number;
  categoryCounts: Map<string, number>;
  cells: Map<string, MutableAreaCell<T>>;
}

function increment(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) || 0) + 1);
}

/** Derive the overview's counts, highlights, and ordered area/phase matrix. */
export function projectFeatureOverview<T extends FeatureOverviewRow>(
  options: FeatureOverviewProjectionOptions<T>,
): FeatureOverviewProjection<T> {
  const phases = options.phases.filter(
    (phase) =>
      phase.k !== "-" ||
      options.rows.some((row) => options.phaseOf(row) === "-"),
  );
  const phaseSummaries: MutablePhaseSummary[] = phases.map((phase) => ({
    phase,
    count: 0,
    categoryCounts: new Map(),
    maxAreaCount: 0,
  }));
  const phaseByKey = new Map(
    phaseSummaries.map((summary) => [summary.phase.k, summary]),
  );
  const areaByKey = new Map<string, MutableAreaSummary<T>>();

  for (const area of options.areaOrder) {
    const cells = new Map<string, MutableAreaCell<T>>();
    for (const phase of phases) {
      cells.set(phase.k, { phase, features: [] });
    }
    areaByKey.set(area, {
      area,
      count: 0,
      categoryCounts: new Map(),
      cells,
    });
  }

  const categoryCounts = new Map<string, number>();
  const highlightedRows: T[] = [];
  let highlightedCount = 0;
  let currentPhaseCount = 0;
  let currentPhaseReadyCount = 0;
  let newCount = 0;

  for (const row of options.rows) {
    const categoryKey = options.categoryOf(row);
    const phaseKey = options.phaseOf(row);
    const highlighted =
      (!options.filtersActive || options.matchesFilters(row)) &&
      (options.selectedCategory === null ||
        categoryKey === options.selectedCategory);
    const isNew = options.isNew(row);

    increment(categoryCounts, categoryKey);
    if (highlighted) {
      highlightedCount += 1;
      highlightedRows.push(row);
    }
    if (isNew) newCount += 1;

    if (phaseKey === options.currentPhase) {
      if (!options.isExcluded(row)) {
        currentPhaseCount += 1;
        const blockers = options.blockersOf(row);
        if (blockers !== null && blockers.length === 0) {
          currentPhaseReadyCount += 1;
        }
      }
    }

    const phaseSummary = phaseByKey.get(phaseKey);
    if (phaseSummary) {
      phaseSummary.count += 1;
      increment(phaseSummary.categoryCounts, categoryKey);
    }

    const areaSummary = areaByKey.get(row.area);
    if (!areaSummary) continue;

    areaSummary.count += 1;
    increment(areaSummary.categoryCounts, categoryKey);
    const cell = areaSummary.cells.get(phaseKey);
    if (cell) {
      cell.features.push({ row, categoryKey, highlighted, isNew });
    }
  }

  const areas = options.areaOrder
    .map((area) => areaByKey.get(area))
    .filter((area): area is MutableAreaSummary<T> => !!area && area.count > 0);

  for (const phaseSummary of phaseSummaries) {
    for (const area of areas) {
      phaseSummary.maxAreaCount = Math.max(
        phaseSummary.maxAreaCount,
        area.cells.get(phaseSummary.phase.k)?.features.length || 0,
      );
    }
  }

  return {
    totalCount: options.rows.length,
    categories: options.categories.map((category) => ({
      category,
      count: categoryCounts.get(category.k) || 0,
    })),
    phaseSummaries: phaseSummaries.map((summary) => ({
      phase: summary.phase,
      count: summary.count,
      categoryCounts: summary.categoryCounts,
      maxAreaCount: summary.maxAreaCount,
    })),
    areas: areas.map((area) => ({
      area: area.area,
      count: area.count,
      categoryCounts: area.categoryCounts,
      cells: phases.map((phase) => area.cells.get(phase.k)!),
    })),
    plannedPhaseCount: phases.filter((phase) => phase.k !== "-").length,
    highlightedCount,
    highlightedRows,
    currentPhaseCount,
    currentPhaseReadyCount,
    newCount,
  };
}

export interface FeatureOverviewTooltipCategory {
  title: string;
  swatch: string;
}

export interface FeatureOverviewTooltipProjection {
  name: string;
  meta: string;
  description: string;
  category: FeatureOverviewTooltipCategory;
  designCategory?: FeatureOverviewTooltipCategory;
  designDescription: string;
  priorityLabel?: string;
  blockers: string[];
  newReasons: string[];
}

export interface FeatureOverviewTooltipOptions<T extends FeatureOverviewRow> {
  row: T;
  encodingKey: string;
  categoryKey: string;
  categories: readonly FeatureOverviewCategory[];
  designCategoryKey: string;
  designCategories: readonly FeatureOverviewCategory[];
  phaseLabel: string;
  priorityLabel?: string;
  blockers: readonly string[] | null;
  blockerLabels: readonly { k: string; t: string }[];
  newReasons?: readonly string[];
}

function tooltipCategory(
  categories: readonly FeatureOverviewCategory[],
  key: string,
): FeatureOverviewTooltipCategory {
  const category = categories.find((item) => item.k === key);
  return {
    title: category?.t || "",
    swatch: category?.sw || "gray",
  };
}

/** Project feature metadata into tooltip content while leaving DOM rendering to the panel. */
export function projectFeatureOverviewTooltip<T extends FeatureOverviewRow>(
  options: FeatureOverviewTooltipOptions<T>,
): FeatureOverviewTooltipProjection {
  const row = options.row;
  const designDescription = row.steps
    ? row.steps + "-step walkthrough"
    : row.bound
      ? row.bound + " outlined"
      : row.quality
        ? "A quality, not a screen"
        : "Not on the design";

  return {
    name: row.name,
    meta: row.area + " · " + options.phaseLabel,
    description: row.desc || "",
    category: tooltipCategory(options.categories, options.categoryKey),
    ...(options.encodingKey !== "design"
      ? {
          designCategory: tooltipCategory(
            options.designCategories,
            options.designCategoryKey,
          ),
        }
      : {}),
    designDescription,
    ...(options.priorityLabel ? { priorityLabel: options.priorityLabel } : {}),
    blockers: (options.blockers || []).map(
      (key) => options.blockerLabels.find((label) => label.k === key)?.t || key,
    ),
    newReasons: [...(options.newReasons || [])],
  };
}
