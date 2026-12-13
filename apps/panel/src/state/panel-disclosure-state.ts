import { bindLegacyFields } from "./legacy-fields";

export interface PanelDisclosureStateFields {
  openTA: Record<string, number>;
  allEls: Record<string, boolean>;
  actAll: boolean;
}

const panelDisclosureFields = ["openTA", "allEls", "actAll"] as const;

/** Own temporary expansion state for notes, feature details, and activity. */
export function bindPanelDisclosureState<T extends PanelDisclosureStateFields>(
  target: T,
) {
  const store = bindLegacyFields(target, panelDisclosureFields);

  return Object.assign(store, {
    markTextAreaOpen(key: string) {
      if (store.getState().openTA[key]) return;
      store.setState((state) => ({
        openTA: { ...state.openTA, [key]: 1 },
      }));
    },
    toggleExpanded(key: string) {
      store.setState((state) => ({
        allEls: { ...state.allEls, [key]: !state.allEls[key] },
      }));
    },
    toggleActivityExpanded() {
      store.setState((state) => ({ actAll: !state.actAll }));
    },
  });
}
