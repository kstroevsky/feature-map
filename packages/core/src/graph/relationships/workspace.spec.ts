import { describe, expect, it } from "vitest";
import {
  projectWorkspaceRelationships,
  visibleWorkspaceRelationships,
  type WorkspaceRelationship,
} from "./workspace";

describe("workspace relationship projection", () => {
  it("keeps visible, ordered, deduplicated relationships and their individual reasons", () => {
    const decision = { ids: ["b", "a", "c", "hidden"], t: "Choose sharing" };
    const links: Record<string, { to: string; kind: string }[]> = {
      a: [
        { to: "c", kind: "needs" },
        { to: "b", kind: "related" },
        { to: "a", kind: "needs" },
        { to: "hidden", kind: "needs" },
      ],
      c: [{ to: "a", kind: "related" }],
      hidden: [{ to: "b", kind: "needs" }],
    };
    const projection = projectWorkspaceRelationships(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      [
        { a: "a", b: "b", group: "f1", s: "Step 1" },
        { a: "a", b: "b", group: "f2", s: "Step 2" },
        { a: "hidden", b: "b", group: "f1", s: "Hidden" },
      ],
      [decision],
      [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "hidden" }],
      (id) => links[id] || [],
    );

    expect(projection).toEqual([
      {
        layer: "flow",
        a: "a",
        b: "b",
        dir: true,
        why: [
          { flow: "f1", s: "Step 1" },
          { flow: "f2", s: "Step 2" },
        ],
      },
      { layer: "decision", a: "a", b: "b", dir: false, why: [{ g: decision }] },
      { layer: "decision", a: "b", b: "c", dir: false, why: [{ g: decision }] },
      { layer: "decision", a: "a", b: "c", dir: false, why: [{ g: decision }] },
      { layer: "needs", a: "a", b: "c", dir: true, why: [{}] },
      { layer: "related", a: "a", b: "b", dir: false, why: [{}] },
      { layer: "related", a: "a", b: "c", dir: false, why: [{}] },
    ]);
    expect(projection[1]!.why[0]!.g).toBe(decision);
    expect(links.a).toHaveLength(4);
    expect(decision.ids).toEqual(["b", "a", "c", "hidden"]);
  });

  it("filters by layer and active flow, then shares screen paths across boards", () => {
    const input: WorkspaceRelationship[] = [
      {
        layer: "flow",
        a: "a",
        b: "b",
        dir: true,
        why: [
          { flow: "one", s: "1 → 2" },
          { flow: "two", s: "3 → 4" },
        ],
      },
      {
        layer: "decision",
        a: "b",
        b: "c",
        dir: false,
        why: [{ g: { ids: ["b", "c"], t: "Q" } }],
      },
      { layer: "needs", a: "a", b: "c", dir: true, why: [{}] },
    ];
    const shown = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const layers = {
      flow: true,
      decision: false,
      screen: true,
      needs: true,
      related: false,
    };
    const positions = {
      a: { x: 0, y: 0 },
      b: { x: 1, y: 0 },
      c: { x: 4, y: 0 },
    };
    const visible = visibleWorkspaceRelationships(
      input,
      shown,
      layers,
      "two",
      true,
      [
        { ids: ["a", "b", "c", "hidden"], t: "Settings" },
        { ids: ["b", "a"], t: "Home" },
      ],
      positions,
    );

    expect(visible).toEqual([
      {
        layer: "flow",
        a: "a",
        b: "b",
        dir: true,
        why: [{ flow: "two", s: "3 → 4" }],
      },
      { layer: "needs", a: "a", b: "c", dir: true, why: [{}] },
      {
        layer: "screen",
        a: "a",
        b: "b",
        dir: false,
        why: [{ board: "Settings" }, { board: "Home" }],
      },
      {
        layer: "screen",
        a: "b",
        b: "c",
        dir: false,
        why: [{ board: "Settings" }],
      },
    ]);
    expect(input[0]!.why).toHaveLength(2);
    expect(
      visibleWorkspaceRelationships(
        input,
        shown,
        layers,
        "unknown",
        false,
        [],
        positions,
      ),
    ).toEqual([{ layer: "needs", a: "a", b: "c", dir: true, why: [{}] }]);
    expect(
      visibleWorkspaceRelationships(
        input,
        shown,
        layers,
        null,
        false,
        [],
        positions,
      )[0]!.why,
    ).toHaveLength(2);
  });
});
