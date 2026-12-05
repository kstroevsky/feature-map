import { describe, expect, it } from "vitest";
import { computeForceLayout } from "./force-layout";

const features = [
  { id: "export", area: "Share" },
  { id: "share-link", area: "Share" },
  { id: "breadcrumbs", area: "Nav" },
  { id: "settings", area: "Core" },
  { id: "deep-setting", area: "Core" },
];
const flows = [
  { a: "export", b: "breadcrumbs", layer: "flows", group: "browse" },
  { a: "breadcrumbs", b: "settings", layer: "flows", group: "browse" },
];
const decisions = [{ id: "d1", ids: ["export", "breadcrumbs", "settings"] }];
const screens = [{ id: "s1", ids: ["export", "share-link", "settings"] }];

describe("force layout", () => {
  it("reproduces the 0.11.0 graph's positions and bounds for connected areas", () => {
    const graph = computeForceLayout(
      ["Share", "Nav", "Core", "Unused"],
      features,
      flows,
      decisions,
      screens,
    );
    // Recorded by executing the unmodified legacy gLayout on this fixture.
    const expected = {
      export: [88.5165284, 27.7018741],
      "share-link": [67.5517851, 38.4733654],
      breadcrumbs: [-54.4124798, 61.690647],
      settings: [-24.0707226, -73.3004416],
      "deep-setting": [-25.1408004, -96.8461508],
    };
    expect(graph.areas.map((area) => area.a)).toEqual(["Share", "Nav", "Core"]);
    for (const [id, [x, y]] of Object.entries(expected)) {
      expect(graph.pos[id]?.x).toBeCloseTo(x!, 6);
      expect(graph.pos[id]?.y).toBeCloseTo(y!, 6);
    }
    for (const [index, coordinate] of [
      -117.5933196, -146.6180941, 261.849496, 278.7682433,
    ].entries()) {
      expect(graph.vb[index]).toBeCloseTo(coordinate, 6);
    }
    expect(graph.dEdges).toHaveLength(2);
    expect(graph.sEdges).toHaveLength(2);
    expect(graph.dEdges.every((edge) => edge.group === decisions[0])).toBe(
      true,
    );
    expect(graph.sEdges.every((edge) => edge.group === screens[0])).toBe(true);
    expect(graph.AI.Share).toBe(graph.areas[0]);
    expect(graph.flows).toBe(flows);
    expect(features).toEqual([
      { id: "export", area: "Share" },
      { id: "share-link", area: "Share" },
      { id: "breadcrumbs", area: "Nav" },
      { id: "settings", area: "Core" },
      { id: "deep-setting", area: "Core" },
    ]);
  });

  it("preserves the empty graph's legacy viewport", () => {
    const graph = computeForceLayout([], [], [], [], []);
    expect(graph.areas).toEqual([]);
    expect(graph.pos).toEqual({});
    expect(graph.vb).toEqual([-24, -20, 148, 140]);
    expect(graph.dEdges).toEqual([]);
    expect(graph.sEdges).toEqual([]);
  });
});
