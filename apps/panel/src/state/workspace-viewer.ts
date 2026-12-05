import { createStore } from "zustand/vanilla";

export interface WorkspaceViewerPreferences {
  layout: string;
  layers: Readonly<Record<string, boolean>>;
  rail: boolean;
  flow: string | undefined;
}

export interface WorkspaceViewerState extends WorkspaceViewerPreferences {
  setLayout(layout: string): void;
  setLayers(layers: Readonly<Record<string, boolean>>): void;
  toggleLayer(layer: string): void;
  setRail(rail: boolean): void;
  setFlow(flow: string | undefined): void;
  chooseFlow(flow: string): void;
}

export function createWorkspaceViewer(initial: WorkspaceViewerPreferences) {
  return createStore<WorkspaceViewerState>((set) => ({
    ...initial,
    layers: Object.freeze({ ...initial.layers }),
    setLayout(layout) {
      set({ layout });
    },
    setLayers(layers) {
      set({ layers: Object.freeze({ ...layers }) });
    },
    toggleLayer(layer) {
      set((state) => ({
        layers: Object.freeze({
          ...state.layers,
          [layer]: !state.layers[layer],
        }),
      }));
    },
    setRail(rail) {
      set({ rail });
    },
    setFlow(flow) {
      set({ flow });
    },
    chooseFlow(flow) {
      set((state) => ({
        flow,
        layers: Object.freeze({ ...state.layers, flow: true }),
      }));
    },
  }));
}
