import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import { snapshotEntriesForKind } from "./document-cache-helpers";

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
      return snapshotEntriesForKind(byDocument, kind);
    },
  };
}
