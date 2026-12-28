import { describe, expect, it } from "vitest";
import { scenarioPath, scenarioStops, tileCurve } from "./curves";

describe("tile curves", () => {
  it("leaves and enters on the sides that face each other", () => {
    const right = tileCurve({ x: 0, y: 0 }, { x: 200, y: 0 }, 17);
    expect([right.from, right.to]).toEqual([0, 2]);
    expect(right.line).toBe("M17 0C85.5 0 111.5 0 180 0");
    const down = tileCurve({ x: 0, y: 0 }, { x: 0, y: 200 }, 17);
    expect([down.from, down.to]).toEqual([1, 3]);
  });

  it("takes another side when one is already used", () => {
    const again = tileCurve({ x: 0, y: 0 }, { x: 200, y: 40 }, 17, [0]);
    expect(again.from).not.toBe(0);
  });

  it("picks one close tile for each step of a scenario", () => {
    const centers = {
      a: { x: 0, y: 0 },
      far: { x: 900, y: 600 },
      near: { x: 130, y: 0 },
      next: { x: 260, y: 0 },
    };
    expect(scenarioStops([["a"], ["far", "near"], ["next"]], centers)).toEqual([
      "a",
      "near",
      "next",
    ]);
  });

  it("keeps the place of a step that has no feature on the map", () => {
    expect(scenarioStops([["a"], ["gone"], []], { a: { x: 0, y: 0 } })).toEqual(
      ["a", null, null],
    );
  });

  it("draws one line less than there are stops", () => {
    const path = scenarioPath(
      [
        { x: 0, y: 0 },
        { x: 150, y: 0 },
        { x: 300, y: 0 },
      ],
      17,
    );
    expect(path.line.split("M")).toHaveLength(3);
    expect(scenarioPath([{ x: 0, y: 0 }], 17)).toEqual({ line: "", head: "" });
  });
});
