import { describe, expect, it } from "vitest";
import { createDocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";

describe("document snapshot refresh store", () => {
  it("tracks pending and requested refreshes independently per document", () => {
    const store = createDocumentSnapshotRefreshStore();

    store.markPending("feat/one");
    store.markRequested("feat/one");
    store.markPending("idea/one");

    expect(store.isPending("feat/one")).toBe(true);
    expect(store.isRequested("feat/one")).toBe(true);
    expect(store.isPending("idea/one")).toBe(true);
    expect(store.isRequested("idea/one")).toBe(false);

    store.clearPending("feat/one");
    store.clearRequested("feat/one");

    expect(store.isPending("feat/one")).toBe(false);
    expect(store.isRequested("feat/one")).toBe(false);
    expect(store.isPending("idea/one")).toBe(true);
  });

  it("retains the active refresh promise and only clears the current one", () => {
    const store = createDocumentSnapshotRefreshStore();
    const previous = Promise.resolve(true);
    const current = Promise.resolve(false);

    store.setInFlight("feat/one", previous);
    expect(store.getInFlight("feat/one")).toBe(previous);

    store.setInFlight("feat/one", current);

    expect(store.clearInFlightIfCurrent("feat/one", previous)).toBe(false);
    expect(store.getInFlight("feat/one")).toBe(current);
    expect(store.clearInFlightIfCurrent("feat/one", current)).toBe(true);
    expect(store.getInFlight("feat/one")).toBeUndefined();
  });

  it("projects in-flight document IDs for the exact kind prefix", () => {
    const store = createDocumentSnapshotRefreshStore();

    store.setInFlight("feat/one", Promise.resolve(true));
    store.setInFlight("feat/two", Promise.resolve(true));
    store.setInFlight("idea/one", Promise.resolve(true));
    store.setInFlight("feature/one", Promise.resolve(true));

    expect(store.inFlightDocumentIdsForKind("feat")).toEqual(["one", "two"]);
    expect(store.inFlightDocumentIdsForKind("idea")).toEqual(["one"]);
  });

  it("clears pending, requested, and in-flight refreshes when the host changes", () => {
    const store = createDocumentSnapshotRefreshStore();
    store.markPending("feat/one");
    store.markRequested("feat/one");
    store.setInFlight("feat/one", Promise.resolve(true));

    store.clearAll();

    expect(store.isPending("feat/one")).toBe(false);
    expect(store.isRequested("feat/one")).toBe(false);
    expect(store.getInFlight("feat/one")).toBeUndefined();
    expect(store.inFlightDocumentIdsForKind("feat")).toEqual([]);
  });

  it("isolates independent panel instances", () => {
    const first = createDocumentSnapshotRefreshStore();
    const second = createDocumentSnapshotRefreshStore();
    const refresh = Promise.resolve(true);

    first.markPending("feat/one");
    first.markRequested("feat/one");
    first.setInFlight("feat/one", refresh);

    expect(second.isPending("feat/one")).toBe(false);
    expect(second.isRequested("feat/one")).toBe(false);
    expect(second.getInFlight("feat/one")).toBeUndefined();
  });
});
