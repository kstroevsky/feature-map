import { describe, expect, it } from "vitest";
import {
  planWorkspaceListMembership,
  type WorkspaceListMembershipCommand,
} from "./workspace-list-membership";

const ranks: Record<string, number | null> = {
  export: 2.5,
  settings: null,
  breadcrumbs: null,
};
const context = {
  queueIds: ["export"],
  navigationIds: ["breadcrumbs", "settings", "export"],
  featureRank: (id: string) => ranks[id],
};
const manualList = { id: "l123", kind: "mine", ids: ["export", "settings"] };
const queueList = { id: "smart:queue", kind: "queue", ids: ["export"] };

describe("workspace list membership commands", () => {
  it("adds manual members once in selection order without changing the saved list", () => {
    expect(
      planWorkspaceListMembership(
        {
          type: "list.addMembers",
          list: manualList,
          featureIds: ["settings", "breadcrumbs", "breadcrumbs"],
        },
        context,
      ),
    ).toEqual([
      {
        kind: "list",
        id: "l123",
        patch: { ids: ["export", "settings", "breadcrumbs"] },
      },
    ]);
    expect(manualList.ids).toEqual(["export", "settings"]);
  });

  it("removes selected members while preserving the original manual order", () => {
    expect(
      planWorkspaceListMembership(
        {
          type: "list.removeMembers",
          list: manualList,
          featureIds: ["breadcrumbs", "export"],
        },
        context,
      ),
    ).toEqual([{ kind: "list", id: "l123", patch: { ids: ["settings"] } }]);
  });

  it("appends only unranked queue features in the navigation order", () => {
    expect(
      planWorkspaceListMembership(
        {
          type: "list.addMembers",
          list: queueList,
          featureIds: ["settings", "export", "breadcrumbs", "settings"],
        },
        context,
      ),
    ).toEqual([
      { kind: "feat", id: "breadcrumbs", patch: { rank: 3.5 } },
      { kind: "feat", id: "settings", patch: { rank: 4.5 } },
    ]);
  });

  it("removes ranked queue features and omits already-absent members", () => {
    expect(
      planWorkspaceListMembership(
        {
          type: "list.removeMembers",
          list: queueList,
          featureIds: ["settings", "export", "export"],
        },
        context,
      ),
    ).toEqual([{ kind: "feat", id: "export", patch: { rank: null } }]);
    expect(
      planWorkspaceListMembership(
        { type: "list.addMembers", list: queueList, featureIds: ["export"] },
        context,
      ),
    ).toEqual([]);
  });

  it("does not write membership changes for computed lists", () => {
    expect(
      planWorkspaceListMembership(
        {
          type: "list.addMembers",
          list: { ...manualList, kind: "smart" },
          featureIds: ["breadcrumbs"],
        },
        context,
      ),
    ).toEqual([]);
  });

  it("rejects malformed or unknown feature targets before producing writes", () => {
    const command: WorkspaceListMembershipCommand = {
      type: "list.addMembers",
      list: manualList,
      featureIds: ["export", "unknown"],
    };
    expect(() => planWorkspaceListMembership(command, context)).toThrow(
      "Unknown workspace feature: unknown",
    );
    expect(
      planWorkspaceListMembership({ ...command, featureIds: [] }, context),
    ).toEqual([{ kind: "list", id: "l123", patch: { ids: manualList.ids } }]);
    expect(() =>
      planWorkspaceListMembership(
        {
          ...command,
          featureIds: null,
        } as unknown as WorkspaceListMembershipCommand,
        context,
      ),
    ).toThrow("Workspace feature IDs must be an array");
    expect(() =>
      planWorkspaceListMembership(
        {
          ...command,
          type: "unknown",
        } as unknown as WorkspaceListMembershipCommand,
        context,
      ),
    ).toThrow("Unsupported workspace list command");
    expect(() =>
      planWorkspaceListMembership(
        { ...command, list: queueList, featureIds: ["settings"] },
        { ...context, featureRank: () => null },
      ),
    ).toThrow("Missing rank for last queue feature: export");
  });
});
