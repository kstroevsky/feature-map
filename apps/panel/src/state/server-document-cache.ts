import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";

export interface ServerDocumentCacheStore {
  getDocument(kind: string, id: string): DocumentFields | undefined;
  getDocumentsForKind(kind: string): Record<string, DocumentFields>;
  setDocumentsForKind(
    kind: string,
    documents: Record<string, DocumentFields>,
  ): void;
  clearAll(): void;
  getVersion(key: string): number | undefined;
  setVersion(key: string, version: number): void;
  versionsForKind(kind: string): Record<string, number>;
}

/** Store the latest server documents and their per-document snapshot revisions. */
export function createServerDocumentCacheStore(): ServerDocumentCacheStore {
  const documentsByKind = new Map<string, Record<string, DocumentFields>>();
  const versionsByDocument = new Map<string, number>();

  return {
    getDocument(kind, id) {
      return documentsByKind.get(kind)?.[id];
    },
    getDocumentsForKind(kind) {
      return documentsByKind.get(kind) ?? {};
    },
    setDocumentsForKind(kind, documents) {
      documentsByKind.set(kind, documents);
    },
    clearAll() {
      documentsByKind.clear();
      versionsByDocument.clear();
    },
    getVersion(key) {
      return versionsByDocument.get(key);
    },
    setVersion(key, version) {
      versionsByDocument.set(key, version);
    },
    versionsForKind(kind) {
      const prefix = `${kind}/`;
      const entries: [string, number][] = [];

      versionsByDocument.forEach((version, key) => {
        if (key.startsWith(prefix)) {
          entries.push([key.slice(prefix.length), version]);
        }
      });

      return Object.fromEntries(entries);
    },
  };
}
