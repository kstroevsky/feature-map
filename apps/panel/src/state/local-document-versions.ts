import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";

export interface LocalDocumentVersionStore {
  get(key: string): DocumentFields | undefined;
  set(key: string, version: DocumentFields): void;
  clear(key: string): void;
  clearAll(): void;
  snapshotForKind(kind: string): Record<string, DocumentFields>;
}

/** Keep locally acknowledged document bodies until a server snapshot supersedes them. */
export function createLocalDocumentVersionStore(): LocalDocumentVersionStore {
  const byDocument = new Map<string, DocumentFields>();

  return {
    get(key) {
      return byDocument.get(key);
    },
    set(key, version) {
      byDocument.set(key, version);
    },
    clear(key) {
      byDocument.delete(key);
    },
    clearAll() {
      byDocument.clear();
    },
    snapshotForKind(kind) {
      const prefix = `${kind}/`;
      const entries: [string, DocumentFields][] = [];

      byDocument.forEach((version, key) => {
        if (key.startsWith(prefix)) {
          entries.push([key.slice(prefix.length), version]);
        }
      });

      return Object.fromEntries(entries);
    },
  };
}
