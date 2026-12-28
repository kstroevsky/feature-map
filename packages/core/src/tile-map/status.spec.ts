import { describe, expect, it } from "vitest";
import { rankOpenItems, tallyTiles, tileSize, tileStatus } from "./status";

const facts = {
  status: "decision",
  setBy: false,
  openCalls: 0,
  suggestionKinds: [] as string[],
};

describe("tile status", () => {
  it("tells what the map worked out from what a person approved", () => {
    expect(tileStatus({ ...facts, status: "approved" })).toBe("ready");
    expect(tileStatus({ ...facts, status: "approved", setBy: true })).toBe(
      "approved",
    );
  });

  it("keeps a question above a suggestion", () => {
    const suggestionKinds = ["improve"];
    expect(tileStatus({ ...facts, suggestionKinds })).toBe("idea");
    expect(tileStatus({ ...facts, suggestionKinds, openCalls: 1 })).toBe(
      "decision",
    );
    expect(tileStatus({ ...facts, suggestionKinds, setBy: true })).toBe(
      "decision",
    );
    expect(tileStatus(facts)).toBe("decision");
  });

  it("calls it an update only when every suggestion changes the feature's own record", () => {
    const update = "feature-change";
    expect(tileStatus({ ...facts, suggestionKinds: [update] })).toBe("update");
    expect(tileStatus({ ...facts, suggestionKinds: [update, "improve"] })).toBe(
      "idea",
    );
  });

  it("passes the other statuses through", () => {
    for (const status of ["refine", "experimental", "out"]) {
      expect(tileStatus({ ...facts, status })).toBe(status);
    }
  });

  it("counts an area without its left-out features", () => {
    expect(
      tallyTiles([
        "ready",
        "approved",
        "decision",
        "idea",
        "update",
        "refine",
        "experimental",
        "out",
      ]),
    ).toEqual({
      total: 7,
      ready: 2,
      waiting: 1,
      ideas: 2,
      refine: 1,
      experimental: 1,
    });
  });

  it("sizes a mark by the number of links", () => {
    expect([0, 1, 5, 6, 40].map(tileSize)).toEqual([0, 1, 1, 2, 2]);
  });

  it("puts decisions that hold the most features first, and suggestions last", () => {
    const item = (id: string, kind: "q" | "c" | "s", count: number) => ({
      id,
      kind,
      t: id,
      ids: Array.from({ length: count }, (_, i) => String(i)),
    });
    expect(
      rankOpenItems([
        item("idea", "s", 9),
        item("small", "q", 1),
        item("clash", "c", 3),
        item("big", "q", 5),
        item("tie", "q", 3),
      ]).map(({ id }) => id),
    ).toEqual(["big", "clash", "tie", "small", "idea"]);
  });
});
