import { describe, expect, it } from "vitest";
import { createWorkspacePositions } from "./workspace-positions";

describe("workspace position ownership", () => {
  it("preserves hydrated positions independently for each layout", () => {
    const positions = createWorkspacePositions({
      apos: { force: { Share: [120, 240] }, hierarchy: { Core: [360, 480] } },
      mpos: {
        force: { export: [20, 40] },
        hierarchy: { settings: [60, 80] },
      },
    });

    expect(positions.getState().areaPositionsFor("force")).toEqual({
      Share: [120, 240],
    });
    expect(positions.getState().manualPositionsFor("hierarchy")).toEqual({
      settings: [60, 80],
    });
    expect(positions.getState().apos).toEqual({
      force: { Share: [120, 240] },
      hierarchy: { Core: [360, 480] },
    });
  });

  it("creates missing layout maps and records new layout positions", () => {
    const positions = createWorkspacePositions({ apos: {}, mpos: {} });

    expect(positions.getState().areaPositionsFor("force")).toEqual({});
    expect(positions.getState().manualPositionsFor("force")).toEqual({});
    positions
      .getState()
      .setAreaPositionsForLayout("force", { Share: [100, 200] });
    positions
      .getState()
      .setManualPositionsForLayout("force", { export: [30, 50] });

    expect(positions.getState()).toMatchObject({
      apos: { force: { Share: [100, 200] } },
      mpos: { force: { export: [30, 50] } },
    });
  });

  it("replaces legacy maps without changing their saved layout values", () => {
    const positions = createWorkspacePositions({
      apos: { force: { Share: [10, 20] } },
      mpos: { force: { export: [30, 40] } },
    });

    positions.getState().replaceAreaPositions({
      hierarchy: { Core: [50, 60] },
    });
    positions.getState().replaceManualPositions({
      hierarchy: { settings: [70, 80] },
    });

    expect(positions.getState().apos).toEqual({
      hierarchy: { Core: [50, 60] },
    });
    expect(positions.getState().mpos).toEqual({
      hierarchy: { settings: [70, 80] },
    });
  });

  it("resets only the selected layout and preserves the other layout", () => {
    const positions = createWorkspacePositions({
      apos: {
        force: { Share: [10, 20] },
        hierarchy: { Core: [30, 40] },
      },
      mpos: {
        force: { export: [50, 60] },
        hierarchy: { settings: [70, 80] },
      },
    });

    positions.getState().resetLayout("hierarchy");

    expect(positions.getState().apos).toEqual({
      force: { Share: [10, 20] },
      hierarchy: {},
    });
    expect(positions.getState().mpos).toEqual({
      force: { export: [50, 60] },
      hierarchy: {},
    });
  });
});
