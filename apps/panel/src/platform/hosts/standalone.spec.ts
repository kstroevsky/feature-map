import { describe, expect, it, vi } from "vitest";
import {
  createStandaloneHost,
  STANDALONE_STORAGE_PREFIX,
  type StorageEventLike,
  type StorageLike,
} from "./standalone";

function createMemoryStorage(
  initial: Record<string, string> = {},
): StorageLike & {
  store: Map<string, string>;
  quotaExceeded: boolean;
} {
  const store = new Map<string, string>(Object.entries(initial));
  const storage = {
    store,
    quotaExceeded: false,
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      if (storage.quotaExceeded) {
        const err = new Error("Quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
      }
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
  return storage;
}

function createMockEventTarget() {
  const listeners = new Set<(event: StorageEventLike) => void>();
  return {
    addEventListener(
      _type: "storage",
      listener: (event: StorageEventLike) => void,
    ) {
      listeners.add(listener);
    },
    removeEventListener(
      _type: "storage",
      listener: (event: StorageEventLike) => void,
    ) {
      listeners.delete(listener);
    },
    emit(event: StorageEventLike) {
      for (const listener of [...listeners]) listener(event);
    },
    size: () => listeners.size,
  };
}

describe("createStandaloneHost", () => {
  it("defaults to read-only mode, serves seeded documents, and rejects mutations with revoked", async () => {
    const seed = {
      pmFeatures: { export: { priority: "must", note: "Keep CSV" } },
    };
    const host = createStandaloneHost({
      projectKey: "My Product / Beta",
      initialDocuments: seed,
    });
    expect(host.mode).toBe("read-only");
    expect(host.storagePrefix).toBe(
      `${STANDALONE_STORAGE_PREFIX}my-product-beta:`,
    );

    const [db, user, inf, comments, tasks] = await Promise.all([
      host.database(),
      host.identity(),
      host.inference(),
      host.comments(),
      host.agentTasks(),
    ]);
    expect(inf).toBeNull();
    expect(comments).toBeNull();
    expect(tasks).toBeNull();
    expect(await user!.id()).toBe("standalone-viewer");
    expect(await user!.can("data.write")).toBe(false);
    expect(await host.resolveWriteAccess(user, () => true)).toMatchObject({
      state: "read-only",
      canWrite: false,
    });

    // Mutating the original seed object must not mutate host data.
    seed.pmFeatures.export.priority = "wont";
    const doc = await db!.collection("pmFeatures").doc("export").get!();
    expect(doc.exists).toBe(true);
    expect(doc.data()).toEqual({ priority: "must", note: "Keep CSV" });

    await expect(
      db!.collection("pmFeatures").doc("export").set({ priority: "should" }),
    ).rejects.toMatchObject({ code: "revoked" });
    await expect(
      db!.collection("pmFeatures").doc("export").update!({
        priority: "should",
      }),
    ).rejects.toMatchObject({ code: "revoked" });
    await expect(
      db!.collection("pmFeatures").doc("export").delete(),
    ).rejects.toMatchObject({ code: "revoked" });
  });

  it("persists CRUD operations to isolated localStorage keys, keeps C5 keys untouched, and syncs across tabs", async () => {
    const storage = createMemoryStorage({
      "fmap-ui-demo-v2": '{"view":"table"}',
    });
    const events = createMockEventTarget();
    const host = createStandaloneHost({
      mode: "local",
      projectKey: "demo",
      userName: "PM Alice",
      storage,
      eventTarget: events,
    });

    const [db, user] = await Promise.all([host.database(), host.identity()]);
    expect(await host.resolveWriteAccess(user, () => true)).toMatchObject({
      state: "available",
      canWrite: true,
      role: "owner",
    });
    expect(await user!.profiles!(["standalone-editor", "other"])).toEqual({
      "standalone-editor": { name: "PM Alice" },
    });

    const snapshots: unknown[][] = [];
    const unsubscribe = db!.collection("pmFeatures").onSnapshot((snap) => {
      snapshots.push(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
    }) as () => void;

    await Promise.resolve();
    expect(snapshots).toEqual([[]]);

    await db!
      .collection("pmFeatures")
      .doc("export")
      .set({ priority: "must", nested: { a: 1, b: 2 } });
    await Promise.resolve();
    expect(storage.getItem("fmap-ui-demo-v2")).toBe('{"view":"table"}');
    expect(
      storage.getItem(`${STANDALONE_STORAGE_PREFIX}demo:pmFeatures`),
    ).toContain('"priority":"must"');

    // Partial update merges nested objects and preserves explicit null clearing.
    await db!.collection("pmFeatures").doc("export").update!({
      priority: null,
      nested: { b: 3 },
    });
    expect(
      (await db!.collection("pmFeatures").doc("export").get!()).data(),
    ).toEqual({ priority: null, nested: { a: 1, b: 3 } });

    // Cross-tab storage event refreshes subscribers cleanly.
    storage.setItem(
      `${STANDALONE_STORAGE_PREFIX}demo:pmFeatures`,
      JSON.stringify({
        export: { priority: "should", note: "From tab 2" },
      }),
    );
    events.emit({ key: `${STANDALONE_STORAGE_PREFIX}demo:pmFeatures` });
    await Promise.resolve();
    expect(snapshots.at(-1)).toEqual([
      { id: "export", data: { priority: "should", note: "From tab 2" } },
    ]);

    // Deleting the last document removes the storage key cleanly.
    await db!.collection("pmFeatures").doc("export").delete();
    expect(
      storage.getItem(`${STANDALONE_STORAGE_PREFIX}demo:pmFeatures`),
    ).toBeNull();
    expect(storage.getItem("fmap-ui-demo-v2")).toBe('{"view":"table"}');

    // Reloading a fresh host instance against the same storage restores persisted documents.
    await db!.collection("pmDecisions").doc("d1").set({ status: "decided" });
    unsubscribe();
    host.dispose();
    expect(events.size()).toBe(0);

    const reloaded = createStandaloneHost({
      mode: "local",
      projectKey: "demo",
      storage,
      eventTarget: null,
    });
    const reloadedDb = await reloaded.database();
    expect(
      (await reloadedDb!.collection("pmDecisions").doc("d1").get!()).data(),
    ).toEqual({ status: "decided" });
  });

  it("enforces atomic quota failures, invalid_argument checks, immediate unsubscribe, and prototype safety", async () => {
    const storage = createMemoryStorage();
    const host = createStandaloneHost({
      mode: "local",
      projectKey: "safe",
      storage,
      eventTarget: null,
    });
    const db = (await host.database())!;

    await db.collection("pmFeatures").doc("f1").set({ priority: "must" });

    // Immediate unsubscribe before initial microtask fires must never invoke callback.
    const neverCalled = vi.fn();
    const unsub = db
      .collection("pmFeatures")
      .onSnapshot(neverCalled) as () => void;
    unsub();
    await Promise.resolve();
    expect(neverCalled).not.toHaveBeenCalled();

    // Quota failure must reject with quota_exceeded and leave cached state unchanged.
    storage.quotaExceeded = true;
    await expect(
      db.collection("pmFeatures").doc("f2").set({ priority: "should" }),
    ).rejects.toMatchObject({ code: "quota_exceeded" });
    expect((await db.collection("pmFeatures").doc("f2").get!()).exists).toBe(
      false,
    );
    storage.quotaExceeded = false;

    // Missing doc update and unsafe keys reject with invalid_argument.
    await expect(
      db.collection("pmFeatures").doc("missing").update!({ priority: "could" }),
    ).rejects.toMatchObject({ code: "invalid_argument" });
    await expect(
      db.collection("pmFeatures").doc("__proto__").set({ polluted: true }),
    ).rejects.toMatchObject({ code: "invalid_argument" });
    await expect(
      db.collection("pmFeatures").doc("f1").set("not-an-object"),
    ).rejects.toMatchObject({ code: "invalid_argument" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("reloads all subscribed collections on storage clear (event.key === null) and falls back cleanly when storage is unavailable", async () => {
    const storage = createMemoryStorage();
    const events = createMockEventTarget();
    const host = createStandaloneHost({
      mode: "local",
      projectKey: "clear-test",
      storage,
      eventTarget: events,
    });
    const db = (await host.database())!;
    const received: number[] = [];
    db.collection("pmFeatures").onSnapshot((snap) => {
      received.push(snap.docs.length);
    });
    await Promise.resolve();
    await db.collection("pmFeatures").doc("a").set({ priority: "must" });
    await Promise.resolve();
    expect(received.at(-1)).toBe(1);

    storage.store.clear();
    events.emit({ key: null });
    await Promise.resolve();
    expect(received.at(-1)).toBe(0);
    host.dispose();

    // Unavailable storage (storage: null) still operates in-memory without throwing.
    const memoryOnly = createStandaloneHost({
      mode: "local",
      projectKey: "no-storage",
      storage: null,
      eventTarget: null,
    });
    const memDb = (await memoryOnly.database())!;
    await memDb.collection("pmFeatures").doc("x").set({ note: "in-memory" });
    expect(
      (await memDb.collection("pmFeatures").doc("x").get!()).data(),
    ).toEqual({
      note: "in-memory",
    });
  });

  it("handles malformed stored JSON and non-finite numbers safely", async () => {
    const storage = createMemoryStorage({
      [`${STANDALONE_STORAGE_PREFIX}corrupt:pmFeatures`]: "{not-valid-json",
    });
    const host = createStandaloneHost({
      mode: "local",
      projectKey: "corrupt",
      storage,
      eventTarget: null,
    });
    const db = (await host.database())!;
    expect((await db.collection("pmFeatures").get!()).docs).toEqual([]);

    await db
      .collection("pmFeatures")
      .doc("num")
      .set({ count: Number.NaN, ok: 3 });
    expect(
      (await db.collection("pmFeatures").doc("num").get!()).data(),
    ).toEqual({
      count: null,
      ok: 3,
    });
  });

  it("keeps deleted seeded documents deleted across reload and handles quota-full startup, invalid collections, unsafe userId, transient read errors, and dispose/duplicate subscriptions", async () => {
    // 1. Deleting the last seeded doc in local mode stores "{}" so reload does not resurrect it.
    const storage = createMemoryStorage();
    const events = createMockEventTarget();
    const seededHost = createStandaloneHost({
      mode: "local",
      projectKey: "seed-del",
      initialDocuments: {
        pmFeatures: { export: { priority: "must" } },
      },
      storage,
      eventTarget: events,
    });
    const seededDb = (await seededHost.database())!;
    await seededDb.collection("pmFeatures").doc("export").delete();
    expect(
      storage.getItem(`${STANDALONE_STORAGE_PREFIX}seed-del:pmFeatures`),
    ).toBe("{}");

    const afterReload = createStandaloneHost({
      mode: "local",
      projectKey: "seed-del",
      initialDocuments: {
        pmFeatures: { export: { priority: "must" } },
      },
      storage,
      eventTarget: null,
    });
    const afterDb = (await afterReload.database())!;
    expect(
      (await afterDb.collection("pmFeatures").doc("export").get!()).exists,
    ).toBe(false);

    // Clearing localStorage aligns live tabs with fresh seeded state.
    const liveCounts: number[] = [];
    seededDb.collection("pmFeatures").onSnapshot((snap) => {
      liveCounts.push(snap.docs.length);
    });
    await Promise.resolve();
    expect(liveCounts.at(-1)).toBe(0);
    storage.store.clear();
    events.emit({ key: null });
    await Promise.resolve();
    expect(liveCounts.at(-1)).toBe(1);
    seededHost.dispose();

    // 2. dispose() cancels queued microtasks; duplicate & synchronous re-subscriptions stay independent.
    const subHost = createStandaloneHost({
      mode: "local",
      projectKey: "subs",
      storage: createMemoryStorage(),
      eventTarget: null,
    });
    const subDb = (await subHost.database())!;
    const cbDispose = vi.fn();
    subDb.collection("pmFeatures").onSnapshot(cbDispose);
    subHost.dispose();
    await Promise.resolve();
    expect(cbDispose).not.toHaveBeenCalled();

    const subHost2 = createStandaloneHost({
      mode: "local",
      projectKey: "subs2",
      storage: createMemoryStorage(),
      eventTarget: null,
    });
    const subDb2 = (await subHost2.database())!;
    const reused = vi.fn();
    const u1 = subDb2.collection("pmFeatures").onSnapshot(reused) as () => void;
    u1();
    const u2 = subDb2.collection("pmFeatures").onSnapshot(reused) as () => void;
    await Promise.resolve();
    expect(reused).toHaveBeenCalledTimes(1);
    u2();

    const dup = vi.fn();
    const d1 = subDb2.collection("pmFeatures").onSnapshot(dup) as () => void;
    const d2 = subDb2.collection("pmFeatures").onSnapshot(dup) as () => void;
    d1();
    await Promise.resolve();
    expect(dup).toHaveBeenCalledTimes(1);
    d2();

    // 3. Invalid collection names and unsafe userId are rejected/sanitized cleanly.
    await expect(
      subDb2.collection("").doc("a").set({ x: 1 }),
    ).rejects.toMatchObject({ code: "invalid_argument" });
    await expect(
      subDb2.collection("__proto__").doc("a").set({ x: 1 }),
    ).rejects.toMatchObject({ code: "invalid_argument" });
    const badUserHost = createStandaloneHost({
      mode: "local",
      userId: "__proto__",
      userName: "Evil",
      storage: createMemoryStorage(),
      eventTarget: null,
    });
    const badUser = (await badUserHost.identity())!;
    expect(await badUser.id()).toBe("standalone-editor");
    const profs = await badUser.profiles!(["__proto__"]);
    expect(Object.getPrototypeOf(profs)).toBe(Object.prototype);
    expect(Object.keys(profs)).toEqual([]);

    // 4. Quota-full default localStorage stays attached so reads work and writes reject with quota_exceeded.
    const fullStorage = createMemoryStorage({
      [`${STANDALONE_STORAGE_PREFIX}full:pmFeatures`]: JSON.stringify({
        f1: { priority: "must" },
      }),
    });
    fullStorage.quotaExceeded = true;
    const prevStorage = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    Object.defineProperty(globalThis, "localStorage", {
      value: fullStorage,
      configurable: true,
    });
    try {
      const fullHost = createStandaloneHost({
        mode: "local",
        projectKey: "full",
        eventTarget: null,
      });
      const fullDb = (await fullHost.database())!;
      expect(
        (await fullDb.collection("pmFeatures").doc("f1").get!()).data(),
      ).toEqual({ priority: "must" });
      await expect(
        fullDb.collection("pmFeatures").doc("f2").set({ priority: "should" }),
      ).rejects.toMatchObject({ code: "quota_exceeded" });
    } finally {
      if (prevStorage) {
        Object.defineProperty(globalThis, "localStorage", prevStorage);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }

    // 5. Transient storage.getItem error rejects with unavailable without caching an empty map.
    let failGet = true;
    const flakyStorage: StorageLike = {
      getItem(k) {
        if (failGet) throw new Error("disk busy");
        return k.endsWith(":pmFeatures")
          ? JSON.stringify({ keep: { priority: "must" } })
          : null;
      },
      setItem() {},
      removeItem() {},
    };
    const flakyHost = createStandaloneHost({
      mode: "local",
      projectKey: "flaky",
      storage: flakyStorage,
      eventTarget: null,
    });
    const flakyDb = (await flakyHost.database())!;
    await expect(
      flakyDb.collection("pmFeatures").doc("x").set({ priority: "should" }),
    ).rejects.toMatchObject({ code: "unavailable" });
    failGet = false;
    expect(
      (await flakyDb.collection("pmFeatures").doc("keep").get!()).data(),
    ).toEqual({ priority: "must" });

    // 6. Double-fault: storage.getItem throws on initial onSnapshot AND during a later storage event
    // without throwing synchronously inside the storage event listener.
    const doubleFaultEvents = createMockEventTarget();
    const alwaysFailGetStorage: StorageLike = {
      getItem() {
        throw new Error("storage blocked");
      },
      setItem() {},
      removeItem() {},
    };
    const faultHost = createStandaloneHost({
      mode: "local",
      projectKey: "double-fault",
      storage: alwaysFailGetStorage,
      eventTarget: doubleFaultEvents,
      initialDocuments: {
        pmFeatures: { seed1: { priority: "must" } },
      },
    });
    const faultDb = (await faultHost.database())!;
    const receivedSnapshots: number[] = [];
    const receivedErrors: unknown[] = [];
    faultDb.collection("pmFeatures").onSnapshot(
      (snap) => receivedSnapshots.push(snap.docs.length),
      (err) => receivedErrors.push(err),
    );
    await Promise.resolve();
    expect(receivedErrors).toHaveLength(1);
    expect(() =>
      doubleFaultEvents.emit({
        key: "fmap-standalone-db:double-fault:pmFeatures",
      }),
    ).not.toThrow();
    await Promise.resolve();
    expect(receivedSnapshots).toEqual([1]);
    faultHost.dispose();
  });
});
