import { describe, expect, it } from "vitest";
import { newsSince, type NewsChange } from "./news-since";

const changes: NewsChange[] = [
  { at: "2026-12-01", changed: ["a"] },
  {
    at: "2026-12-03",
    changed: ["a", "a", "removed"],
    bound: ["b"],
    unbound: ["a"],
    added: ["b"],
    moved: [{ id: "a", to: "2" }],
    edited: ["b"],
    removed: [{ name: "old" }, { name: "old" }],
    boards: [
      { canvas: "c", board: "x" },
      { canvas: "c", board: "x" },
    ],
  },
  {
    at: "2026-12-04",
    changed: ["b"],
    removed: [{ name: "other" }],
    boards: [{ canvas: "c", board: "y" }],
  },
];

describe("news since last visit", () => {
  it("preserves change reasons, deduplication, latest dates and ordering", () => {
    const activity = [
      {
        at: "2026-12-03T12:00:00Z",
        by: "u2",
        fid: "a",
        s: "Feature updated",
        go: () => 1,
      },
      { at: "2026-12-04", by: "u1", fid: "b", s: "My own update" },
      { at: "2026-12-04", by: "u2", fid: "removed", s: "Removed" },
      { at: "2026-12-02", by: "u2", fid: "b", s: "Old call" },
    ];
    const result = newsSince(
      changes,
      { base: "2026-12-03", entryBase: "2026-12-01" },
      (id) => id === "a" || id === "b",
      activity,
      "u1",
      { u2: "Anna" },
      (phase) => "Phase " + phase,
    );
    expect(result.order).toEqual(["b", "a"]);
    expect(result.ids.a).toEqual({
      at: "2026-12-03T12:00:00Z",
      what: [
        "changed on the design",
        "no longer on the design",
        "moved to Phase 2",
        "Anna: feature updated",
      ],
    });
    expect(result.ids.b!.what).toEqual([
      "now shown on the design",
      "added to the list",
      "edited in the list",
      "changed on the design",
    ]);
    expect(result.ids.removed).toBeUndefined();
    expect(result.removed).toEqual(["old", "other"]);
    expect(result.boards).toEqual([
      { canvas: "c", board: "x" },
      { canvas: "c", board: "y" },
    ]);
    expect(result.calls).toEqual([activity[0], activity[2]]);
    expect(result.calls[0]!.go).toBe(activity[0]!.go);
    expect(result.any).toBe(true);
  });

  it("respects distinct visit thresholds, local mode and empty updates", () => {
    const result = newsSince(
      changes,
      { base: "2026-12-05", entryBase: "2026-12-04" },
      () => true,
      [],
      null,
      {},
      (phase) => phase,
    );
    expect(result).toEqual({
      ids: {},
      order: [],
      boards: [],
      removed: [],
      calls: [],
      any: false,
    });
  });

  it("uses the fallback name for activity from an unknown user", () => {
    const result = newsSince(
      [],
      { base: "2026-12-01" },
      () => true,
      [{ at: "2026-12-02", by: "new", fid: "a", s: "Changed" }],
      "u1",
      {},
      (phase) => phase,
    );
    expect(result.ids.a!.what).toEqual(["someone else: changed"]);
  });
});
