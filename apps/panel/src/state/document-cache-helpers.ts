import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";

interface CacheForCommit {
  getDocumentsForKind(kind: string): Record<string, DocumentFields>;
  setDocumentsForKind(
    kind: string,
    documents: Record<string, DocumentFields>,
  ): void;
  setVersion(key: string, version: number): void;
}

/** Extract entries belonging to a single collection kind (`${kind}/${id}`). */
export function snapshotEntriesForKind<T>(
  map: ReadonlyMap<string, T>,
  kind: string,
): Record<string, T> {
  const prefix = `${kind}/`;
  const entries: [string, T][] = [];
  map.forEach((value, key) => {
    if (key.startsWith(prefix)) entries.push([key.slice(prefix.length), value]);
  });
  return Object.fromEntries(entries);
}

/** Update server cache + version and clear local override after a confirmed server read. */
export function commitConfirmedServerDocument(
  kind: string,
  id: string,
  key: string,
  version: number,
  saved: DocumentFields | null,
  serverDocumentCache: CacheForCommit,
  localVersions: { clear(key: string): void },
  sameServerDocument: (
    left: DocumentFields | null | undefined,
    right: DocumentFields | null,
  ) => boolean,
): {
  previous: Record<string, DocumentFields>;
  next: Record<string, DocumentFields>;
} {
  const previous = serverDocumentCache.getDocumentsForKind(kind);
  const next = { ...previous };
  if (saved) next[id] = saved;
  else delete next[id];
  if (!sameServerDocument(previous[id], saved)) {
    serverDocumentCache.setVersion(key, version + 1);
  }
  serverDocumentCache.setDocumentsForKind(kind, next);
  localVersions.clear(key);
  return { previous, next };
}
