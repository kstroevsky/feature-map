import type {
  DocumentOperation,
  RebasedDocumentOperationFields,
} from "../../../../packages/core/src/persistence/document-operation";

export interface PendingWriteQueue {
  get(key: string): readonly DocumentOperation[] | undefined;
  has(key: string): boolean;
  keys(): string[];
  clearAll(): void;
  enqueue(key: string, entry: DocumentOperation): void;
  shift(key: string): DocumentOperation | undefined;
  take(key: string): readonly DocumentOperation[];
  update(
    key: string,
    entry: DocumentOperation,
    changes: Partial<RebasedDocumentOperationFields>,
  ): DocumentOperation | undefined;
}

/** Own pending operations per document while keeping queued entry identities stable. */
export function createPendingWriteQueue(): PendingWriteQueue {
  const byDocument = new Map<string, readonly DocumentOperation[]>();

  function replace(key: string, entries: readonly DocumentOperation[]) {
    if (entries.length) byDocument.set(key, Object.freeze([...entries]));
    else byDocument.delete(key);
  }

  return {
    get(key) {
      return byDocument.get(key);
    },
    has(key) {
      return Boolean(byDocument.get(key)?.length);
    },
    keys() {
      return [...byDocument.keys()];
    },
    clearAll() {
      byDocument.clear();
    },
    enqueue(key, entry) {
      replace(key, [...(byDocument.get(key) || []), entry]);
    },
    shift(key) {
      const entries = byDocument.get(key);
      if (!entries?.length) return undefined;
      replace(key, entries.slice(1));
      return entries[0];
    },
    take(key) {
      const entries = byDocument.get(key);
      if (!entries?.length) return [];
      replace(key, []);
      return entries;
    },
    update(key, entry, changes) {
      const entries = byDocument.get(key);
      if (!entries?.includes(entry)) return undefined;
      Object.assign(entry, changes);
      replace(key, entries);
      return entry;
    },
  };
}
