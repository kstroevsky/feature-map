import { createStore } from "zustand/vanilla";

export interface WorkspaceSelectionState {
  selectedIds: readonly string[];
  setSelectedIds(ids: readonly string[]): void;
  toggleSelectedId(id: string): void;
}

// Each panel instance owns its selection. Graph pointer and layout state stay
// outside this store, so React subscribers only see selection changes.
export function createWorkspaceSelection() {
  return createStore<WorkspaceSelectionState>((set) => ({
    selectedIds: Object.freeze([] as string[]),
    setSelectedIds(ids) {
      set({ selectedIds: Object.freeze([...ids]) });
    },
    toggleSelectedId(id) {
      set((state) => ({
        selectedIds: Object.freeze(
          state.selectedIds.includes(id)
            ? state.selectedIds.filter((selected) => selected !== id)
            : [...state.selectedIds, id],
        ),
      }));
    },
  }));
}
