import { createStore } from "zustand/vanilla";

export interface WorkspaceForceLayoutCacheBox {
  a: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorkspaceForceLayoutCacheEntry {
  key: string;
  positions: Readonly<Record<string, readonly [number, number]>>;
  boxes: readonly WorkspaceForceLayoutCacheBox[];
}

export interface WorkspaceForceLayoutCacheState {
  entry: WorkspaceForceLayoutCacheEntry | null;
  getEntry(): WorkspaceForceLayoutCacheEntry | null;
  getForKey(key: string): WorkspaceForceLayoutCacheEntry | null;
  replace(entry: WorkspaceForceLayoutCacheEntry): void;
  clear(): void;
}

function cloneEntry(
  entry: WorkspaceForceLayoutCacheEntry,
): WorkspaceForceLayoutCacheEntry {
  return {
    key: entry.key,
    positions: Object.fromEntries(
      Object.entries(entry.positions).map(([id, position]) => [
        id,
        [position[0], position[1]],
      ]),
    ),
    boxes: entry.boxes.map((box) => ({ ...box })),
  };
}

/** Owns the reusable force-layout result while the legacy panel owns layout calculation. */
export function createWorkspaceForceLayoutCache() {
  return createStore<WorkspaceForceLayoutCacheState>((set, get) => ({
    entry: null,
    getEntry() {
      const entry = get().entry;
      return entry ? cloneEntry(entry) : null;
    },
    getForKey(key) {
      const entry = get().entry;
      return entry?.key === key ? cloneEntry(entry) : null;
    },
    replace(entry) {
      set({ entry: cloneEntry(entry) });
    },
    clear() {
      set({ entry: null });
    },
  }));
}
