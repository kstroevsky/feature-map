import { describe, expect, it } from "vitest";
import {
  WORKSPACE_MICRO_THRESHOLD,
  computeWorkspaceOverviewGrid,
  findWorkspaceDirectionalTarget,
  findWorkspaceOverviewHit,
  findWorkspaceTerritoryAtPoint,
  planWorkspaceLevelTransition,
  workspaceLevelForZoom,
  workspaceFeatureBounds,
  workspacePointInPolygon,
  workspaceZoomForBounds,
} from "./geometry";

describe("workspace overview geometry", () => {
  it("preserves centered grid positions for a single feature and uneven final rows", () => {
    const single = computeWorkspaceOverviewGrid(["only"], 10, 20, 100);
    expect(single).toMatchObject([
      { id: "only", x: 10, y: 20, r: 7, cx: 0, cy: 0 },
    ]);
    expect(single[0]?.dotRadius).toBeCloseTo(7.31);

    const grid = computeWorkspaceOverviewGrid(
      ["a", "b", "c", "d", "e"],
      100,
      200,
      100,
    );
    expect(grid.map(({ cx, cy }) => [cx, cy])).toEqual([
      [-21.5, -10.75],
      [0, -10.75],
      [21.5, -10.75],
      [-10.75, 10.75],
      [10.75, 10.75],
    ]);
    expect(grid.map(({ id, x, y, r }) => [id, x, y, r])).toEqual([
      ["a", 78.5, 189.25, 7],
      ["b", 100, 189.25, 7],
      ["c", 121.5, 189.25, 7],
      ["d", 89.25, 210.75, 7],
      ["e", 110.75, 210.75, 7],
    ]);
  });

  it("handles empty input, small and large areas, and prototype-like IDs", () => {
    expect(computeWorkspaceOverviewGrid([], 10, 20, 100)).toEqual([]);

    const small = computeWorkspaceOverviewGrid(["__proto__"], 10, 20, 1);
    expect(small[0]).toMatchObject({ x: 10, y: 20, r: 2.5 });

    const large = computeWorkspaceOverviewGrid(["constructor"], 10, 20, 2000);
    expect(large[0]).toMatchObject({ x: 10, y: 20, r: 7 });
    expect(small[0]?.id).toBe("__proto__");
    expect(large[0]?.id).toBe("constructor");
  });

  it("selects the nearest hit, includes the radius boundary, and keeps the first tie", () => {
    const hits = [
      { id: "first", x: 0, y: 0, r: 5 },
      { id: "nearest", x: 4, y: 0, r: 5 },
      { id: "outside", x: 20, y: 0, r: 5 },
    ];
    expect(findWorkspaceOverviewHit(3, 0, hits)).toBe("nearest");
    expect(findWorkspaceOverviewHit(5, 0, [hits[0]!])).toBe("first");
    expect(
      findWorkspaceOverviewHit(2, 0, [
        hits[0]!,
        { ...hits[0]!, id: "second", x: 4 },
      ]),
    ).toBe("first");
    expect(findWorkspaceOverviewHit(100, 100, hits)).toBe("");
    expect(findWorkspaceOverviewHit(0, 0, [])).toBe("");
    expect(
      findWorkspaceOverviewHit(0, 0, [{ id: "__proto__", x: 0, y: 0, r: 1 }]),
    ).toBe("__proto__");
  });
});

describe("workspace directional navigation", () => {
  const current = { id: "current", x: 0, y: 0 };

  it("selects the nearest forward node in each direction", () => {
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [{ id: "right", x: 5, y: 0 }],
        "ArrowRight",
      ),
    ).toBe("right");
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [{ id: "left", x: -5, y: 0 }],
        "ArrowLeft",
      ),
    ).toBe("left");
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [{ id: "down", x: 0, y: 5 }],
        "ArrowDown",
      ),
    ).toBe("down");
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [{ id: "up", x: 0, y: -5 }],
        "ArrowUp",
      ),
    ).toBe("up");
  });

  it("preserves the forward threshold, cross-axis penalty, and first tie", () => {
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [
          { id: "threshold", x: 1, y: 0 },
          { id: "straight", x: 10, y: 0 },
          { id: "diagonal", x: 9, y: 1 },
        ],
        "ArrowRight",
      ),
    ).toBe("straight");
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [
          { id: "first", x: 5, y: 0 },
          { id: "second", x: 5, y: 0 },
        ],
        "ArrowRight",
      ),
    ).toBe("first");
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [{ id: "near-threshold", x: 1.01, y: 0 }],
        "ArrowRight",
      ),
    ).toBe("near-threshold");
  });

  it("returns null when no node is forward and leaves candidates unchanged", () => {
    const candidates = [
      current,
      { id: "behind", x: -5, y: 0 },
      { id: "sideways", x: 0, y: 5 },
    ] as const;
    expect(
      findWorkspaceDirectionalTarget(current, candidates, "ArrowRight"),
    ).toBeNull();
    expect(candidates).toEqual([
      current,
      { id: "behind", x: -5, y: 0 },
      { id: "sideways", x: 0, y: 5 },
    ]);
    expect(
      findWorkspaceDirectionalTarget(
        current,
        [{ id: "__proto__", x: 2, y: 0 }],
        "ArrowRight",
      ),
    ).toBe("__proto__");
  });
});

describe("workspace territory hit testing", () => {
  const territories = [
    { area: "first", x1: 0, y1: 0, x2: 10, y2: 10 },
    { area: "second", x1: 8, y1: 8, x2: 20, y2: 20 },
  ];

  it("returns the first containing territory and includes its boundaries", () => {
    expect(findWorkspaceTerritoryAtPoint(5, 5, territories)).toBe("first");
    expect(findWorkspaceTerritoryAtPoint(10, 10, territories)).toBe("first");
    expect(findWorkspaceTerritoryAtPoint(20, 20, territories)).toBe("second");
  });

  it("returns null outside all territories and for an empty list", () => {
    expect(findWorkspaceTerritoryAtPoint(-1, 5, territories)).toBeNull();
    expect(findWorkspaceTerritoryAtPoint(5, 21, territories)).toBeNull();
    expect(findWorkspaceTerritoryAtPoint(5, 5, [])).toBeNull();
  });

  it("preserves prototype-like area identifiers and does not mutate bounds", () => {
    const bounds = [{ area: "__proto__", x1: -5, y1: -5, x2: 5, y2: 5 }];
    expect(findWorkspaceTerritoryAtPoint(0, 0, bounds)).toBe("__proto__");
    expect(bounds).toEqual([
      { area: "__proto__", x1: -5, y1: -5, x2: 5, y2: 5 },
    ]);
  });
});

describe("workspace semantic zoom", () => {
  it("switches to the micro level at the inclusive threshold", () => {
    expect(WORKSPACE_MICRO_THRESHOLD).toBe(0.744);
    expect(workspaceLevelForZoom(WORKSPACE_MICRO_THRESHOLD - 0.001)).toBe(
      "macro",
    );
    expect(workspaceLevelForZoom(WORKSPACE_MICRO_THRESHOLD)).toBe("micro");
  });

  it("plans macro-to-micro visibility while preserving node order", () => {
    const nodeIds = [
      "f:first",
      "a:Design",
      "edge:one",
      "f:second",
      "a:Build",
      "f:",
    ];

    expect(planWorkspaceLevelTransition("micro", "macro", nodeIds)).toEqual({
      level: "micro",
      hideNodeIds: ["a:Design", "a:Build"],
      showNodeIds: ["f:first", "f:second"],
    });
    expect(nodeIds).toEqual([
      "f:first",
      "a:Design",
      "edge:one",
      "f:second",
      "a:Build",
      "f:",
    ]);
  });

  it("plans micro-to-macro visibility and handles an unset current level", () => {
    const nodeIds = ["a:Design", "f:first", "edge:one"];

    expect(planWorkspaceLevelTransition("macro", "micro", nodeIds)).toEqual({
      level: "macro",
      hideNodeIds: ["f:first"],
      showNodeIds: ["a:Design"],
    });
    expect(planWorkspaceLevelTransition("macro", undefined, nodeIds)).toEqual({
      level: "macro",
      hideNodeIds: ["f:first"],
      showNodeIds: ["a:Design"],
    });
  });

  it("returns null while the current semantic level remains active", () => {
    expect(planWorkspaceLevelTransition("macro", "macro", ["f:first"])).toBe(
      null,
    );
    expect(planWorkspaceLevelTransition("micro", "micro", ["a:Design"])).toBe(
      null,
    );
  });
});

describe("workspace camera and lasso geometry", () => {
  it("encloses the selected feature positions with the original asymmetric clearance", () => {
    const positions = {
      "f:a": [10, 20],
      "f:b": [-5, 30],
      "a:Area": [100, 100],
    } as const;
    expect(workspaceFeatureBounds(["a", "b"], positions)).toEqual([
      -65, -10, 70, 70,
    ]);
    expect(workspaceFeatureBounds(["b", "a", "a"], positions)).toEqual([
      -65, -10, 70, 70,
    ]);
    expect(workspaceFeatureBounds(["missing"], positions)).toBeNull();
    expect(workspaceFeatureBounds([], positions)).toBeNull();
    expect(workspaceFeatureBounds(["a"], null)).toBeNull();
  });

  it("fits bounds beside the key while clamping zoom and degenerate bounds", () => {
    const bounds = [0, 0, 1000, 1000] as const;
    expect(workspaceZoomForBounds(bounds, 400, 400, 0.05, 1.25, 50)).toBe(0.3);
    expect(workspaceZoomForBounds(bounds, 400, 400, 0.4, 1.25, 50)).toBe(0.4);
    expect(workspaceZoomForBounds([2, 2, 2, 2], 400, 400, 0.05, 1.25, 50)).toBe(
      1.25,
    );
    expect(
      workspaceZoomForBounds([0, 0, 200, 200], 400, 400, 0.05, 1.25, 50),
    ).toBe(1.25);
  });

  it("selects points inside a freehand polygon using the legacy edge convention", () => {
    const square = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ] as const;
    expect(workspacePointInPolygon(5, 5, square)).toBe(true);
    expect(workspacePointInPolygon(-1, 5, square)).toBe(false);
    expect(workspacePointInPolygon(11, 5, square)).toBe(false);
    expect(workspacePointInPolygon(0, 5, square)).toBe(true);
    expect(workspacePointInPolygon(10, 5, square)).toBe(false);
    expect(workspacePointInPolygon(5, 5, [])).toBe(false);
    expect(workspacePointInPolygon(5, 5, [[5, 5]])).toBe(false);
  });

  it("works with a concave lasso regardless of vertex direction", () => {
    const arrow = [
      [0, 0],
      [10, 5],
      [0, 10],
      [3, 5],
    ] as const;
    expect(workspacePointInPolygon(7, 5, arrow)).toBe(true);
    expect(workspacePointInPolygon(1, 5, arrow)).toBe(false);
    expect(workspacePointInPolygon(7, 5, [...arrow].reverse())).toBe(true);
  });
});
