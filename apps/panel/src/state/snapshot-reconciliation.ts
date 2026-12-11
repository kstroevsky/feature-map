export interface SnapshotDocument {
  [field: string]: unknown;
  operationId?: unknown;
  _deleted?: boolean;
}

export interface SnapshotReconciliationInput {
  documents: Readonly<Record<string, SnapshotDocument>>;
  fromCache: boolean;
  hasPendingWrites: boolean;
  collectionLoaded: boolean;
  previousServerDocuments: Readonly<Record<string, SnapshotDocument>>;
  pendingDocumentIds: readonly string[];
  pendingWriteBodies: Readonly<Record<string, SnapshotDocument>>;
  localVersions: Readonly<Record<string, SnapshotDocument>>;
  serverDocumentVersions: Readonly<Record<string, number>>;
  refreshInFlightDocumentIds: readonly string[];
  sameSessionVersion(
    a: SnapshotDocument | undefined,
    b: SnapshotDocument | undefined,
  ): boolean;
  compareVersions(
    a: SnapshotDocument | undefined,
    b: SnapshotDocument | undefined,
  ): number;
  sameServerDocument(
    a: SnapshotDocument | undefined,
    b: SnapshotDocument | undefined,
  ): boolean;
}

export interface SnapshotReconciliationResult {
  ignored: boolean;
  snapshotDocuments: Record<string, SnapshotDocument>;
  documents: Record<string, SnapshotDocument>;
  serverDocumentVersionUpdates: Record<string, number>;
  markPendingSnapshotRefreshIds: string[];
  clearPendingSnapshotRefreshIds: string[];
  markRefreshRequestedIds: string[];
  clearRefreshRequestedIds: string[];
  clearLocalVersionIds: string[];
}

/** Reconcile one collection snapshot with confirmed and optimistic document state. */
export function reconcileCollectionSnapshot(
  input: SnapshotReconciliationInput,
): SnapshotReconciliationResult {
  const pendingDocumentIds = new Set(input.pendingDocumentIds);
  const refreshInFlightDocumentIds = new Set(input.refreshInFlightDocumentIds);
  const markPendingSnapshotRefreshIds = new Set<string>();
  const clearPendingSnapshotRefreshIds = new Set<string>();
  const markRefreshRequestedIds = new Set<string>();
  const clearRefreshRequestedIds = new Set<string>();
  const clearLocalVersionIds = new Set<string>();
  const serverDocumentVersionUpdates: Record<string, number> = {};
  let snapshotDocuments = { ...input.documents };

  if (!input.fromCache && input.hasPendingWrites) {
    if (!pendingDocumentIds.size) {
      return {
        ignored: true,
        snapshotDocuments: {},
        documents: {},
        serverDocumentVersionUpdates,
        markPendingSnapshotRefreshIds: [],
        clearPendingSnapshotRefreshIds: [],
        markRefreshRequestedIds: [],
        clearRefreshRequestedIds: [],
        clearLocalVersionIds: [],
      };
    }

    pendingDocumentIds.forEach((id) => {
      markPendingSnapshotRefreshIds.add(id);
      if (refreshInFlightDocumentIds.has(id)) {
        markRefreshRequestedIds.add(id);
      }

      const confirmed = input.previousServerDocuments[id];
      if (confirmed) snapshotDocuments[id] = confirmed;
      else delete snapshotDocuments[id];
    });
  }

  if (!input.fromCache) {
    Object.keys(snapshotDocuments).forEach((id) => {
      const previous = input.previousServerDocuments[id];
      if (
        previous &&
        input.sameSessionVersion(snapshotDocuments[id], previous) &&
        input.compareVersions(snapshotDocuments[id], previous) < 0
      ) {
        snapshotDocuments[id] = previous;
      }
    });

    const documentIds = new Set([
      ...Object.keys(input.previousServerDocuments),
      ...Object.keys(snapshotDocuments),
    ]);

    documentIds.forEach((id) => {
      const changed = !input.sameServerDocument(
        input.previousServerDocuments[id],
        snapshotDocuments[id],
      );
      if (changed) {
        serverDocumentVersionUpdates[id] =
          (input.serverDocumentVersions[id] || 0) + 1;
      }

      if (
        !input.hasPendingWrites &&
        !pendingDocumentIds.has(id) &&
        !refreshInFlightDocumentIds.has(id)
      ) {
        clearPendingSnapshotRefreshIds.add(id);
        clearRefreshRequestedIds.add(id);
      } else if (pendingDocumentIds.has(id) && changed) {
        markPendingSnapshotRefreshIds.add(id);
      }
    });
  } else if (input.collectionLoaded) {
    snapshotDocuments = { ...input.previousServerDocuments };
  }

  const documents = { ...snapshotDocuments };
  Object.keys(input.localVersions).forEach((id) => {
    const body = input.localVersions[id];
    if (!body) return;
    const remote = documents[id];
    const superseded =
      !remote ||
      remote.operationId === body.operationId ||
      !input.sameSessionVersion(remote, body) ||
      input.compareVersions(remote, body) > 0;

    if (!input.fromCache && superseded) {
      clearLocalVersionIds.add(id);
    } else if (body._deleted) {
      delete documents[id];
    } else {
      documents[id] = body;
    }
  });

  Object.keys(input.pendingWriteBodies).forEach((id) => {
    const body = input.pendingWriteBodies[id];
    if (!body) return;
    if (body._deleted) delete documents[id];
    else documents[id] = body;
  });

  return {
    ignored: false,
    snapshotDocuments,
    documents,
    serverDocumentVersionUpdates,
    markPendingSnapshotRefreshIds: [...markPendingSnapshotRefreshIds],
    clearPendingSnapshotRefreshIds: [...clearPendingSnapshotRefreshIds],
    markRefreshRequestedIds: [...markRefreshRequestedIds],
    clearRefreshRequestedIds: [...clearRefreshRequestedIds],
    clearLocalVersionIds: [...clearLocalVersionIds],
  };
}
