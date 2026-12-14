export interface RecentDocumentWrite {
  at: string;
  operationId: string;
  by: string | null;
}

export interface RecentDocumentWriteStore {
  get(key: string): Readonly<RecentDocumentWrite> | undefined;
  record(key: string, write: RecentDocumentWrite): void;
  clear(key: string): void;
  clearAll(): void;
  clearIfCurrent(key: string, operationId: string): boolean;
  restoreIfCurrent(
    key: string,
    operationId: string,
    previous: RecentDocumentWrite | null | undefined,
  ): boolean;
}

function snapshot(write: RecentDocumentWrite): Readonly<RecentDocumentWrite> {
  return Object.freeze({
    at: write.at,
    operationId: write.operationId,
    by: write.by,
  });
}

/** Track the latest local write per document while guarding asynchronous rollback. */
export function createRecentDocumentWriteStore(): RecentDocumentWriteStore {
  const byDocument = new Map<string, Readonly<RecentDocumentWrite>>();

  return {
    get(key) {
      return byDocument.get(key);
    },
    record(key, write) {
      byDocument.set(key, snapshot(write));
    },
    clear(key) {
      byDocument.delete(key);
    },
    clearAll() {
      byDocument.clear();
    },
    clearIfCurrent(key, operationId) {
      if (byDocument.get(key)?.operationId !== operationId) return false;
      return byDocument.delete(key);
    },
    restoreIfCurrent(key, operationId, previous) {
      if (byDocument.get(key)?.operationId !== operationId) return false;
      if (previous) byDocument.set(key, snapshot(previous));
      else byDocument.delete(key);
      return true;
    },
  };
}
