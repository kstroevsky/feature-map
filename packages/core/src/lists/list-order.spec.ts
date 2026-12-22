import { describe, expect, it } from "vitest";
import {
  membersByFeature,
  moveToPosition,
  orderBy,
  orderByPositions,
} from "./list-order";

describe("core saved-list ordering", () => {
  it("keeps valid saved positions, removes duplicate saved IDs and appends new members", () => {
    const members = ["b", "a", "c", "d"];
    expect(orderBy(members, ["c", "removed", "c", "a"])).toEqual([
      "c",
      "a",
      "b",
      "d",
    ]);
    expect(orderBy(members, undefined)).toEqual(members);
    expect(orderBy([], ["a"])).toEqual([]);
    expect(members).toEqual(["b", "a", "c", "d"]);
    // The old implementation does not deduplicate members absent from the saved order.
    expect(orderBy(["a", "a"], [])).toEqual(["a", "a"]);
  });

  it("puts explicitly positioned IDs first and preserves navigation fallback and input", () => {
    const ids = ["z", "c", "unknown", "a", "b"];
    expect(orderByPositions(ids, ["b", "a"], ["a", "c", "z"])).toEqual([
      "b",
      "a",
      "unknown",
      "c",
      "z",
    ]);
    expect(orderByPositions([], ["a"], ["a"])).toEqual([]);
    expect(ids).toEqual(["z", "c", "unknown", "a", "b"]);
  });

  it("treats prototype-like identifiers as ordinary ordered IDs", () => {
    expect(
      orderByPositions(
        ["toString", "__proto__", "constructor"],
        ["constructor", "__proto__"],
        ["toString", "constructor"],
      ),
    ).toEqual(["constructor", "__proto__", "toString"]);
  });

  it("calculates positions for manual and smart lists without changing the source", () => {
    const mine = { id: "mine", kind: "mine", ids: ["a", "b", "c"] };
    const smart = { ...mine, kind: "smart" };
    expect(moveToPosition(mine, ["new", "b"], 1, ["b", "new"])).toEqual({
      ids: ["b", "new", "a", "c"],
      moved: 2,
    });
    expect(moveToPosition(smart, ["new", "b"], 99, ["b", "new"])).toEqual({
      ids: ["a", "c", "b"],
      moved: 1,
    });
    expect(moveToPosition(smart, ["new"], 1, [])).toEqual({
      ids: ["a", "b", "c"],
      moved: 0,
    });
    expect(moveToPosition(mine, ["c"], -1, [])).toEqual({
      ids: ["c", "a", "b"],
      moved: 1,
    });
    expect(mine.ids).toEqual(["a", "b", "c"]);
  });

  it("keeps membership order across overlapping manual and computed lists", () => {
    expect(
      membersByFeature([
        { id: "mine", ids: ["a", "b"] },
        { id: "ready", ids: ["b", "c"] },
        { id: "flow", ids: ["b"] },
      ]),
    ).toEqual({ a: ["mine"], b: ["mine", "ready", "flow"], c: ["ready"] });
    expect(membersByFeature([])).toEqual({});
  });
});
