import { describe, expect, it } from "vitest";
import {
  reconcileCollectionSnapshot,
  type SnapshotDocument,
  type SnapshotReconciliationInput,
} from "./snapshot-reconciliation";

const sameSessionVersion = (
  a: SnapshotDocument | undefined,
  b: SnapshotDocument | undefined,
) =>
  typeof a?.operationId === "string" &&
  typeof b?.operationId === "string" &&
  a.operationId.startsWith("session-") &&
  b.operationId.startsWith("session-");

const compareVersions = (
  a: SnapshotDocument | undefined,
  b: SnapshotDocument | undefined,
) => {
  const sequence = (document: SnapshotDocument | undefined) =>
    Number(
      String(document?.operationId || "")
        .split("-")
        .at(-1),
    );
  return sequence(a) - sequence(b);
};

const sameServerDocument = (
  a: SnapshotDocument | undefined,
  b: SnapshotDocument | undefined,
) => {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  return JSON.stringify(a) === JSON.stringify(b);
};

function reconcile(overrides: Partial<SnapshotReconciliationInput> = {}) {
  return reconcileCollectionSnapshot({
    documents: {},
    fromCache: false,
    hasPendingWrites: false,
    collectionLoaded: false,
    previousServerDocuments: {},
    pendingDocumentIds: [],
    pendingWriteBodies: {},
    localVersions: {},
    serverDocumentVersions: {},
    refreshInFlightDocumentIds: [],
    sameSessionVersion,
    compareVersions,
    sameServerDocument,
    ...overrides,
  });
}

describe("collection snapshot reconciliation", () => {
  it("ignores a pending collection snapshot without tracked local writes", () => {
    const result = reconcile({
      documents: { remote: { operationId: "remote-1" } },
      hasPendingWrites: true,
    });

    expect(result.ignored).toBe(true);
    expect(result.snapshotDocuments).toEqual({});
    expect(result.documents).toEqual({});
  });

  it("protects queued documents while accepting unrelated server changes", () => {
    const confirmed = { operationId: "session-1", status: "saved" };
    const remote = { operationId: "remote-2", status: "updated" };
    const optimistic = { operationId: "session-3", status: "queued" };

    const result = reconcile({
      documents: {
        local: { operationId: "session-2", status: "pending" },
        remote: { ...remote },
      },
      hasPendingWrites: true,
      previousServerDocuments: {
        local: confirmed,
        remote: { operationId: "remote-1", status: "old" },
      },
      pendingDocumentIds: ["local"],
      pendingWriteBodies: { local: optimistic },
      serverDocumentVersions: { local: 4, remote: 2 },
      refreshInFlightDocumentIds: ["local"],
    });

    expect(result.snapshotDocuments).toEqual({ local: confirmed, remote });
    expect(result.documents).toEqual({ local: optimistic, remote });
    expect(result.serverDocumentVersionUpdates).toEqual({ remote: 3 });
    expect(result.markPendingSnapshotRefreshIds).toEqual(["local"]);
    expect(result.markRefreshRequestedIds).toEqual(["local"]);
  });

  it("preserves a pending local edit when the remote snapshot deletes its document", () => {
    const confirmed = { operationId: "remote-1", status: "saved" };
    const optimistic = { operationId: "session-2", status: "edited" };
    const result = reconcile({
      documents: {},
      hasPendingWrites: true,
      previousServerDocuments: { item: confirmed },
      pendingDocumentIds: ["item"],
      pendingWriteBodies: { item: optimistic },
      refreshInFlightDocumentIds: ["item"],
    });

    expect(result.snapshotDocuments).toEqual({ item: confirmed });
    expect(result.documents).toEqual({ item: optimistic });
    expect(result.serverDocumentVersionUpdates).toEqual({});
    expect(result.markPendingSnapshotRefreshIds).toEqual(["item"]);
    expect(result.markRefreshRequestedIds).toEqual(["item"]);
  });

  it("keeps the last server-confirmed collection over a late cache snapshot", () => {
    const confirmed = { operationId: "remote-2", status: "saved" };
    const result = reconcile({
      documents: { item: { operationId: "cache-1", status: "stale" } },
      fromCache: true,
      collectionLoaded: true,
      previousServerDocuments: { item: confirmed },
    });

    expect(result.snapshotDocuments).toEqual({ item: confirmed });
    expect(result.documents).toEqual({ item: confirmed });
  });

  it("retains a newer same-session document when an older acknowledgement arrives", () => {
    const newer = { operationId: "session-2", status: "newer" };
    const result = reconcile({
      documents: { item: { operationId: "session-1", status: "older" } },
      previousServerDocuments: { item: newer },
      serverDocumentVersions: { item: 7 },
    });

    expect(result.snapshotDocuments).toEqual({ item: newer });
    expect(result.serverDocumentVersionUpdates).toEqual({});
  });

  it("clears superseded local watermarks and keeps newer local ones", () => {
    const remote = { operationId: "remote-1", status: "remote" };
    const localNewer = { operationId: "session-2", status: "local" };
    const result = reconcile({
      documents: {
        remote: { ...remote },
        local: { operationId: "session-1", status: "older" },
      },
      localVersions: {
        remote: { operationId: "session-3", status: "superseded" },
        local: localNewer,
      },
    });

    expect(result.documents).toEqual({ remote, local: localNewer });
    expect(result.clearLocalVersionIds).toEqual(["remote"]);
  });

  it("increments changed server versions and clears settled refresh markers", () => {
    const result = reconcile({
      documents: {
        changed: { operationId: "remote-2", status: "new" },
        same: { operationId: "remote-1", status: "saved" },
      },
      previousServerDocuments: {
        changed: { operationId: "remote-1", status: "old" },
        same: { operationId: "remote-1", status: "saved" },
      },
      serverDocumentVersions: { changed: 3, same: 5 },
    });

    expect(result.serverDocumentVersionUpdates).toEqual({ changed: 4 });
    expect(result.clearPendingSnapshotRefreshIds).toEqual(["changed", "same"]);
    expect(result.clearRefreshRequestedIds).toEqual(["changed", "same"]);
  });

  it("preserves refresh markers while a document refresh is in flight", () => {
    const saved = { operationId: "remote-1", status: "saved" };
    const result = reconcile({
      documents: { item: { ...saved } },
      previousServerDocuments: { item: saved },
      refreshInFlightDocumentIds: ["item"],
    });

    expect(result.clearPendingSnapshotRefreshIds).toEqual([]);
    expect(result.clearRefreshRequestedIds).toEqual([]);
  });

  it("increments the server version when a committed snapshot deletes a document", () => {
    const result = reconcile({
      documents: {},
      previousServerDocuments: {
        item: { operationId: "remote-1", status: "saved" },
      },
      serverDocumentVersions: { item: 5 },
    });

    expect(result.snapshotDocuments).toEqual({});
    expect(result.documents).toEqual({});
    expect(result.serverDocumentVersionUpdates).toEqual({ item: 6 });
    expect(result.clearPendingSnapshotRefreshIds).toEqual(["item"]);
    expect(result.clearRefreshRequestedIds).toEqual(["item"]);
  });
});
