// Development-only substitute for the Artifact database and user APIs.
// Its behavior is synthetic and can be controlled through window.__featureMapDevHost.
(() => {
  const mode = window.__FEATURE_MAP_DEV_HOST_MODE__;
  const documents = {};
  const listeners = new Map();
  const writes = [];

  function snapshot(name, fromCache = false) {
    return {
      docs: Object.entries(documents[name] || {}).map(([id, value]) => ({
        id,
        exists: true,
        data: () => value,
      })),
      metadata: { fromCache },
    };
  }

  function publish(name, fromCache = false) {
    const current = snapshot(name, fromCache);
    for (const listener of listeners.get(name) || []) {
      queueMicrotask(() => listener(current));
    }
  }

  function mergeFields(current, patch) {
    const result = { ...current };
    for (const [field, value] of Object.entries(patch)) {
      result[field] =
        value && typeof value === "object" && !Array.isArray(value)
          ? mergeFields(result[field] || {}, value)
          : value;
    }
    return result;
  }

  function collection(name) {
    return {
      onSnapshot(callback, onError) {
        const subscriptions = listeners.get(name) || new Set();
        subscriptions.add(callback);
        listeners.set(name, subscriptions);
        queueMicrotask(() => callback(snapshot(name, mode === "offline")));
        if (mode === "offline" && onError) {
          queueMicrotask(() => onError({ code: "unavailable" }));
        }
        return () => subscriptions.delete(callback);
      },
      doc(id) {
        return {
          get: async () => ({
            exists: Object.hasOwn(documents[name] || {}, id),
            data: () => documents[name]?.[id],
          }),
          set(value) {
            writes.push({ kind: "set", name, id, value });
            if (mode !== "concurrent-modification") {
              return Promise.reject({
                code: mode === "read-only" ? "revoked" : "unavailable",
              });
            }
            (documents[name] ||= {})[id] = value;
            publish(name);
            return Promise.resolve();
          },
          update(patch) {
            writes.push({ kind: "update", name, id, value: patch });
            if (mode !== "concurrent-modification") {
              return Promise.reject({
                code: mode === "read-only" ? "revoked" : "unavailable",
              });
            }
            if (!Object.hasOwn(documents[name] || {}, id)) {
              return Promise.reject({ code: "invalid_argument" });
            }
            documents[name][id] = mergeFields(documents[name][id], patch);
            publish(name);
            return Promise.resolve();
          },
          delete() {
            writes.push({ kind: "delete", name, id });
            if (mode !== "concurrent-modification") {
              return Promise.reject({
                code: mode === "read-only" ? "revoked" : "unavailable",
              });
            }
            delete (documents[name] ||= {})[id];
            publish(name);
            return Promise.resolve();
          },
        };
      },
    };
  }

  const db = { collection };
  const user = {
    id: async () => "dev-user",
    can: async () => mode !== "read-only",
    isOwner: async () => false,
    canEdit: async () => mode !== "read-only",
    profiles: async () => ({
      "dev-user": { name: "Developer" },
      teammate: { name: "Teammate" },
    }),
  };
  const sample = async (_messages, options = {}) => {
    const text =
      "This is a simulated response from the local development host.";
    options.onText?.({ text });
    return { text };
  };
  const sentTasks = [];
  const sentComments = [];
  const comments = {
    async anchorFor(source) {
      return {
        kind: "local-preview-anchor",
        title: source?.textContent?.trim().slice(0, 120) || "Feature",
      };
    },
    async sendToClaude(request) {
      const comment = { ...request, status: "sent" };
      sentComments.push(comment);
      return comment;
    },
    async canSendToClaude() {
      return "available";
    },
    async openComposer(options) {
      return { status: "opened", options };
    },
  };
  const agentTasks = {
    label: "the local task log",
    description:
      "Requests are recorded in the local development preview. The mock comment service records the anchored handoff, and no external service is contacted.",
    availability: async () => null,
    async submit({ id, source, text, instruction, featureIds, context }) {
      const anchor = await comments.anchorFor(source);
      await comments.sendToClaude({ anchor, text });
      const task = {
        id: id || `local-task-${sentTasks.length + 1}`,
        anchor,
        text,
        ...(instruction === undefined ? {} : { instruction }),
        ...(featureIds === undefined ? {} : { featureIds }),
        ...(context === undefined ? {} : { context }),
        status: "submitted",
        createdAt: new Date().toISOString(),
      };
      sentTasks.push(task);
      return { id: task.id };
    },
  };

  window.__featureMapDevHost = {
    mode,
    writes,
    documents,
    sentTasks,
    sentComments,
    // Simulate a remote update, for example:
    // __featureMapDevHost.push('pmFeatures', { 'profile-edit': { priority: 'high', by: 'teammate' } })
    push(name, values, fromCache = false) {
      documents[name] = { ...values };
      publish(name, fromCache);
    },
  };
  window.FeatureMapPanel.connectWith(db, user, {
    sample,
    comments,
    agentTasks,
  });
})();
