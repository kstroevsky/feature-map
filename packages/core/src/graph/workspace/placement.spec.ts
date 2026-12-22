import { describe, expect, it } from "vitest";
import {
  projectWorkspacePlacement,
  type WorkspacePlacementOptions,
} from "./placement";

function legacyWorkspacePlacement(options: WorkspacePlacementOptions) {
  const positions = Object.fromEntries(
    Object.entries(options.layout.positions),
  );
  Object.keys(options.manualPositions ?? {}).forEach((id) => {
    if (positions[id]) positions[id] = options.manualPositions![id]!;
  });

  const nodes = options.nodes.map((node) => {
    const box = options.layout.boxes.filter(
      (candidate) => candidate.area === node.area,
    )[0]!;
    if (node.kind === "glyph") {
      positions[node.id] = [box.x, box.y + 6];
      return {
        id: node.id,
        kind: "glyph" as const,
        size: Math.round(
          Math.max(70, Math.min(220, Math.min(box.width, box.height) * 0.62)),
        ),
      };
    }

    positions[node.id] = [box.x, box.y];
    return {
      id: node.id,
      kind: "territory" as const,
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  });

  const boxes = options.layout.boxes.map((box) => {
    const area = options.areas.find(
      (candidate) => candidate.area === box.area,
    )!;
    return {
      area: box.area,
      x1: box.x - box.width / 2,
      y1: box.y - box.height / 2,
      x2: box.x + box.width / 2,
      y2: box.y + box.height / 2,
      featureCount: area.features.length,
      approvedCount: area.features.filter(
        (feature) => feature.status === "approved",
      ).length,
    };
  });

  return { positions, nodes, boxes };
}

describe("workspace placement projection", () => {
  it("matches the legacy placement projection across areas and manual overrides", () => {
    const options: WorkspacePlacementOptions = {
      layout: {
        positions: {
          "f:nav-home": [10, 20],
          "f:nav-search": [30, 40],
          "f:core-settings": [50, 60],
          "f:share-export": [70, 80],
        },
        boxes: [
          { area: "Nav", x: 100, y: 120, width: 140.4, height: 100.6 },
          { area: "Core", x: -20, y: 10, width: 500, height: 400 },
          { area: "Share", x: 300, y: -40, width: 200, height: 180 },
        ],
      },
      areas: [
        {
          area: "Nav",
          features: [{ status: "approved" }, { status: "decision" }],
        },
        {
          area: "Core",
          features: [{ status: "approved" }],
        },
        {
          area: "Share",
          features: [{ status: "draft" }],
        },
      ],
      manualPositions: {
        "f:nav-search": [333, 444],
        "f:stale-feature": [999, 999],
      },
      nodes: [
        { id: "a:Nav", area: "Nav", kind: "glyph" },
        { id: "a:Core", area: "Core", kind: "glyph" },
        { id: "a:Share", area: "Share", kind: "glyph" },
        { id: "t:Nav", area: "Nav", kind: "territory" },
      ],
    };
    const original = structuredClone(options);

    const result = projectWorkspacePlacement(options);

    expect(result).toEqual(legacyWorkspacePlacement(options));
    expect(result.positions).toEqual({
      "f:nav-home": [10, 20],
      "f:nav-search": [333, 444],
      "f:core-settings": [50, 60],
      "f:share-export": [70, 80],
      "a:Nav": [100, 126],
      "a:Core": [-20, 16],
      "a:Share": [300, -34],
      "t:Nav": [100, 120],
    });
    expect(result.nodes).toEqual([
      { id: "a:Nav", kind: "glyph", size: 70 },
      { id: "a:Core", kind: "glyph", size: 220 },
      { id: "a:Share", kind: "glyph", size: 112 },
      {
        id: "t:Nav",
        kind: "territory",
        width: 140,
        height: 101,
      },
    ]);
    expect(result.boxes[0]).toMatchObject({
      area: "Nav",
      y1: 69.7,
      x2: 170.2,
      y2: 170.3,
      featureCount: 2,
      approvedCount: 1,
    });
    expect(result.boxes[0]!.x1).toBeCloseTo(29.8);
    expect(result.boxes.slice(1)).toEqual([
      {
        area: "Core",
        x1: -270,
        y1: -190,
        x2: 230,
        y2: 210,
        featureCount: 1,
        approvedCount: 1,
      },
      {
        area: "Share",
        x1: 200,
        y1: -130,
        x2: 400,
        y2: 50,
        featureCount: 1,
        approvedCount: 0,
      },
    ]);
    expect(options).toEqual(original);
  });

  it("keeps missing feature positions absent while still counting the feature", () => {
    const result = projectWorkspacePlacement({
      layout: {
        positions: { "f:present": [12, 34] },
        boxes: [{ area: "Core", x: 50, y: 60, width: 120, height: 100 }],
      },
      areas: [
        {
          area: "Core",
          features: [{ status: "approved" }, { status: "approved" }],
        },
      ],
      manualPositions: Object.fromEntries([
        ["f:stale", [90, 90]],
        ["__proto__", [91, 91]],
        ["constructor", [92, 92]],
        ["toString", [93, 93]],
      ]) as Record<string, [number, number]>,
      nodes: [{ id: "a:Core", area: "Core", kind: "glyph" }],
    });

    expect(result.positions).toEqual({
      "f:present": [12, 34],
      "a:Core": [50, 66],
    });
    expect(Object.hasOwn(result.positions, "__proto__")).toBe(false);
    expect(Object.hasOwn(result.positions, "constructor")).toBe(false);
    expect(Object.hasOwn(result.positions, "toString")).toBe(false);
    expect(result.boxes[0]).toMatchObject({
      featureCount: 2,
      approvedCount: 2,
    });
  });

  it("preserves prototype-like feature, area, and node identifiers", () => {
    const layoutPositions = Object.fromEntries([
      ["__proto__", [1, 2]],
      ["constructor", [3, 4]],
      ["toString", [5, 6]],
    ]) as Record<string, [number, number]>;
    const manualPositions = Object.fromEntries([
      ["__proto__", [7, 8]],
      ["constructor", [9, 10]],
      ["toString", [11, 12]],
    ]) as Record<string, [number, number]>;

    const result = projectWorkspacePlacement({
      layout: {
        positions: layoutPositions,
        boxes: [{ area: "__proto__", x: 20, y: 30, width: 120, height: 100 }],
      },
      areas: [
        {
          area: "__proto__",
          features: [{ status: "approved" }],
        },
      ],
      manualPositions,
      nodes: [
        { id: "a:__proto__", area: "__proto__", kind: "glyph" },
        { id: "__proto__", area: "__proto__", kind: "territory" },
      ],
    });

    expect(Object.keys(result.positions).sort()).toEqual([
      "__proto__",
      "a:__proto__",
      "constructor",
      "toString",
    ]);
    expect(Object.hasOwn(result.positions, "__proto__")).toBe(true);
    expect(result.positions["__proto__"]).toEqual([20, 30]);
    expect(result.positions["a:__proto__"]).toEqual([20, 36]);
    expect(result.positions.constructor).toEqual([9, 10]);
    expect(result.positions.toString).toEqual([11, 12]);
    expect(result.boxes[0]).toMatchObject({
      area: "__proto__",
      featureCount: 1,
      approvedCount: 1,
    });
  });
});
