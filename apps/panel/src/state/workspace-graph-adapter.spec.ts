import { describe, expect, it, vi } from "vitest";
import {
  createWorkspaceGraphAdapter,
  type WorkspaceGraphAdapterCallbacks,
  type WorkspaceGraphAdapterEvent,
  type WorkspaceGraphAdapterGraph,
} from "./workspace-graph-adapter";

class FakeGraph implements WorkspaceGraphAdapterGraph {
  readonly listeners = new Map<
    string,
    (event: WorkspaceGraphAdapterEvent) => void
  >();
  readonly translations: Array<{
    elements: Record<string, [number, number]>;
    animation: boolean;
  }> = [];
  readonly sizes: Array<[number, number]> = [];
  options: Record<string, unknown>;
  destroyed = 0;

  constructor(options: Record<string, unknown>) {
    this.options = options;
  }

  on(event: string, handler: (event: WorkspaceGraphAdapterEvent) => void) {
    this.listeners.set(event, handler);
  }

  getCanvasByClient(point: [number, number]) {
    return point;
  }

  translateElementBy(
    elements: Record<string, [number, number]>,
    animation: boolean,
  ) {
    this.translations.push({ elements, animation });
  }

  setSize(width: number, height: number) {
    this.sizes.push([width, height]);
  }

  destroy() {
    this.destroyed += 1;
  }

  emit(event: string, payload: WorkspaceGraphAdapterEvent = {}) {
    this.listeners.get(event)?.(payload);
  }
}

function createCallbacks(): WorkspaceGraphAdapterCallbacks<FakeGraph> {
  return {
    canPan: vi.fn((event) => !event.shiftKey),
    isFeatureNode: vi.fn((id) => id.startsWith("f:")),
    canStartFeatureDrag: vi.fn(() => true),
    onFeatureDragEnd: vi.fn(),
    onNodeClick: vi.fn(),
    onNodeDoubleClick: vi.fn(),
    onCanvasClick: vi.fn(),
    onCanvasPointerMove: vi.fn(),
    onCanvasPointerLeave: vi.fn(),
    onNodePointerEnter: vi.fn(),
    onNodePointerMove: vi.fn(),
    onNodePointerLeave: vi.fn(),
    onEdgePointerEnter: vi.fn(),
    onEdgePointerMove: vi.fn(),
    onEdgePointerLeave: vi.fn(),
    onEdgeClick: vi.fn(),
    onCanvasPointerDown: vi.fn(),
    onAfterTransform: vi.fn(),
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
    getBoundingClientRect: () => ({ width: 200, height: 100 }),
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
  const node = { type: "custom-node", style: vi.fn(), state: {} };
  const edge = { style: vi.fn(), state: {} };
  const adapter = createWorkspaceGraphAdapter({
    library: {
      Graph: FakeGraph,
      GraphEvent: { AFTER_TRANSFORM: "aftertransform" },
    },
    host,
    minimap: {} as HTMLElement,
    minimapBorder: "#abcdef",
    node,
    edge,
    callbacks,
    ...(ResizeObserver ? { ResizeObserver } : {}),
  });
  return {
    adapter,
    graph: adapter.graph,
    callbacks,
    host,
    ownerDocument,
    documentListeners,
    node,
    edge,
  };
}

describe("workspace graph adapter", () => {
  it("creates the G6 graph with the existing renderer and minimap configuration", () => {
    const { adapter, graph, host, node, edge, callbacks } = createAdapter();
    const config = graph.options;
    const behaviors = config.behaviors as Array<{
      enable?: (event: WorkspaceGraphAdapterEvent) => boolean;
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
    const click = { target: { id: "f:one" } };
    graph.emit("node:click", click);
    expect(callbacks.onNodeClick).toHaveBeenCalledWith(click, graph);

    const forwardedEvents = [
      ["node:dblclick", callbacks.onNodeDoubleClick],
      ["canvas:click", callbacks.onCanvasClick],
      ["canvas:pointermove", callbacks.onCanvasPointerMove],
      ["canvas:pointerleave", callbacks.onCanvasPointerLeave],
      ["node:pointerenter", callbacks.onNodePointerEnter],
      ["node:pointermove", callbacks.onNodePointerMove],
      ["node:pointerleave", callbacks.onNodePointerLeave],
      ["edge:pointerenter", callbacks.onEdgePointerEnter],
      ["edge:pointermove", callbacks.onEdgePointerMove],
      ["edge:pointerleave", callbacks.onEdgePointerLeave],
      ["edge:click", callbacks.onEdgeClick],
      ["canvas:pointerdown", callbacks.onCanvasPointerDown],
    ] as const;
    forwardedEvents.forEach(([name, callback]) => {
      const event = { target: { id: "f:one" } };
      graph.emit(name, event);
      expect(callback).toHaveBeenCalledWith(event, graph);
    });

    graph.emit("aftertransform");
    expect(callbacks.onAfterTransform).toHaveBeenCalledWith(graph);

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
    const dragClick = {
      target: { id: "f:one" },
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 123 },
    };
    graph.emit("node:click", dragClick);
    graph.emit("node:click", {
      ...dragClick,
      nativeEvent: { ...dragClick.nativeEvent },
    });
    expect(callbacks.onNodeClick).toHaveBeenCalledOnce();
    graph.emit("node:dblclick", dragClick);
    expect(callbacks.onNodeDoubleClick).toHaveBeenCalledOnce();
    expect(callbacks.onFeatureDragEnd).toHaveBeenCalledOnce();
    expect(callbacks.onFeatureDragEnd).toHaveBeenCalledWith("f:one");
    graph.emit("node:dblclick", {
      target: { id: "f:one" },
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 124 },
    });
    expect(callbacks.onNodeDoubleClick).toHaveBeenCalledTimes(2);
    graph.emit("node:click", {
      target: { id: "f:one" },
      nativeEvent: { type: "pointerup", pointerId: 7, timeStamp: 124 },
    });
    expect(callbacks.onNodeClick).toHaveBeenCalledTimes(2);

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

  it("cancels a moved feature when its active pointer is cancelled", () => {
    const { adapter, graph, callbacks, documentListeners } = createAdapter();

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

    documentListeners.get("pointercancel")?.(pointerEvent("pointercancel", 12));
    expect(callbacks.onFeatureDragEnd).not.toHaveBeenCalled();

    documentListeners.get("pointercancel")?.(pointerEvent("pointercancel", 11));

    expect(graph.translations).toEqual([
      { elements: { "f:one": [6, 6] }, animation: false },
    ]);
    expect(callbacks.onFeatureDragEnd).not.toHaveBeenCalled();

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
  });
});
