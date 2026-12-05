import { describe, expect, it } from "vitest";
import { queue, queuePos, rankOf } from "./feature-queue";

describe("core queue selectors", () => {
  it("recognizes finite numeric ranks including zero and negative ranks", () => {
    expect(rankOf({ rank: 0 })).toBe(0);
    expect(rankOf({ rank: -1.5 })).toBe(-1.5);
    for (const invalid of [undefined, null, "2", NaN, Infinity, -Infinity]) {
      expect(rankOf({ rank: invalid })).toBeNull();
    }
  });

  it("preserves the position tie-breaker, excludes unranked rows, and leaves inputs untouched", () => {
    const rows = [
      { id: "b", i: 2 },
      { id: "a", i: 1 },
      { id: "c", i: 3 },
      { id: "d", i: 4 },
    ];
    const overrides = {
      a: { rank: 1 },
      b: { rank: 1 },
      c: { rank: -2 },
      d: { rank: "0" },
    };
    const result = queue(rows, overrides);
    expect(result.map((row) => row.id)).toEqual(["c", "a", "b"]);
    expect(rows.map((row) => row.id)).toEqual(["b", "a", "c", "d"]);
    expect(queuePos("a", result)).toBe(2);
    expect(queuePos("d", result)).toBe(0);
    expect(queue([], overrides)).toEqual([]);
  });
});
