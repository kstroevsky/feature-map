import { describe, expect, it } from "vitest";
import { workspaceAreaEdges, type WorkspaceAreaLink } from "./area-edges";

const areas: Record<string, string> = {
  a: "A",
  b: "B",
  c: "A",
  d: "B",
  e: "C",
};
const areaFor = (id: string) => areas[id]!;
const translate = (text: string) => `translated ${text}`;

describe("workspace area-level relationship aggregation", () => {
  const links: WorkspaceAreaLink[] = [
    { layer: "flow", a: "a", b: "b", dir: true },
    { layer: "flow", a: "b", b: "a", dir: true },
    { layer: "needs", a: "c", b: "d", dir: true },
    { layer: "needs", a: "a", b: "c", dir: true },
    { layer: "related", a: "d", b: "e", dir: false },
  ];

  it("preserves layer grouping, reverse direction, labels, and normalized weight", () => {
    expect(workspaceAreaEdges(links, areaFor, true, true, translate)).toEqual([
      {
        sourceArea: "A",
        targetArea: "B",
        layer: "flow",
        count: 2,
        weight: 1,
        directed: false,
        label: "translated 2 flow links",
      },
      {
        sourceArea: "A",
        targetArea: "B",
        layer: "needs",
        count: 1,
        weight: 0.5,
        directed: true,
        label: "translated 1 need",
      },
      {
        sourceArea: "B",
        targetArea: "C",
        layer: "related",
        count: 1,
        weight: 0.5,
        directed: false,
        label: "translated 1 link",
      },
    ]);
  });

  it("keeps the active flow while area lines are hidden", () => {
    expect(workspaceAreaEdges(links, areaFor, false, false, translate)).toEqual(
      [],
    );
    expect(workspaceAreaEdges(links, areaFor, false, true, translate)).toEqual([
      {
        sourceArea: "A",
        targetArea: "B",
        layer: "flow",
        count: 2,
        weight: 1,
        directed: false,
        label: "translated 2 flow links",
      },
    ]);
  });

  it("reverses unanimous directional connections", () => {
    expect(
      workspaceAreaEdges(
        [{ a: "b", b: "a", layer: "needs", dir: true }],
        areaFor,
        true,
        false,
        translate,
      ),
    ).toEqual([
      {
        sourceArea: "B",
        targetArea: "A",
        layer: "needs",
        count: 1,
        weight: 1,
        directed: true,
        label: "translated 1 need",
      },
    ]);
  });
});
