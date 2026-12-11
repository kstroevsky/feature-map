import { describe, expect, it } from "vitest";
import {
  canHoverWorkspaceNode,
  computeWorkspaceElementStates,
} from "./visual-state";

const nodes = [
  { id: "f:a" },
  { id: "f:b" },
  { id: "f:c" },
  { id: "f:d" },
  { id: "f:e" },
  { id: "f:f" },
  { id: "a:Design" },
];

const edges = [
  {
    id: "area-edge",
    source: "a:Design",
    target: "f:a",
    data: { kind: "area", layer: "area" },
  },
  {
    id: "focus-edge",
    source: "f:a",
    target: "f:c",
    data: { kind: "relationship", layer: "related" },
  },
  {
    id: "preview-edge",
    source: "f:d",
    target: "f:c",
    data: { kind: "relationship", layer: "related" },
  },
  {
    id: "flow-edge",
    source: "f:a",
    target: "f:b",
    data: { kind: "relationship", layer: "flow" },
  },
  {
    id: "screen-edge",
    source: "f:b",
    target: "f:c",
    data: { kind: "relationship", layer: "screen" },
  },
  {
    id: "unrelated-edge",
    source: "f:f",
    target: "f:missing",
    data: { kind: "relationship", layer: "related" },
  },
];

const baseOptions = {
  level: "macro" as const,
  hoveredFeatureId: "",
  pinnedFeatureIds: [],
  selectedFeatureIds: [],
  peekFeatureId: "",
  focusedFeatureId: "",
  activeFlow: false,
  screenLayerEnabled: false,
  showAllLines: false,
  screenGroups: [],
};

describe("workspace hover eligibility", () => {
  it("allows non-feature nodes, an empty focus, and the pinned feature", () => {
    expect(canHoverWorkspaceNode("a:Design", ["a"], edges, false, [])).toBe(
      true,
    );
    expect(canHoverWorkspaceNode("f:d", [], edges, false, [])).toBe(true);
    expect(canHoverWorkspaceNode("f:a", ["a"], edges, false, [])).toBe(true);
  });

  it("allows direct neighbors in either edge direction", () => {
    expect(canHoverWorkspaceNode("f:c", ["a"], edges, false, [])).toBe(true);
    expect(canHoverWorkspaceNode("f:b", ["a"], edges, false, [])).toBe(true);
    expect(canHoverWorkspaceNode("f:d", ["c"], edges, false, [])).toBe(true);
    expect(canHoverWorkspaceNode("f:d", ["a"], edges, false, [])).toBe(false);
  });

  it("allows screen mates only when the screen layer is enabled", () => {
    const groups = [{ ids: ["a", "e"] }];

    expect(canHoverWorkspaceNode("f:e", ["a"], edges, false, groups)).toBe(
      false,
    );
    expect(canHoverWorkspaceNode("f:e", ["a"], edges, true, groups)).toBe(true);
  });

  it("handles prototype-like feature IDs", () => {
    const groups = [{ ids: ["__proto__", "constructor"] }];

    expect(
      canHoverWorkspaceNode("f:constructor", ["__proto__"], [], true, groups),
    ).toBe(true);
    expect(
      canHoverWorkspaceNode("f:toString", ["__proto__"], [], true, groups),
    ).toBe(false);
  });
});

describe("workspace element states", () => {
  it("keeps area relationships on the macro level and traces active layers in micro", () => {
    expect(computeWorkspaceElementStates(nodes, edges, baseOptions)).toEqual({
      "area-edge": ["lod"],
      "focus-edge": [],
      "preview-edge": [],
      "flow-edge": [],
      "screen-edge": [],
      "unrelated-edge": [],
      "f:a": [],
      "f:b": [],
      "f:c": [],
      "f:d": [],
      "f:e": [],
      "f:f": [],
      "a:Design": [],
    });

    expect(
      computeWorkspaceElementStates(nodes, edges, {
        ...baseOptions,
        level: "micro",
        activeFlow: true,
        showAllLines: true,
      }),
    ).toEqual({
      "area-edge": [],
      "focus-edge": ["faint"],
      "preview-edge": ["faint"],
      "flow-edge": ["trail"],
      "screen-edge": ["trail"],
      "unrelated-edge": ["faint"],
      "f:a": [],
      "f:b": [],
      "f:c": [],
      "f:d": [],
      "f:e": [],
      "f:f": [],
      "a:Design": [],
    });
  });

  it("prioritizes pinned focus, hover preview, and screen mates", () => {
    expect(
      computeWorkspaceElementStates(nodes, edges, {
        ...baseOptions,
        level: "micro",
        hoveredFeatureId: "d",
        pinnedFeatureIds: ["a"],
        selectedFeatureIds: ["a"],
        peekFeatureId: "a",
        focusedFeatureId: "a",
        screenLayerEnabled: true,
        screenGroups: [{ ids: ["a", "b"] }, { ids: ["d", "e"] }],
      }),
    ).toEqual({
      "area-edge": [],
      "focus-edge": ["shown"],
      "preview-edge": ["preview"],
      "flow-edge": ["shown"],
      "screen-edge": [],
      "unrelated-edge": [],
      "f:a": ["selected", "peek", "kfocus", "near"],
      "f:b": ["near", "mate"],
      "f:c": ["near"],
      "f:d": ["near", "hover-off"],
      "f:e": ["mate", "hover-off"],
      "f:f": ["ghost", "hover-off"],
      "a:Design": [],
    });
  });

  it("handles prototype-like IDs as selected, matched, and unrelated features", () => {
    const result = computeWorkspaceElementStates(
      [
        { id: "f:__proto__" },
        { id: "f:constructor" },
        { id: "f:toString" },
        { id: "f:unrelated" },
      ],
      [],
      {
        ...baseOptions,
        pinnedFeatureIds: ["__proto__"],
        selectedFeatureIds: ["__proto__"],
        screenLayerEnabled: true,
        screenGroups: [{ ids: ["__proto__", "constructor"] }],
      },
    );

    expect(result).toEqual({
      "f:__proto__": ["selected", "near"],
      "f:constructor": ["mate"],
      "f:toString": ["dim", "hover-off"],
      "f:unrelated": ["dim", "hover-off"],
    });
  });
});
