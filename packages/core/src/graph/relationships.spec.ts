import { describe, expect, it } from "vitest";
import {
  decisionGroups,
  flowEdges,
  linkEdges,
  relationshipDegree,
  screenMates,
  screenGroups,
} from "./relationships";

const feature = (id: string) => ["a", "b", "c"].includes(id);

describe("core relationship layers", () => {
  it("counts each directed pair once even when several layers display it", () => {
    expect(
      relationshipDegree([
        { a: "a", b: "b" },
        { a: "a", b: "b" },
        { a: "b", b: "a" },
        { a: "b", b: "c" },
      ]),
    ).toEqual({ a: 2, b: 3, c: 1 });
    expect(relationshipDegree([])).toEqual({});
  });

  it("handles prototype-like IDs and pairs containing the key separator", () => {
    const degree = relationshipDegree([
      { a: "__proto__", b: "constructor" },
      { a: "__proto__", b: "constructor" },
      { a: "x|y", b: "z" },
      { a: "x", b: "y|z" },
    ]);

    expect(degree).toEqual(
      Object.fromEntries([
        ["__proto__", 1],
        ["constructor", 1],
        ["x|y", 1],
        ["z", 1],
        ["x", 1],
        ["y|z", 1],
      ]),
    );
    expect(Object.prototype.hasOwnProperty.call(degree, "__proto__")).toBe(
      true,
    );
  });

  it("highlights screen neighbors without the selected features themselves", () => {
    const groups = [
      { ids: ["a", "b", "c"] },
      { ids: ["c", "d"] },
      { ids: ["e", "f"] },
    ];
    expect(screenMates(groups, ["a", "c"])).toEqual({ b: 1, d: 1 });
    const absentMates = screenMates(groups, ["absent"]);
    expect(Object.keys(absentMates)).toEqual([]);
    expect(absentMates.toString).toBeUndefined();
    expect(absentMates.constructor).toBeUndefined();
    expect(Object.keys(screenMates(groups, []))).toEqual([]);
  });

  it("preserves prototype-like feature IDs in screen groups", () => {
    const mates = screenMates(
      [{ ids: ["selected", "__proto__", "constructor"] }],
      ["selected"],
    );

    expect(Object.keys(mates)).toEqual(["__proto__", "constructor"]);
    expect(mates["__proto__"]).toBe(1);
    expect(mates.constructor).toBe(1);
  });

  it("links consecutive flow steps once per directed pair and per flow", () => {
    const flows = [
      {
        id: "f1",
        steps: [
          { n: 1, features: ["a", "a", "gone"] },
          { n: 2, features: ["a", "b", "b", "gone"] },
          { n: 3, features: ["c"] },
        ],
      },
      {
        id: "f2",
        steps: [
          { n: 1, features: ["a"] },
          { n: 2, features: ["b"] },
        ],
      },
    ];
    expect(flowEdges(flows, feature)).toEqual([
      {
        a: "a",
        b: "b",
        layer: "flows",
        group: "f1",
        s: "Step 1 → 2",
        dir: true,
      },
      {
        a: "a",
        b: "c",
        layer: "flows",
        group: "f1",
        s: "Step 2 → 3",
        dir: true,
      },
      {
        a: "b",
        b: "c",
        layer: "flows",
        group: "f1",
        s: "Step 2 → 3",
        dir: true,
      },
      {
        a: "a",
        b: "b",
        layer: "flows",
        group: "f2",
        s: "Step 1 → 2",
        dir: true,
      },
    ]);
    expect(flowEdges([{ id: "empty", steps: [] }], feature)).toEqual([]);
  });

  it("keeps links oriented and retains link kinds and existing duplicate links", () => {
    const rows = [{ id: "a" }, { id: "b" }];
    const overrides = {
      a: {
        links: [
          { to: "a", kind: "needs" },
          { to: "c", kind: "needs" },
          { to: "b", kind: "relates" },
          { to: "b", kind: "relates" },
          { to: "gone", kind: "needs" },
        ],
      },
    };
    expect(linkEdges(rows, overrides, feature)).toEqual([
      { a: "a", b: "c", layer: "links", kind: "needs", dir: true },
      { a: "a", b: "b", layer: "links", kind: "relates", dir: false },
      { a: "a", b: "b", layer: "links", kind: "relates", dir: false },
    ]);
    expect(linkEdges([], overrides, feature)).toEqual([]);
  });

  it("groups only shared decisions, conflicts and improvement suggestions", () => {
    const decisions = [
      { id: "d", question: "Why?", features: ["a", "b", "a", "gone"] },
    ];
    const conflicts = [{ id: "c", title: "Conflict", features: ["b", "c"] }];
    const suggestions = [
      { id: "s", title: "Suggestion", kind: "improve", features: ["a", "c"] },
      { id: "add", title: "New feature", kind: "add", features: ["a", "b"] },
      {
        id: "single",
        title: "Single",
        kind: "improve",
        features: ["c", "gone"],
      },
    ];
    expect(decisionGroups(decisions, conflicts, suggestions, feature)).toEqual([
      { id: "d", kind: "q", ids: ["a", "b"], t: "Why?" },
      { id: "c", kind: "c", ids: ["b", "c"], t: "Conflict" },
      { id: "s", kind: "s", ids: ["a", "c"], t: "Suggestion" },
    ]);
    expect(decisions[0]!.features).toEqual(["a", "b", "a", "gone"]);
  });

  it("groups bindings by canvas and board in encounter order", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const bindings = {
      a: [
        { canvas: "first", board: "one" },
        { canvas: "first", board: "one" },
      ],
      b: [
        { canvas: "first", board: "one" },
        { canvas: "other", board: "one" },
      ],
      c: [
        { canvas: "other", board: "one" },
        { canvas: "solo", board: "two" },
      ],
    };
    const canvases = [
      { id: "first", boards: [{ file: "one", title: "A board" }] },
      { id: "other", boards: [] },
    ];
    expect(screenGroups(rows, bindings, canvases)).toEqual([
      {
        id: "first\none",
        canvas: "first",
        board: "one",
        ids: ["a", "b"],
        t: "A board",
      },
      {
        id: "other\none",
        canvas: "other",
        board: "one",
        ids: ["b", "c"],
        t: "one",
      },
    ]);
    expect(screenGroups([], {}, canvases)).toEqual([]);
  });
});
