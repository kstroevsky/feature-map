import { createStore, type StoreApi } from "zustand/vanilla";
import type { DocumentOperation } from "../../../../packages/core/src/persistence/document-operation";

export interface PendingWriteQueueState {
  readonly byDocument: Readonly<Record<string, readonly DocumentOperation[]>>;
}

export interface PendingWriteQueue {
  getState: StoreApi<PendingWriteQueueState>["getState"];
  subscribe: StoreApi<PendingWriteQueueState>["subscribe"];
  get(key: string): readonly DocumentOperation[] | undefined;
  has(key: string): boolean;
  keys(): string[];
  enqueue(key: string, entry: DocumentOperation): void;
  shift(key: string): DocumentOperation | undefined;
  take(key: string): readonly DocumentOperation[];
  update(
    key: string,
    entry: DocumentOperation,
    changes: Partial<DocumentOperation>,
  ): DocumentOperation | undefined;
}

/** Own pending operations per document while keeping queued entry identities stable. */
export function createPendingWriteQueue(): PendingWriteQueue {
  const store = createStore<PendingWriteQueueState>(() =>
    Object.freeze({ byDocument: Object.freeze({}) }),
  );

  function replace(key: string, entries: readonly DocumentOperation[]) {
    store.setState((state) => {
      const byDocument = { ...state.byDocument };
      if (entries.length) byDocument[key] = Object.freeze([...entries]);
      else delete byDocument[key];
      return Object.freeze({ byDocument: Object.freeze(byDocument) });
    }, true);
  }

  return {
    getState: store.getState,
    subscribe: store.subscribe,
    get(key) {
      return store.getState().byDocument[key];
    },
    has(key) {
      return Boolean(store.getState().byDocument[key]?.length);
    },
    keys() {
      return Object.keys(store.getState().byDocument);
    },
    enqueue(key, entry) {
      replace(key, [...(store.getState().byDocument[key] || []), entry]);
    },
    shift(key) {
      const entries = store.getState().byDocument[key];
      if (!entries?.length) return undefined;
      replace(key, entries.slice(1));
      return entries[0];
    },
    take(key) {
      const entries = store.getState().byDocument[key];
      if (!entries?.length) return [];
      replace(key, []);
      return entries;
    },
    update(key, entry, changes) {
      const entries = store.getState().byDocument[key];
      if (!entries?.includes(entry)) return undefined;
      Object.assign(entry, changes);
      replace(key, entries);
      return entry;
    },
  };
}
