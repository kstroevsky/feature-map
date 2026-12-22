import { describe, expect, it } from "vitest";
import { workspaceCluster } from "./cluster";

describe("workspace area cluster packing", () => {
  it("keeps the original single-feature geometry and stable input order", () => {
    expect(workspaceCluster([{ id: "one" }], 84)).toEqual({
      w: 140,
      h: 128,
      points: [["one", 0, 4]],
    });
    expect(workspaceCluster([{ id: "a" }, { id: "b" }], 84)).toEqual({
      w: 224,
      h: 128,
      points: [
        ["a", 48, 4],
        ["b", -48, 4],
      ],
    });
  });

  it("provides clearance for multi-ring layouts without modifying the input", () => {
    for (const count of [3, 4, 5, 9, 10, 15, 30, 60]) {
      const nodes = Array.from({ length: count }, (_, index) => ({
        id: `feature-${index}`,
      }));
      const result = workspaceCluster(nodes, 84);
      expect(result.points.map((point) => point[0])).toEqual(
        nodes.map((node) => node.id),
      );
      expect(result.w).toBeGreaterThanOrEqual(140);
      expect(result.h).toBeGreaterThanOrEqual(128);
      for (let i = 0; i < result.points.length; i++) {
        for (let j = 0; j < i; j++) {
          const current = result.points[i]!;
          const previous = result.points[j]!;
          expect(
            Math.abs(current[1] - previous[1]) >= 94 ||
              Math.abs(current[2] - previous[2]) >= 76,
          ).toBe(true);
        }
      }
      expect(nodes[0]).toEqual({ id: "feature-0" });
      expect(workspaceCluster(nodes, 84)).toEqual(result);
    }
  });
});
