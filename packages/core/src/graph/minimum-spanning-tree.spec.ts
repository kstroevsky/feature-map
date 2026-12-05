import { describe, expect, it } from "vitest";
import { minimumSpanningTree } from "./minimum-spanning-tree";

describe("minimum spanning tree", () => {
  const positions = {
    a: { x: 0, y: 0 },
    b: { x: 1, y: 0 },
    c: { x: 3, y: 0 },
    d: { x: 3, y: 1 },
  };

  it("keeps the original Prim traversal and nearest-neighbor ordering", () => {
    expect(minimumSpanningTree(["a", "c", "d", "b"], positions)).toEqual([
      ["a", "b"],
      ["b", "c"],
      ["c", "d"],
    ]);
  });

  it("uses first-encountered edges on equal distances", () => {
    expect(
      minimumSpanningTree(["a", "b", "c"], {
        a: { x: 0, y: 0 },
        b: { x: 1, y: 0 },
        c: { x: 0, y: 1 },
      }),
    ).toEqual([
      ["a", "b"],
      ["a", "c"],
    ]);
  });

  it("returns no edges for empty and singleton groups", () => {
    expect(minimumSpanningTree([], {})).toEqual([]);
    expect(minimumSpanningTree(["a"], positions)).toEqual([]);
  });
});
