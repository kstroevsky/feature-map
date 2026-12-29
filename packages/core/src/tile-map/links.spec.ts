import { describe, expect, it } from "vitest";
import type { WorkspaceRelationship } from "../graph/relationships/workspace";
import { areaTies, linkTies, reachedAreas, tileLinks } from "./links";

const all = {
  flow: true,
  decision: true,
  screen: true,
  needs: true,
  related: true,
};
const question = { ids: ["a1", "b1"], t: "Which way?" };
const edges: WorkspaceRelationship[] = [
  {
    layer: "flow",
    a: "a1",
    b: "b1",
    dir: true,
    why: [{ flow: "f", s: "1→2" }],
  },
  {
    layer: "flow",
    a: "b2",
    b: "a1",
    dir: true,
    why: [{ flow: "f", s: "2→3" }],
  },
  { layer: "decision", a: "a1", b: "b1", dir: false, why: [{ g: question }] },
  { layer: "needs", a: "c1", b: "a1", dir: true, why: [{}] },
];
const screens = [{ t: "Home", ids: ["a1", "a2"] }];

describe("tile links", () => {
  it("lists each linked feature once, own links first, with every reason", () => {
    const links = tileLinks("a1", edges, screens, all);
    expect(links.map((link) => link.id)).toEqual(["c1", "b1", "b2", "a2"]);
    expect(links[0]!.reasons).toEqual([
      { layer: "needs", dir: "in", why: [{}] },
    ]);
    expect(links[1]!.reasons.map((reason) => reason.layer)).toEqual([
      "decision",
      "flow",
    ]);
    expect(tileLinks("c1", edges, screens, all)[0]!.reasons[0]!.dir).toBe(
      "out",
    );
  });

  it("follows the layers that are switched on", () => {
    const off = { ...all, flow: false, screen: false };
    expect(tileLinks("a1", edges, screens, off).map((link) => link.id)).toEqual(
      ["c1", "b1"],
    );
    expect(tileLinks("a1", edges, screens, {})).toEqual([]);
  });

  it("counts what links a feature as user flows and decisions, however many features they reach", () => {
    expect(linkTies(tileLinks("a1", edges, screens, all))).toEqual({
      needs: 1,
      decision: 1,
      flow: 1,
      screen: 1,
    });
    expect(linkTies([])).toEqual({});
  });

  it("reaches each other area once, through its nearest linked tile", () => {
    const centers = {
      a1: { x: 0, y: 0 },
      a2: { x: 10, y: 0 },
      b1: { x: 300, y: 0 },
      b2: { x: 100, y: 0 },
      c1: { x: 50, y: 50 },
    };
    expect(
      reachedAreas(
        "a1",
        tileLinks("a1", edges, screens, all),
        (id) => id[0]!,
        centers,
      ),
    ).toEqual([
      { area: "b", count: 2, id: "b2" },
      { area: "c", count: 1, id: "c1" },
    ]);
  });

  it("counts what ties two areas as scenarios and decisions, not as pairs", () => {
    expect(areaTies("a", edges, all, (id) => id[0]!)).toEqual([
      { area: "b", counts: { flow: 1, decision: 1 }, total: 2 },
      { area: "c", counts: { needs: 1 }, total: 1 },
    ]);
    expect(areaTies("a", edges, {}, (id) => id[0]!)).toEqual([]);
  });
});
