import { describe, expect, it } from "vitest";
import { projectWorkspaceRelationships } from "./workspace";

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
});
