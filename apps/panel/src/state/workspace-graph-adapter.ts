import type {
  WorkspaceSceneData,
  WorkspaceSceneElement,
} from "./workspace-scene-controller";
import type { WorkspaceGraphLayers } from "./workspace-graph-layers";

export interface WorkspaceGraphAdapterNativeEvent {
  target?: { id?: string };
  targetType?: string;
  canvas?: { x?: number; y?: number };
  client?: { x?: number; y?: number };
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  nativeEvent?: {
    button?: number;
    buttons?: number;
    clientX?: number;
    clientY?: number;
    pointerId?: number;
    timeStamp?: number;
    type?: string;
    shiftKey?: boolean;
    metaKey?: boolean;
    ctrlKey?: boolean;
  };
  detail?: { preventClick?: boolean; [key: string]: unknown };
  [key: string]: unknown;
}

/** Renderer-neutral event data consumed by Workspace interaction handlers. */
export interface WorkspaceGraphEventData {
  target?: { id?: string };
  targetType?: string;
  canvas?: { x: number; y: number };
  client?: { x: number; y: number };
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  pointer?: {
    button?: number;
    buttons?: number;
    clientX?: number;
    clientY?: number;
    pointerId?: number;
    timeStamp?: number;
    type?: string;
  };
}

export type WorkspaceGraphEventType =
  | "node:click"
  | "node:dblclick"
  | "canvas:click"
  | "canvas:pointermove"
  | "canvas:pointerleave"
  | "node:pointerenter"
  | "node:pointermove"
  | "node:pointerleave"
  | "edge:pointerenter"
  | "edge:pointermove"
  | "edge:pointerleave"
  | "edge:click"
  | "canvas:pointerdown";

export interface WorkspaceGraphEvent {
  type: WorkspaceGraphEventType;
  event: WorkspaceGraphEventData;
}

export type WorkspaceGraphEventListener = (event: WorkspaceGraphEvent) => void;

export type WorkspaceGraphPoint = [number, number];
export type WorkspaceGraphBounds = [number, number, number, number];

export interface WorkspaceGraphCamera {
  zoom: number;
  center: WorkspaceGraphPoint;
}

export interface WorkspaceGraphBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface WorkspaceGraphViewport {
  width: number;
  height: number;
  leftInset?: number;
}

export interface WorkspaceGraphFitOptions {
  minZoom?: number;
  maxZoom?: number;
  animate?: boolean;
}

export interface WorkspaceGraphAdapterGraph {
  on(
    event: string,
    handler: (event: WorkspaceGraphAdapterNativeEvent) => void,
  ): void;
  getNodeData(): WorkspaceSceneElement[];
  getNodeData(id: string): WorkspaceSceneElement | undefined;
  getEdgeData(): WorkspaceSceneElement[];
  getEdgeData(id: string): WorkspaceSceneElement | undefined;
  getElementPosition(id: string): WorkspaceGraphPoint | null | undefined;
  getElementState(id: string): string[];
  getElementVisibility(id: string): "visible" | "hidden";
  setElementState(
    state: Record<string, string[]>,
    animation?: boolean,
  ): unknown;
  setElementVisibility(
    visibility: Record<string, "visible" | "hidden">,
    animation?: boolean,
  ): unknown;
  setData(data: WorkspaceSceneData): void;
  render(): unknown;
  draw(): unknown;
  getOptions(): {
    node?: Record<string, unknown>;
    edge?: Record<string, unknown>;
  };
  setNode(node: Record<string, unknown>): void;
  getCanvasByClient(
    point: WorkspaceGraphPoint,
  ): WorkspaceGraphPoint | null | undefined;
  getClientByCanvas(
    point: WorkspaceGraphPoint,
  ): WorkspaceGraphPoint | null | undefined;
  getZoom(): number;
  zoomTo(
    zoom: number,
    animation: boolean,
    origin?: WorkspaceGraphPoint,
  ): unknown;
  translateBy(delta: WorkspaceGraphPoint, animation: boolean): unknown;
  fitView(options?: unknown, animation?: boolean): unknown;
  translateElementBy(
    elements: Record<string, [number, number]>,
    animation: boolean,
  ): unknown;
  setSize(width: number, height: number): void;
  context?: {
    element?: {
      getElement(id: string):
        | {
            getShape(name: string):
              | {
                  attributes?: Record<string, unknown>;
                  getPoint?(ratio: number): { x: number; y: number };
                }
              | undefined;
          }
        | undefined;
    };
  };
  destroy?(): void;
}

export interface WorkspaceGraphAdapterLibrary<
  Graph extends WorkspaceGraphAdapterGraph,
> {
  Graph: new (options: Record<string, unknown>) => Graph;
  GraphEvent: { AFTER_TRANSFORM: string };
}

export interface WorkspaceGraphAdapterCallbacks {
  canPan(event: WorkspaceGraphEventData): boolean;
  isFeatureNode(id: string): boolean;
  canStartFeatureDrag(event: WorkspaceGraphEventData, id: string): boolean;
  onFeatureDragEnd(id: string): void;
}

export interface WorkspaceGraphAdapterOptions<
  Graph extends WorkspaceGraphAdapterGraph,
> {
  library: WorkspaceGraphAdapterLibrary<Graph>;
  host: HTMLElement;
  minimap: HTMLElement;
  layers: WorkspaceGraphLayers;
  minimapBorder: string;
  getViewport?(): WorkspaceGraphViewport;
  zoomForBounds(
    bounds: WorkspaceGraphBounds,
    usableWidth: number,
    height: number,
    minZoom: number,
    maxZoom: number,
    padding: number,
  ): number;
  node: {
    type: unknown;
    style: unknown;
    state: Record<string, unknown>;
  };
  edge: {
    style: unknown;
    state: Record<string, unknown>;
  };
  callbacks: WorkspaceGraphAdapterCallbacks;
  ResizeObserver?: new (callback: ResizeObserverCallback) => ResizeObserver;
}

export interface WorkspaceGraphAdapterInspection {
  getElementStyle(id: string): Record<string, unknown> | undefined;
  getStateStyle(id: string, state: string): Record<string, unknown> | undefined;
  getShapeAttribute(id: string, shape: string, attribute: string): unknown;
  getPathPoint(
    id: string,
    shape: string,
    ratio: number,
  ): WorkspaceGraphPoint | null;
}

export interface WorkspaceGraphAdapter {
  layers: WorkspaceGraphLayers;
  readonly inspect: WorkspaceGraphAdapterInspection;
  getSceneData(): {
    nodes: WorkspaceSceneElement[];
    edges: WorkspaceSceneElement[];
  };
  getNodes(): WorkspaceSceneElement[];
  getNode(id: string): WorkspaceSceneElement | undefined;
  getEdges(): WorkspaceSceneElement[];
  getEdge(id: string): WorkspaceSceneElement | undefined;
  getElementPosition(id: string): WorkspaceGraphPoint | null | undefined;
  getElementStates(id: string): string[];
  getElementVisibility(id: string): "visible" | "hidden";
  setElementStates(state: Record<string, string[]>): Promise<void>;
  setElementVisibility(
    ids: string[],
    visible: boolean,
    options?: { animate?: boolean },
  ): Promise<void>;
  focusElement(id: string, options?: { animate?: boolean }): Promise<void>;
  zoomTo(zoom: number, options?: { animate?: boolean }): Promise<void>;
  updateScene(scene: WorkspaceSceneData): Promise<void>;
  updateNodeStyles(state: Record<string, unknown>): Promise<void>;
  getCamera(): WorkspaceGraphCamera;
  setCamera(
    camera: WorkspaceGraphCamera,
    options?: { animate?: boolean },
  ): Promise<void>;
  fitBoxes(
    boxes: readonly WorkspaceGraphBox[],
    padding: number,
    options?: WorkspaceGraphFitOptions,
  ): Promise<void>;
  canvasToClient(
    point: WorkspaceGraphPoint,
  ): WorkspaceGraphPoint | null | undefined;
  translateBy(
    delta: WorkspaceGraphPoint,
    options?: { animate?: boolean },
  ): Promise<void>;
  onCameraChange(listener: (camera: WorkspaceGraphCamera) => void): () => void;
  subscribe(listener: WorkspaceGraphEventListener): () => void;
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
>(options: WorkspaceGraphAdapterOptions<Graph>): WorkspaceGraphAdapter {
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
        enable: (event: WorkspaceGraphAdapterNativeEvent) =>
          options.callbacks.canPan(normalizeEvent(event)),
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
  let hasRendered = false;
  const cameraListeners = new Set<(camera: WorkspaceGraphCamera) => void>();
  const eventListeners = new Set<WorkspaceGraphEventListener>();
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
    translatedX: number;
    translatedY: number;
  } | null = null;

  function normalizeEvent(
    event: WorkspaceGraphAdapterNativeEvent,
  ): WorkspaceGraphEventData {
    const normalized: WorkspaceGraphEventData = {};
    const native = event.nativeEvent;

    if (event.target?.id) normalized.target = { id: event.target.id };
    if (event.targetType) normalized.targetType = event.targetType;
    if (
      typeof event.canvas?.x === "number" &&
      typeof event.canvas.y === "number"
    ) {
      normalized.canvas = { x: event.canvas.x, y: event.canvas.y };
    }
    if (
      typeof event.client?.x === "number" &&
      typeof event.client.y === "number"
    ) {
      normalized.client = { x: event.client.x, y: event.client.y };
    }

    const shiftKey = event.shiftKey === true || native?.shiftKey === true;
    const metaKey = event.metaKey === true || native?.metaKey === true;
    const ctrlKey = event.ctrlKey === true || native?.ctrlKey === true;
    if (event.shiftKey != null || native?.shiftKey != null) {
      normalized.shiftKey = shiftKey;
    }
    if (event.metaKey != null || native?.metaKey != null) {
      normalized.metaKey = metaKey;
    }
    if (event.ctrlKey != null || native?.ctrlKey != null) {
      normalized.ctrlKey = ctrlKey;
    }

    if (native) {
      const pointer: NonNullable<WorkspaceGraphEventData["pointer"]> = {};
      if (native.button != null) pointer.button = native.button;
      if (native.buttons != null) pointer.buttons = native.buttons;
      if (native.clientX != null) pointer.clientX = native.clientX;
      if (native.clientY != null) pointer.clientY = native.clientY;
      if (native.pointerId != null) pointer.pointerId = native.pointerId;
      if (native.timeStamp != null) pointer.timeStamp = native.timeStamp;
      if (native.type != null) pointer.type = native.type;
      if (Object.keys(pointer).length) normalized.pointer = pointer;
    }

    return normalized;
  }

  function pointerIdOf(event: WorkspaceGraphAdapterNativeEvent | Event) {
    const pointerEvent = event as WorkspaceGraphAdapterNativeEvent & {
      pointerId?: number;
    };
    return pointerEvent.nativeEvent?.pointerId ?? pointerEvent.pointerId;
  }

  function nativeEventOf(event: WorkspaceGraphAdapterNativeEvent | Event) {
    const graphEvent = event as WorkspaceGraphAdapterNativeEvent;
    return (graphEvent.nativeEvent ?? event) as {
      pointerId?: number;
      timeStamp?: number;
      type?: string;
    };
  }

  function viewport() {
    const rect = options.host.getBoundingClientRect();
    const supplied = options.getViewport?.();
    const width = Math.max(0, supplied?.width ?? rect.width);
    const height = Math.max(0, supplied?.height ?? rect.height);
    const leftInset = Math.max(0, Math.min(width, supplied?.leftInset ?? 0));
    return { rect, width, height, leftInset };
  }

  function getCamera(): WorkspaceGraphCamera {
    const current = viewport();
    const center = graph.getCanvasByClient([
      current.rect.left + current.width / 2,
      current.rect.top + current.height / 2,
    ]);
    return {
      zoom: graph.getZoom(),
      center: center ? [center[0], center[1]] : [0, 0],
    };
  }

  function setCameraAt(
    camera: WorkspaceGraphCamera,
    anchor: WorkspaceGraphPoint,
    animate: boolean,
  ): Promise<void> {
    const current = viewport();
    const target: WorkspaceGraphPoint = [
      current.rect.left + anchor[0],
      current.rect.top + anchor[1],
    ];
    return Promise.resolve(graph.zoomTo(camera.zoom, animate, anchor))
      .then(() => {
        const client = graph.getClientByCanvas(camera.center);
        if (!client) return;
        return graph.translateBy(
          [target[0] - client[0], target[1] - client[1]],
          animate,
        );
      })
      .then(() => undefined);
  }

  function isDragClick(event: WorkspaceGraphAdapterNativeEvent) {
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

  function finishFeatureDrag(event?: WorkspaceGraphAdapterNativeEvent | Event) {
    if (destroyed || !featureDrag) return;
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
      (event as WorkspaceGraphAdapterNativeEvent).detail = {
        preventClick: true,
      };
    }
    options.callbacks.onFeatureDragEnd(drag.id);
  }

  const onDocumentPointerUp = (event: Event) => finishFeatureDrag(event);
  const onDocumentPointerCancel = (event: Event) => {
    if (destroyed) return;
    if (
      !featureDrag ||
      (featureDrag.pointerId != null &&
        pointerIdOf(event) !== featureDrag.pointerId)
    ) {
      return;
    }

    const drag = featureDrag;
    featureDrag = null;
    if (!drag.translatedX && !drag.translatedY) return;

    // A cancelled pointer stream aborts the gesture. Restore the exact sum of
    // translations already applied so the next scene sync cannot reveal a
    // partially moved node that was never saved through onFeatureDragEnd.
    try {
      graph.translateElementBy(
        { [drag.id]: [-drag.translatedX, -drag.translatedY] },
        false,
      );
    } catch {
      // The feature may have been removed while the pointer was active.
    }
  };

  try {
    const forwardedEvents: WorkspaceGraphEventType[] = [
      "node:click",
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
    ];
    const clickEvents = new Set<WorkspaceGraphEventType>([
      "node:click",
      "node:dblclick",
      "canvas:click",
      "edge:click",
    ]);
    forwardedEvents.forEach((type) => {
      graph.on(type, (event) => {
        if (destroyed) return;
        if (clickEvents.has(type) && isDragClick(event)) return;
        const forwarded = { type, event: normalizeEvent(event) };
        eventListeners.forEach((listener) => listener(forwarded));
      });
    });

    // G6 5.1.1's drag-element behavior relies on DOM drag events. With the
    // Canvas renderer, the shared canvas prevents node drag events from firing.
    // Translate feature nodes from G6's hit-tested pointer events instead.
    graph.on("node:pointerdown", (event) => {
      if (destroyed) return;
      const native = event.nativeEvent || {};
      const id = event.target?.id;
      if (
        !id ||
        !options.callbacks.canStartFeatureDrag(normalizeEvent(event), id) ||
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
        translatedX: 0,
        translatedY: 0,
      };
    });
    graph.on("pointermove", (event) => {
      if (destroyed || !featureDrag) return;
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
        featureDrag.translatedX += dx;
        featureDrag.translatedY += dy;
      }
    });
    graph.on("pointerup", finishFeatureDrag);
    document.addEventListener("pointerup", onDocumentPointerUp);
    document.addEventListener("pointercancel", onDocumentPointerCancel);
    graph.on(options.library.GraphEvent.AFTER_TRANSFORM, () => {
      if (destroyed) return;
      try {
        const camera = getCamera();
        cameraListeners.forEach((listener) => listener(camera));
      } catch {
        // G6 can emit an initial transform before its camera context is ready.
      }
    });
  } catch (error) {
    document.removeEventListener("pointerup", onDocumentPointerUp);
    document.removeEventListener("pointercancel", onDocumentPointerCancel);
    graph.destroy?.();
    throw error;
  }

  function getNodeData(id: string): WorkspaceSceneElement | undefined {
    try {
      return graph.getNodeData(id);
    } catch {
      // G6 5.1.1 throws when the id belongs to an edge or is absent.
      return undefined;
    }
  }

  function getEdgeData(id: string): WorkspaceSceneElement | undefined {
    try {
      return graph.getEdgeData(id);
    } catch {
      // Keep the adapter's optional lookup contract across G6 element types.
      return undefined;
    }
  }

  const inspect: WorkspaceGraphAdapterInspection = {
    getElementStyle(id) {
      const node = getNodeData(id);
      const edge = node ? undefined : getEdgeData(id);
      const element = node ?? edge;
      if (!element) return undefined;
      const configuration = node
        ? graph.getOptions().node
        : graph.getOptions().edge;
      const style = configuration?.style;
      if (typeof style === "function") {
        return style(element) as Record<string, unknown>;
      }
      return style && typeof style === "object"
        ? (style as Record<string, unknown>)
        : undefined;
    },
    getStateStyle(id, state) {
      const node = getNodeData(id);
      const edge = node ? undefined : getEdgeData(id);
      if (!node && !edge) return undefined;
      const configuration = node
        ? graph.getOptions().node
        : graph.getOptions().edge;
      const states = configuration?.state;
      if (!states || typeof states !== "object") return undefined;
      const style = (states as Record<string, unknown>)[state];
      return style && typeof style === "object"
        ? (style as Record<string, unknown>)
        : undefined;
    },
    getShapeAttribute(id, shapeName, attribute) {
      return graph.context?.element?.getElement(id)?.getShape(shapeName)
        ?.attributes?.[attribute];
    },
    getPathPoint(id, shapeName, ratio) {
      const point = graph.context?.element
        ?.getElement(id)
        ?.getShape(shapeName)
        ?.getPoint?.(ratio);
      return point ? [point.x, point.y] : null;
    },
  };

  return {
    layers: options.layers,
    inspect,
    getSceneData() {
      return {
        nodes: graph.getNodeData(),
        edges: graph.getEdgeData(),
      };
    },
    getNodes() {
      return graph.getNodeData();
    },
    getNode(id) {
      return getNodeData(id);
    },
    getEdges() {
      return graph.getEdgeData();
    },
    getEdge(id) {
      return getEdgeData(id);
    },
    getElementPosition(id) {
      return graph.getElementPosition(id);
    },
    getElementStates(id) {
      return graph.getElementState(id);
    },
    getElementVisibility(id) {
      return graph.getElementVisibility(id);
    },
    setElementStates(state) {
      return Promise.resolve(graph.setElementState(state, false)).then(
        () => undefined,
      );
    },
    setElementVisibility(ids, visible, setOptions) {
      const animate = setOptions?.animate ?? false;
      const update = graph.setElementVisibility(
        Object.fromEntries(
          ids.map((id) => [id, visible ? "visible" : "hidden"]),
        ),
        animate,
      );
      return Promise.resolve(update).then(() => undefined);
    },
    focusElement(id, focusOptions) {
      const position = graph.getElementPosition(id);
      if (!position) return Promise.resolve();
      const current = viewport();
      const usableWidth = current.width - current.leftInset;
      return setCameraAt(
        { zoom: graph.getZoom(), center: [position[0], position[1]] },
        [current.leftInset + usableWidth / 2, current.height / 2],
        focusOptions?.animate ?? false,
      );
    },
    zoomTo(zoom, zoomOptions) {
      return Promise.resolve(
        graph.zoomTo(zoom, zoomOptions?.animate ?? false),
      ).then(() => undefined);
    },
    updateScene(scene) {
      graph.setData({
        nodes: scene.nodes,
        edges: scene.edges,
        combos: scene.combos,
      });
      const drawing = hasRendered ? graph.draw() : graph.render();
      return Promise.resolve(drawing).then(() => {
        hasRendered = true;
      });
    },
    updateNodeStyles(state) {
      graph.setNode(
        Object.assign({}, graph.getOptions().node, {
          state,
        }),
      );
      return Promise.resolve(graph.draw()).then(() => undefined);
    },
    getCamera,
    setCamera(camera, setOptions) {
      const current = viewport();
      return setCameraAt(
        camera,
        [current.width / 2, current.height / 2],
        setOptions?.animate ?? false,
      );
    },
    fitBoxes(boxes, padding, fitOptions) {
      const current = viewport();
      const animate = fitOptions?.animate ?? false;
      if (!boxes.length) {
        return Promise.resolve(graph.fitView(undefined, animate)).then(
          () => undefined,
        );
      }
      const bounds: WorkspaceGraphBounds = [
        Math.min(...boxes.map((box) => box.x1)),
        Math.min(...boxes.map((box) => box.y1)),
        Math.max(...boxes.map((box) => box.x2)),
        Math.max(...boxes.map((box) => box.y2)),
      ];
      const usableWidth = current.width - current.leftInset;
      const zoom = options.zoomForBounds(
        bounds,
        usableWidth,
        current.height,
        fitOptions?.minZoom ?? 0.05,
        fitOptions?.maxZoom ?? 1.2,
        padding,
      );
      return setCameraAt(
        {
          zoom,
          center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
        },
        [current.leftInset + usableWidth / 2, current.height / 2],
        animate,
      );
    },
    canvasToClient(point) {
      return graph.getClientByCanvas(point);
    },
    translateBy(delta, translateOptions) {
      return Promise.resolve(
        graph.translateBy(delta, translateOptions?.animate ?? false),
      ).then(() => undefined);
    },
    onCameraChange(listener) {
      if (destroyed) return () => undefined;
      cameraListeners.add(listener);
      return () => cameraListeners.delete(listener);
    },
    subscribe(listener) {
      if (destroyed) return () => undefined;
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    observeResize(stage, canvas, onResize) {
      if (destroyed) return;
      const ResizeObserverConstructor =
        options.ResizeObserver ?? globalThis.ResizeObserver;
      if (!stage || !ResizeObserverConstructor) return;
      resizeObserver?.disconnect();
      resizeObserver = new ResizeObserverConstructor(() => {
        if (destroyed) return;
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
      cameraListeners.clear();
      eventListeners.clear();
      graph.destroy?.();
    },
  };
}
