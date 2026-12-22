import type { WorkspaceGraphLibraryState } from "./workspace-graph-library";

export interface WorkspaceGraphLibraryStore {
  getState(): Pick<WorkspaceGraphLibraryState, "status" | "setStatus">;
}

export interface WorkspaceGraphLibraryLoadCallbacks<Library> {
  onLoaded(library: Library): void;
  onFailed(): void;
}

export interface WorkspaceGraphLibraryController<Library> {
  load(
    callbacks: WorkspaceGraphLibraryLoadCallbacks<Library>,
  ): Promise<void> | null;
  retry(): void;
}

export interface WorkspaceGraphLibraryControllerOptions<Library> {
  library: WorkspaceGraphLibraryStore;
  load(): Promise<Library>;
}

/** Coordinate graph-library loading with the observable lifecycle state. */
export function createWorkspaceGraphLibraryController<Library>(
  options: WorkspaceGraphLibraryControllerOptions<Library>,
): WorkspaceGraphLibraryController<Library> {
  function load(callbacks: WorkspaceGraphLibraryLoadCallbacks<Library>) {
    const state = options.library.getState();
    if (state.status === "loading") return null;

    state.setStatus("loading");
    return options.load().then(
      (library) => {
        options.library.getState().setStatus("ready");
        callbacks.onLoaded(library);
      },
      () => {
        options.library.getState().setStatus("failed");
        callbacks.onFailed();
      },
    );
  }

  return {
    load,
    retry() {
      options.library.getState().setStatus("idle");
    },
  };
}
