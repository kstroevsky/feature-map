import { describe, expect, it } from "vitest";
import {
  projectWorkspaceLists,
  type WorkspaceListSources,
} from "./workspace-lists";

const sources: WorkspaceListSources = {
  savedLists: [{ id: "custom", title: "My list", ids: ["b", "missing", "a"] }],
  queueIds: ["b", "a"],
  statusDefinitions: [
    { k: "approved", t: "Approved" },
    { k: "decision", t: "Needs decision" },
    { k: "refine", t: "Needs refinement" },
    { k: "experimental", t: "Experimental" },
    { k: "out", t: "Left out" },
  ],
  currentPhase: { id: "mvp", title: "MVP", subtitle: "First release" },
  features: [
    {
      id: "a",
      status: "approved",
      phase: "mvp",
      isNew: false,
      hasNote: true,
      unbound: false,
    },
    {
      id: "b",
      status: "decision",
      phase: "later",
      isNew: true,
      hasNote: false,
      unbound: true,
    },
    {
      id: "c",
      status: "approved",
      phase: "mvp",
      isNew: true,
      hasNote: false,
      unbound: true,
    },
    {
      id: "d",
      status: "out",
      phase: "mvp",
      isNew: false,
      hasNote: true,
      unbound: false,
    },
  ],
  flows: [
    {
      id: "route",
      title: "Customer route",
      featureIds: ["a", "b", "missing", "c"],
    },
  ],
  savedOrders: {
    "smart:approved": { order: ["c", "missing", "a"] },
    "smart:flow:route": { order: ["b", "a"] },
  },
  isFeature: (id) => id !== "missing",
};

describe("workspace list projection", () => {
  it("preserves list kinds, order, smart membership, custom and flow IDs", () => {
    const snapshot = JSON.stringify({
      savedLists: sources.savedLists,
      queueIds: sources.queueIds,
      features: sources.features,
      flows: sources.flows,
      savedOrders: sources.savedOrders,
    });
    expect(projectWorkspaceLists(sources)).toEqual([
      { id: "custom", t: "My list", kind: "mine", ids: ["b", "a"] },
      { id: "smart:queue", t: "Your queue", kind: "queue", ids: ["b", "a"] },
      { id: "smart:approved", t: "Approved", kind: "smart", ids: ["c", "a"] },
      { id: "smart:decision", t: "Needs decision", kind: "smart", ids: ["b"] },
      { id: "smart:refine", t: "Needs refinement", kind: "smart", ids: [] },
      { id: "smart:experimental", t: "Experimental", kind: "smart", ids: [] },
      {
        id: "smart:phase",
        t: "MVP · First release",
        kind: "smart",
        ids: ["a", "c", "d"],
      },
      {
        id: "smart:new",
        t: "New since your last visit",
        kind: "smart",
        ids: ["b", "c"],
      },
      {
        id: "smart:notes",
        t: "With your notes",
        kind: "smart",
        ids: ["a", "d"],
      },
      {
        id: "smart:unbound",
        t: "Not on the design",
        kind: "smart",
        ids: ["b", "c"],
      },
      {
        id: "smart:flow:route",
        t: "Customer route",
        kind: "flow",
        ids: ["b", "a", "c"],
      },
    ]);
    expect(
      JSON.stringify({
        savedLists: sources.savedLists,
        queueIds: sources.queueIds,
        features: sources.features,
        flows: sources.flows,
        savedOrders: sources.savedOrders,
      }),
    ).toBe(snapshot);
  });

  it("omits the unknown phase and excludes the left-out smart status", () => {
    const lists = projectWorkspaceLists({
      ...sources,
      savedLists: [{ id: "empty", title: "Empty" }],
      statusDefinitions: [{ k: "out", t: "Left out" }],
      currentPhase: null,
      flows: [],
    });
    expect(lists.map((list) => list.id)).toEqual([
      "empty",
      "smart:queue",
      "smart:new",
      "smart:notes",
      "smart:unbound",
    ]);
    expect(lists[0]!.ids).toEqual([]);
    expect(lists[1]!.ids).not.toBe(sources.queueIds);
    expect(lists[1]!.ids).toEqual(sources.queueIds);
  });

  it("includes the left-out status when the caller requests it", () => {
    const lists = projectWorkspaceLists({
      ...sources,
      savedLists: [],
      includeOut: true,
    });

    expect(lists.map((list) => list.id)).toContain("smart:out");
    expect(lists.find((list) => list.id === "smart:out")?.ids).toEqual(["d"]);
    expect(lists.findIndex((list) => list.id === "smart:out")).toBeLessThan(
      lists.findIndex((list) => list.id === "smart:phase"),
    );
  });
});
