import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import type { DocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import type { LocalDocumentVersionStore } from "./local-document-versions";
import type { ServerDocumentCacheStore } from "./server-document-cache";

export interface ServerDocumentSnapshot {
  exists: boolean;
  data(): DocumentFields;
  metadata?: { fromCache?: boolean; hasPendingWrites?: boolean };
}

export interface ServerDocumentReader {
  get?(): Promise<ServerDocumentSnapshot>;
}

export interface QueuedWriteBaseRefreshDependencies {
  documentSnapshotRefreshes: Pick<
    DocumentSnapshotRefreshStore,
    "isPending" | "markPending" | "clearPending" | "getInFlight"
  >;
  serverDocumentCache: Pick<
    ServerDocumentCacheStore,
    "getVersion" | "setVersion" | "getDocumentsForKind" | "setDocumentsForKind"
  >;
  localVersions: Pick<LocalDocumentVersionStore, "clear">;
  isServerConfirmedSnapshot(snapshot: ServerDocumentSnapshot): boolean;
  sameServerDocument(
    a: DocumentFields | null | undefined,
    b: DocumentFields | null,
  ): boolean;
  delay?(milliseconds: number): Promise<void>;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function isUnavailableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "unavailable"
  );
}

/** Refresh the canonical base before rebasing writes that remain queued. */
export function createQueuedWriteBaseRefresher(
  dependencies: QueuedWriteBaseRefreshDependencies,
): (
  kind: string,
  id: string,
  doc: ServerDocumentReader | null | undefined,
) => Promise<boolean> {
  const delay = dependencies.delay ?? wait;

  function refreshAtAttempt(
    kind: string,
    id: string,
    doc: ServerDocumentReader | null | undefined,
    attempt: number,
  ): Promise<boolean> {
    const key = `${kind}/${id}`;
    const refreshes = dependencies.documentSnapshotRefreshes;

    if (!refreshes.isPending(key)) return Promise.resolve(true);
    if (!doc || typeof doc.get !== "function") return Promise.resolve(false);

    const inFlight = refreshes.getInFlight(key);
    if (inFlight) {
      return inFlight.then(() => refreshAtAttempt(kind, id, doc, attempt));
    }

    refreshes.clearPending(key);
    const version = dependencies.serverDocumentCache.getVersion(key) || 0;

    return Promise.resolve()
      .then(() => doc.get!())
      .then((snapshot) => {
        if (!dependencies.isServerConfirmedSnapshot(snapshot)) {
          refreshes.markPending(key);
          if (attempt < 3) {
            return delay(250 * Math.pow(2, attempt)).then(() =>
              refreshAtAttempt(kind, id, doc, attempt + 1),
            );
          }
          return false;
        }

        if (
          (dependencies.serverDocumentCache.getVersion(key) || 0) !== version ||
          refreshes.isPending(key)
        ) {
          refreshes.markPending(key);
          if (attempt < 2) return refreshAtAttempt(kind, id, doc, attempt + 1);
          return false;
        }

        const previous =
          dependencies.serverDocumentCache.getDocumentsForKind(kind);
        const saved = snapshot && snapshot.exists ? snapshot.data() : null;
        const next = { ...previous };
        if (saved) next[id] = saved;
        else delete next[id];

        if (!dependencies.sameServerDocument(previous[id], saved)) {
          dependencies.serverDocumentCache.setVersion(key, version + 1);
        }
        dependencies.serverDocumentCache.setDocumentsForKind(kind, next);
        dependencies.localVersions.clear(key);
        refreshes.clearPending(key);
        return true;
      })
      .catch((error: unknown) => {
        refreshes.markPending(key);
        if (isUnavailableError(error) && attempt < 3) {
          return delay(250 * Math.pow(2, attempt)).then(() =>
            refreshAtAttempt(kind, id, doc, attempt + 1),
          );
        }
        return false;
      });
  }

  return (kind, id, doc) => refreshAtAttempt(kind, id, doc, 0);
}
