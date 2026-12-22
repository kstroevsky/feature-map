import { createStore } from "zustand/vanilla";

export type WorkspaceGraphLibraryStatus =
  | "idle"
  | "loading"
  | "ready"
  | "failed";

export interface WorkspaceGraphLibraryState {
  status: WorkspaceGraphLibraryStatus;
  setStatus(status: WorkspaceGraphLibraryStatus): void;
}

/** Track the graph-library loading lifecycle separately from the G6 instance. */
export function createWorkspaceGraphLibrary() {
  return createStore<WorkspaceGraphLibraryState>((set, get) => ({
    status: "idle",
    setStatus(status) {
      if (get().status !== status) set({ status });
    },
  }));
}
