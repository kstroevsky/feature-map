import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import { createDocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import { createLocalDocumentVersionStore } from "./local-document-versions";
import { createQueuedWriteBaseRefresher } from "./queued-write-base-refresh";
import { createServerDocumentCacheStore } from "./server-document-cache";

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

describe("queued write base refresher", () => {
  const key = "feat/one";
  let documentSnapshotRefreshes: ReturnType<
    typeof createDocumentSnapshotRefreshStore
  >;
  let serverDocumentCache: ReturnType<typeof createServerDocumentCacheStore>;
  let localVersions: ReturnType<typeof createLocalDocumentVersionStore>;
  let delay: Mock<(milliseconds: number) => Promise<void>>;
  let refresh: ReturnType<typeof createQueuedWriteBaseRefresher>;

  beforeEach(() => {
    documentSnapshotRefreshes = createDocumentSnapshotRefreshStore();
    serverDocumentCache = createServerDocumentCacheStore();
    localVersions = createLocalDocumentVersionStore();
    delay = vi.fn<(milliseconds: number) => Promise<void>>(
      async () => undefined,
    );
    refresh = createQueuedWriteBaseRefresher({
      documentSnapshotRefreshes,
      serverDocumentCache,
      localVersions,
      isServerConfirmedSnapshot: (value) => {
        const metadata = value.metadata;
        return !(metadata?.fromCache || metadata?.hasPendingWrites);
      },
      sameServerDocument: (a, b) =>
        JSON.stringify(a ?? null) === JSON.stringify(b),
      delay,
    });
    documentSnapshotRefreshes.markPending(key);
  });

  it("applies a server-confirmed document and clears the local version", async () => {
    const previous = { title: "Old" };
    const saved = { title: "Saved", operationId: "remote-1" };
    serverDocumentCache.setDocumentsForKind("feat", { one: previous });
    serverDocumentCache.setVersion(key, 4);
    localVersions.set(key, { title: "Optimistic" });
    const doc = { get: vi.fn().mockResolvedValue(snapshot(saved)) };

    await expect(refresh("feat", "one", doc)).resolves.toBe(true);

    expect(doc.get).toHaveBeenCalledTimes(1);
    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(saved);
    expect(serverDocumentCache.getVersion(key)).toBe(5);
    expect(localVersions.get(key)).toBeUndefined();
    expect(documentSnapshotRefreshes.isPending(key)).toBe(false);
    expect(delay).not.toHaveBeenCalled();
  });

  it("does not increment the server version when the confirmed document is unchanged", async () => {
    const saved = { title: "Saved" };
    serverDocumentCache.setDocumentsForKind("feat", { one: saved });
    serverDocumentCache.setVersion(key, 4);
    const doc = { get: vi.fn().mockResolvedValue(snapshot({ ...saved })) };

    await expect(refresh("feat", "one", doc)).resolves.toBe(true);

    expect(serverDocumentCache.getVersion(key)).toBe(4);
    expect(documentSnapshotRefreshes.isPending(key)).toBe(false);
  });

  it("removes a confirmed deletion from the cache and advances its version", async () => {
    serverDocumentCache.setDocumentsForKind("feat", { one: { title: "Old" } });
    serverDocumentCache.setVersion(key, 2);
    const doc = { get: vi.fn().mockResolvedValue(snapshot(null)) };

    await expect(refresh("feat", "one", doc)).resolves.toBe(true);

    expect(serverDocumentCache.getDocument("feat", "one")).toBeUndefined();
    expect(serverDocumentCache.getVersion(key)).toBe(3);
    expect(documentSnapshotRefreshes.isPending(key)).toBe(false);
  });

  it("retries cached and pending-write snapshots with bounded exponential delays", async () => {
    const saved = { title: "Server" };
    const doc = {
      get: vi
        .fn()
        .mockResolvedValueOnce(
          snapshot({ title: "Cached" }, { fromCache: true }),
        )
        .mockResolvedValueOnce(
          snapshot({ title: "Pending" }, { hasPendingWrites: true }),
        )
        .mockResolvedValueOnce(
          snapshot({ title: "Cached" }, { fromCache: true }),
        )
        .mockResolvedValueOnce(snapshot(saved)),
    };

    await expect(refresh("feat", "one", doc)).resolves.toBe(true);

    expect(doc.get).toHaveBeenCalledTimes(4);
    expect(delay.mock.calls).toEqual([[250], [500], [1000]]);
    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(saved);
    expect(documentSnapshotRefreshes.isPending(key)).toBe(false);
  });

  it("retries transient unavailable reads but retains pending state after exhaustion", async () => {
    const doc = {
      get: vi.fn().mockRejectedValue({ code: "unavailable" }),
    };

    await expect(refresh("feat", "one", doc)).resolves.toBe(false);

    expect(doc.get).toHaveBeenCalledTimes(4);
    expect(delay.mock.calls).toEqual([[250], [500], [1000]]);
    expect(documentSnapshotRefreshes.isPending(key)).toBe(true);
  });

  it("retries immediately when the server cache version changes during the read", async () => {
    const saved = { title: "Latest" };
    const doc = {
      get: vi
        .fn()
        .mockImplementationOnce(async () => {
          serverDocumentCache.setVersion(key, 8);
          return snapshot({ title: "Stale" });
        })
        .mockResolvedValueOnce(snapshot(saved)),
    };

    await expect(refresh("feat", "one", doc)).resolves.toBe(true);

    expect(doc.get).toHaveBeenCalledTimes(2);
    expect(delay).not.toHaveBeenCalled();
    expect(serverDocumentCache.getVersion(key)).toBe(9);
    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(saved);
  });

  it("retries when another refresh is marked pending during the read", async () => {
    let resolveFirst!: (value: ReturnType<typeof snapshot>) => void;
    const saved = { title: "Latest" };
    const doc = {
      get: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<ReturnType<typeof snapshot>>((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockResolvedValueOnce(snapshot(saved)),
    };

    const result = refresh("feat", "one", doc);
    await vi.waitFor(() => expect(doc.get).toHaveBeenCalledTimes(1));
    documentSnapshotRefreshes.markPending(key);
    resolveFirst(snapshot({ title: "Stale" }));

    await expect(result).resolves.toBe(true);

    expect(doc.get).toHaveBeenCalledTimes(2);
    expect(delay).not.toHaveBeenCalled();
    expect(serverDocumentCache.getDocument("feat", "one")).toEqual(saved);
    expect(documentSnapshotRefreshes.isPending(key)).toBe(false);
  });

  it("does not retry non-transient read failures", async () => {
    const doc = {
      get: vi.fn().mockRejectedValue({ code: "permission-denied" }),
    };

    await expect(refresh("feat", "one", doc)).resolves.toBe(false);

    expect(doc.get).toHaveBeenCalledTimes(1);
    expect(delay).not.toHaveBeenCalled();
    expect(documentSnapshotRefreshes.isPending(key)).toBe(true);
  });

  it("waits for an active refresh before deciding whether another read is needed", async () => {
    let resolveInFlight!: (value: boolean) => void;
    const inFlight = new Promise<boolean>((resolve) => {
      resolveInFlight = resolve;
    });
    const doc = {
      get: vi.fn().mockResolvedValue(snapshot({ title: "Saved" })),
    };
    documentSnapshotRefreshes.setInFlight(key, inFlight);

    const result = refresh("feat", "one", doc);
    expect(doc.get).not.toHaveBeenCalled();

    documentSnapshotRefreshes.clearPending(key);
    resolveInFlight(true);

    await expect(result).resolves.toBe(true);
    expect(doc.get).not.toHaveBeenCalled();
  });

  it("does not read when no refresh is pending and fails when the reader is unavailable", async () => {
    documentSnapshotRefreshes.clearPending(key);
    await expect(refresh("feat", "one", undefined)).resolves.toBe(true);

    documentSnapshotRefreshes.markPending(key);
    await expect(refresh("feat", "one", {})).resolves.toBe(false);
    expect(documentSnapshotRefreshes.isPending(key)).toBe(true);
  });
});
