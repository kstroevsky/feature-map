import { bindLegacyFields } from "./legacy-fields";

export interface PanelAssistantFeatureState {
  kind: string;
  answer: string;
  title: string;
  saveKind: string;
  busy: boolean;
  err: string;
  can: string;
  sending: boolean;
  sent: string;
  err2: string;
  taskNotice: string;
}

export interface PanelAssistantStateFields {
  ws: Record<string, PanelAssistantFeatureState>;
}

const panelAssistantStateFields = ["ws"] as const;

function createFeatureState(): PanelAssistantFeatureState {
  return {
    kind: "idea",
    answer: "",
    title: "",
    saveKind: "idea",
    busy: false,
    err: "",
    can: "",
    sending: false,
    sent: "",
    err2: "",
    taskNotice: "",
  };
}

/** Own per-feature assistant requests, answers, and agent task handoff state. */
export function bindPanelAssistantState<T extends PanelAssistantStateFields>(
  target: T,
) {
  const store = bindLegacyFields(target, panelAssistantStateFields);

  function getFeature(id: string): PanelAssistantFeatureState {
    const features = store.getState().ws;
    const current = Object.prototype.hasOwnProperty.call(features, id)
      ? features[id]
      : undefined;
    if (current) return current;

    const initial = createFeatureState();
    store.setState({ ws: { ...features, [id]: initial } });
    return initial;
  }

  function updateFeature(
    id: string,
    patch: Partial<PanelAssistantFeatureState>,
  ) {
    store.setState((state) => ({
      ws: {
        ...state.ws,
        [id]: {
          ...(Object.prototype.hasOwnProperty.call(state.ws, id)
            ? state.ws[id]
            : createFeatureState()),
          ...patch,
        },
      },
    }));
  }

  return Object.assign(store, {
    getFeature,
    setKind(id: string, kind: string) {
      updateFeature(id, { kind });
    },
    beginAnswer(id: string, title: string, saveKind: string) {
      updateFeature(id, {
        busy: true,
        err: "",
        answer: "",
        title,
        saveKind,
      });
    },
    setAnswer(id: string, answer: string) {
      updateFeature(id, { answer });
    },
    completeAnswer(id: string, answer: string) {
      updateFeature(id, { answer, busy: false });
    },
    failAnswer(id: string, err: string, answer?: string) {
      updateFeature(id, {
        busy: false,
        err,
        ...(answer === undefined ? {} : { answer }),
      });
    },
    beginSend(id: string) {
      updateFeature(id, {
        sending: true,
        err2: "",
        sent: "",
        taskNotice: "",
      });
    },
    completeSend(id: string, sent: string) {
      updateFeature(id, { sending: false, sent });
    },
    failSend(id: string, err2: string) {
      updateFeature(id, { sending: false, err2 });
    },
    setTaskNotice(id: string, taskNotice: string) {
      updateFeature(id, { taskNotice });
    },
    setPermissionStatus(id: string, can: string) {
      updateFeature(id, { can });
    },
    clearAnswer(id: string) {
      updateFeature(id, { answer: "", title: "" });
    },
  });
}
