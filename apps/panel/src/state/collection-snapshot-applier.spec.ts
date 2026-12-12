import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { DocumentOperation } from "../../../../packages/core/src/persistence/document-operation";
import type { CollectionSnapshot } from "../platform/hosts/ports";
import { createDocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import { createLocalDocumentVersionStore } from "./local-document-versions";
import { createPendingWriteQueue } from "./pending-writes";
import {
  createCollectionSnapshotApplier,
  type CollectionSnapshotApplierDependencies,
} from "./collection-snapshot-applier";
import { createServerDocumentCacheStore } from "./server-document-cache";

function snapshot(
  documents: Record<string, Record<string, unknown>>,
  metadata: { fromCache?: boolean; hasPendingWrites?: boolean } = {},
): CollectionSnapshot {
  return {
    docs: Object.entries(documents).map(([id, value]) => ({
      id,
      exists: true,
      data: () => value,
    })),
    metadata,
  };
}

function operation(body: Record<string, unknown>): DocumentOperation {
  return {
    body,
    patch: body,
    prev: null,
    existed: false,
    remove: false,
    at: "2026-12-12T00:00:00.000Z",
    by: "user",
    operationId: String(body.operationId ?? "operation-1"),
    serverDocVersion: 0,
  };
}

describe("collection snapshot applier", () => {
  const key = "feat/one";
  let pendingWrites: ReturnType<typeof createPendingWriteQueue>;
  let localVersions: ReturnType<typeof createLocalDocumentVersionStore>;
  let serverDocumentCache: ReturnType<typeof createServerDocumentCacheStore>;
  let documentSnapshotRefreshes: ReturnType<
    typeof createDocumentSnapshotRefreshStore
  >;
  let noticeOverwrites: Mock<
    CollectionSnapshotApplierDependencies["noticeOverwrites"]
  >;
  let markCollectionLoaded: Mock<
    CollectionSnapshotApplierDependencies["markCollectionLoaded"]
  >;
  let clearConfirmedWriteFailures: Mock<
    CollectionSnapshotApplierDependencies["clearConfirmedWriteFailures"]
  >;
  let onSnapshotApplied: Mock<
    CollectionSnapshotApplierDependencies["onSnapshotApplied"]
  >;
  let collectionLoaded: boolean;
  let apply: ReturnType<typeof createCollectionSnapshotApplier>;

  beforeEach(() => {
    pendingWrites = createPendingWriteQueue();
    localVersions = createLocalDocumentVersionStore();
    serverDocumentCache = createServerDocumentCacheStore();
    documentSnapshotRefreshes = createDocumentSnapshotRefreshStore();
    noticeOverwrites =
      vi.fn<CollectionSnapshotApplierDependencies["noticeOverwrites"]>();
    markCollectionLoaded =
      vi.fn<CollectionSnapshotApplierDependencies["markCollectionLoaded"]>();
    clearConfirmedWriteFailures =
      vi.fn<
        CollectionSnapshotApplierDependencies["clearConfirmedWriteFailures"]
      >();
    onSnapshotApplied =
      vi.fn<CollectionSnapshotApplierDependencies["onSnapshotApplied"]>();
    collectionLoaded = false;
    apply = createCollectionSnapshotApplier({
      pendingWrites,
      localVersions,
      serverDocumentCache,
      documentSnapshotRefreshes,
      isCollectionLoaded: () => collectionLoaded,
      markCollectionLoaded,
      sameSessionVersion: (a, b) => a?.sessionId === b?.sessionId,
      compareVersions: (a, b) =>
        Number(a?.version ?? 0) - Number(b?.version ?? 0),
      sameServerDocument: (a, b) =>
        JSON.stringify(a ?? null) === JSON.stringify(b ?? null),
      isServerConfirmedSnapshot: (value) =>
        !value.metadata?.fromCache && !value.metadata?.hasPendingWrites,
      noticeOverwrites,
      clearConfirmedWriteFailures,
      onSnapshotApplied,
    });
  });

  it("ignores pending-write snapshots when no local pending document is known", () => {
    serverDocumentCache.setDocumentsForKind("feat", {
      one: { title: "Saved" },
    });

    expect(
      apply(
        "feat",
        snapshot({ one: { title: "Unconfirmed" } }, { hasPendingWrites: true }),
      ),
    ).toBe(false);

    expect(serverDocumentCache.getDocument("feat", "one")).toEqual({
      title: "Saved",
    });
    expect(onSnapshotApplied).not.toHaveBeenCalled();
    expect(noticeOverwrites).not.toHaveBeenCalled();
    expect(markCollectionLoaded).not.toHaveBeenCalled();
  });

  it("keeps the confirmed server body and projects the latest queued write", () => {
    const confirmed = { title: "Confirmed", sessionId: "s", version: 1 };
    const queued = {
      title: "Queued",
      sessionId: "s",
      version: 2,
      operationId: "queued-2",
    };
    serverDocumentCache.setDocumentsForKind("feat", { one: confirmed });
    pendingWrites.enqueue(
      key,
      operation({ title: "Earlier", operationId: "queued-1" }),
    );
    pendingWrites.enqueue(key, operation(queued));
    const inFlight = Promise.resolve(true);
    documentSnapshotRefreshes.setInFlight(key, inFlight);

    expect(
      apply(
        "feat",
        snapshot(
          { one: { title: "Snapshot pending", sessionId: "s", version: 3 } },
          { hasPendingWrites: true },
        ),
      ),
    ).toBe(true);

    expect(onSnapshotApplied).toHaveBeenCalledWith(
      "feat",
      { one: queued },
      { fromCache: false },
    );
    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(confirmed);
    expect(markCollectionLoaded).toHaveBeenCalledWith("feat");
    expect(documentSnapshotRefreshes.isPending(key)).toBe(true);
    expect(documentSnapshotRefreshes.isRequested(key)).toBe(true);
    expect(clearConfirmedWriteFailures).not.toHaveBeenCalled();
  });

  it("updates confirmed caches, revisions, and dependent recovery hooks", () => {
    const previous = { title: "Old", sessionId: "s", version: 1 };
    const saved = {
      title: "Saved",
      sessionId: "s",
      version: 3,
      operationId: "remote-2",
    };
    serverDocumentCache.setDocumentsForKind("feat", { one: previous });
    serverDocumentCache.setVersion(key, 4);
    localVersions.set(key, { title: "Optimistic", sessionId: "s", version: 2 });
    documentSnapshotRefreshes.markPending(key);
    documentSnapshotRefreshes.markRequested(key);

    expect(apply("feat", snapshot({ one: saved }))).toBe(true);

    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(saved);
    expect(serverDocumentCache.getVersion(key)).toBe(5);
    expect(localVersions.get(key)).toBeUndefined();
    expect(documentSnapshotRefreshes.isPending(key)).toBe(false);
    expect(documentSnapshotRefreshes.isRequested(key)).toBe(false);
    expect(noticeOverwrites).toHaveBeenCalledWith(
      "feat",
      { one: saved },
      { one: previous },
    );
    expect(clearConfirmedWriteFailures).toHaveBeenCalledWith(
      "feat",
      { one: saved },
      { one: previous },
    );
    expect(onSnapshotApplied).toHaveBeenCalledWith(
      "feat",
      { one: saved },
      { fromCache: false },
    );
  });

  it("does not replace confirmed server state with a cache snapshot", () => {
    const confirmed = { title: "Confirmed", sessionId: "s", version: 1 };
    serverDocumentCache.setDocumentsForKind("feat", { one: confirmed });
    localVersions.set(key, { title: "Local", sessionId: "s", version: 2 });
    collectionLoaded = true;

    apply(
      "feat",
      snapshot(
        { one: { title: "Cached", sessionId: "s", version: 3 } },
        { fromCache: true },
      ),
    );

    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(confirmed);
    expect(localVersions.get(key)).toEqual({
      title: "Local",
      sessionId: "s",
      version: 2,
    });
    expect(noticeOverwrites).not.toHaveBeenCalled();
    expect(markCollectionLoaded).not.toHaveBeenCalled();
    expect(clearConfirmedWriteFailures).not.toHaveBeenCalled();
    expect(onSnapshotApplied).toHaveBeenCalledWith(
      "feat",
      { one: { title: "Local", sessionId: "s", version: 2 } },
      { fromCache: true },
    );
  });

  it("clears local versions superseded by a confirmed deletion", () => {
    serverDocumentCache.setDocumentsForKind("feat", { one: { title: "Old" } });
    localVersions.set(key, { title: "Local" });

    apply("feat", snapshot({}));

    expect(serverDocumentCache.getDocument("feat", "one")).toBeUndefined();
    expect(localVersions.get(key)).toBeUndefined();
    expect(onSnapshotApplied).toHaveBeenCalledWith(
      "feat",
      {},
      { fromCache: false },
    );
  });
});
