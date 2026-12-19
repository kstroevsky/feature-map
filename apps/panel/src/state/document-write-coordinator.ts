import {
  createDocumentOperation,
  rebaseDocumentOperations,
  type DocumentFields,
  type DocumentOperation,
} from "../../../../packages/core/src/persistence/document-operation";
import {
  supersedeDocumentWriteFailures,
  type DocumentWriteFailure,
} from "../../../../packages/core/src/persistence/write-failures";
import type { DocumentOperationClock } from "./document-operation-clock";
import type { DocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import type { LocalDocumentVersionStore } from "./local-document-versions";
import type { PendingWriteQueue } from "./pending-writes";
import type { RecentDocumentWriteStore } from "./recent-document-writes";
import type { ServerDocumentCacheStore } from "./server-document-cache";
import type { ServerDocumentReader } from "./queued-write-base-refresh";

export interface DocumentWriteReference extends ServerDocumentReader {
  set(fields: DocumentFields): Promise<unknown>;
  update?(fields: DocumentFields): Promise<unknown>;
  delete(): Promise<unknown>;
}

export interface DocumentWriteScheduler {
  enqueue<T>(key: string, operation: () => T | PromiseLike<T>): Promise<T>;
}

export interface DocumentWriteFailureStore {
  getDocumentFailures(key: string): readonly DocumentWriteFailure[];
  setDocumentFailures(
    key: string,
    failures: readonly DocumentWriteFailure[],
  ): void;
}

export interface DocumentWriteCoordinatorDependencies {
  operationClock: DocumentOperationClock;
  recentDocumentWrites: RecentDocumentWriteStore;
  localVersions: LocalDocumentVersionStore;
  serverDocumentCache: ServerDocumentCacheStore;
  documentSnapshotRefreshes: DocumentSnapshotRefreshStore;
  pendingWrites: PendingWriteQueue;
  writeScheduler: DocumentWriteScheduler;
  writeFailures: DocumentWriteFailureStore;
  retry<T>(operation: () => Promise<T>): Promise<T>;
  refreshQueuedWriteBase(
    kind: string,
    id: string,
    doc: DocumentWriteReference,
  ): Promise<boolean>;
  canStartWrite(): boolean;
  canRetryWrite(): boolean;
  getCurrentDocument(
    kind: string,
    id: string,
  ): DocumentFields | null | undefined;
  getUserId(): string | null;
  getDocument(kind: string, id: string): DocumentWriteReference;
  isCollectionLoaded(kind: string): boolean;
  getPendingCount(): number;
  changePendingCount(delta: number): void;
  applyDocument(
    kind: string,
    id: string,
    document: DocumentFields | null,
  ): void;
  setCanWrite(value: boolean): void;
  setSync(status: "saving" | "readonly" | "stale"): void;
  scheduleRender(): void;
  bumpVersionAndRender(): void;
  updateWriteSync(): void;
  recordWorkspaceChange(
    kind: string,
    id: string,
    patch: DocumentFields,
    remove: boolean,
  ): void;
  logChange(
    kind: string,
    id: string,
    patch: DocumentFields,
    previous: DocumentFields | null,
    at: string,
    operationId: string,
  ): void;
  noticeOverwrites(
    kind: string,
    documents: Record<string, DocumentFields>,
    previous?: Record<string, DocumentFields>,
  ): void;
  refreshSavedDocument(
    kind: string,
    id: string,
    doc: DocumentWriteReference,
  ): Promise<boolean>;
}

function errorCode(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

/** Coordinate optimistic document writes using the existing per-document stores and queue. */
export function createDocumentWriteCoordinator(
  dependencies: DocumentWriteCoordinatorDependencies,
) {
  function clearSupersededFailures(
    key: string,
    entry: DocumentOperation,
    confirmedBody = false,
  ) {
    const failures = dependencies.writeFailures.getDocumentFailures(key);
    if (!failures.length) return;
    dependencies.writeFailures.setDocumentFailures(
      key,
      supersedeDocumentWriteFailures(failures, entry, confirmedBody),
    );
  }

  function rebasePendingWrites(kind: string, id: string) {
    const key = `${kind}/${id}`;
    const localVersion = dependencies.localVersions.get(key);
    const saved = localVersion
      ? localVersion._deleted
        ? null
        : localVersion
      : dependencies.serverDocumentCache.getDocument(kind, id) || null;
    const rebased = rebaseDocumentOperations(
      dependencies.pendingWrites.get(key) || [],
      saved,
      dependencies.serverDocumentCache.getVersion(key) || 0,
    );

    rebased.operations.forEach(({ entry, changes }) => {
      dependencies.pendingWrites.update(key, entry, changes);
    });
    dependencies.applyDocument(kind, id, rebased.finalDocument);
    dependencies.bumpVersionAndRender();
  }

  function refreshAfterWrite(
    kind: string,
    id: string,
    doc: DocumentWriteReference,
  ) {
    void dependencies.refreshSavedDocument(kind, id, doc).then((ok) => {
      if (!ok && !dependencies.getPendingCount()) {
        dependencies.setSync(
          dependencies.canRetryWrite() ? "stale" : "readonly",
        );
      }
    });
  }

  function writeInternal(
    kind: string,
    id: string,
    patch: DocumentFields,
    remove: boolean,
    rejectOnFailure: boolean,
  ): Promise<unknown> | undefined {
    if (!dependencies.canStartWrite()) return undefined;
    const current = dependencies.getCurrentDocument(kind, id) || null;
    if (remove && !current) return undefined;

    dependencies.recordWorkspaceChange(kind, id, patch, remove);
    const at = new Date().toISOString();
    const operation = dependencies.operationClock.nextOperation();
    const key = `${kind}/${id}`;
    const planned = createDocumentOperation(
      current,
      patch,
      remove,
      dependencies.getUserId(),
      at,
      operation.operationId,
      dependencies.serverDocumentCache.getVersion(key) || 0,
    );
    const { entry, fields } = planned;

    dependencies.recentDocumentWrites.record(key, {
      at,
      operationId: operation.operationId,
      by: dependencies.getUserId(),
    });
    dependencies.applyDocument(kind, id, remove ? null : entry.body);
    dependencies.changePendingCount(1);
    dependencies.setSync("saving");
    dependencies.scheduleRender();
    dependencies.pendingWrites.enqueue(key, entry);

    const doc = dependencies.getDocument(kind, id);
    function finishWrite() {
      dependencies.pendingWrites.shift(key);
      dependencies.changePendingCount(-1);
    }

    return dependencies.writeScheduler.enqueue<unknown>(key, () => {
      const queued = dependencies.pendingWrites.get(key);
      if (!queued || queued[0] !== entry) return false;

      entry.usedUpdate =
        !remove && entry.existed && typeof doc.update === "function";
      return dependencies
        .retry(() => {
          if (remove) return doc.delete();
          if (entry.usedUpdate) return doc.update!(fields);
          return doc.set(entry.body);
        })
        .then(() => true)
        .then(
          (sent) => {
            if (!sent) return rejectOnFailure ? false : undefined;
            const serverChanged =
              (dependencies.serverDocumentCache.getVersion(key) || 0) !==
              entry.serverDocVersion;
            if (
              serverChanged ||
              (entry.usedUpdate && typeof doc.get === "function") ||
              dependencies.documentSnapshotRefreshes.getInFlight(key)
            ) {
              dependencies.documentSnapshotRefreshes.markPending(key);
            }
            if (
              !serverChanged &&
              !dependencies.documentSnapshotRefreshes.isPending(key)
            ) {
              dependencies.localVersions.set(key, entry.body);
            } else {
              dependencies.localVersions.clear(key);
            }
            clearSupersededFailures(
              key,
              entry,
              !entry.usedUpdate &&
                !serverChanged &&
                !dependencies.documentSnapshotRefreshes.isPending(key),
            );
            finishWrite();
            dependencies.logChange(
              kind,
              id,
              patch,
              entry.prev,
              at,
              operation.operationId,
            );
            if (
              !dependencies.pendingWrites.has(key) &&
              dependencies.documentSnapshotRefreshes.isPending(key)
            ) {
              refreshAfterWrite(kind, id, doc);
            } else if (!dependencies.getPendingCount()) {
              dependencies.updateWriteSync();
            }
            return rejectOnFailure ? true : undefined;
          },
          (error: unknown) => {
            const deletionRace =
              entry.usedUpdate && errorCode(error) === "invalid_argument";
            if (
              (dependencies.serverDocumentCache.getVersion(key) || 0) !==
              entry.serverDocVersion
            ) {
              dependencies.documentSnapshotRefreshes.markPending(key);
            }
            finishWrite();
            if (deletionRace)
              dependencies.documentSnapshotRefreshes.markPending(key);

            function settleFailure() {
              if (dependencies.pendingWrites.has(key)) {
                rebasePendingWrites(kind, id);
              } else {
                const saved = dependencies.serverDocumentCache.getDocument(
                  kind,
                  id,
                );
                const localVersion = dependencies.localVersions.get(key);
                const refreshPending =
                  dependencies.documentSnapshotRefreshes.isPending(key);
                const alreadyDeleted =
                  remove &&
                  dependencies.isCollectionLoaded(kind) &&
                  !saved &&
                  !localVersion;

                if (alreadyDeleted) {
                  if (!refreshPending) {
                    dependencies.recentDocumentWrites.clearIfCurrent(
                      key,
                      operation.operationId,
                    );
                  }
                  dependencies.bumpVersionAndRender();
                  if (refreshPending) refreshAfterWrite(kind, id, doc);
                  else if (!dependencies.getPendingCount())
                    dependencies.updateWriteSync();
                  return;
                }

                if (localVersion?._deleted) {
                  dependencies.applyDocument(kind, id, null);
                } else if (localVersion) {
                  dependencies.applyDocument(kind, id, localVersion);
                } else if (saved) {
                  dependencies.applyDocument(kind, id, saved);
                } else if (
                  !dependencies.isCollectionLoaded(kind) &&
                  entry.prev
                ) {
                  dependencies.applyDocument(kind, id, entry.prev);
                } else {
                  dependencies.applyDocument(kind, id, null);
                }

                if (saved && !refreshPending) {
                  dependencies.noticeOverwrites(kind, { [id]: saved });
                }
                const mine = dependencies.recentDocumentWrites.get(key);
                if (mine && mine.operationId === operation.operationId) {
                  if (localVersion) {
                    dependencies.recentDocumentWrites.restoreIfCurrent(
                      key,
                      operation.operationId,
                      localVersion as unknown as {
                        at: string;
                        operationId: string;
                        by: string | null;
                      },
                    );
                  } else if (!refreshPending) {
                    dependencies.recentDocumentWrites.clearIfCurrent(
                      key,
                      operation.operationId,
                    );
                  }
                }
                dependencies.bumpVersionAndRender();
              }

              const code = errorCode(error);
              clearSupersededFailures(key, entry);
              const failures = [
                ...dependencies.writeFailures.getDocumentFailures(key),
                {
                  operationId: operation.operationId,
                  patch: { ...entry.patch },
                  sequence: operation.sequence,
                  deleted: !!remove,
                  message:
                    code === "quota_exceeded"
                      ? "Storage is full"
                      : remove
                        ? "Not deleted"
                        : "Not saved",
                },
              ];
              dependencies.writeFailures.setDocumentFailures(key, failures);

              if (
                code === "revoked" ||
                (code === "invalid_argument" && !entry.usedUpdate)
              ) {
                dependencies.setCanWrite(false);
                dependencies.setSync("readonly");
                dependencies.scheduleRender();
              } else if (dependencies.getPendingCount()) {
                dependencies.setSync("saving");
              }

              if (
                !dependencies.pendingWrites.has(key) &&
                dependencies.documentSnapshotRefreshes.isPending(key)
              ) {
                refreshAfterWrite(kind, id, doc);
              } else if (!dependencies.getPendingCount()) {
                dependencies.updateWriteSync();
              }
            }

            const recovery =
              dependencies.pendingWrites.has(key) &&
              dependencies.documentSnapshotRefreshes.isPending(key)
                ? dependencies
                    .refreshQueuedWriteBase(kind, id, doc)
                    .then((refreshed) => {
                      const hasConfirmedBase =
                        refreshed ||
                        (dependencies.serverDocumentCache.getVersion(key) ||
                          0) !== entry.serverDocVersion;
                      const saved =
                        dependencies.serverDocumentCache.getDocument(kind, id);
                      if (
                        dependencies.pendingWrites.has(key) &&
                        (!hasConfirmedBase || !saved)
                      ) {
                        const queued = dependencies.pendingWrites.take(key);
                        dependencies.changePendingCount(-queued.length);
                        const mine = dependencies.recentDocumentWrites.get(key);
                        if (
                          mine &&
                          queued.some(
                            (item) => item.operationId === mine.operationId,
                          )
                        ) {
                          dependencies.recentDocumentWrites.restoreIfCurrent(
                            key,
                            mine.operationId,
                            dependencies.localVersions.get(key) as unknown as
                              | {
                                  at: string;
                                  operationId: string;
                                  by: string | null;
                                }
                              | undefined,
                          );
                        }
                      }
                      settleFailure();
                    })
                : (settleFailure(), undefined);

            if (rejectOnFailure) {
              return Promise.resolve(recovery)
                .catch(() => undefined)
                .then(() => {
                  throw error;
                });
            }
            return recovery;
          },
        );
    });
  }

  function write(
    kind: string,
    id: string,
    patch: DocumentFields,
    remove = false,
  ): Promise<unknown> | undefined {
    return writeInternal(kind, id, patch, remove, false);
  }

  /** Await a durable write and reject when the document could not be saved. */
  function writeAndWait(
    kind: string,
    id: string,
    patch: DocumentFields,
    remove = false,
  ): Promise<unknown> | undefined {
    const pending = writeInternal(kind, id, patch, remove, true);
    return pending?.then((saved) => {
      if (saved !== true) {
        throw new Error("Document write was superseded before it was saved.");
      }
      return saved;
    });
  }

  return { write, writeAndWait };
}
