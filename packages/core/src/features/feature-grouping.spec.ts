import { describe, expect, it } from "vitest";
import { groupRowsByOrder } from "./feature-grouping";

describe("ordered feature row grouping", () => {
  it("follows the configured group order and preserves row order", () => {
    const rows = [
      { id: "b1", group: "b" },
      { id: "a1", group: "a" },
      { id: "b2", group: "b" },
      { id: "c1", group: "c" },
      { id: "a2", group: "a" },
    ];
    const snapshot = JSON.stringify(rows);

    expect(
      groupRowsByOrder(rows, ["a", "missing", "b"], (row) => row.group),
    ).toEqual([
      {
        key: "a",
        rows: [
          { id: "a1", group: "a" },
          { id: "a2", group: "a" },
        ],
      },
      {
        key: "b",
        rows: [
          { id: "b1", group: "b" },
          { id: "b2", group: "b" },
        ],
      },
    ]);
    expect(JSON.stringify(rows)).toBe(snapshot);
  });
});
