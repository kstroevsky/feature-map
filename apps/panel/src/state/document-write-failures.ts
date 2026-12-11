import { createStore } from "zustand/vanilla";
import type { DocumentWriteFailure } from "../../../../packages/core/src/persistence/write-failures";

export interface DocumentWriteFailureState {
  byDocument: ReadonlyMap<string, readonly DocumentWriteFailure[]>;
  getDocumentFailures(key: string): readonly DocumentWriteFailure[];
  documentKeys(): string[];
  setDocumentFailures(
    key: string,
    failures: readonly DocumentWriteFailure[],
  ): void;
}

/** Own unresolved write failures per document for the lifetime of the panel. */
export function createDocumentWriteFailureStore() {
  return createStore<DocumentWriteFailureState>((set, get) => ({
    byDocument: new Map(),
    getDocumentFailures(key) {
      return get().byDocument.get(key) ?? [];
    },
    documentKeys() {
      return [...get().byDocument.keys()];
    },
    setDocumentFailures(key, failures) {
      const current = get().byDocument;
      if (!failures.length && !current.has(key)) return;

      const byDocument = new Map(current);
      if (failures.length) {
        byDocument.set(key, Object.freeze([...failures]));
      } else {
        byDocument.delete(key);
      }
      set({ byDocument });
    },
  }));
}
