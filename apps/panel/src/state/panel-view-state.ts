import { bindLegacyFields } from "./legacy-fields";

export type PanelViewMap = Record<string, boolean | number>;
export type PanelLayerMap = Record<string, boolean>;

export interface PanelViewStateFields {
  fold: PanelViewMap;
  collapsed: PanelViewMap;
  flowsOff: PanelViewMap;
  layers: PanelLayerMap;
  ovColor: string;
  ovNames: boolean;
  qOpen: boolean;
}

const panelViewFields = [
  "fold",
  "collapsed",
  "flowsOff",
  "layers",
  "ovColor",
  "ovNames",
  "qOpen",
] as const;

/** Keep persisted panel visibility preferences compatible with the legacy state object. */
export function bindPanelViewState<T extends PanelViewStateFields>(target: T) {
  const store = bindLegacyFields(target, panelViewFields);

  return Object.assign(store, {
    toggleFacetSection(key: string) {
      const fold = { ...store.getState().fold } as PanelViewMap;
      if (fold[key]) delete fold[key];
      else fold[key] = 1;
      store.setState({ fold });
    },
    toggleFeatureGroup(key: string) {
      const collapsed = { ...store.getState().collapsed } as PanelViewMap;
      if (collapsed[key]) delete collapsed[key];
      else collapsed[key] = 1;
      store.setState({ collapsed });
    },
    setFlowEnabled(id: string, enabled: boolean) {
      const flowsOff = { ...store.getState().flowsOff } as PanelViewMap;
      if (enabled) delete flowsOff[id];
      else flowsOff[id] = 1;
      store.setState({ flowsOff });
    },
    setAllFlowsEnabled(ids: readonly string[], enabled: boolean) {
      if (enabled) {
        store.setState({ flowsOff: {} });
        return;
      }

      const flowsOff = { ...store.getState().flowsOff } as PanelViewMap;
      ids.forEach((id) => {
        flowsOff[id] = 1;
      });
      store.setState({ flowsOff });
    },
    setLayerEnabled(key: string, enabled: boolean) {
      const layers: PanelLayerMap = { ...store.getState().layers };
      layers[key] = enabled;
      store.setState({ layers });
    },
    toggleLayer(key: string) {
      const layers: PanelLayerMap = { ...store.getState().layers };
      layers[key] = !layers[key];
      store.setState({ layers });
    },
    setOverviewColor(ovColor: string) {
      store.setState({ ovColor });
    },
    setOverviewNames(ovNames: boolean) {
      store.setState({ ovNames });
    },
    toggleQueue() {
      store.setState({ qOpen: !store.getState().qOpen });
    },
  });
}
