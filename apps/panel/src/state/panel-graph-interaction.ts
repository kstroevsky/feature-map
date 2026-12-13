import { bindLegacyFields } from "./legacy-fields";

export interface PanelGraphInteractionFields {
  gsel: string[];
  peek: string;
  gpop: string;
  listNew: boolean;
  popFocus: string;
  listDel: string;
  qDrag: string;
  linkKind: string;
}

const panelGraphInteractionFields = [
  "gsel",
  "peek",
  "gpop",
  "listNew",
  "popFocus",
  "listDel",
  "qDrag",
  "linkKind",
] as const;

/** Own transient graph, queue, and graph-list interactions during the legacy migration. */
export function bindPanelGraphInteraction<
  T extends PanelGraphInteractionFields,
>(target: T) {
  const store = bindLegacyFields(target, panelGraphInteractionFields);

  return Object.assign(store, {
    setGraphSelection(gsel: readonly string[]) {
      store.setState({ gsel: [...gsel] });
    },
    setPeek(peek: string) {
      store.setState({ peek });
    },
    setGraphPopup(gpop: string) {
      store.setState({ gpop });
    },
    toggleGraphPopup(name: string) {
      const gpop = store.getState().gpop === name ? "" : name;
      const next: Partial<PanelGraphInteractionFields> = {
        gpop,
        popFocus: gpop,
      };
      if (name !== "lists" || !gpop) next.listNew = false;
      store.setState(next);
    },
    openListCreation() {
      store.setState({ listNew: true, gpop: "lists", popFocus: "lists" });
    },
    setListCreationOpen(listNew: boolean) {
      store.setState({ listNew });
    },
    setPopupFocus(popFocus: string) {
      store.setState({ popFocus });
    },
    setListDeleteConfirmation(listDel: string) {
      store.setState({ listDel });
    },
    setQueueDrag(qDrag: string) {
      store.setState({ qDrag });
    },
    setLinkKind(linkKind: string) {
      store.setState({ linkKind });
    },
  });
}
