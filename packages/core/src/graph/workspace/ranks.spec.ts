import { describe, expect, it } from "vitest";
import { buildWorkspaceRankEdges, workspaceRanks } from "./ranks";

describe("workspace hierarchy ranks", () => {
  it("combines flow transitions and incoming needs links in source order", () => {
    const flowEdges = [{ a: "discover", b: "review" }];
    const features = [
      {
        id: "build",
        links: [
          { to: "review", kind: "needs" },
          { to: "discover", kind: "related" },
        ],
      },
      {
        id: "publish",
        links: [{ to: "build", kind: "needs" }],
      },
    ];

    const edges = buildWorkspaceRankEdges(flowEdges, features);

    expect(edges).toEqual([
      { a: "discover", b: "review" },
      { a: "review", b: "build" },
      { a: "build", b: "publish" },
    ]);
    expect(
      workspaceRanks(["discover", "review", "build", "publish"], edges),
    ).toEqual({
      discover: 0,
      review: 1,
      build: 2,
      publish: 3,
    });
    expect(flowEdges).toEqual([{ a: "discover", b: "review" }]);
    expect(features[0]?.links).toEqual([
      { to: "review", kind: "needs" },
      { to: "discover", kind: "related" },
    ]);
  });

  it("orders flow and prerequisite edges and compresses gaps", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const edges = [
      { a: "a", b: "b" },
      { a: "b", b: "c" },
      { a: "a", b: "b" },
      { a: "a", b: "e" },
      { a: "missing", b: "d" },
      { a: "d", b: "d" },
    ];
    expect(workspaceRanks(ids, edges)).toEqual({
      a: 0,
      b: 1,
      c: 2,
      d: 0,
      e: 1,
    });
    expect(ids).toEqual(["a", "b", "c", "d", "e"]);
    expect(workspaceRanks([], edges)).toEqual({});
  });

  it("keeps cycles finite and uses completed predecessors for cycle rank", () => {
    expect(
      workspaceRanks(
        ["root", "a", "b", "leaf"],
        [
          { a: "root", b: "a" },
          { a: "a", b: "b" },
          { a: "b", b: "a" },
          { a: "root", b: "leaf" },
        ],
      ),
    ).toEqual({ root: 0, a: 1, b: 0, leaf: 1 });
  });
});
