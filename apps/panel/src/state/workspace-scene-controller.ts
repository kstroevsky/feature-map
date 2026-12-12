export interface WorkspaceSceneElement {
  id: string;
  data?: Record<string, unknown>;
  style?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WorkspaceSceneData {
  nodes: WorkspaceSceneElement[];
  edges: WorkspaceSceneElement[];
  combos: unknown[];
  [key: string]: unknown;
}

export interface WorkspaceSceneGraph {
  getNodeData(): WorkspaceSceneElement[];
  getEdgeData(): WorkspaceSceneElement[];
  setData(data: WorkspaceSceneData): void;
  render(): Promise<unknown>;
  draw(): Promise<unknown>;
  getOptions(): { node?: Record<string, unknown> };
  setNode(node: Record<string, unknown>): void;
}

export type WorkspaceSceneDrawPhase = "scene" | "theme" | "unchanged";

export interface WorkspaceSceneControllerOptions {
  getGraph(): WorkspaceSceneGraph | null | undefined;
  getSceneKey(): string;
  buildScene(): WorkspaceSceneData;
  placeScene(scene: WorkspaceSceneData): void;
  fit(): Promise<unknown>;
  isActive(): boolean;
  nodeStateStyles(): Record<string, unknown>;
  afterDraw(phase: WorkspaceSceneDrawPhase): void;
  onError(error: unknown, phase: "scene" | "theme"): void;
}

export interface WorkspaceSceneControllerState {
  busy: Promise<unknown> | null;
  again: boolean;
  drawn: boolean;
  signature: string;
  fitted: boolean;
  themeDirty: boolean;
}

export interface WorkspaceSceneController {
  sync(): Promise<unknown>;
  refreshTheme(): Promise<unknown> | undefined;
  markThemeDirty(): void;
  invalidate(): void;
  resetFit(): void;
  getState(): Readonly<WorkspaceSceneControllerState>;
}

function preserveStablePayloads(
  scene: WorkspaceSceneData,
  graph: WorkspaceSceneGraph,
): void {
  const previousNodes = new Map(
    graph.getNodeData().map((node) => [node.id, node]),
  );
  const previousEdges = new Map(
    graph.getEdgeData().map((edge) => [edge.id, edge]),
  );

  function reuse(
    next: WorkspaceSceneElement,
    previous: WorkspaceSceneElement | undefined,
    key: string,
  ) {
    if (
      previous?.data &&
      next.data &&
      JSON.stringify(next.data[key]) === JSON.stringify(previous.data[key])
    ) {
      next.data[key] = previous.data[key];
    }
  }

  function preserveStyle(
    next: WorkspaceSceneElement,
    previous: WorkspaceSceneElement | undefined,
  ) {
    if (!previous?.style) return;
    ["zIndex", "visibility"].forEach((key) => {
      if (
        previous.style?.[key] !== undefined &&
        next.style?.[key] === undefined
      ) {
        next.style = next.style || {};
        next.style[key] = previous.style[key];
      }
    });
  }

  scene.nodes.forEach((node) => {
    const previous = previousNodes.get(node.id);
    if (node.data?.kind === "feat") reuse(node, previous, "flowSteps");
    if (node.data?.kind === "glyph") reuse(node, previous, "mix");
    preserveStyle(node, previous);
  });
  scene.edges.forEach((edge) => {
    const previous = previousEdges.get(edge.id);
    reuse(edge, previous, "why");
    preserveStyle(edge, previous);
  });
}

/** Own asynchronous G6 scene updates while leaving scene rules with the panel. */
export function createWorkspaceSceneController(
  options: WorkspaceSceneControllerOptions,
): WorkspaceSceneController {
  const state: WorkspaceSceneControllerState = {
    busy: null,
    again: false,
    drawn: false,
    signature: "",
    fitted: false,
    themeDirty: false,
  };
  let sceneRevision = 0;
  let fitRevision = 0;

  function drainPending(): Promise<unknown> | undefined {
    if (state.again) {
      state.again = false;
      return sync();
    }
    return refreshTheme();
  }

  function reportFailure(error: unknown, phase: "scene" | "theme") {
    state.busy = null;
    if (phase === "theme") state.themeDirty = true;
    options.onError(error, phase);
    // A queued scene update should still be processed after a failed draw.
    // A failing operation is retried only when a new sync is requested.
    if (state.again) return drainPending();
  }

  function fitScene(): Promise<unknown> {
    const revision = fitRevision;
    state.busy = Promise.resolve()
      .then(() => options.fit())
      .then(
        () => {
          if (revision === fitRevision) state.fitted = true;
          state.busy = null;
          options.afterDraw("scene");
          return drainPending();
        },
        (error: unknown) => reportFailure(error, "scene"),
      );
    return state.busy;
  }

  function refreshTheme(): Promise<unknown> | undefined {
    const graph = options.getGraph();
    if (!state.themeDirty || !graph || !options.isActive()) return;
    if (state.busy) return state.busy;

    state.themeDirty = false;
    let drawing: Promise<unknown>;
    try {
      graph.setNode(
        Object.assign({}, graph.getOptions().node, {
          state: options.nodeStateStyles(),
        }),
      );
      drawing = graph.draw();
    } catch (error) {
      return Promise.resolve(reportFailure(error, "theme"));
    }
    state.busy = drawing.then(
      () => {
        state.busy = null;
        options.afterDraw("theme");
        return drainPending();
      },
      (error: unknown) => reportFailure(error, "theme"),
    );
    return state.busy;
  }

  function sync(): Promise<unknown> {
    if (state.busy) {
      state.again = true;
      return state.busy;
    }

    const graph = options.getGraph();
    if (!graph) return Promise.resolve();

    const key = options.getSceneKey();
    if (state.drawn && key === state.signature) {
      if (!state.fitted) return fitScene();
      options.afterDraw("unchanged");
      return refreshTheme() || Promise.resolve();
    }

    const scene = options.buildScene();
    options.placeScene(scene);
    preserveStablePayloads(scene, graph);
    graph.setData({
      nodes: scene.nodes,
      edges: scene.edges,
      combos: scene.combos,
    });

    const first = !state.drawn;
    const revision = sceneRevision;
    let drawing: Promise<unknown>;
    try {
      drawing = first ? graph.render() : graph.draw();
    } catch (error) {
      return Promise.resolve(reportFailure(error, "scene"));
    }
    state.busy = drawing
      .then(() => {
        state.drawn = true;
        if (revision === sceneRevision) state.signature = key;
        if (!state.fitted) {
          const fitAt = fitRevision;
          return Promise.resolve()
            .then(() => options.fit())
            .then(() => {
              if (fitAt === fitRevision) state.fitted = true;
            });
        }
      })
      .then(
        () => {
          state.busy = null;
          options.afterDraw("scene");
          return drainPending();
        },
        (error: unknown) => reportFailure(error, "scene"),
      );
    return state.busy;
  }

  return {
    sync,
    refreshTheme,
    markThemeDirty() {
      state.themeDirty = true;
    },
    invalidate() {
      sceneRevision++;
      fitRevision++;
      state.signature = "";
      state.fitted = false;
      if (state.busy) state.again = true;
    },
    resetFit() {
      fitRevision++;
      state.fitted = false;
      if (state.busy) state.again = true;
    },
    getState() {
      return { ...state };
    },
  };
}
