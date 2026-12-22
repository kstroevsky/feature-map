import { describe, expect, it } from "vitest";
import { planWorkspaceListDelete } from "./delete";

describe("workspace list deletion", () => {
  it("plans a soft deletion without mutating the saved list", () => {
    const list = { title: "Research", ids: ["a", "b"] };
    expect(
      planWorkspaceListDelete(
        { type: "list.delete", listId: "research" },
        () => list,
      ),
    ).toEqual([{ kind: "list", id: "research", patch: { deleted: true } }]);
    expect(list).toEqual({ title: "Research", ids: ["a", "b"] });
  });

  it("rejects empty and missing list IDs", () => {
    expect(() =>
      planWorkspaceListDelete({ type: "list.delete", listId: "" }, () => null),
    ).toThrow("Workspace list ID must be a nonempty string");
    expect(() =>
      planWorkspaceListDelete(
        { type: "list.delete", listId: "missing" },
        () => undefined,
      ),
    ).toThrow("Unknown workspace list: missing");
  });
});
