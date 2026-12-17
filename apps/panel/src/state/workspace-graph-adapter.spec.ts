import { describe, expect, it, vi } from "vitest";
import {
  createWorkspaceGraphAdapter,
  type WorkspaceGraphAdapterCallbacks,
  type WorkspaceGraphAdapterNativeEvent,
  type WorkspaceGraphAdapterGraph,
} from "./workspace-graph-adapter";
import type {
  WorkspaceSceneData,
  WorkspaceSceneElement,
} from "./workspace-scene-controller";

class FakeGraph implements WorkspaceGraphAdapterGraph {
  static latest: FakeGraph | null = null;
  readonly listeners = new Map<
    string,
    (event: WorkspaceGraphAdapterNativeEvent) => void
  >();
  readonly translations: Array<{
    elements: Record<string, [number, number]>;
    animation: boolean;
  }> = [];
  readonly zoomCalls: Array<{
    zoom: number;
    animation: boolean;
    origin?: [number, number];
  }> = [];
  readonly cameraTranslations: Array<{
    delta: [number, number];
    animation: boolean;
  }> = [];
  readonly fitCalls: Array<{ options: unknown; animation: boolean }> = [];
  readonly sizes: Array<[number, number]> = [];
  options: Record<string, unknown>;
  zoom = 1;
  zoomError: Error | null = null;
  destroyed = 0;
  sceneNodes: WorkspaceSceneElement[] = [];
  sceneEdges: WorkspaceSceneElement[] = [];
  readonly sceneCalls: string[] = [];
  readonly elementPositions = new Map<string, [number, number]>();
  readonly elementStates = new Map<string, string[]>();
  readonly elementVisibility = new Map<string, "visible" | "hidden">();
  readonly elementStateCalls: Array<{
    state: Record<string, string[]>;
    animation: boolean;
  }> = [];
  readonly visibilityCalls: Array<{
    visibility: Record<string, "visible" | "hidden">;
    animation: boolean;
  }> = [];
  readonly renderedElements = new Map<
    string,
    {
      getShape(name: string):
        | {
            attributes?: Record<string, unknown>;
            getPoint?(ratio: number): { x: number; y: number };
          }
        | undefined;
    }
  >();
  readonly context: NonNullable<WorkspaceGraphAdapterGraph["context"]>;

  constructor(options: Record<string, unknown>) {
    this.options = options;
    FakeGraph.latest = this;
    this.context = {
      element: {
        getElement: (id) => this.renderedElements.get(id),
      },
    };
  }

  on(
    event: string,
    handler: (event: WorkspaceGraphAdapterNativeEvent) => void,
  ) {
    this.listeners.set(event, handler);
  }

  getNodeData(): WorkspaceSceneElement[];
  getNodeData(id: string): WorkspaceSceneElement | undefined;
  getNodeData(
    id?: string,
  ): WorkspaceSceneElement[] | WorkspaceSceneElement | undefined {
    if (id === undefined) return this.sceneNodes;
    const node = this.sceneNodes.find((item) => item.id === id);
    if (!node) throw new Error(`Node not found for id: ${id}`);
    return node;
  }

  getEdgeData(): WorkspaceSceneElement[];
  getEdgeData(id: string): WorkspaceSceneElement | undefined;
  getEdgeData(
    id?: string,
  ): WorkspaceSceneElement[] | WorkspaceSceneElement | undefined {
    if (id === undefined) return this.sceneEdges;
    const edge = this.sceneEdges.find((item) => item.id === id);
    if (!edge) throw new Error(`Edge not found for id: ${id}`);
    return edge;
  }

  getElementPosition(id: string) {
    return this.elementPositions.get(id);
  }

  getElementState(id: string) {
    return this.elementStates.get(id) ?? [];
  }

  getElementVisibility(id: string) {
    return this.elementVisibility.get(id) ?? "visible";
  }

  setElementState(state: Record<string, string[]>, animation = false) {
    this.elementStateCalls.push({ state, animation });
    Object.entries(state).forEach(([id, value]) => {
      this.elementStates.set(id, value);
    });
  }

  setElementVisibility(
    visibility: Record<string, "visible" | "hidden">,
    animation = false,
  ) {
    this.visibilityCalls.push({ visibility, animation });
    Object.entries(visibility).forEach(([id, state]) => {
      this.elementVisibility.set(id, state);
    });
  }

  setData(data: WorkspaceSceneData) {
    this.sceneCalls.push("setData");
    this.sceneNodes = data.nodes;
    this.sceneEdges = data.edges;
  }

  render() {
    this.sceneCalls.push("render");
    return Promise.resolve();
  }

  draw() {
    this.sceneCalls.push("draw");
    return Promise.resolve();
  }

  getOptions() {
    return this.options as { node?: Record<string, unknown> };
  }

  setNode(node: Record<string, unknown>) {
    this.sceneCalls.push("setNode");
    this.options = { ...this.options, node };
  }

  getCanvasByClient(point: [number, number]) {
    return point;
  }

  getClientByCanvas(point: [number, number]) {
    return point;
  }

  getZoom() {
    if (this.zoomError) throw this.zoomError;
    return this.zoom;
  }

  zoomTo(zoom: number, animation: boolean, origin?: [number, number]) {
    this.zoom = zoom;
    this.zoomCalls.push({ zoom, animation, ...(origin ? { origin } : {}) });
  }

  translateBy(delta: [number, number], animation: boolean) {
    this.cameraTranslations.push({ delta, animation });
  }

  fitView(options: unknown, animation: boolean) {
    this.fitCalls.push({ options, animation });
  }

  translateElementBy(
    elements: Record<string, [number, number]>,
    animation: boolean,
  ) {
    this.translations.push({ elements, animation });
    Object.entries(elements).forEach(([id, [dx, dy]]) => {
      const position = this.elementPositions.get(id);
      if (position) {
        this.elementPositions.set(id, [position[0] + dx, position[1] + dy]);
      }
    });
  }

  setSize(width: number, height: number) {
    this.sizes.push([width, height]);
  }

  destroy() {
    this.destroyed += 1;
  }

  emit(event: string, payload: WorkspaceGraphAdapterNativeEvent = {}) {
    this.listeners.get(event)?.(payload);
  }
}

function createCallbacks(): WorkspaceGraphAdapterCallbacks {
  return {
    canPan: vi.fn((event) => !event.shiftKey),
    isFeatureNode: vi.fn((id) => id.startsWith("f:")),
    canStartFeatureDrag: vi.fn(() => true),
    onFeatureDragEnd: vi.fn(),
  };
}

function createHost() {
  const documentListeners = new Map<string, EventListener>();
  const ownerDocument = {
    addEventListener: vi.fn((event: string, listener: EventListener) => {
      documentListeners.set(event, listener);
    }),
    removeEventListener: vi.fn((event: string, listener: EventListener) => {
      if (documentListeners.get(event) === listener) {
        documentListeners.delete(event);
      }
    }),
  } as unknown as Document;
  const host = {
    ownerDocument,
    getBoundingClientRect: () => ({
      left: 100,
      top: 200,
      width: 200,
      height: 100,
    }),
  } as unknown as HTMLElement;
  return { host, ownerDocument, documentListeners };
}

function pointerEvent(type: string, pointerId: number) {
  const event = new Event(type);
  Object.defineProperty(event, "pointerId", { value: pointerId });
  return event;
}

function createAdapter(
  callbacks = createCallbacks(),
  ResizeObserver?: new (callback: ResizeObserverCallback) => ResizeObserver,
) {
  const { host, ownerDocument, documentListeners } = createHost();
  const layers = {
    underlay: {} as SVGSVGElement,
    canvas: host,
    overlay: {} as HTMLElement,
    minimapHost: {} as HTMLElement,
    minimap: {} as HTMLElement,
  };
  const node = {
    type: "custom-node",
    style: vi.fn((element: WorkspaceSceneElement) => ({
      fill: `node:${element.id}`,
      labelFill: `node-label:${element.id}`,
    })),
    state: {
      near: { labelFill: "near-label" },
      selected: { haloStroke: "selected-halo" },
    },
  };
  const edge = {
    style: vi.fn((element: WorkspaceSceneElement) => ({
      labelFill: `edge-label:${element.id}`,
    })),
    state: { shown: { labelFill: "shown-edge-label" } },
  };
  const zoomForBounds = vi.fn(() => 0.75);
  const adapter = createWorkspaceGraphAdapter({
    library: {
      Graph: FakeGraph,
      GraphEvent: { AFTER_TRANSFORM: "aftertransform" },
    },
    host,
    minimap: {} as HTMLElement,
    layers,
    minimapBorder: "#abcdef",
    getViewport: () => ({ width: 600, height: 400, leftInset: 80 }),
    zoomForBounds,
    node,
    edge,
    callbacks,
    ...(ResizeObserver ? { ResizeObserver } : {}),
  });
  return {
    adapter,
    graph: FakeGraph.latest!,
    callbacks,
    host,
    layers,
    ownerDocument,
    documentListeners,
    node,
    edge,
    zoomForBounds,
  };
}

describe("workspace graph adapter", () => {
  it("owns scene reads, first render, subsequent draws and node style updates", async () => {
    const { adapter, graph } = createAdapter();
    const scene: WorkspaceSceneData = {
      nodes: [{ id: "f:one", data: { kind: "feat" } }],
      edges: [{ id: "e:one" }],
      combos: [],
    };

    expect(adapter.getSceneData()).toEqual({ nodes: [], edges: [] });
    await adapter.updateScene(scene);
    await adapter.updateScene(scene);
    await adapter.updateNodeStyles({ selected: { fill: "red" } });

    expect(adapter.getSceneData()).toEqual({
      nodes: scene.nodes,
      edges: scene.edges,
    });
    expect(graph.sceneCalls).toEqual([
      "setData",
      "render",
      "setData",
      "draw",
      "setNode",
      "draw",
    ]);
    expect(graph.options.node).toMatchObject({
      state: { selected: { fill: "red" } },
    });

    adapter.destroy();
  });

  it("exposes semantic element access, inspection, state and visibility operations", async () => {
    const { adapter, graph } = createAdapter();
    const node: WorkspaceSceneElement = {
      id: "f:one",
      data: { kind: "feature" },
    };
    const edge: WorkspaceSceneElement = {
      id: "e:one",
      data: { kind: "relationship" },
    };
    graph.sceneNodes = [node];
    graph.sceneEdges = [edge];
    graph.elementPositions.set(node.id, [24, 48]);
    graph.elementStates.set(node.id, ["near"]);
    graph.renderedElements.set(node.id, {
      getShape: (name) =>
        name === "label"
          ? {
              attributes: { fill: "#123456", text: "Feature" },
              getPoint: (ratio) => ({ x: ratio * 10, y: ratio * 20 }),
            }
          : undefined,
    });

    expect("graph" in adapter).toBe(false);
    expect(adapter.getNodes()).toBe(graph.sceneNodes);
    expect(adapter.getNode(node.id)).toBe(node);
    expect(adapter.getNode(edge.id)).toBeUndefined();
    expect(adapter.getNode("missing")).toBeUndefined();
    expect(adapter.getEdges()).toBe(graph.sceneEdges);
    expect(adapter.getEdge(edge.id)).toBe(edge);
    expect(adapter.getEdge(node.id)).toBeUndefined();
    expect(adapter.getEdge("missing")).toBeUndefined();
    expect(adapter.getElementPosition(node.id)).toEqual([24, 48]);
    expect(adapter.getElementStates(node.id)).toEqual(["near"]);
    expect(adapter.getElementVisibility(node.id)).toBe("visible");
    expect(adapter.inspect.getElementStyle(node.id)).toEqual({
      fill: "node:f:one",
      labelFill: "node-label:f:one",
    });
    expect(adapter.inspect.getElementStyle(edge.id)).toEqual({
      labelFill: "edge-label:e:one",
    });
    expect(adapter.inspect.getStateStyle(node.id, "near")).toEqual({
      labelFill: "near-label",
    });
    expect(adapter.inspect.getStateStyle(edge.id, "shown")).toEqual({
      labelFill: "shown-edge-label",
    });
    expect(adapter.inspect.getElementStyle("missing")).toBeUndefined();
    expect(adapter.inspect.getStateStyle("missing", "shown")).toBeUndefined();
    expect(adapter.inspect.getShapeAttribute(node.id, "label", "fill")).toBe(
      "#123456",
    );
    expect(adapter.inspect.getPathPoint(node.id, "label", 0.5)).toEqual([
      5, 10,
    ]);
    expect(adapter.inspect.getPathPoint(node.id, "missing", 0.5)).toBeNull();

    await adapter.setElementStates({ [node.id]: ["selected", "near"] });
    await adapter.setElementVisibility([node.id], false, { animate: true });
    await adapter.setElementVisibility([edge.id], true);

    expect(adapter.getElementStates(node.id)).toEqual(["selected", "near"]);
    expect(adapter.getElementVisibility(node.id)).toBe("hidden");
    expect(adapter.getElementVisibility(edge.id)).toBe("visible");
    expect(graph.elementStateCalls).toEqual([
      { state: { [node.id]: ["selected", "near"] }, animation: false },
    ]);
    expect(graph.visibilityCalls).toEqual([
      { visibility: { [node.id]: "hidden" }, animation: true },
      { visibility: { [edge.id]: "visible" }, animation: false },
    ]);

    adapter.destroy();
  });

  it("focuses elements in the usable viewport and supports semantic zoom", async () => {
    const { adapter, graph } = createAdapter();
    graph.zoom = 0.8;
    graph.elementPositions.set("f:one", [40, 60]);

    await adapter.focusElement("f:one");
    expect(graph.zoomCalls).toEqual([
      { zoom: 0.8, animation: false, origin: [340, 200] },
    ]);
    expect(graph.cameraTranslations).toEqual([
      { delta: [400, 340], animation: false },
    ]);

    await adapter.focusElement("missing");
    await adapter.zoomTo(0.35, { animate: true });
    expect(graph.zoomCalls).toEqual([
      { zoom: 0.8, animation: false, origin: [340, 200] },
      { zoom: 0.35, animation: true },
    ]);

    adapter.destroy();
  });

  it("creates the G6 graph with the existing renderer and minimap configuration", () => {
    const { adapter, graph, host, node, edge, callbacks } = createAdapter();
    const config = graph.options;
    const behaviors = config.behaviors as Array<{
      enable?: (event: WorkspaceGraphAdapterNativeEvent) => boolean;
    }>;
    const plugins = config.plugins as Array<{
      filter: (id: string, type: string) => boolean;
      maskStyle: Record<string, unknown>;
    }>;

    expect(config).toMatchObject({
      container: host,
      width: 320,
      height: 320,
      animation: false,
      data: { nodes: [], edges: [], combos: [] },
      node,
      edge: {
        type: "quadratic",
        style: edge.style,
        state: edge.state,
      },
    });
    expect(behaviors[0]?.enable?.({ shiftKey: true })).toBe(false);
    expect(behaviors[0]?.enable?.({ shiftKey: false })).toBe(true);
    expect(plugins[0]?.filter("f:feature", "node")).toBe(true);
    expect(plugins[0]?.filter("a:area", "node")).toBe(false);
    expect(plugins[0]?.filter("f:feature", "edge")).toBe(false);
    expect(plugins[0]?.maskStyle.border).toBe("1.5px solid #abcdef");
    expect(callbacks.isFeatureNode).toHaveBeenCalledWith("f:feature");

    adapter.destroy();
  });

  it("forwards graph events and preserves the G6 5.1.1 feature-drag behavior", async () => {
    const { adapter, graph, callbacks } = createAdapter();
    const listener = vi.fn();
    const unsubscribe = adapter.subscribe(listener);
    const click = { target: { id: "f:one" } };
    graph.emit("node:click", click);
    expect(listener).toHaveBeenLastCalledWith({
      type: "node:click",
      event: click,
    });

    const forwardedEvents = [
      "node:dblclick",
      "canvas:click",
      "canvas:pointermove",
      "canvas:pointerleave",
      "node:pointerenter",
      "node:pointermove",
      "node:pointerleave",
      "edge:pointerenter",
      "edge:pointermove",
      "edge:pointerleave",
      "edge:click",
      "canvas:pointerdown",
    ] as const;
    forwardedEvents.forEach((name) => {
      const event = { target: { id: "f:one" } };
      graph.emit(name, event);
      expect(listener).toHaveBeenLastCalledWith({ type: name, event });
    });

    graph.emit("node:pointerdown", {
      target: { id: "f:one" },
      targetType: "node",
      nativeEvent: {
        button: 0,
        clientX: 10,
        clientY: 20,
        pointerId: 7,
      },
    });
    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 12,
        clientY: 22,
        pointerId: 7,
      },
    });
    expect(graph.translations).toHaveLength(0);

    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 15,
        clientY: 25,
        pointerId: 7,
      },
    });
    expect(graph.translations).toEqual([
      { elements: { "f:one": [5, 5] }, animation: false },
    ]);

    const pointerUp = {
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 123 },
    };
    graph.emit("pointerup", pointerUp);
    expect(pointerUp).toMatchObject({ detail: { preventClick: true } });
    const callsBeforeSuppressedClicks = listener.mock.calls.length;
    const dragClick = {
      target: { id: "f:one" },
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 123 },
    };
    graph.emit("node:click", dragClick);
    graph.emit("node:click", {
      ...dragClick,
      nativeEvent: { ...dragClick.nativeEvent },
    });
    graph.emit("node:dblclick", dragClick);
    expect(listener).toHaveBeenCalledTimes(callsBeforeSuppressedClicks);
    expect(callbacks.onFeatureDragEnd).toHaveBeenCalledOnce();
    expect(callbacks.onFeatureDragEnd).toHaveBeenCalledWith("f:one");
    graph.emit("node:dblclick", {
      target: { id: "f:one" },
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 124 },
    });
    expect(listener).toHaveBeenLastCalledWith({
      type: "node:dblclick",
      event: expect.objectContaining({
        target: { id: "f:one" },
        pointer: { type: "pointerup", pointerId: 7, timeStamp: 124 },
      }),
    });
    graph.emit("node:click", {
      target: { id: "f:one" },
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 124 },
    });
    expect(listener).toHaveBeenCalledTimes(callsBeforeSuppressedClicks + 2);

    unsubscribe();
    graph.emit("node:click", click);
    expect(listener).toHaveBeenCalledTimes(callsBeforeSuppressedClicks + 2);

    adapter.destroy();
  });

  it("normalizes G6 event data without exposing the native event", () => {
    const { adapter, graph } = createAdapter();
    const listener = vi.fn();
    const unsubscribe = adapter.subscribe(listener);
    const nativeEvent: WorkspaceGraphAdapterNativeEvent = {
      target: { id: "f:normalized" },
      targetType: "node",
      canvas: { x: 11, y: 12 },
      client: { x: 130, y: 240 },
      nativeEvent: {
        button: 0,
        buttons: 1,
        clientX: 130,
        clientY: 240,
        pointerId: 42,
        timeStamp: 123,
        type: "pointermove",
        shiftKey: true,
        metaKey: false,
        ctrlKey: true,
      },
    };

    graph.emit("node:pointermove", nativeEvent);

    const normalized = listener.mock.calls[0]?.[0].event;
    expect(normalized).toEqual({
      target: { id: "f:normalized" },
      targetType: "node",
      canvas: { x: 11, y: 12 },
      client: { x: 130, y: 240 },
      shiftKey: true,
      metaKey: false,
      ctrlKey: true,
      pointer: {
        button: 0,
        buttons: 1,
        clientX: 130,
        clientY: 240,
        pointerId: 42,
        timeStamp: 123,
        type: "pointermove",
      },
    });
    expect(normalized).not.toBe(nativeEvent);
    expect(normalized).not.toHaveProperty("nativeEvent");
    expect(normalized?.target).not.toBe(nativeEvent.target);
    expect(normalized?.canvas).not.toBe(nativeEvent.canvas);
    expect(normalized?.client).not.toBe(nativeEvent.client);

    graph.emit("canvas:click", {});
    expect(listener).toHaveBeenLastCalledWith({
      type: "canvas:click",
      event: {},
    });

    unsubscribe();
    adapter.destroy();
  });

  it("passes normalized events to canvas-pan and feature-drag guards", () => {
    const callbacks = createCallbacks();
    const canStartFeatureDrag = vi.fn(() => false);
    callbacks.canStartFeatureDrag = canStartFeatureDrag;
    const { adapter, graph } = createAdapter(callbacks);

    const behaviors = graph.options.behaviors as Array<{
      type: string;
      enable?: (event: WorkspaceGraphAdapterNativeEvent) => boolean;
    }>;
    const dragCanvas = behaviors.find(
      (behavior) => behavior.type === "drag-canvas",
    );
    const panEvent: WorkspaceGraphAdapterNativeEvent = {
      shiftKey: false,
      nativeEvent: { shiftKey: true, metaKey: false, ctrlKey: true },
    };

    expect(dragCanvas?.enable?.(panEvent)).toBe(false);
    expect(callbacks.canPan).toHaveBeenCalledWith({
      shiftKey: true,
      metaKey: false,
      ctrlKey: true,
    });

    graph.emit("node:pointerdown", {
      shiftKey: false,
      target: { id: "f:one" },
      targetType: "node",
      nativeEvent: {
        button: 0,
        clientX: 10,
        clientY: 20,
        pointerId: 9,
        shiftKey: true,
      },
    });
    expect(canStartFeatureDrag).toHaveBeenCalledWith(
      {
        target: { id: "f:one" },
        targetType: "node",
        shiftKey: true,
        pointer: {
          button: 0,
          clientX: 10,
          clientY: 20,
          pointerId: 9,
        },
      },
      "f:one",
    );

    adapter.destroy();
  });

  it("clears event subscriptions on destruction and rejects new subscriptions", () => {
    const { adapter, graph } = createAdapter();
    const listener = vi.fn();
    adapter.subscribe(listener);

    adapter.destroy();
    graph.emit("node:click", { target: { id: "f:one" } });
    adapter.subscribe(listener);
    graph.emit("node:click", { target: { id: "f:one" } });

    expect(listener).not.toHaveBeenCalled();
    expect(graph.destroyed).toBe(1);
  });

  it("ignores queued graph pointer events after destruction", () => {
    const { adapter, graph, callbacks } = createAdapter();
    adapter.destroy();

    graph.emit("node:pointerdown", {
      target: { id: "f:one" },
      targetType: "node",
      nativeEvent: {
        button: 0,
        clientX: 10,
        clientY: 20,
        pointerId: 5,
      },
    });
    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 16,
        clientY: 26,
        pointerId: 5,
      },
    });
    graph.emit("pointerup", {
      nativeEvent: {
        type: "pointerup",
        timeStamp: 10,
        pointerId: 5,
      },
    });

    expect(graph.translations).toHaveLength(0);
    expect(callbacks.onFeatureDragEnd).not.toHaveBeenCalled();
  });

  it("reads and sets the camera in viewport coordinates", async () => {
    const { adapter, graph } = createAdapter();
    graph.zoom = 0.8;

    expect(adapter.getCamera()).toEqual({ zoom: 0.8, center: [400, 400] });

    await adapter.setCamera({ zoom: 0.6, center: [120, 140] });

    expect(graph.zoomCalls).toEqual([
      { zoom: 0.6, animation: false, origin: [300, 200] },
    ]);
    expect(graph.cameraTranslations).toEqual([
      { delta: [280, 260], animation: false },
    ]);

    adapter.destroy();
  });

  it("fits boxes beside the floating key and preserves caller zoom limits", async () => {
    const { adapter, graph, zoomForBounds } = createAdapter();

    await adapter.fitBoxes(
      [
        { x1: 0, y1: 10, x2: 100, y2: 210 },
        { x1: -50, y1: -20, x2: 150, y2: 90 },
      ],
      28,
      { minZoom: 0.2, maxZoom: 1.25 },
    );

    expect(zoomForBounds).toHaveBeenCalledWith(
      [-50, -20, 150, 210],
      520,
      400,
      0.2,
      1.25,
      28,
    );
    expect(graph.zoomCalls).toEqual([
      { zoom: 0.75, animation: false, origin: [340, 200] },
    ]);
    expect(graph.cameraTranslations).toEqual([
      { delta: [390, 305], animation: false },
    ]);

    adapter.destroy();
  });

  it("fits the graph when there are no territory boxes", async () => {
    const { adapter, graph } = createAdapter();

    await adapter.fitBoxes([], 28);

    expect(graph.fitCalls).toEqual([{ options: undefined, animation: false }]);
    expect(graph.zoomCalls).toHaveLength(0);

    adapter.destroy();
  });

  it("exposes coordinate conversion and viewport translation", async () => {
    const { adapter, graph } = createAdapter();

    expect(adapter.canvasToClient([12, 24])).toEqual([12, 24]);
    await adapter.translateBy([18, -6], { animate: true });

    expect(graph.cameraTranslations).toEqual([
      { delta: [18, -6], animation: true },
    ]);

    adapter.destroy();
  });

  it("publishes camera changes and supports unsubscribing", () => {
    const { adapter, graph } = createAdapter();
    const listener = vi.fn();
    const unsubscribe = adapter.onCameraChange(listener);
    graph.zoomError = new Error("camera is not ready");
    expect(() => graph.emit("aftertransform")).not.toThrow();
    expect(listener).not.toHaveBeenCalled();

    graph.zoomError = null;
    graph.zoom = 0.9;
    graph.emit("aftertransform");

    expect(listener).toHaveBeenCalledWith({ zoom: 0.9, center: [400, 400] });

    unsubscribe();
    graph.zoom = 1.1;
    graph.emit("aftertransform");
    expect(listener).toHaveBeenCalledOnce();

    adapter.destroy();
  });

  it("finishes a feature drag when pointerup occurs outside the graph canvas", () => {
    const { adapter, graph, callbacks, documentListeners } = createAdapter();

    graph.emit("node:pointerdown", {
      target: { id: "f:one" },
      targetType: "node",
      nativeEvent: {
        button: 0,
        clientX: 10,
        clientY: 20,
        pointerId: 8,
      },
    });
    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 16,
        clientY: 26,
        pointerId: 8,
      },
    });

    documentListeners.get("pointerup")?.(pointerEvent("pointerup", 9));
    expect(callbacks.onFeatureDragEnd).not.toHaveBeenCalled();

    documentListeners.get("pointerup")?.(pointerEvent("pointerup", 8));

    expect(graph.translations).toEqual([
      { elements: { "f:one": [6, 6] }, animation: false },
    ]);
    expect(callbacks.onFeatureDragEnd).toHaveBeenCalledOnce();
    expect(callbacks.onFeatureDragEnd).toHaveBeenCalledWith("f:one");

    adapter.destroy();
  });

  it("rolls back a moved feature when its active pointer is cancelled", () => {
    const { adapter, graph, callbacks, documentListeners } = createAdapter();
    graph.elementPositions.set("f:one", [100, 200]);

    graph.emit("node:pointerdown", {
      target: { id: "f:one" },
      targetType: "node",
      nativeEvent: {
        button: 0,
        clientX: 10,
        clientY: 20,
        pointerId: 11,
      },
    });
    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 16,
        clientY: 26,
        pointerId: 11,
      },
    });
    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 19,
        clientY: 28,
        pointerId: 11,
      },
    });

    documentListeners.get("pointercancel")?.(pointerEvent("pointercancel", 12));
    expect(callbacks.onFeatureDragEnd).not.toHaveBeenCalled();
    expect(graph.translations).toHaveLength(2);

    documentListeners.get("pointercancel")?.(pointerEvent("pointercancel", 11));

    expect(graph.translations).toEqual([
      { elements: { "f:one": [6, 6] }, animation: false },
      { elements: { "f:one": [3, 2] }, animation: false },
      { elements: { "f:one": [-9, -8] }, animation: false },
    ]);
    expect(graph.elementPositions.get("f:one")).toEqual([100, 200]);
    expect(callbacks.onFeatureDragEnd).not.toHaveBeenCalled();

    graph.emit("pointermove", {
      nativeEvent: {
        buttons: 1,
        clientX: 20,
        clientY: 30,
        pointerId: 11,
      },
    });
    expect(graph.translations).toHaveLength(3);

    adapter.destroy();
  });

  it("resizes the graph and releases observer, document listeners and graph on destroy", () => {
    let notifyResize: ResizeObserverCallback | undefined;
    let observed: Element | null = null;
    let disconnected = false;
    class FakeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        notifyResize = callback;
      }

      observe(target: Element) {
        observed = target;
      }

      disconnect() {
        disconnected = true;
      }
    }

    const ResizeObserver = FakeResizeObserver as unknown as new (
      callback: ResizeObserverCallback,
    ) => ResizeObserver;
    const { adapter, graph, documentListeners } = createAdapter(
      createCallbacks(),
      ResizeObserver,
    );
    const stage = {} as HTMLElement;
    let bounds = { width: 600, height: 400 };
    const canvas = {
      getBoundingClientRect: () => bounds,
    } as unknown as HTMLElement;
    const onResize = vi.fn();

    adapter.observeResize(stage, canvas, onResize);
    expect(observed).toBe(stage);
    notifyResize?.([], {} as ResizeObserver);
    expect(graph.sizes).toEqual([[600, 400]]);
    expect(onResize).toHaveBeenCalledOnce();

    bounds = { width: 40, height: 400 };
    notifyResize?.([], {} as ResizeObserver);
    expect(graph.sizes).toHaveLength(1);
    expect(onResize).toHaveBeenCalledOnce();

    expect(documentListeners.size).toBe(2);
    adapter.destroy();
    adapter.destroy();
    expect(disconnected).toBe(true);
    expect(documentListeners.size).toBe(0);
    expect(graph.destroyed).toBe(1);
    notifyResize?.([], {} as ResizeObserver);
    expect(graph.sizes).toHaveLength(1);
    expect(onResize).toHaveBeenCalledOnce();
  });
});
