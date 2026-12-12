import { describe, expect, it, vi } from "vitest";
import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import { createDocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import { createDocumentSnapshotRefreshController } from "./document-snapshot-refresh-controller";
import { createLocalDocumentVersionStore } from "./local-document-versions";
import { createServerDocumentCacheStore } from "./server-document-cache";
import type { ServerDocumentSnapshot } from "./queued-write-base-refresh";

function deferred<T>() {
  let resolve!: (value: T) => void;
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
): ServerDocumentSnapshot {
  return {
    exists: value !== null,
    data: () => value as DocumentFields,
    metadata,
  };
}

function createHarness(options: { pendingCount?: number } = {}) {
  const key = "feat/one";
  const documentSnapshotRefreshes = createDocumentSnapshotRefreshStore();
  const serverDocumentCache = createServerDocumentCacheStore();
  const localVersions = createLocalDocumentVersionStore();
  const pendingWrites = new Set<string>();
  const syncStatuses: string[] = [];
  const noticeOverwrites = vi.fn();
  const clearConfirmedWriteFailure = vi.fn();
  const applyDocument = vi.fn();
  const updateWriteSync = vi.fn();
  const bumpVersionAndRender = vi.fn();
  let pendingCount = options.pendingCount ?? 0;
  let canWrite = true;

  serverDocumentCache.setDocumentsForKind("feat", {
    one: { title: "old" },
  });
  serverDocumentCache.setVersion(key, 2);

  const controller = createDocumentSnapshotRefreshController({
    documentSnapshotRefreshes,
    pendingWrites: { has: (documentKey) => pendingWrites.has(documentKey) },
    serverDocumentCache,
    localVersions,
    isServerConfirmedSnapshot: (value) =>
      !(value.metadata?.fromCache || value.metadata?.hasPendingWrites),
    sameServerDocument: (a, b) => {
      if (a === b) return true;
      if (!a || !b) return !a && !b;
      return JSON.stringify(a) === JSON.stringify(b);
    },
    noticeOverwrites,
    clearConfirmedWriteFailure,
    applyDocument,
    changePendingCount: (delta) => {
      pendingCount += delta;
    },
    getPendingCount: () => pendingCount,
    canWrite: () => canWrite,
    setSync: (status) => syncStatuses.push(status),
    updateWriteSync,
    bumpVersionAndRender,
  });

  return {
    key,
    controller,
    documentSnapshotRefreshes,
    serverDocumentCache,
    localVersions,
    pendingWrites,
    syncStatuses,
    noticeOverwrites,
    clearConfirmedWriteFailure,
    applyDocument,
    updateWriteSync,
    bumpVersionAndRender,
    get pendingCount() {
      return pendingCount;
    },
    setCanWrite(value: boolean) {
      canWrite = value;
    },
  };
}

describe("document snapshot refresh controller", () => {
  it("does not read when no refresh is pending", async () => {
    const harness = createHarness();
    const doc = { get: vi.fn(async () => snapshot({ title: "remote" })) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(true);

    expect(doc.get).not.toHaveBeenCalled();
    expect(harness.pendingCount).toBe(0);
    expect(harness.updateWriteSync).not.toHaveBeenCalled();
  });

  it("leaves a pending refresh untouched while a write is queued", async () => {
    const harness = createHarness();
    harness.documentSnapshotRefreshes.markPending(harness.key);
    harness.pendingWrites.add(harness.key);
    const doc = { get: vi.fn(async () => snapshot({ title: "remote" })) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(true);

    expect(doc.get).not.toHaveBeenCalled();
    expect(harness.documentSnapshotRefreshes.isPending(harness.key)).toBe(true);
    expect(harness.pendingCount).toBe(0);
  });

  it("returns false without starting a lifecycle when the document reader is unavailable", async () => {
    const harness = createHarness();
    harness.documentSnapshotRefreshes.markPending(harness.key);

    await expect(harness.controller("feat", "one", undefined)).resolves.toBe(
      false,
    );

    expect(harness.documentSnapshotRefreshes.isPending(harness.key)).toBe(true);
    expect(harness.pendingCount).toBe(0);
    expect(harness.syncStatuses).toEqual([]);
  });

  it("coalesces a repeated request and performs a follow-up read when re-invalidated", async () => {
    const harness = createHarness();
    const firstRead = deferred<ServerDocumentSnapshot>();
    const doc = {
      get: vi
        .fn<() => Promise<ServerDocumentSnapshot>>()
        .mockReturnValueOnce(firstRead.promise)
        .mockResolvedValueOnce(snapshot({ title: "latest" })),
    };
    harness.documentSnapshotRefreshes.markPending(harness.key);

    const first = harness.controller("feat", "one", doc);
    await Promise.resolve();
    harness.documentSnapshotRefreshes.markPending(harness.key);
    const second = harness.controller("feat", "one", doc);

    expect(second).toBe(first);
    expect(doc.get).toHaveBeenCalledTimes(1);

    firstRead.resolve(snapshot({ title: "stale" }));
    await expect(first).resolves.toBe(true);

    expect(doc.get).toHaveBeenCalledTimes(2);
    expect(harness.serverDocumentCache.getDocument("feat", "one")).toEqual({
      title: "latest",
    });
    expect(harness.documentSnapshotRefreshes.isPending(harness.key)).toBe(
      false,
    );
    expect(harness.documentSnapshotRefreshes.isRequested(harness.key)).toBe(
      false,
    );
    expect(harness.documentSnapshotRefreshes.getInFlight(harness.key)).toBe(
      undefined,
    );
    expect(harness.pendingCount).toBe(0);
  });

  it("re-reads when the cached server version changes during retrieval", async () => {
    const harness = createHarness();
    const firstRead = deferred<ServerDocumentSnapshot>();
    const doc = {
      get: vi
        .fn<() => Promise<ServerDocumentSnapshot>>()
        .mockReturnValueOnce(firstRead.promise)
        .mockResolvedValueOnce(snapshot({ title: "current" })),
    };
    harness.documentSnapshotRefreshes.markPending(harness.key);

    const refresh = harness.controller("feat", "one", doc);
    await Promise.resolve();
    harness.serverDocumentCache.setVersion(harness.key, 3);
    firstRead.resolve(snapshot({ title: "outdated" }));

    await expect(refresh).resolves.toBe(true);

    expect(doc.get).toHaveBeenCalledTimes(2);
    expect(harness.serverDocumentCache.getDocument("feat", "one")).toEqual({
      title: "current",
    });
    expect(harness.serverDocumentCache.getVersion(harness.key)).toBe(4);
  });

  it.each([
    ["cache-backed", { fromCache: true }],
    ["pending-write", { hasPendingWrites: true }],
  ])(
    "rejects a %s snapshot and keeps the refresh pending",
    async (_, metadata) => {
      const harness = createHarness();
      harness.documentSnapshotRefreshes.markPending(harness.key);
      const doc = {
        get: vi.fn(async () => snapshot({ title: "unconfirmed" }, metadata)),
      };

      await expect(harness.controller("feat", "one", doc)).resolves.toBe(false);

      expect(harness.documentSnapshotRefreshes.isPending(harness.key)).toBe(
        true,
      );
      expect(harness.serverDocumentCache.getDocument("feat", "one")).toEqual({
        title: "old",
      });
      expect(harness.pendingCount).toBe(0);
      expect(harness.syncStatuses).toEqual(["saving", "stale"]);
    },
  );

  it("does not apply a snapshot if a write becomes pending during retrieval", async () => {
    const harness = createHarness();
    const read = deferred<ServerDocumentSnapshot>();
    const doc = { get: vi.fn(() => read.promise) };
    harness.documentSnapshotRefreshes.markPending(harness.key);
    harness.localVersions.set(harness.key, { title: "local" });

    const refresh = harness.controller("feat", "one", doc);
    await Promise.resolve();
    harness.pendingWrites.add(harness.key);
    read.resolve(snapshot({ title: "remote" }));

    await expect(refresh).resolves.toBe(true);

    expect(harness.serverDocumentCache.getDocument("feat", "one")).toEqual({
      title: "old",
    });
    expect(harness.localVersions.get(harness.key)).toEqual({ title: "local" });
    expect(harness.documentSnapshotRefreshes.isPending(harness.key)).toBe(true);
    expect(harness.applyDocument).not.toHaveBeenCalled();
  });

  it("reconciles a confirmed snapshot and its dependent panel state", async () => {
    const harness = createHarness();
    const previous = { title: "old" };
    const saved = { title: "remote" };
    harness.documentSnapshotRefreshes.markPending(harness.key);
    harness.localVersions.set(harness.key, { title: "local" });
    const doc = { get: vi.fn(async () => snapshot(saved)) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(true);

    const next = { one: saved };
    expect(harness.serverDocumentCache.getDocumentsForKind("feat")).toEqual(
      next,
    );
    expect(harness.serverDocumentCache.getVersion(harness.key)).toBe(3);
    expect(harness.localVersions.get(harness.key)).toBeUndefined();
    expect(harness.noticeOverwrites).toHaveBeenCalledWith("feat", next, {
      one: previous,
    });
    expect(harness.clearConfirmedWriteFailure).toHaveBeenCalledWith(
      harness.key,
      saved,
      previous,
    );
    expect(harness.applyDocument).toHaveBeenCalledWith("feat", "one", saved);
    expect(harness.bumpVersionAndRender).toHaveBeenCalledTimes(1);
    expect(harness.updateWriteSync).toHaveBeenCalledTimes(1);
    expect(harness.pendingCount).toBe(0);
  });

  it("removes a remotely deleted document from the cache and panel", async () => {
    const harness = createHarness();
    harness.documentSnapshotRefreshes.markPending(harness.key);
    const doc = { get: vi.fn(async () => snapshot(null)) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(true);

    expect(harness.serverDocumentCache.getDocumentsForKind("feat")).toEqual({});
    expect(harness.serverDocumentCache.getVersion(harness.key)).toBe(3);
    expect(harness.applyDocument).toHaveBeenCalledWith("feat", "one", null);
    expect(harness.bumpVersionAndRender).toHaveBeenCalledTimes(1);
  });

  it("keeps the refresh pending when the database read fails", async () => {
    const harness = createHarness();
    harness.documentSnapshotRefreshes.markPending(harness.key);
    const doc = { get: vi.fn(() => Promise.reject(new Error("offline"))) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(false);

    expect(harness.documentSnapshotRefreshes.isPending(harness.key)).toBe(true);
    expect(harness.pendingCount).toBe(0);
    expect(harness.syncStatuses).toEqual(["saving", "stale"]);
  });

  it("does not update synchronization status while another operation is pending", async () => {
    const harness = createHarness({ pendingCount: 1 });
    harness.documentSnapshotRefreshes.markPending(harness.key);
    const doc = { get: vi.fn(async () => snapshot({ title: "old" })) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(true);

    expect(harness.pendingCount).toBe(1);
    expect(harness.syncStatuses).toEqual(["saving"]);
    expect(harness.updateWriteSync).not.toHaveBeenCalled();
  });

  it("settles as read-only after completion if writes are no longer allowed", async () => {
    const harness = createHarness();
    harness.documentSnapshotRefreshes.markPending(harness.key);
    harness.setCanWrite(false);
    const doc = { get: vi.fn(async () => snapshot({ title: "old" })) };

    await expect(harness.controller("feat", "one", doc)).resolves.toBe(true);

    expect(harness.syncStatuses).toEqual(["saving", "readonly"]);
  });
});
