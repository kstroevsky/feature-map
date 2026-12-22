import { describe, expect, it } from "vitest";
import { computeQuadraticCurveGeometry } from "./geometry";

describe("quadratic graph geometry", () => {
  it("preserves signed bends and caps their distance", () => {
    const source = { x: 0, y: 0 };
    const target = { x: 100, y: 0 };

    expect(
      computeQuadraticCurveGeometry(source, target, {
        bend: 1,
        bendLimit: 70,
        bendRatio: 0.2,
      }),
    ).toEqual({
      start: source,
      control: { x: 50, y: 20 },
      end: target,
    });
    expect(
      computeQuadraticCurveGeometry(source, target, {
        bend: -1,
        bendLimit: 70,
        bendRatio: 0.2,
      }).control,
    ).toEqual({ x: 50, y: -20 });
    expect(
      computeQuadraticCurveGeometry(
        source,
        { x: 1000, y: 0 },
        {
          bend: 2,
          bendLimit: 70,
          bendRatio: 0.2,
        },
      ).control,
    ).toEqual({ x: 500, y: 140 });
  });

  it("insets each endpoint toward the control point independently", () => {
    expect(
      computeQuadraticCurveGeometry(
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        {
          bend: 0,
          bendLimit: 70,
          bendRatio: 0.2,
          startInset: 10,
          endInset: 20,
        },
      ),
    ).toEqual({
      start: { x: 10, y: 0 },
      control: { x: 50, y: 0 },
      end: { x: 80, y: 0 },
    });
  });

  it("retains the legacy feature-edge and area-bundle path coordinates", () => {
    const featureEdge = computeQuadraticCurveGeometry(
      { x: 20, y: 30 },
      { x: 150, y: 90 },
      {
        bend: 1,
        bendLimit: 70,
        bendRatio: 0.2,
        startInset: 9,
        endInset: 11,
      },
    );
    expect(
      [
        featureEdge.start.x,
        featureEdge.start.y,
        featureEdge.control.x,
        featureEdge.control.y,
        featureEdge.end.x,
        featureEdge.end.y,
      ].map((coordinate) => coordinate.toFixed(1)),
    ).toEqual(["26.2", "36.5", "73.0", "86.0", "139.0", "89.4"]);

    const areaBundle = computeQuadraticCurveGeometry(
      { x: 40, y: 50 },
      { x: 140, y: 90 },
      { bend: 1, bendLimit: 50, bendRatio: 0.12 },
    );
    expect(
      [
        areaBundle.start.x,
        areaBundle.start.y,
        areaBundle.control.x,
        areaBundle.control.y,
        areaBundle.end.x,
        areaBundle.end.y,
      ].map((coordinate) => coordinate.toFixed(1)),
    ).toEqual(["40.0", "50.0", "85.2", "82.0", "140.0", "90.0"]);
  });

  it("bends by a given distance instead of the gap between the points", () => {
    const curve = computeQuadraticCurveGeometry(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { bend: 1, bendLimit: 50, bendRatio: 0.12, bendDistance: 200 },
    );
    expect(curve.control).toEqual({ x: 50, y: 24 });
  });

  it("keeps coincident endpoints finite and does not mutate inputs", () => {
    const source = { x: 4, y: 9 };
    const target = { x: 4, y: 9 };

    expect(
      computeQuadraticCurveGeometry(source, target, {
        bend: 1.6,
        bendLimit: 50,
        bendRatio: 0.12,
        startInset: 9,
        endInset: 11,
      }),
    ).toEqual({
      start: source,
      control: source,
      end: target,
    });
    expect(source).toEqual({ x: 4, y: 9 });
    expect(target).toEqual({ x: 4, y: 9 });
  });
});
