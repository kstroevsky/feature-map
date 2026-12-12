import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import type { DocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import type { LocalDocumentVersionStore } from "./local-document-versions";
import type { PendingWriteQueue } from "./pending-writes";
import type { ServerDocumentCacheStore } from "./server-document-cache";
import type {
  ServerDocumentReader,
  ServerDocumentSnapshot,
} from "./queued-write-base-refresh";

export interface DocumentSnapshotRefreshControllerDependencies {
  documentSnapshotRefreshes: Pick<
    DocumentSnapshotRefreshStore,
    | "isPending"
    | "markPending"
    | "clearPending"
    | "isRequested"
    | "markRequested"
    | "clearRequested"
    | "getInFlight"
    | "setInFlight"
    | "clearInFlightIfCurrent"
  >;
  pendingWrites: Pick<PendingWriteQueue, "has">;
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
  noticeOverwrites(
    kind: string,
    documents: Record<string, DocumentFields>,
    previous?: Record<string, DocumentFields>,
  ): void;
  clearConfirmedWriteFailure(
    key: string,
    saved: DocumentFields | null,
    previous: DocumentFields | undefined,
  ): void;
  applyDocument(
    kind: string,
    id: string,
    document: DocumentFields | null,
  ): void;
  changePendingCount(delta: number): void;
  getPendingCount(): number;
  canWrite(): boolean;
  setSync(status: "saving" | "readonly" | "stale"): void;
  updateWriteSync(): void;
  bumpVersionAndRender(): void;
}

/** Coordinate canonical document refreshes while preserving write and snapshot races. */
export function createDocumentSnapshotRefreshController(
  dependencies: DocumentSnapshotRefreshControllerDependencies,
): (
  kind: string,
  id: string,
  doc: ServerDocumentReader | null | undefined,
) => Promise<boolean> {
  return function refreshSavedDocument(kind, id, doc) {
    const key = `${kind}/${id}`;
    const refreshes = dependencies.documentSnapshotRefreshes;

    if (!refreshes.isPending(key) || dependencies.pendingWrites.has(key)) {
      return Promise.resolve(true);
    }

    const inFlight = refreshes.getInFlight(key);
    if (inFlight) {
      refreshes.markRequested(key);
      return inFlight;
    }
    if (!doc || typeof doc.get !== "function") return Promise.resolve(false);
    const reader = doc;

    dependencies.changePendingCount(1);
    dependencies.setSync("saving");

    function readAndApply(): Promise<boolean> {
      refreshes.clearPending(key);
      refreshes.clearRequested(key);
      const version = dependencies.serverDocumentCache.getVersion(key) || 0;

      return Promise.resolve()
        .then(() => reader.get!())
        .then((snapshot) => {
          if (dependencies.pendingWrites.has(key)) {
            refreshes.markPending(key);
            return true;
          }
          if (refreshes.isPending(key)) {
            refreshes.markRequested(key);
            return true;
          }
          if (
            (dependencies.serverDocumentCache.getVersion(key) || 0) !== version
          ) {
            refreshes.markPending(key);
            refreshes.markRequested(key);
            return true;
          }
          if (!dependencies.isServerConfirmedSnapshot(snapshot)) {
            refreshes.markPending(key);
            return false;
          }

          const previous =
            dependencies.serverDocumentCache.getDocumentsForKind(kind);
          const saved = snapshot && snapshot.exists ? snapshot.data() : null;
          const next = Object.assign({}, previous);
          if (saved) next[id] = saved;
          else delete next[id];

          if (!dependencies.sameServerDocument(previous[id], saved)) {
            dependencies.serverDocumentCache.setVersion(key, version + 1);
          }
          dependencies.serverDocumentCache.setDocumentsForKind(kind, next);
          dependencies.localVersions.clear(key);
          dependencies.noticeOverwrites(kind, next, previous);
          dependencies.clearConfirmedWriteFailure(key, saved, previous[id]);
          dependencies.applyDocument(kind, id, saved);
          dependencies.bumpVersionAndRender();
          return true;
        })
        .catch(() => {
          refreshes.markPending(key);
          return false;
        });
    }

    function finish(
      ok: boolean,
      activeRefresh: Promise<boolean>,
    ): Promise<boolean> | boolean {
      if (
        refreshes.isRequested(key) &&
        !dependencies.pendingWrites.has(key) &&
        refreshes.isPending(key)
      ) {
        return readAndApply().then((nextOk) => finish(nextOk, activeRefresh));
      }

      refreshes.clearRequested(key);
      refreshes.clearInFlightIfCurrent(key, activeRefresh);
      dependencies.changePendingCount(-1);
      if (!dependencies.getPendingCount()) {
        if (!dependencies.canWrite()) dependencies.setSync("readonly");
        else if (ok) dependencies.updateWriteSync();
        else dependencies.setSync("stale");
      }
      return ok;
    }

    const wrapped: Promise<boolean> = readAndApply().then((ok) =>
      finish(ok, wrapped),
    );
    refreshes.setInFlight(key, wrapped);
    return wrapped;
  };
}
