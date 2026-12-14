import { describe, expect, it } from "vitest";
import { createRecentDocumentWriteStore } from "./recent-document-writes";

describe("recent document write store", () => {
  it("records independent immutable stamps per document", () => {
    const store = createRecentDocumentWriteStore();
    const write = {
      at: "2026-12-12T08:00:00.000Z",
      operationId: "session-1",
      by: "user-1",
    };

    store.record("feat/export", write);
    store.record("idea/export", {
      at: "2026-12-12T08:01:00.000Z",
      operationId: "session-2",
      by: null,
    });

    const recorded = store.get("feat/export");
    expect(recorded).toEqual(write);
    expect(recorded).not.toBe(write);
    expect(Object.isFrozen(recorded)).toBe(true);
    expect(store.get("idea/export")?.operationId).toBe("session-2");
    expect(store.get("feat/missing")).toBeUndefined();
  });

  it("does not clear a newer write when an older operation settles", () => {
    const store = createRecentDocumentWriteStore();
    store.record("feat/export", {
      at: "2026-12-12T08:00:00.000Z",
      operationId: "session-1",
      by: "user-1",
    });
    store.record("feat/export", {
      at: "2026-12-12T08:01:00.000Z",
      operationId: "session-2",
      by: "user-1",
    });

    expect(store.clearIfCurrent("feat/export", "session-1")).toBe(false);
    expect(store.get("feat/export")?.operationId).toBe("session-2");
    expect(store.clearIfCurrent("feat/export", "session-2")).toBe(true);
    expect(store.get("feat/export")).toBeUndefined();
    expect(store.clearIfCurrent("feat/export", "session-2")).toBe(false);
  });

  it("restores the previous local write only when the failed operation is current", () => {
    const store = createRecentDocumentWriteStore();
    const previous = {
      at: "2026-12-12T08:00:00.000Z",
      operationId: "session-1",
      by: "user-1",
    };
    store.record("feat/export", {
      at: "2026-12-12T08:01:00.000Z",
      operationId: "session-2",
      by: "user-2",
    });

    expect(store.restoreIfCurrent("feat/export", "session-2", previous)).toBe(
      true,
    );
    expect(store.get("feat/export")).toEqual(previous);

    store.record("feat/export", {
      at: "2026-12-12T08:02:00.000Z",
      operationId: "session-3",
      by: "user-3",
    });
    expect(store.restoreIfCurrent("feat/export", "session-2", previous)).toBe(
      false,
    );
    expect(store.get("feat/export")?.operationId).toBe("session-3");
  });

  it("clears the current stamp when rollback has no previous local write", () => {
    const store = createRecentDocumentWriteStore();
    store.record("feat/export", {
      at: "2026-12-12T08:00:00.000Z",
      operationId: "session-1",
      by: null,
    });

    expect(store.restoreIfCurrent("feat/export", "session-1", null)).toBe(true);
    expect(store.get("feat/export")).toBeUndefined();
  });

  it("clears all recent write stamps when the host changes", () => {
    const store = createRecentDocumentWriteStore();
    store.record("feat/export", {
      at: "2026-12-12T08:00:00.000Z",
      operationId: "session-1",
      by: "user-1",
    });
    store.record("idea/notes", {
      at: "2026-12-12T08:01:00.000Z",
      operationId: "session-2",
      by: "user-2",
    });

    store.clearAll();

    expect(store.get("feat/export")).toBeUndefined();
    expect(store.get("idea/notes")).toBeUndefined();
  });

  it("isolates independent panel instances", () => {
    const first = createRecentDocumentWriteStore();
    const second = createRecentDocumentWriteStore();
    first.record("feat/export", {
      at: "2026-12-12T08:00:00.000Z",
      operationId: "session-1",
      by: null,
    });

    expect(second.get("feat/export")).toBeUndefined();
  });
});
