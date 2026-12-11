import { describe, expect, it } from "vitest";
import { findDirectionalTarget } from "./directional-navigation";

describe("graph directional navigation", () => {
  const current = { id: "current", x: 0, y: 0 };

  it("selects the nearest forward node in each direction", () => {
    expect(
      findDirectionalTarget(
        current,
        [{ id: "right", x: 5, y: 0 }],
        "ArrowRight",
      ),
    ).toBe("right");
    expect(
      findDirectionalTarget(
        current,
        [{ id: "left", x: -5, y: 0 }],
        "ArrowLeft",
      ),
    ).toBe("left");
    expect(
      findDirectionalTarget(current, [{ id: "down", x: 0, y: 5 }], "ArrowDown"),
    ).toBe("down");
    expect(
      findDirectionalTarget(current, [{ id: "up", x: 0, y: -5 }], "ArrowUp"),
    ).toBe("up");
  });

  it("preserves the forward threshold, cross-axis penalty, and first tie", () => {
    expect(
      findDirectionalTarget(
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
      findDirectionalTarget(
        current,
        [
          { id: "first", x: 5, y: 0 },
          { id: "second", x: 5, y: 0 },
        ],
        "ArrowRight",
      ),
    ).toBe("first");
    expect(
      findDirectionalTarget(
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
    expect(findDirectionalTarget(current, candidates, "ArrowRight")).toBeNull();
    expect(candidates).toEqual([
      current,
      { id: "behind", x: -5, y: 0 },
      { id: "sideways", x: 0, y: 5 },
    ]);
    expect(
      findDirectionalTarget(
        current,
        [{ id: "__proto__", x: 2, y: 0 }],
        "ArrowRight",
      ),
    ).toBe("__proto__");
  });
});
