import { createStore } from "zustand/vanilla";

export type WorkspacePosition = [number, number];
export type WorkspacePositionMap = Readonly<Record<string, WorkspacePosition>>;
export type WorkspacePositionLayouts = Readonly<
  Record<string, WorkspacePositionMap>
>;

export interface WorkspacePositionsSnapshot {
  apos: WorkspacePositionLayouts;
  mpos: WorkspacePositionLayouts;
}

export interface WorkspacePositionsState extends WorkspacePositionsSnapshot {
  replaceAreaPositions(apos: WorkspacePositionLayouts): void;
  replaceManualPositions(mpos: WorkspacePositionLayouts): void;
  areaPositionsFor(layout: string): WorkspacePositionMap;
  manualPositionsFor(layout: string): WorkspacePositionMap;
  setAreaPositionsForLayout(
    layout: string,
    positions: WorkspacePositionMap,
  ): void;
  setManualPositionsForLayout(
    layout: string,
    positions: WorkspacePositionMap,
  ): void;
  resetLayout(layout: string): void;
}

/** Owns persisted area and feature positions for each workspace layout. */
export function createWorkspacePositions(initial: WorkspacePositionsSnapshot) {
  return createStore<WorkspacePositionsState>((set, get) => ({
    ...initial,
    replaceAreaPositions(apos) {
      set({ apos });
    },
    replaceManualPositions(mpos) {
      set({ mpos });
    },
    areaPositionsFor(layout) {
      const positions = get().apos[layout];
      if (positions) return positions;
      const empty: WorkspacePositionMap = {};
      set((state) => ({ apos: { ...state.apos, [layout]: empty } }));
      return empty;
    },
    manualPositionsFor(layout) {
      const positions = get().mpos[layout];
      if (positions) return positions;
      const empty: WorkspacePositionMap = {};
      set((state) => ({ mpos: { ...state.mpos, [layout]: empty } }));
      return empty;
    },
    setAreaPositionsForLayout(layout, positions) {
      set((state) => ({ apos: { ...state.apos, [layout]: positions } }));
    },
    setManualPositionsForLayout(layout, positions) {
      set((state) => ({ mpos: { ...state.mpos, [layout]: positions } }));
    },
    resetLayout(layout) {
      set((state) => ({
        apos: { ...state.apos, [layout]: {} },
        mpos: { ...state.mpos, [layout]: {} },
      }));
    },
  }));
}
