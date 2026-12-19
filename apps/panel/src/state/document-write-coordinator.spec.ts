import { describe, expect, it, vi, type Mock } from "vitest";
import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import { createDocumentOperationClock } from "./document-operation-clock";
import { createDocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import { createDocumentWriteFailureStore } from "./document-write-failures";
import { createDocumentWriteCoordinator } from "./document-write-coordinator";
import { createLocalDocumentVersionStore } from "./local-document-versions";
import { createPendingWriteQueue } from "./pending-writes";
import { createRecentDocumentWriteStore } from "./recent-document-writes";
import { createQueuedWriteBaseRefresher } from "./queued-write-base-refresh";
import { createServerDocumentCacheStore } from "./server-document-cache";
import { createWriteRetrier } from "./write-retry";
import { createDocumentWriteScheduler } from "./write-scheduler";
import type { ServerDocumentSnapshot } from "./queued-write-base-refresh";

type FakeDocument = {
  set: Mock<(fields: DocumentFields) => Promise<unknown>>;
  update: Mock<(fields: DocumentFields) => Promise<unknown>>;
  delete: Mock<() => Promise<unknown>>;
  get: Mock<() => Promise<ServerDocumentSnapshot>>;
};

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function snapshot(
  value: DocumentFields | null,
  metadata: { fromCache?: boolean; hasPendingWrites?: boolean } = {},
) {
  return {
    exists: value !== null,
    data: () => value as DocumentFields,
    metadata,
  };
}

function createDocument(overrides: Partial<FakeDocument> = {}): FakeDocument {
  return {
    set: vi.fn<(fields: DocumentFields) => Promise<unknown>>(
      async () => undefined,
    ),
    update: vi.fn<(fields: DocumentFields) => Promise<unknown>>(
      async () => undefined,
    ),
    delete: vi.fn(async () => undefined),
    get: vi.fn(async () => snapshot(null)),
    ...overrides,
  };
}

function createHarness(options: { canWrite?: boolean } = {}) {
  let canWrite = options.canWrite ?? true;
  let pending = 0;
  const documents = new Map<string, DocumentFields>();
  const loaded = new Set<string>();
  const documentRefs = new Map<string, ReturnType<typeof createDocument>>();
  const operationClock = createDocumentOperationClock({
    now: () => 1,
    random: () => 0.5,
  });
  const recentDocumentWrites = createRecentDocumentWriteStore();
  const localVersions = createLocalDocumentVersionStore();
  const serverDocumentCache = createServerDocumentCacheStore();
  const documentSnapshotRefreshes = createDocumentSnapshotRefreshStore();
  const pendingWrites = createPendingWriteQueue();
  const writeScheduler = createDocumentWriteScheduler();
  const writeFailureStore = createDocumentWriteFailureStore();
  const syncStatuses: string[] = [];
  const recordWorkspaceChange = vi.fn();
  const logChange = vi.fn();
  const noticeOverwrites = vi.fn();
  const refreshSavedDocument = vi.fn(async () => true);
  const updateWriteSync = vi.fn();
  const refreshQueuedWriteBase = createQueuedWriteBaseRefresher({
    documentSnapshotRefreshes,
    serverDocumentCache,
    localVersions,
    isServerConfirmedSnapshot: (value) =>
      !(value.metadata?.fromCache || value.metadata?.hasPendingWrites),
    sameServerDocument: (a, b) =>
      JSON.stringify(a ?? null) === JSON.stringify(b),
    delay: async () => undefined,
  });

  function getDocument(kind: string, id: string) {
    const key = `${kind}/${id}`;
    let doc = documentRefs.get(key);
    if (!doc) {
      doc = createDocument();
      documentRefs.set(key, doc);
    }
    return doc;
  }

  const coordinator = createDocumentWriteCoordinator({
    operationClock,
    recentDocumentWrites,
    localVersions,
    serverDocumentCache,
    documentSnapshotRefreshes,
    pendingWrites,
    writeScheduler,
    writeFailures: {
      getDocumentFailures: (key) =>
        writeFailureStore.getState().getDocumentFailures(key),
      setDocumentFailures: (key, failures) =>
        writeFailureStore.getState().setDocumentFailures(key, failures),
    },
    retry: createWriteRetrier(
      () => canWrite,
      async () => undefined,
    ),
    refreshQueuedWriteBase,
    canStartWrite: () => canWrite,
    canRetryWrite: () => canWrite,
    getCurrentDocument: (kind, id) => documents.get(`${kind}/${id}`),
    getUserId: () => "user-1",
    getDocument,
    isCollectionLoaded: (kind) => loaded.has(kind),
    getPendingCount: () => pending,
    changePendingCount: (delta) => {
      pending += delta;
    },
    applyDocument: (kind, id, document) => {
      const key = `${kind}/${id}`;
      if (document) documents.set(key, document);
      else documents.delete(key);
    },
    setCanWrite: (value) => {
      canWrite = value;
    },
    setSync: (status) => syncStatuses.push(status),
    scheduleRender: vi.fn(),
    bumpVersionAndRender: vi.fn(),
    updateWriteSync,
    recordWorkspaceChange,
    logChange,
    noticeOverwrites,
    refreshSavedDocument,
  });

  return {
    coordinator,
    documents,
    documentRefs,
    documentSnapshotRefreshes,
    localVersions,
    operationClock,
    pendingWrites,
    recentDocumentWrites,
    serverDocumentCache,
    syncStatuses,
    writeFailureStore,
    recordWorkspaceChange,
    logChange,
    noticeOverwrites,
    refreshSavedDocument,
    updateWriteSync,
    loaded,
    get pending() {
      return pending;
    },
    setCanWrite(value: boolean) {
      canWrite = value;
    },
    getDocument,
  };
}

describe("document write coordinator", () => {
  it("exposes an awaitable write that resolves only after persistence", async () => {
    const harness = createHarness();

    await expect(
      harness.coordinator.writeAndWait("feat", "one", { title: "Saved" }),
    ).resolves.toBe(true);

    expect(harness.getDocument("feat", "one").set).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Saved" }),
    );
    expect(harness.pending).toBe(0);
  });

  it("rejects an awaitable write after the persistence failure is recorded", async () => {
    const harness = createHarness();
    const failure = { code: "quota_exceeded" };
    harness.getDocument("feat", "one").set.mockRejectedValue(failure);

    await expect(
      harness.coordinator.writeAndWait("feat", "one", { title: "Unsaved" }),
    ).rejects.toBe(failure);

    expect(harness.pending).toBe(0);
    expect(
      harness.writeFailureStore.getState().getDocumentFailures("feat/one"),
    ).toHaveLength(1);
  });

  it("serializes writes to one document while allowing another document to progress", async () => {
    const harness = createHarness();
    const firstWrite = deferred<void>();
    const firstDocument = harness.getDocument("feat", "one");
    const otherDocument = harness.getDocument("feat", "two");
    firstDocument.update.mockReturnValueOnce(firstWrite.promise);
    harness.documents.set("feat/one", { title: "Initial" });

    const first = harness.coordinator.write("feat", "one", { title: "First" })!;
    const second = harness.coordinator.write("feat", "one", {
      description: "Second",
    })!;
    const independent = harness.coordinator.write("feat", "two", {
      title: "Independent",
    })!;

    await Promise.resolve();
    await Promise.resolve();
    expect(firstDocument.update).toHaveBeenCalledTimes(1);
    expect(otherDocument.set).toHaveBeenCalledTimes(1);

    firstWrite.resolve();
    await Promise.all([first, second, independent]);

    expect(firstDocument.update).toHaveBeenCalledTimes(2);
    expect(harness.pending).toBe(0);
    expect(harness.documents.get("feat/one")).toMatchObject({
      title: "First",
      description: "Second",
    });
  });

  it("retries the same update payload with the original operation identity", async () => {
    const harness = createHarness();
    const doc = harness.getDocument("feat", "one");
    harness.documents.set("feat/one", { title: "Before" });
    doc.update
      .mockRejectedValueOnce({ code: "unavailable" })
      .mockResolvedValueOnce(undefined);

    await harness.coordinator.write("feat", "one", { title: "After" });

    const firstPayload = doc.update.mock.calls[0]![0];
    const retryPayload = doc.update.mock.calls[1]![0];
    expect(retryPayload).toBe(firstPayload);
    expect(retryPayload.operationId).toBeTruthy();
    expect(retryPayload.at).toBeTruthy();
    expect(harness.logChange).toHaveBeenCalledTimes(1);
    expect(harness.recentDocumentWrites.get("feat/one")?.operationId).toBe(
      retryPayload.operationId,
    );
  });

  it("rebases multiple queued edits after failure and preserves independent failed fields", async () => {
    const harness = createHarness();
    const doc = harness.getDocument("feat", "one");
    const base = { title: "Original", description: "Before", priority: 1 };
    harness.documents.set("feat/one", base);
    harness.serverDocumentCache.setDocumentsForKind("feat", { one: base });
    doc.update
      .mockRejectedValueOnce({ code: "quota_exceeded" })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    const failed = harness.coordinator.write("feat", "one", {
      title: "Failed title",
    })!;
    const independent = harness.coordinator.write("feat", "one", {
      description: "New description",
    })!;
    const another = harness.coordinator.write("feat", "one", {
      priority: 2,
    })!;
    await Promise.all([failed, independent, another]);

    expect(harness.documents.get("feat/one")).toMatchObject({
      title: "Original",
      description: "New description",
      priority: 2,
    });
    expect(
      harness.writeFailureStore
        .getState()
        .getDocumentFailures("feat/one")
        .map((failure) => failure.patch),
    ).toEqual([{ title: "Failed title" }]);

    await harness.coordinator.write("feat", "one", { title: "Recovered" });
    expect(
      harness.writeFailureStore.getState().getDocumentFailures("feat/one"),
    ).toEqual([]);
  });

  it("rejects stale queued-write snapshots and does not send dependent writes", async () => {
    const harness = createHarness();
    const doc = harness.getDocument("feat", "one");
    const base = { title: "Canonical" };
    harness.documents.set("feat/one", base);
    harness.serverDocumentCache.setDocumentsForKind("feat", { one: base });
    harness.serverDocumentCache.setVersion("feat/one", 3);
    harness.documentSnapshotRefreshes.markPending("feat/one");
    doc.update.mockRejectedValueOnce({ code: "quota_exceeded" });
    doc.get.mockResolvedValue(
      snapshot({ title: "Stale cache" }, { fromCache: true }),
    );

    const failed = harness.coordinator.write("feat", "one", {
      title: "Failed",
    })!;
    const queued = harness.coordinator.write("feat", "one", {
      description: "Must wait for a confirmed base",
    })!;
    await Promise.all([failed, queued]);

    expect(doc.update).toHaveBeenCalledTimes(1);
    expect(harness.pendingWrites.has("feat/one")).toBe(false);
    expect(harness.pending).toBe(0);
    expect(harness.documents.get("feat/one")).toEqual(base);
    expect(harness.documentSnapshotRefreshes.isPending("feat/one")).toBe(true);
  });

  it("rebases queued edits on a newly confirmed remote snapshot", async () => {
    const harness = createHarness();
    const doc = harness.getDocument("feat", "one");
    const base = { title: "Old", description: "Before" };
    const remote = {
      title: "Remote title",
      description: "Before",
      remote: true,
    };
    harness.documents.set("feat/one", base);
    harness.serverDocumentCache.setDocumentsForKind("feat", { one: base });
    harness.serverDocumentCache.setVersion("feat/one", 4);
    harness.documentSnapshotRefreshes.markPending("feat/one");
    doc.update
      .mockRejectedValueOnce({ code: "quota_exceeded" })
      .mockResolvedValueOnce(undefined);
    doc.get.mockResolvedValue(snapshot(remote));

    const failed = harness.coordinator.write("feat", "one", {
      title: "Failed",
    })!;
    const queued = harness.coordinator.write("feat", "one", {
      description: "Queued edit",
    })!;
    await Promise.all([failed, queued]);

    expect(harness.serverDocumentCache.getDocument("feat", "one")).toEqual(
      remote,
    );
    expect(harness.serverDocumentCache.getVersion("feat/one")).toBe(5);
    expect(doc.update).toHaveBeenCalledTimes(2);
    expect(harness.documents.get("feat/one")).toMatchObject({
      title: "Remote title",
      description: "Queued edit",
      remote: true,
    });
  });

  it("treats an already-absent failed deletion as settled and permits recreation", async () => {
    const harness = createHarness();
    const doc = harness.getDocument("feat", "one");
    harness.documents.set("feat/one", { title: "To delete" });
    harness.loaded.add("feat");
    doc.delete.mockRejectedValueOnce({ code: "not-found" });

    await harness.coordinator.write("feat", "one", {}, true);
    expect(
      harness.writeFailureStore.getState().getDocumentFailures("feat/one"),
    ).toEqual([]);
    expect(harness.documents.has("feat/one")).toBe(false);

    await harness.coordinator.write("feat", "one", { title: "Recreated" });
    expect(doc.set).toHaveBeenCalledTimes(1);
    expect(doc.set.mock.calls[0]![0]).toMatchObject({ title: "Recreated" });
    expect(harness.pending).toBe(0);
  });

  it("waits until queued writes settle before refreshing a document snapshot", async () => {
    const harness = createHarness();
    const doc = harness.getDocument("feat", "one");
    harness.documents.set("feat/one", { title: "Initial" });
    const firstWrite = deferred<void>();
    doc.update.mockReturnValueOnce(firstWrite.promise);

    const first = harness.coordinator.write("feat", "one", { title: "First" })!;
    const second = harness.coordinator.write("feat", "one", {
      description: "Second",
    })!;
    await Promise.resolve();
    await Promise.resolve();
    expect(harness.refreshSavedDocument).not.toHaveBeenCalled();

    firstWrite.resolve();
    await Promise.all([first, second]);
    expect(harness.refreshSavedDocument).toHaveBeenCalledTimes(1);
    expect(harness.refreshSavedDocument).toHaveBeenCalledWith(
      "feat",
      "one",
      doc,
    );
  });
});
