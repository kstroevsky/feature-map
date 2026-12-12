import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import type { CollectionSnapshot } from "../platform/hosts/ports";
import type { DocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import type { LocalDocumentVersionStore } from "./local-document-versions";
import type { PendingWriteQueue } from "./pending-writes";
import { reconcileCollectionSnapshot } from "./snapshot-reconciliation";
import type { ServerDocumentCacheStore } from "./server-document-cache";

export interface CollectionSnapshotApplierDependencies {
  pendingWrites: Pick<PendingWriteQueue, "keys" | "get">;
  localVersions: Pick<LocalDocumentVersionStore, "snapshotForKind" | "clear">;
  serverDocumentCache: Pick<
    ServerDocumentCacheStore,
    | "versionsForKind"
    | "getDocumentsForKind"
    | "setVersion"
    | "setDocumentsForKind"
  >;
  documentSnapshotRefreshes: Pick<
    DocumentSnapshotRefreshStore,
    | "inFlightDocumentIdsForKind"
    | "markPending"
    | "clearPending"
    | "markRequested"
    | "clearRequested"
  >;
  isCollectionLoaded(kind: string): boolean;
  markCollectionLoaded(kind: string): void;
  sameSessionVersion(
    a: DocumentFields | undefined,
    b: DocumentFields | undefined,
  ): boolean;
  compareVersions(
    a: DocumentFields | undefined,
    b: DocumentFields | undefined,
  ): number;
  sameServerDocument(
    a: DocumentFields | undefined,
    b: DocumentFields | undefined,
  ): boolean;
  isServerConfirmedSnapshot(snapshot: CollectionSnapshot): boolean;
  noticeOverwrites(
    kind: string,
    documents: Record<string, DocumentFields>,
    previous: Record<string, DocumentFields>,
  ): void;
  clearConfirmedWriteFailures(
    kind: string,
    documents: Record<string, DocumentFields>,
    previous: Record<string, DocumentFields>,
  ): void;
  onSnapshotApplied(
    kind: string,
    documents: Record<string, DocumentFields>,
    context: { fromCache: boolean },
  ): void;
}

/** Apply one collection snapshot while coordinating optimistic and confirmed state. */
export function createCollectionSnapshotApplier(
  dependencies: CollectionSnapshotApplierDependencies,
): (kind: string, snapshot: CollectionSnapshot) => boolean {
  return function applyCollectionSnapshot(kind, snapshot) {
    const documents: Record<string, DocumentFields> = {};
    snapshot.docs.forEach((document) => {
      if (document.exists)
        documents[document.id] = document.data() as DocumentFields;
    });

    const fromCache = Boolean(snapshot.metadata?.fromCache);
    const hasPendingWrites = Boolean(snapshot.metadata?.hasPendingWrites);
    const prefix = `${kind}/`;
    const pendingDocumentIds: string[] = [];
    const pendingWriteBodies: Record<string, DocumentFields> = {};

    dependencies.pendingWrites.keys().forEach((key) => {
      if (!key.startsWith(prefix)) return;
      const id = key.slice(prefix.length);
      const queued = dependencies.pendingWrites.get(key) ?? [];
      pendingDocumentIds.push(id);
      const latest = queued[queued.length - 1];
      if (latest) pendingWriteBodies[id] = latest.body;
    });

    const localVersionBodies = dependencies.localVersions.snapshotForKind(kind);
    const serverDocumentVersions =
      dependencies.serverDocumentCache.versionsForKind(kind);
    const refreshInFlightDocumentIds =
      dependencies.documentSnapshotRefreshes.inFlightDocumentIdsForKind(kind);
    const previous = dependencies.serverDocumentCache.getDocumentsForKind(kind);
    const reconciliation = reconcileCollectionSnapshot({
      documents,
      fromCache,
      hasPendingWrites,
      collectionLoaded: dependencies.isCollectionLoaded(kind),
      previousServerDocuments: previous,
      pendingDocumentIds,
      pendingWriteBodies,
      localVersions: localVersionBodies,
      serverDocumentVersions,
      refreshInFlightDocumentIds,
      sameSessionVersion: dependencies.sameSessionVersion,
      compareVersions: dependencies.compareVersions,
      sameServerDocument: dependencies.sameServerDocument,
    });

    if (reconciliation.ignored) return false;

    Object.entries(reconciliation.serverDocumentVersionUpdates).forEach(
      ([id, version]) => {
        dependencies.serverDocumentCache.setVersion(prefix + id, version);
      },
    );
    reconciliation.markPendingSnapshotRefreshIds.forEach((id) => {
      dependencies.documentSnapshotRefreshes.markPending(prefix + id);
    });
    reconciliation.clearPendingSnapshotRefreshIds.forEach((id) => {
      dependencies.documentSnapshotRefreshes.clearPending(prefix + id);
    });
    reconciliation.markRefreshRequestedIds.forEach((id) => {
      dependencies.documentSnapshotRefreshes.markRequested(prefix + id);
    });
    reconciliation.clearRefreshRequestedIds.forEach((id) => {
      dependencies.documentSnapshotRefreshes.clearRequested(prefix + id);
    });
    reconciliation.clearLocalVersionIds.forEach((id) => {
      dependencies.localVersions.clear(prefix + id);
    });

    if (!fromCache) {
      dependencies.noticeOverwrites(
        kind,
        reconciliation.snapshotDocuments,
        previous,
      );
      dependencies.serverDocumentCache.setDocumentsForKind(kind, {
        ...reconciliation.snapshotDocuments,
      });
      dependencies.markCollectionLoaded(kind);
      if (dependencies.isServerConfirmedSnapshot(snapshot)) {
        dependencies.clearConfirmedWriteFailures(
          kind,
          reconciliation.snapshotDocuments,
          previous,
        );
      }
    }

    dependencies.onSnapshotApplied(kind, reconciliation.documents, {
      fromCache,
    });
    return true;
  };
}
