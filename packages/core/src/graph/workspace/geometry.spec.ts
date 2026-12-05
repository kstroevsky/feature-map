import { describe, expect, it } from "vitest";
import {
  workspaceFeatureBounds,
  workspacePointInPolygon,
  workspaceZoomForBounds,
} from "./geometry";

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
