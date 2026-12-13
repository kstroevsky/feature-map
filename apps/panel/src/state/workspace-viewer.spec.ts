import { describe, expect, it } from "vitest";
import { createWorkspaceViewer } from "./workspace-viewer";

describe("workspace viewer preferences", () => {
  it("owns layout, layers and rail with immutable updates", () => {
    const saved = {
      layout: "force",
      layers: { flow: true, needs: true },
      rail: true,
      flow: undefined,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
    };
    const viewer = createWorkspaceViewer(saved);
    const changes: string[] = [];
    viewer.subscribe((state) => changes.push(state.layout));
    saved.layers.needs = false;
    expect(viewer.getState().layers.needs).toBe(true);

    viewer.getState().toggleLayer("needs");
    viewer.getState().setLayout("hierarchy");
    viewer.getState().setRail(false);
    expect(viewer.getState()).toMatchObject({
      layout: "hierarchy",
      layers: { flow: true, needs: false },
      rail: false,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
    });
    expect(changes).toEqual(["force", "hierarchy", "hierarchy"]);
    expect(Object.isFrozen(viewer.getState().layers)).toBe(true);
  });

  it("chooses a named flow and enables its layer in one notification", () => {
    const viewer = createWorkspaceViewer({
      layout: "force",
      layers: { flow: false, needs: true },
      rail: true,
      flow: undefined,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
    });
    const observations: Array<{ flow: string | undefined; layer: boolean }> =
      [];
    viewer.subscribe((state) =>
      observations.push({
        flow: state.flow,
        layer: state.layers.flow ?? false,
      }),
    );

    viewer.getState().chooseFlow("onboarding");
    expect(observations).toEqual([{ flow: "onboarding", layer: true }]);
    viewer.getState().setLayers({ flow: false });
    viewer.getState().setFlow(undefined);
    expect(viewer.getState().layers.flow).toBe(false);
    expect(viewer.getState().flow).toBeUndefined();
  });

  it("owns persisted relationship and legend visibility preferences", () => {
    const viewer = createWorkspaceViewer({
      layout: "force",
      layers: { flow: true },
      rail: true,
      flow: undefined,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
    });
    const snapshots: Array<{
      lines: boolean;
      areaLinks: boolean;
      screenLines: boolean;
      key: boolean;
    }> = [];
    viewer.subscribe((state) =>
      snapshots.push({
        lines: state.lines,
        areaLinks: state.areaLinks,
        screenLines: state.screenLines,
        key: state.key,
      }),
    );

    viewer.getState().setLines(true);
    viewer.getState().setAreaLinks(true);
    viewer.getState().setScreenLines(true);
    viewer.getState().setKey(false);

    expect(snapshots).toEqual([
      { lines: true, areaLinks: false, screenLines: false, key: true },
      { lines: true, areaLinks: true, screenLines: false, key: true },
      { lines: true, areaLinks: true, screenLines: true, key: true },
      { lines: true, areaLinks: true, screenLines: true, key: false },
    ]);
  });
});
