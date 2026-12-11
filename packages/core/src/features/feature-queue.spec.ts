import { describe, expect, it } from "vitest";
import { planWorkspaceFeatureCommand } from "../commands/workspace-feature-commands";
import { planQueueRankChanges, queue, queuePos, rankOf } from "./feature-queue";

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

  it("moves selected features to the top in queue and navigation order", () => {
    const context = {
      queueIds: ["a", "b", "c"],
      navigationIds: ["d", "e"],
      rankOf: (id: string) => ({ a: 10, b: 20, c: 30 })[id] ?? null,
    };
    const featureIds = ["e", "c", "a", "d"];

    const plan = planQueueRankChanges(
      { type: "moveToTop", featureIds },
      context,
    );

    expect(plan.featureIds).toEqual(["a", "c", "d", "e"]);
    expect(Object.entries(plan.ranks)).toEqual([
      ["a", 16],
      ["c", 17],
      ["d", 18],
      ["e", 19],
    ]);
    const duplicatePlan = planQueueRankChanges(
      { type: "moveToTop", featureIds: ["a", "a"] },
      context,
    );
    expect(duplicatePlan.featureIds).toEqual(["a", "a"]);
    expect(duplicatePlan.ranks).toEqual({ a: 19 });
    expect(featureIds).toEqual(["e", "c", "a", "d"]);
    expect(context.queueIds).toEqual(["a", "b", "c"]);
    expect(context.navigationIds).toEqual(["d", "e"]);
  });

  it("adds only unqueued features to the end in navigation order", () => {
    const plan = planQueueRankChanges(
      {
        type: "addToEnd",
        featureIds: ["e", "b", "d", "a", "c"],
      },
      {
        queueIds: ["a", "b", "c"],
        navigationIds: ["d", "e"],
        rankOf: (id) => ({ a: 10, b: 20, c: 30 })[id] ?? null,
      },
    );

    expect(plan.featureIds).toEqual(["d", "e"]);
    expect(Object.entries(plan.ranks)).toEqual([
      ["d", 31],
      ["e", 32],
    ]);
  });

  it("moves one queue item by the existing midpoint-rank rule and preserves boundaries", () => {
    const context = {
      queueIds: ["a", "b", "c", "d"],
      navigationIds: [],
      rankOf: (id: string) => ({ a: 10, b: 20, c: 30, d: 40 })[id] ?? null,
    };

    expect(
      planQueueRankChanges(
        { type: "move", featureId: "c", direction: -1 },
        context,
      ).ranks,
    ).toEqual({ c: 15 });
    expect(
      planQueueRankChanges(
        { type: "move", featureId: "b", direction: 1 },
        context,
      ).ranks,
    ).toEqual({ b: 35 });
    expect(
      planQueueRankChanges(
        { type: "move", featureId: "a", direction: -1 },
        context,
      ).featureIds,
    ).toEqual([]);
    expect(
      planQueueRankChanges(
        { type: "move", featureId: "d", direction: 1 },
        context,
      ).featureIds,
    ).toEqual([]);
  });

  it("places features before a target or at the end and removes only ranked features", () => {
    const context = {
      queueIds: ["a", "b", "c"],
      navigationIds: [],
      rankOf: (id: string) => ({ a: 10, b: 20, c: 30 })[id] ?? null,
    };

    expect(
      planQueueRankChanges(
        { type: "placeBefore", featureId: "c", beforeId: "b" },
        context,
      ).ranks,
    ).toEqual({ c: 15 });
    expect(
      planQueueRankChanges(
        { type: "placeBefore", featureId: "d", beforeId: "missing" },
        context,
      ).ranks,
    ).toEqual({ d: 31 });
    expect(
      planQueueRankChanges(
        { type: "remove", featureIds: ["b", "missing", "a", "b"] },
        context,
      ),
    ).toEqual({ featureIds: ["b", "a"], ranks: { b: null, a: null } });
  });

  it("preserves prototype-like feature IDs through ordering and command planning", () => {
    const rankById = new Map([
      ["__proto__", 10],
      ["constructor", 20],
      ["toString", 30],
      ["tail", 40],
    ]);
    const plan = planQueueRankChanges(
      {
        type: "moveToTop",
        featureIds: ["toString", "constructor", "__proto__"],
      },
      {
        queueIds: ["__proto__", "constructor", "toString", "tail"],
        navigationIds: [],
        rankOf: (id) => rankById.get(id) ?? null,
      },
    );

    expect(plan.featureIds).toEqual(["__proto__", "constructor", "toString"]);
    expect(Object.getPrototypeOf(plan.ranks)).toBeNull();
    expect(Object.entries(plan.ranks)).toEqual([
      ["__proto__", 37],
      ["constructor", 38],
      ["toString", 39],
    ]);
    expect(
      planWorkspaceFeatureCommand(
        { type: "feature.moveInQueue", ranks: plan.ranks },
        () => ({ kind: "feature" }),
      ),
    ).toEqual([
      { kind: "feat", id: "__proto__", patch: { rank: 37 } },
      { kind: "feat", id: "constructor", patch: { rank: 38 } },
      { kind: "feat", id: "toString", patch: { rank: 39 } },
    ]);
  });
});
