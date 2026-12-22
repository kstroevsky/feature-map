import { describe, expect, it, vi } from "vitest";
import type { WorkspaceReplay } from "../../../../packages/core/src/commands/workspace-history";
import { createWorkspaceListCommandController } from "./workspace-list-command-controller";

function createHarness() {
  const applyCommand =
    vi.fn<
      (
        label: string,
        changes: readonly WorkspaceReplay[],
        afterApply?: () => void,
      ) => void
    >();
  const getList = vi.fn((id: string) =>
    id === "list-1" ? { title: "Saved", ids: ["a", "b"] } : undefined,
  );
  const getMoveContext = vi.fn(() => ({
    navigationIds: ["a", "b", "c"],
    featureRank: (id: string) =>
      ({ a: 10, b: 20, c: 30 })[id as "a" | "b" | "c"],
  }));
  const getMembershipContext = vi.fn(() => ({
    queueIds: ["a"],
    navigationIds: ["a", "b", "c"],
    featureRank: (id: string) =>
      ({ a: 1, b: null, c: null })[id as "a" | "b" | "c"],
  }));

  return {
    applyCommand,
    getList,
    getMoveContext,
    getMembershipContext,
    controller: createWorkspaceListCommandController({
      history: { applyCommand },
      getList,
      getMoveContext,
      getMembershipContext,
    }),
  };
}

describe("workspace list command controller", () => {
  it("plans list creation and records it in workspace history", () => {
    const harness = createHarness();

    harness.controller.applyCreateCommand("New list", {
      type: "list.create",
      id: "list-2",
      title: "Ideas",
      featureIds: ["a", "c"],
    });

    expect(harness.applyCommand).toHaveBeenCalledWith("New list", [
      {
        kind: "list",
        id: "list-2",
        patch: { title: "Ideas", ids: ["a", "c"] },
      },
    ]);
  });

  it("validates list deletion against the host and preserves its after-apply callback", () => {
    const harness = createHarness();
    const afterApply = vi.fn();

    harness.controller.applyDeleteCommand(
      "Delete list",
      { type: "list.delete", listId: "list-1" },
      afterApply,
    );

    expect(harness.getList).toHaveBeenCalledWith("list-1");
    expect(harness.applyCommand).toHaveBeenCalledWith(
      "Delete list",
      [{ kind: "list", id: "list-1", patch: { deleted: true } }],
      afterApply,
    );
  });

  it("plans member moves with fresh navigation context and reports the moved count after apply", () => {
    const harness = createHarness();
    const afterApply = vi.fn();

    harness.controller.applyMoveCommand(
      "Move member",
      {
        type: "list.moveMembers",
        list: { id: "list-1", kind: "mine", ids: ["a", "b", "c"] },
        featureIds: ["c"],
        position: 1,
      },
      afterApply,
    );

    expect(harness.getMoveContext).toHaveBeenCalledOnce();
    expect(harness.applyCommand).toHaveBeenCalledWith(
      "Move member",
      [
        {
          kind: "list",
          id: "list-1",
          patch: { ids: ["c", "a", "b"] },
        },
      ],
      expect.any(Function),
    );
    harness.applyCommand.mock.calls[0]?.[2]?.();
    expect(afterApply).toHaveBeenCalledWith(1);
  });

  it("preserves the no-op move callback used by the legacy explanation", () => {
    const harness = createHarness();
    const afterApply = vi.fn();

    harness.controller.applyMoveCommand(
      "Move outside member",
      {
        type: "list.moveMembers",
        list: { id: "smart:list", kind: "smart", ids: ["a", "b"] },
        featureIds: ["c"],
        position: 1,
      },
      afterApply,
    );

    expect(harness.applyCommand).toHaveBeenCalledWith(
      "Move outside member",
      [],
      expect.any(Function),
    );
    harness.applyCommand.mock.calls[0]?.[2]?.();
    expect(afterApply).toHaveBeenCalledWith(0);
  });

  it("plans membership changes using current queue and navigation context", () => {
    const harness = createHarness();

    harness.controller.applyMembershipCommand("Add member", {
      type: "list.addMembers",
      list: { id: "list-1", kind: "mine", ids: ["a"] },
      featureIds: ["b", "c"],
    });

    expect(harness.getMembershipContext).toHaveBeenCalledOnce();
    expect(harness.applyCommand).toHaveBeenCalledWith("Add member", [
      { kind: "list", id: "list-1", patch: { ids: ["a", "b", "c"] } },
    ]);
  });

  it("does not record a deletion when the saved list is missing", () => {
    const harness = createHarness();

    expect(() =>
      harness.controller.applyDeleteCommand("Delete list", {
        type: "list.delete",
        listId: "missing",
      }),
    ).toThrow("Unknown workspace list: missing");
    expect(harness.applyCommand).not.toHaveBeenCalled();
  });
});
