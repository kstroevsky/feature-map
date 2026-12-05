import { describe, expect, it } from "vitest";
import { planWorkspaceListMove } from "./workspace-list-order";

const ranks: Record<string, number | null> = {
  a: 10,
  b: 20,
  c: 30,
  newcomer: null,
};
const context = {
  navigationIds: ["a", "b", "c", "newcomer"],
  featureRank: (id: string) => ranks[id],
};
const list = { id: "l123", kind: "mine", ids: ["a", "b", "c"] };

describe("workspace list move command", () => {
  it("moves members of a manual list and retains the original snapshot", () => {
    expect(
      planWorkspaceListMove(
        { type: "list.moveMembers", list, featureIds: ["c"], position: 1 },
        context,
      ),
    ).toEqual({
      moved: 1,
      changes: [{ kind: "list", id: "l123", patch: { ids: ["c", "a", "b"] } }],
    });
    expect(list.ids).toEqual(["a", "b", "c"]);
  });

  it("accepts newly added manual and queue members but limits computed lists to existing members", () => {
    const move = {
      type: "list.moveMembers" as const,
      list,
      featureIds: ["newcomer"],
      position: 2,
    };
    expect(planWorkspaceListMove(move, context).changes).toEqual([
      { kind: "list", id: "l123", patch: { ids: ["a", "newcomer", "b", "c"] } },
    ]);
    expect(
      planWorkspaceListMove(
        { ...move, list: { ...list, kind: "smart" } },
        context,
      ),
    ).toEqual({ moved: 0, changes: [] });
  });

  it("persists reordered computed list positions through the saved order field", () => {
    for (const kind of ["smart", "flow"]) {
      expect(
        planWorkspaceListMove(
          {
            type: "list.moveMembers",
            list: { ...list, kind },
            featureIds: ["c"],
            position: 1,
          },
          context,
        ),
      ).toEqual({
        moved: 1,
        changes: [
          { kind: "list", id: "l123", patch: { order: ["c", "a", "b"] } },
        ],
      });
    }
  });

  it("renumbers the queue using current ranks and omits already-correct ranks", () => {
    expect(
      planWorkspaceListMove(
        {
          type: "list.moveMembers",
          list: { ...list, kind: "queue" },
          featureIds: ["c"],
          position: 1,
        },
        context,
      ),
    ).toEqual({
      moved: 1,
      changes: [
        { kind: "feat", id: "c", patch: { rank: 1 } },
        { kind: "feat", id: "a", patch: { rank: 2 } },
        { kind: "feat", id: "b", patch: { rank: 3 } },
      ],
    });
    expect(
      planWorkspaceListMove(
        {
          type: "list.moveMembers",
          list: { ...list, kind: "queue" },
          featureIds: ["b"],
          position: 2,
        },
        {
          ...context,
          featureRank: (id) => ({ a: 1, b: 2, c: 3 })[id as "a" | "b" | "c"],
        },
      ),
    ).toEqual({ moved: 1, changes: [] });
  });

  it("validates all queue members before returning any writes", () => {
    expect(() =>
      planWorkspaceListMove(
        {
          type: "list.moveMembers",
          list: { ...list, kind: "queue" },
          featureIds: ["newcomer"],
          position: 1,
        },
        {
          ...context,
          featureRank: (id) => (id === "c" ? undefined : ranks[id]),
        },
      ),
    ).toThrow("Unknown workspace feature: c");
    expect(() =>
      planWorkspaceListMove(
        {
          type: "list.moveMembers",
          list,
          featureIds: ["a"],
          position: Infinity,
        },
        context,
      ),
    ).toThrow("Workspace list position must be finite");
  });
});
