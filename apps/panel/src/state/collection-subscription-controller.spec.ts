import { describe, expect, it, vi } from "vitest";
import type {
  CollectionPort,
  CollectionSnapshot,
  DatabasePort,
} from "../platform/hosts/ports";
import { createCollectionSubscriptionController } from "./collection-subscription-controller";

function snapshot(
  metadata: { fromCache?: boolean; hasPendingWrites?: boolean } = {},
): CollectionSnapshot {
  return { docs: [], metadata };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function collection(
  options: {
    get?: () => Promise<CollectionSnapshot>;
  } = {},
) {
  let next: ((value: CollectionSnapshot) => void) | undefined;
  let error: ((value: unknown) => void) | undefined;
  const unsubscribe = vi.fn();
  const port: CollectionPort = {
    doc: () => ({
      set: async () => undefined,
      delete: async () => undefined,
    }),
    ...(options.get ? { get: options.get } : {}),
    onSnapshot: vi.fn((onNext, onError) => {
      next = onNext;
      error = onError;
      return unsubscribe;
    }),
  };
  return {
    port,
    unsubscribe,
    emit(value: CollectionSnapshot) {
      next?.(value);
    },
    fail(value: unknown) {
      error?.(value);
    },
  };
}

function createHarness(database: DatabasePort) {
  let currentDatabase: DatabasePort | null = database;
  let pending = false;
  let sequence = 0;
  let scheduledRefresh: (() => void) | undefined;
  const cancelScheduledRefresh = vi.fn(() => {
    scheduledRefresh = undefined;
  });
  const applySnapshot =
    vi.fn<(kind: string, value: CollectionSnapshot) => void>();
  const reportReadError = vi.fn<(error: unknown) => void>();
  const scheduleRefresh = vi.fn<
    (callback: () => void, delayMs: number) => (() => void) | void
  >((callback) => {
    scheduledRefresh = callback;
    return cancelScheduledRefresh;
  });
  const subscribe = createCollectionSubscriptionController({
    isCurrentDatabase: (value) => currentDatabase === value,
    isPending: () => pending,
    currentOperationSequence: () => sequence,
    applySnapshot,
    reportReadError,
    scheduleRefresh,
  });

  return {
    subscribe,
    applySnapshot,
    reportReadError,
    scheduleRefresh,
    cancelScheduledRefresh,
    setCurrentDatabase(value: DatabasePort | null) {
      currentDatabase = value;
    },
    setPending(value: boolean) {
      pending = value;
    },
    advanceOperation() {
      sequence += 1;
    },
    async runScheduledRefresh() {
      const callback = scheduledRefresh;
      scheduledRefresh = undefined;
      await callback?.();
    },
  };
}

describe("collection subscription controller", () => {
  it("uses live subscriptions for owners and editors", () => {
    const features = collection({ get: vi.fn(async () => snapshot()) });
    const decisions = collection({ get: vi.fn(async () => snapshot()) });
    const database: DatabasePort = {
      collection: vi.fn((name) =>
        name === "pmFeatures" ? features.port : decisions.port,
      ),
    };
    const harness = createHarness(database);

    harness.subscribe(
      database,
      ["feat", "dec"],
      {
        feat: "pmFeatures",
        dec: "pmDecisions",
      },
      true,
    );

    expect(features.port.onSnapshot).toHaveBeenCalledTimes(1);
    expect(decisions.port.onSnapshot).toHaveBeenCalledTimes(1);
    expect(features.port.get).not.toHaveBeenCalled();
    expect(decisions.port.get).not.toHaveBeenCalled();

    features.emit(snapshot());
    expect(harness.applySnapshot).toHaveBeenCalledWith("feat", snapshot());
    const readError = new Error("subscription failed");
    features.fail(readError);
    expect(harness.reportReadError).toHaveBeenCalledWith(readError);
    expect(harness.scheduleRefresh).not.toHaveBeenCalled();
  });

  it("ignores live snapshots and errors after the database changes", () => {
    const features = collection();
    const database: DatabasePort = { collection: () => features.port };
    const replacement: DatabasePort = { collection: () => features.port };
    const harness = createHarness(database);
    const staleError = new Error("stale subscription");

    harness.subscribe(database, ["feat"], { feat: "pmFeatures" }, true);
    harness.setCurrentDatabase(replacement);
    features.emit(snapshot());
    features.fail(staleError);

    expect(harness.applySnapshot).not.toHaveBeenCalled();
    expect(harness.reportReadError).not.toHaveBeenCalled();
  });

  it("releases live subscriptions and ignores events after disposal", () => {
    const features = collection();
    const database: DatabasePort = { collection: () => features.port };
    const harness = createHarness(database);
    const dispose = harness.subscribe(
      database,
      ["feat"],
      { feat: "pmFeatures" },
      true,
    );

    features.emit(snapshot());
    expect(harness.applySnapshot).toHaveBeenCalledOnce();

    dispose();
    dispose();
    expect(features.unsubscribe).toHaveBeenCalledOnce();
    features.emit(snapshot());
    features.fail(new Error("late listener error"));

    expect(harness.applySnapshot).toHaveBeenCalledOnce();
    expect(harness.reportReadError).not.toHaveBeenCalled();
  });

  it("serializes guest reads and schedules the next poll after all collections", async () => {
    const firstRead = deferred<CollectionSnapshot>();
    const first = collection({ get: vi.fn(() => firstRead.promise) });
    const second = collection({ get: vi.fn(async () => snapshot()) });
    const database: DatabasePort = {
      collection: vi.fn((name) =>
        name === "pmFeatures" ? first.port : second.port,
      ),
    };
    const harness = createHarness(database);

    const dispose = harness.subscribe(
      database,
      ["feat", "dec"],
      {
        feat: "pmFeatures",
        dec: "pmDecisions",
      },
      null,
    );

    expect(first.port.get).toHaveBeenCalledTimes(1);
    expect(second.port.get).not.toHaveBeenCalled();

    const firstSnapshot = snapshot();
    firstRead.resolve(firstSnapshot);
    await vi.waitFor(() => expect(second.port.get).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledWith(
        expect.any(Function),
        5000,
      ),
    );

    expect(harness.applySnapshot).toHaveBeenNthCalledWith(
      1,
      "feat",
      firstSnapshot,
    );
    expect(harness.applySnapshot).toHaveBeenNthCalledWith(
      2,
      "dec",
      expect.any(Object),
    );

    await harness.runScheduledRefresh();
    await vi.waitFor(() => expect(first.port.get).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledTimes(2),
    );
    dispose();
    await harness.runScheduledRefresh();
    expect(first.port.get).toHaveBeenCalledTimes(2);
    expect(second.port.get).toHaveBeenCalledTimes(2);
  });

  it("cancels the scheduled guest poll when disposed", async () => {
    const guest = collection({ get: vi.fn(async () => snapshot()) });
    const database: DatabasePort = { collection: () => guest.port };
    const harness = createHarness(database);

    const dispose = harness.subscribe(
      database,
      ["feat"],
      { feat: "pmFeatures" },
      null,
    );
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledOnce(),
    );

    dispose();

    expect(harness.cancelScheduledRefresh).toHaveBeenCalledOnce();
    await harness.runScheduledRefresh();
    expect(guest.port.get).toHaveBeenCalledTimes(1);
  });

  it("ignores an in-flight guest read after disposal", async () => {
    const read = deferred<CollectionSnapshot>();
    const guest = collection({ get: vi.fn(() => read.promise) });
    const database: DatabasePort = { collection: () => guest.port };
    const harness = createHarness(database);

    const dispose = harness.subscribe(
      database,
      ["feat"],
      { feat: "pmFeatures" },
      null,
    );
    expect(guest.port.get).toHaveBeenCalledOnce();

    dispose();
    read.resolve(snapshot());
    await Promise.resolve();

    expect(harness.applySnapshot).not.toHaveBeenCalled();
    expect(harness.reportReadError).not.toHaveBeenCalled();
    expect(harness.scheduleRefresh).not.toHaveBeenCalled();
  });

  it("rejects guest snapshots after a write, operation change, or unconfirmed read", async () => {
    const firstRead = deferred<CollectionSnapshot>();
    const secondRead = deferred<CollectionSnapshot>();
    const thirdRead = deferred<CollectionSnapshot>();
    const fourthRead = deferred<CollectionSnapshot>();
    const reads = [firstRead, secondRead, thirdRead, fourthRead];
    const guest = collection({
      get: vi.fn(() => reads.shift()!.promise),
    });
    const database: DatabasePort = { collection: () => guest.port };
    const harness = createHarness(database);

    harness.subscribe(database, ["feat"], { feat: "pmFeatures" }, null);
    harness.setPending(true);
    firstRead.resolve(snapshot());
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledTimes(1),
    );
    expect(harness.applySnapshot).not.toHaveBeenCalled();

    harness.setPending(false);
    harness.runScheduledRefresh();
    await vi.waitFor(() => expect(guest.port.get).toHaveBeenCalledTimes(2));
    harness.advanceOperation();
    secondRead.resolve(snapshot());
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledTimes(2),
    );
    expect(harness.applySnapshot).not.toHaveBeenCalled();

    harness.runScheduledRefresh();
    await vi.waitFor(() => expect(guest.port.get).toHaveBeenCalledTimes(3));
    thirdRead.resolve(snapshot({ fromCache: true }));
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledTimes(3),
    );
    expect(harness.applySnapshot).not.toHaveBeenCalled();

    harness.runScheduledRefresh();
    await vi.waitFor(() => expect(guest.port.get).toHaveBeenCalledTimes(4));
    fourthRead.resolve(snapshot({ hasPendingWrites: true }));
    await vi.waitFor(() =>
      expect(harness.scheduleRefresh).toHaveBeenCalledTimes(4),
    );
    expect(harness.applySnapshot).not.toHaveBeenCalled();
  });

  it("stops polling and suppresses read errors after the database changes", async () => {
    const read = deferred<CollectionSnapshot>();
    const guest = collection({ get: vi.fn(() => read.promise) });
    const database: DatabasePort = { collection: () => guest.port };
    const replacement: DatabasePort = { collection: () => guest.port };
    const harness = createHarness(database);

    harness.subscribe(database, ["feat"], { feat: "pmFeatures" }, null);
    harness.setCurrentDatabase(replacement);
    read.resolve(snapshot());
    await Promise.resolve();

    expect(harness.applySnapshot).not.toHaveBeenCalled();
    expect(harness.scheduleRefresh).not.toHaveBeenCalled();

    const rejected = collection({
      get: vi.fn().mockRejectedValue(new Error("offline")),
    });
    const failingDatabase: DatabasePort = { collection: () => rejected.port };
    harness.setCurrentDatabase(failingDatabase);
    harness.subscribe(failingDatabase, ["feat"], { feat: "pmFeatures" }, null);
    harness.setCurrentDatabase(replacement);
    await vi.waitFor(() => expect(rejected.port.get).toHaveBeenCalledTimes(1));
    await Promise.resolve();

    expect(harness.reportReadError).not.toHaveBeenCalled();
  });

  it("reports guest read errors while the database is still current", async () => {
    const readError = new Error("offline");
    const guest = collection({ get: vi.fn().mockRejectedValue(readError) });
    const database: DatabasePort = { collection: () => guest.port };
    const harness = createHarness(database);

    harness.subscribe(database, ["feat"], { feat: "pmFeatures" }, null);
    await vi.waitFor(() =>
      expect(harness.reportReadError).toHaveBeenCalledWith(readError),
    );
    expect(harness.scheduleRefresh).toHaveBeenCalledTimes(1);
  });
});
