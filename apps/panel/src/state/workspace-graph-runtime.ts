import { createStore } from "zustand/vanilla";

export interface WorkspaceGraphRuntimeState<Edge = unknown> {
  hover: string;
  edge: Edge | null;
  lasso: boolean;
  setHover(id: string): void;
  setEdge(edge: Edge | null): void;
  setLasso(active: boolean): void;
}

/** Own transient graph interaction state independently from workspace session state. */
export function createWorkspaceGraphRuntime<Edge = unknown>() {
  return createStore<WorkspaceGraphRuntimeState<Edge>>((set, get) => ({
    hover: "",
    edge: null,
    lasso: false,
    setHover(id) {
      if (get().hover !== id) set({ hover: id });
    },
    setEdge(edge) {
      if (get().edge !== edge) set({ edge });
    },
    setLasso(active) {
      if (get().lasso !== active) set({ lasso: active });
    },
  }));
}
