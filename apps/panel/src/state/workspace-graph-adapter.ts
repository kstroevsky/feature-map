export interface WorkspaceGraphAdapterEvent {
  target?: { id?: string };
  targetType?: string;
  shiftKey?: boolean;
  nativeEvent?: {
    button?: number;
    buttons?: number;
    clientX?: number;
    clientY?: number;
    pointerId?: number;
    timeStamp?: number;
    type?: string;
    shiftKey?: boolean;
  };
  detail?: unknown;
  [key: string]: unknown;
}

export interface WorkspaceGraphAdapterGraph {
  on(event: string, handler: (event: WorkspaceGraphAdapterEvent) => void): void;
  getCanvasByClient(
    point: [number, number],
  ): [number, number] | null | undefined;
  translateElementBy(
    elements: Record<string, [number, number]>,
    animation: boolean,
  ): unknown;
  setSize(width: number, height: number): void;
  destroy?(): void;
}

export interface WorkspaceGraphAdapterLibrary<
  Graph extends WorkspaceGraphAdapterGraph,
> {
  Graph: new (options: Record<string, unknown>) => Graph;
  GraphEvent: { AFTER_TRANSFORM: string };
}

export interface WorkspaceGraphAdapterCallbacks<
  Graph extends WorkspaceGraphAdapterGraph,
> {
  canPan(event: WorkspaceGraphAdapterEvent): boolean;
  isFeatureNode(id: string): boolean;
  canStartFeatureDrag(event: WorkspaceGraphAdapterEvent, id: string): boolean;
  onFeatureDragEnd(id: string): void;
  onNodeClick(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onNodeDoubleClick(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onCanvasClick(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onCanvasPointerMove(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onCanvasPointerLeave(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onNodePointerEnter(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onNodePointerMove(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onNodePointerLeave(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onEdgePointerEnter(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onEdgePointerMove(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onEdgePointerLeave(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onEdgeClick(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onCanvasPointerDown(event: WorkspaceGraphAdapterEvent, graph: Graph): void;
  onAfterTransform(graph: Graph): void;
}

export interface WorkspaceGraphAdapterOptions<
  Graph extends WorkspaceGraphAdapterGraph,
> {
  library: WorkspaceGraphAdapterLibrary<Graph>;
  host: HTMLElement;
  minimap: HTMLElement;
  minimapBorder: string;
  node: {
    type: unknown;
    style: unknown;
    state: Record<string, unknown>;
  };
  edge: {
    style: unknown;
    state: Record<string, unknown>;
  };
  callbacks: WorkspaceGraphAdapterCallbacks<Graph>;
  ResizeObserver?: new (callback: ResizeObserverCallback) => ResizeObserver;
}

export interface WorkspaceGraphAdapter<
  Graph extends WorkspaceGraphAdapterGraph,
> {
  graph: Graph;
  observeResize(
    stage: HTMLElement,
    canvas: HTMLElement,
    onResize: () => void,
  ): void;
  destroy(): void;
}

/** Own G6 construction and its version-specific pointer and resize plumbing. */
export function createWorkspaceGraphAdapter<
  Graph extends WorkspaceGraphAdapterGraph,
>(options: WorkspaceGraphAdapterOptions<Graph>): WorkspaceGraphAdapter<Graph> {
  const rect = options.host.getBoundingClientRect();
  const graph = new options.library.Graph({
    container: options.host,
    width: Math.max(320, rect.width),
    height: Math.max(320, rect.height),
    animation: false,
    data: { nodes: [], edges: [], combos: [] },
    node: options.node,
    edge: {
      type: "quadratic",
      style: options.edge.style,
      state: options.edge.state,
    },
    behaviors: [
      {
        type: "drag-canvas",
        key: "pan",
        enable: options.callbacks.canPan,
      },
      { type: "zoom-canvas", key: "zoom", sensitivity: 1.1 },
      { type: "auto-adapt-label", key: "labels", padding: 2, throttle: 120 },
    ],
    // G6 5.1.1 positions the minimap from the canvas size at creation. Its own
    // container stays pinned by CSS and is resized independently of the stage.
    plugins: [
      {
        type: "minimap",
        key: "minimap",
        size: [150, 96],
        container: options.minimap,
        filter: (id: string, type: string) =>
          type === "node" && options.callbacks.isFeatureNode(id),
        maskStyle: {
          border: "1.5px solid " + options.minimapBorder,
          background: "transparent",
          borderRadius: "3px",
        },
      },
    ],
  });

  const document = options.host.ownerDocument;
  let resizeObserver: ResizeObserver | null = null;
  let destroyed = false;
  const dragClickSignatures: Array<{
    pointerId: number | undefined;
    timeStamp: number;
  }> = [];
  let featureDrag: {
    id: string;
    pointerId: number | undefined;
    startX: number;
    startY: number;
    x: number;
    y: number;
    moved: boolean;
  } | null = null;

  function pointerIdOf(event: WorkspaceGraphAdapterEvent | Event) {
    const pointerEvent = event as WorkspaceGraphAdapterEvent & {
      pointerId?: number;
    };
    return pointerEvent.nativeEvent?.pointerId ?? pointerEvent.pointerId;
  }

  function nativeEventOf(event: WorkspaceGraphAdapterEvent | Event) {
    const graphEvent = event as WorkspaceGraphAdapterEvent;
    return (graphEvent.nativeEvent ?? event) as {
      pointerId?: number;
      timeStamp?: number;
      type?: string;
    };
  }

  function isDragClick(event: WorkspaceGraphAdapterEvent) {
    const native = nativeEventOf(event);
    return (
      native.type === "pointerup" &&
      dragClickSignatures.some(
        (signature) =>
          native.timeStamp === signature.timeStamp &&
          (signature.pointerId == null ||
            native.pointerId === signature.pointerId),
      )
    );
  }

  function finishFeatureDrag(event?: WorkspaceGraphAdapterEvent | Event) {
    if (!featureDrag) return;
    if (
      event &&
      featureDrag.pointerId != null &&
      pointerIdOf(event) !== featureDrag.pointerId
    ) {
      return;
    }
    const drag = featureDrag;
    featureDrag = null;
    if (!drag.moved) return;
    const native = event ? nativeEventOf(event) : null;
    if (native?.type === "pointerup" && typeof native.timeStamp === "number") {
      dragClickSignatures.push({
        pointerId: pointerIdOf(event!),
        timeStamp: native.timeStamp,
      });
      // G6 can emit multiple graph clicks from one pointerup. Retain a small
      // bounded history so delayed duplicate events are also ignored.
      if (dragClickSignatures.length > 8) dragClickSignatures.shift();
    }
    if (event && "nativeEvent" in event && event.nativeEvent) {
      // G6 reads preventClick from the pointerup graph event after listeners
      // return. Its detail is initially undefined, so create the marker. The
      // signature above also guards click events G6 emits from that pointerup.
      (event as WorkspaceGraphAdapterEvent).detail = { preventClick: true };
    }
    options.callbacks.onFeatureDragEnd(drag.id);
  }

  const onDocumentPointerUp = (event: Event) => finishFeatureDrag(event);
  const onDocumentPointerCancel = (event: Event) => {
    if (
      featureDrag &&
      (featureDrag.pointerId == null ||
        pointerIdOf(event) === featureDrag.pointerId)
    ) {
      featureDrag = null;
    }
  };

  try {
    graph.on("node:click", (event) => {
      if (!isDragClick(event)) {
        options.callbacks.onNodeClick(event, graph);
      }
    });
    graph.on("node:dblclick", (event) => {
      if (!isDragClick(event)) {
        options.callbacks.onNodeDoubleClick(event, graph);
      }
    });
    graph.on("canvas:click", (event) => {
      if (!isDragClick(event)) {
        options.callbacks.onCanvasClick(event, graph);
      }
    });
    graph.on("canvas:pointermove", (event) =>
      options.callbacks.onCanvasPointerMove(event, graph),
    );
    graph.on("canvas:pointerleave", (event) =>
      options.callbacks.onCanvasPointerLeave(event, graph),
    );
    graph.on("node:pointerenter", (event) =>
      options.callbacks.onNodePointerEnter(event, graph),
    );
    graph.on("node:pointermove", (event) =>
      options.callbacks.onNodePointerMove(event, graph),
    );
    graph.on("node:pointerleave", (event) =>
      options.callbacks.onNodePointerLeave(event, graph),
    );
    graph.on("edge:pointerenter", (event) =>
      options.callbacks.onEdgePointerEnter(event, graph),
    );
    graph.on("edge:pointermove", (event) =>
      options.callbacks.onEdgePointerMove(event, graph),
    );
    graph.on("edge:pointerleave", (event) =>
      options.callbacks.onEdgePointerLeave(event, graph),
    );
    graph.on("edge:click", (event) => {
      if (!isDragClick(event)) {
        options.callbacks.onEdgeClick(event, graph);
      }
    });
    graph.on("canvas:pointerdown", (event) =>
      options.callbacks.onCanvasPointerDown(event, graph),
    );

    // G6 5.1.1's drag-element behavior relies on DOM drag events. With the
    // Canvas renderer, the shared canvas prevents node drag events from firing.
    // Translate feature nodes from G6's hit-tested pointer events instead.
    graph.on("node:pointerdown", (event) => {
      const native = event.nativeEvent || {};
      const id = event.target?.id;
      if (
        !id ||
        !options.callbacks.canStartFeatureDrag(event, id) ||
        (native.button != null && native.button !== 0) ||
        native.clientX == null ||
        native.clientY == null
      ) {
        featureDrag = null;
        return;
      }
      const point = graph.getCanvasByClient([native.clientX, native.clientY]);
      if (!point) {
        featureDrag = null;
        return;
      }
      featureDrag = {
        id,
        pointerId: native.pointerId,
        startX: native.clientX,
        startY: native.clientY,
        x: point[0],
        y: point[1],
        moved: false,
      };
    });
    graph.on("pointermove", (event) => {
      if (!featureDrag) return;
      const native = event.nativeEvent || {};
      if (
        featureDrag.pointerId != null &&
        native.pointerId !== featureDrag.pointerId
      ) {
        return;
      }
      if (
        !((native.buttons || 0) & 1) ||
        native.clientX == null ||
        native.clientY == null
      ) {
        return;
      }
      const point = graph.getCanvasByClient([native.clientX, native.clientY]);
      if (!point) return;
      const clientX = native.clientX;
      const clientY = native.clientY;
      if (
        !featureDrag.moved &&
        Math.hypot(clientX - featureDrag.startX, clientY - featureDrag.startY) <
          4
      ) {
        return;
      }
      featureDrag.moved = true;
      const dx = point[0] - featureDrag.x;
      const dy = point[1] - featureDrag.y;
      featureDrag.x = point[0];
      featureDrag.y = point[1];
      if (dx || dy) {
        graph.translateElementBy({ [featureDrag.id]: [dx, dy] }, false);
      }
    });
    graph.on("pointerup", finishFeatureDrag);
    document.addEventListener("pointerup", onDocumentPointerUp);
    document.addEventListener("pointercancel", onDocumentPointerCancel);
    graph.on(options.library.GraphEvent.AFTER_TRANSFORM, () =>
      options.callbacks.onAfterTransform(graph),
    );
  } catch (error) {
    document.removeEventListener("pointerup", onDocumentPointerUp);
    document.removeEventListener("pointercancel", onDocumentPointerCancel);
    graph.destroy?.();
    throw error;
  }

  return {
    graph,
    observeResize(stage, canvas, onResize) {
      if (destroyed) return;
      const ResizeObserverConstructor =
        options.ResizeObserver ?? globalThis.ResizeObserver;
      if (!stage || !ResizeObserverConstructor) return;
      resizeObserver?.disconnect();
      resizeObserver = new ResizeObserverConstructor(() => {
        const bounds = canvas.getBoundingClientRect();
        if (bounds.width > 50 && bounds.height > 50) {
          try {
            graph.setSize(bounds.width, bounds.height);
          } catch {
            // A later resize can retry after the graph has settled.
          }
          onResize();
        }
      });
      resizeObserver.observe(stage);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
      document.removeEventListener("pointerup", onDocumentPointerUp);
      document.removeEventListener("pointercancel", onDocumentPointerCancel);
      dragClickSignatures.length = 0;
      featureDrag = null;
      graph.destroy?.();
    },
  };
}
