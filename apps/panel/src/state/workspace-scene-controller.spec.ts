import { describe, expect, it, vi } from "vitest";
import {
  createWorkspaceSceneController,
  type WorkspaceSceneController,
  type WorkspaceSceneData,
  type WorkspaceSceneDrawPhase,
  type WorkspaceSceneElement,
  type WorkspaceSceneRenderer,
} from "./workspace-scene-controller";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class FakeRenderer implements WorkspaceSceneRenderer {
  nodes: WorkspaceSceneElement[] = [];
  edges: WorkspaceSceneElement[] = [];
  readonly calls: string[] = [];
  readonly data: WorkspaceSceneData[] = [];
  options = { node: { style: "base" } as Record<string, unknown> };
  nextRender: Promise<unknown> | null = null;
  nextDraws: Promise<unknown>[] = [];

  getSceneData() {
    return { nodes: this.nodes, edges: this.edges };
  }

  updateScene(data: WorkspaceSceneData) {
    this.calls.push("setData");
    this.data.push(data);
    this.nodes = data.nodes;
    this.edges = data.edges;
    const first = !this.drawn;
    this.calls.push(first ? "render" : "draw");
    if (first) {
      const next = this.nextRender;
      this.nextRender = null;
      return Promise.resolve(next || Promise.resolve()).then(() => {
        this.drawn = true;
      });
    }
    return this.nextDraws.shift() || Promise.resolve();
  }

  updateNodeStyles(state: Record<string, unknown>) {
    this.calls.push("setNode");
    this.options = {
      ...this.options,
      node: { ...this.options.node, state },
    };
    this.calls.push("draw");
    return this.nextDraws.shift() || Promise.resolve();
  }

  drawn = false;
}

function makeScene(): WorkspaceSceneData {
  return {
    nodes: [
      {
        id: "f:export",
        data: { kind: "feat", flowSteps: [{ id: "step-1" }] },
      },
      {
        id: "a:Share",
        data: { kind: "glyph", mix: { approved: 1 } },
      },
    ],
    edges: [{ id: "e:needs", data: { why: { label: "depends on" } } }],
    combos: [],
  };
}

function createHarness() {
  const graph = new FakeRenderer();
  const afterDraw = vi.fn<(phase: WorkspaceSceneDrawPhase) => void>();
  const onError = vi.fn<(error: unknown, phase: "scene" | "theme") => void>();
  const fit = vi.fn(() => Promise.resolve());
  let key = "initial";
  let active = true;
  let sceneFactory = makeScene;
  const controller: WorkspaceSceneController = createWorkspaceSceneController({
    getRenderer: () => graph,
    getSceneKey: () => key,
    buildScene: () => sceneFactory(),
    placeScene: vi.fn(),
    fit,
    isActive: () => active,
    nodeStateStyles: () => ({ selected: { fill: "current" } }),
    afterDraw,
    onError,
  });

  return {
    graph,
    controller,
    afterDraw,
    onError,
    fit,
    setKey(value: string) {
      key = value;
    },
    setActive(value: boolean) {
      active = value;
    },
    setSceneFactory(factory: () => WorkspaceSceneData) {
      sceneFactory = factory;
    },
  };
}

describe("workspace scene controller", () => {
  it("renders the first scene and draws later scene changes", async () => {
    const harness = createHarness();

    await harness.controller.sync();
    harness.setKey("changed");
    await harness.controller.sync();

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setData",
      "draw",
    ]);
    expect(harness.fit).toHaveBeenCalledOnce();
    expect(harness.afterDraw.mock.calls).toEqual([["scene"], ["scene"]]);
    expect(harness.controller.getState()).toMatchObject({
      busy: null,
      again: false,
      drawn: true,
      signature: "changed",
      fitted: true,
    });
  });

  it("coalesces scene changes that arrive during an active draw", async () => {
    const harness = createHarness();
    const render = deferred();
    harness.graph.nextRender = render.promise;

    const first = harness.controller.sync();
    harness.setKey("latest");
    const queued = harness.controller.sync();

    expect(queued).toBe(first);
    expect(harness.controller.getState().again).toBe(true);
    render.resolve();
    await first;

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setData",
      "draw",
    ]);
    expect(harness.controller.getState()).toMatchObject({
      busy: null,
      again: false,
      signature: "latest",
    });
  });

  it("updates interaction state without redrawing an unchanged scene", async () => {
    const harness = createHarness();
    await harness.controller.sync();

    await harness.controller.sync();

    expect(harness.graph.calls).toEqual(["setData", "render"]);
    expect(harness.afterDraw.mock.calls).toEqual([["scene"], ["unchanged"]]);
  });

  it("reuses stable nested payloads and preserves renderer style state", async () => {
    const harness = createHarness();
    const firstScene = makeScene();
    let builds = 0;
    harness.setSceneFactory(() => {
      const scene = builds++ === 0 ? firstScene : makeScene();
      if (builds === 1) {
        scene.nodes[0]!.style = { zIndex: 7, visibility: "hidden" };
      }
      return scene;
    });

    await harness.controller.sync();
    harness.setKey("changed");
    await harness.controller.sync();

    const next = harness.graph.data[1]!;
    expect(next.nodes[0]!.data?.flowSteps).toBe(
      firstScene.nodes[0]!.data?.flowSteps,
    );
    expect(next.nodes[1]!.data?.mix).toBe(firstScene.nodes[1]!.data?.mix);
    expect(next.edges[0]!.data?.why).toBe(firstScene.edges[0]!.data?.why);
    expect(next.nodes[0]!.style).toEqual({
      zIndex: 7,
      visibility: "hidden",
    });
  });

  it("defers a theme refresh while inactive and applies it when active", async () => {
    const harness = createHarness();
    await harness.controller.sync();
    harness.setActive(false);
    harness.controller.markThemeDirty();

    expect(harness.controller.refreshTheme()).toBeUndefined();
    expect(harness.controller.getState().themeDirty).toBe(true);

    harness.setActive(true);
    await harness.controller.refreshTheme();

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setNode",
      "draw",
    ]);
    expect(harness.controller.getState().themeDirty).toBe(false);
    expect(harness.afterDraw.mock.calls.at(-1)).toEqual(["theme"]);
  });

  it("refreshes the theme after a scene draw that was already in flight", async () => {
    const harness = createHarness();
    const render = deferred();
    harness.graph.nextRender = render.promise;

    const sceneDraw = harness.controller.sync();
    harness.controller.markThemeDirty();
    expect(harness.controller.refreshTheme()).toBe(sceneDraw);
    render.resolve();
    await sceneDraw;

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setNode",
      "draw",
    ]);
    expect(harness.controller.getState().themeDirty).toBe(false);
  });

  it("repeats a theme draw when another theme change arrives during it", async () => {
    const harness = createHarness();
    await harness.controller.sync();
    const firstThemeDraw = deferred();
    const secondThemeDraw = deferred();
    harness.graph.nextDraws.push(
      firstThemeDraw.promise,
      secondThemeDraw.promise,
    );
    harness.controller.markThemeDirty();

    const refresh = harness.controller.refreshTheme();
    harness.controller.markThemeDirty();
    firstThemeDraw.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setNode",
      "draw",
      "setNode",
      "draw",
    ]);
    secondThemeDraw.resolve();
    await refresh;

    expect(harness.controller.getState()).toMatchObject({
      busy: null,
      themeDirty: false,
    });
  });

  it("keeps a failed theme refresh dirty and clears the active draw", async () => {
    const harness = createHarness();
    await harness.controller.sync();
    const error = new Error("theme draw failed");
    harness.graph.nextDraws.push(Promise.reject(error));
    harness.controller.markThemeDirty();

    await harness.controller.refreshTheme();

    expect(harness.controller.getState()).toMatchObject({
      busy: null,
      themeDirty: true,
    });
    expect(harness.onError).toHaveBeenCalledWith(error, "theme");
  });

  it("clears the active draw after a failed scene render", async () => {
    const harness = createHarness();
    const error = new Error("scene render failed");
    harness.graph.nextRender = Promise.reject(error);

    await harness.controller.sync();

    expect(harness.controller.getState()).toMatchObject({
      busy: null,
      drawn: false,
    });
    expect(harness.onError).toHaveBeenCalledWith(error, "scene");
  });

  it("invalidates the scene and fit independently", async () => {
    const harness = createHarness();
    await harness.controller.sync();

    harness.controller.resetFit();
    expect(harness.controller.getState()).toMatchObject({
      signature: "initial",
      fitted: false,
    });
    await harness.controller.sync();
    expect(harness.fit).toHaveBeenCalledTimes(2);

    harness.controller.invalidate();
    expect(harness.controller.getState()).toMatchObject({
      signature: "",
      fitted: false,
    });
  });

  it("retries a failed fit without redrawing an already rendered scene", async () => {
    const harness = createHarness();
    const error = new Error("fit failed");
    harness.fit.mockRejectedValueOnce(error);

    await harness.controller.sync();
    expect(harness.controller.getState()).toMatchObject({
      drawn: true,
      signature: "initial",
      fitted: false,
      busy: null,
    });
    expect(harness.onError).toHaveBeenCalledWith(error, "scene");

    await harness.controller.sync();
    expect(harness.graph.calls).toEqual(["setData", "render"]);
    expect(harness.fit).toHaveBeenCalledTimes(2);
    expect(harness.controller.getState().fitted).toBe(true);
    expect(harness.afterDraw).toHaveBeenCalledWith("scene");
  });

  it("honors an invalidation during a render even with the same scene key", async () => {
    const harness = createHarness();
    const rendering = deferred();
    harness.graph.nextRender = rendering.promise;

    const pending = harness.controller.sync();
    harness.controller.invalidate();
    rendering.resolve();
    await pending;

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setData",
      "draw",
    ]);
    expect(harness.controller.getState()).toMatchObject({
      signature: "initial",
      fitted: true,
      again: false,
      busy: null,
    });
  });

  it("does not lose a fit reset while an earlier fit is pending", async () => {
    const harness = createHarness();
    const fitting = deferred();
    harness.fit.mockImplementationOnce(() => fitting.promise);

    const pending = harness.controller.sync();
    await Promise.resolve();
    await Promise.resolve();
    harness.controller.resetFit();
    fitting.resolve();
    await pending;

    expect(harness.graph.calls).toEqual(["setData", "render"]);
    expect(harness.fit).toHaveBeenCalledTimes(2);
    expect(harness.controller.getState()).toMatchObject({
      fitted: true,
      again: false,
      busy: null,
    });
  });

  it("applies a pending scene change after a theme draw failure", async () => {
    const harness = createHarness();
    await harness.controller.sync();
    const failedTheme = deferred();
    harness.graph.nextDraws.push(failedTheme.promise);
    harness.controller.markThemeDirty();
    const pending = harness.controller.refreshTheme();

    harness.setKey("changed");
    expect(harness.controller.sync()).toBe(pending);
    failedTheme.reject(new Error("theme failed"));
    await pending;

    expect(harness.graph.calls).toEqual([
      "setData",
      "render",
      "setNode",
      "draw",
      "setData",
      "draw",
      "setNode",
      "draw",
    ]);
    expect(harness.controller.getState()).toMatchObject({
      signature: "changed",
      themeDirty: false,
      busy: null,
    });
    expect(harness.onError).toHaveBeenCalledWith(expect.any(Error), "theme");
  });

  it("keeps theme changes pending when the scene becomes inactive", async () => {
    const harness = createHarness();
    const rendering = deferred();
    harness.graph.nextRender = rendering.promise;
    const pending = harness.controller.sync();
    harness.controller.markThemeDirty();
    harness.setActive(false);
    rendering.resolve();
    await pending;

    expect(harness.controller.getState().themeDirty).toBe(true);
    expect(harness.graph.calls).toEqual(["setData", "render"]);
    harness.setActive(true);
    await harness.controller.refreshTheme();
    expect(harness.graph.calls.slice(-2)).toEqual(["setNode", "draw"]);
  });

  it("recovers after a failed subsequent draw", async () => {
    const harness = createHarness();
    await harness.controller.sync();
    harness.setKey("changed");
    harness.graph.nextDraws.push(Promise.reject(new Error("draw failed")));

    await harness.controller.sync();
    expect(harness.controller.getState()).toMatchObject({
      signature: "initial",
      drawn: true,
      busy: null,
    });
    await harness.controller.sync();
    expect(harness.controller.getState().signature).toBe("changed");
    expect(harness.graph.calls.filter((call) => call === "draw")).toHaveLength(
      2,
    );
  });

  it("restores the dirty flag if setting theme styles throws", async () => {
    const harness = createHarness();
    await harness.controller.sync();
    const error = new Error("node style update failed");
    vi.spyOn(harness.graph, "updateNodeStyles").mockImplementationOnce(() => {
      throw error;
    });
    harness.controller.markThemeDirty();

    await harness.controller.refreshTheme();
    expect(harness.controller.getState()).toMatchObject({
      busy: null,
      themeDirty: true,
    });
    expect(harness.onError).toHaveBeenCalledWith(error, "theme");
    await harness.controller.refreshTheme();
    expect(harness.controller.getState().themeDirty).toBe(false);
  });
});
