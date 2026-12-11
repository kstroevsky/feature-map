import { describe, expect, it } from "vitest";
import {
  projectFeatureOverview,
  projectFeatureOverviewTooltip,
  type FeatureOverviewCategory,
  type FeatureOverviewPhase,
} from "./feature-overview";

interface Row {
  id: string;
  area: string;
  name: string;
  category: string;
  phase: string;
  excluded: boolean;
  blockers: string[] | null;
  matches: boolean;
  isNew: boolean;
}

const categories: FeatureOverviewCategory[] = [
  { k: "designed", t: "Designed", sw: "good" },
  { k: "todo", t: "To do", sw: "gray" },
];

const phases: FeatureOverviewPhase[] = [
  { k: "now", t: "Now" },
  { k: "later", t: "Later" },
  { k: "-", t: "Not phased" },
];

function project(rows: Row[]) {
  return projectFeatureOverview({
    rows,
    areaOrder: ["Product", "Research"],
    phases,
    currentPhase: "now",
    categories,
    selectedCategory: "designed",
    filtersActive: true,
    matchesFilters: (row) => row.matches,
    categoryOf: (row) => row.category,
    phaseOf: (row) => row.phase,
    isExcluded: (row) => row.excluded,
    blockersOf: (row) => row.blockers,
    isNew: (row) => row.isNew,
  });
}

describe("projectFeatureOverview", () => {
  it("projects ordered phase and area summaries with matching feature state", () => {
    const rows: Row[] = [
      {
        id: "ready",
        area: "Product",
        name: "Ready",
        category: "designed",
        phase: "now",
        excluded: false,
        blockers: [],
        matches: true,
        isNew: true,
      },
      {
        id: "excluded",
        area: "Product",
        name: "Excluded",
        category: "todo",
        phase: "now",
        excluded: true,
        blockers: [],
        matches: false,
        isNew: false,
      },
      {
        id: "blocked",
        area: "Research",
        name: "Blocked",
        category: "designed",
        phase: "later",
        excluded: false,
        blockers: ["open"],
        matches: true,
        isNew: false,
      },
      {
        id: "unphased",
        area: "Product",
        name: "Unphased",
        category: "todo",
        phase: "-",
        excluded: false,
        blockers: null,
        matches: false,
        isNew: true,
      },
    ];

    const overview = project(rows);

    expect(overview.totalCount).toBe(4);
    expect(overview.plannedPhaseCount).toBe(2);
    expect(overview.phaseSummaries.map((summary) => summary.phase.k)).toEqual([
      "now",
      "later",
      "-",
    ]);
    expect(
      overview.categories.map(({ category, count }) => [category.k, count]),
    ).toEqual([
      ["designed", 2],
      ["todo", 2],
    ]);
    expect(overview.highlightedCount).toBe(2);
    expect(overview.highlightedRows.map((row) => row.id)).toEqual([
      "ready",
      "blocked",
    ]);
    expect(overview.currentPhaseCount).toBe(1);
    expect(overview.currentPhaseReadyCount).toBe(1);
    expect(overview.newCount).toBe(2);

    expect(
      overview.phaseSummaries.map((summary) => [
        summary.phase.k,
        summary.count,
        summary.maxAreaCount,
        [...summary.categoryCounts],
      ]),
    ).toEqual([
      [
        "now",
        2,
        2,
        [
          ["designed", 1],
          ["todo", 1],
        ],
      ],
      ["later", 1, 1, [["designed", 1]]],
      ["-", 1, 1, [["todo", 1]]],
    ]);

    expect(
      overview.areas.map((area) => [
        area.area,
        area.count,
        area.cells.map((cell) => [
          cell.phase.k,
          cell.features.map((feature) => [
            feature.row.id,
            feature.categoryKey,
            feature.highlighted,
            feature.isNew,
          ]),
        ]),
      ]),
    ).toEqual([
      [
        "Product",
        3,
        [
          [
            "now",
            [
              ["ready", "designed", true, true],
              ["excluded", "todo", false, false],
            ],
          ],
          ["later", []],
          ["-", [["unphased", "todo", false, true]]],
        ],
      ],
      [
        "Research",
        1,
        [
          ["now", []],
          ["later", [["blocked", "designed", true, false]]],
          ["-", []],
        ],
      ],
    ]);
  });

  it("omits the not-phased column when no feature uses it", () => {
    const overview = project([
      {
        id: "one",
        area: "Product",
        name: "One",
        category: "designed",
        phase: "now",
        excluded: false,
        blockers: [],
        matches: true,
        isNew: false,
      },
    ]);

    expect(overview.phaseSummaries.map((summary) => summary.phase.k)).toEqual([
      "now",
      "later",
    ]);
    expect(overview.areas[0]!.cells.map((cell) => cell.phase.k)).toEqual([
      "now",
      "later",
    ]);
  });
});

describe("projectFeatureOverviewTooltip", () => {
  it("projects tooltip metadata and resolves known blocker labels", () => {
    const tooltip = projectFeatureOverviewTooltip({
      row: {
        id: "walkthrough",
        area: "Product",
        name: "Walkthrough",
        desc: "A guided flow",
        steps: 4,
      },
      encodingKey: "ready",
      categoryKey: "ready",
      categories: [{ k: "ready", t: "Ready", sw: "good" }],
      designCategoryKey: "none",
      designCategories: [{ k: "none", t: "Not drawn", sw: "hollow" }],
      phaseLabel: "Now",
      priorityLabel: "High",
      blockers: ["open", "custom"],
      blockerLabels: [{ k: "open", t: "Open question" }],
      newReasons: ["A new decision", "A changed description"],
    });

    expect(tooltip).toEqual({
      name: "Walkthrough",
      meta: "Product · Now",
      description: "A guided flow",
      category: { title: "Ready", swatch: "good" },
      designCategory: { title: "Not drawn", swatch: "hollow" },
      designDescription: "4-step walkthrough",
      priorityLabel: "High",
      blockers: ["Open question", "custom"],
      newReasons: ["A new decision", "A changed description"],
    });
  });

  it("omits the separate design category when design is the active encoding", () => {
    const tooltip = projectFeatureOverviewTooltip({
      row: {
        id: "quality",
        area: "Product",
        name: "Quality",
        quality: true,
      },
      encodingKey: "design",
      categoryKey: "quality",
      categories: [{ k: "quality", t: "Quality", sw: "quality" }],
      designCategoryKey: "quality",
      designCategories: [{ k: "quality", t: "Quality", sw: "quality" }],
      phaseLabel: "Later",
      blockers: null,
      blockerLabels: [],
    });

    expect(tooltip.designCategory).toBeUndefined();
    expect(tooltip.designDescription).toBe("A quality, not a screen");
    expect(tooltip.blockers).toEqual([]);
    expect(tooltip.newReasons).toEqual([]);
  });
});
