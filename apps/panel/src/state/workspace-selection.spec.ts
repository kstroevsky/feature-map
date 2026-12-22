import { describe, expect, it } from "vitest";
import { createWorkspaceSelection } from "./workspace-selection";

describe("workspace selection", () => {
  it("publishes immutable, ordered selection changes to subscribers", () => {
    const selection = createWorkspaceSelection();
    const seen: string[][] = [];
    const unsubscribe = selection.subscribe((state) => {
      seen.push([...state.selectedIds]);
    });
    const input = ["export", "settings"];
    selection.getState().setSelectedIds(input);
    input.push("later");
    selection.getState().toggleSelectedId("export");
    selection.getState().toggleSelectedId("breadcrumbs");
    selection.getState().setSelectedIds([]);
    unsubscribe();
    selection.getState().toggleSelectedId("after-unsubscribe");

    expect(seen).toEqual([
      ["export", "settings"],
      ["settings"],
      ["settings", "breadcrumbs"],
      [],
    ]);
    expect(selection.getState().selectedIds).toEqual(["after-unsubscribe"]);
    expect(Object.isFrozen(selection.getState().selectedIds)).toBe(true);
  });

  it("creates independent stores for separate panels", () => {
    const first = createWorkspaceSelection();
    const second = createWorkspaceSelection();
    first.getState().setSelectedIds(["one"]);
    expect(second.getState().selectedIds).toEqual([]);
    expect(first.getState().selectedIds).toEqual(["one"]);
  });
});
