import { describe, expect, it } from "vitest";
import { createDocumentWriteFailureStore } from "./document-write-failures";

const firstFailure = {
  operationId: "op-1",
  patch: { priority: "must" },
  sequence: 1,
  deleted: false,
  message: "Not saved",
};

const secondFailure = {
  operationId: "op-2",
  patch: { phase: "mvp" },
  sequence: 2,
  deleted: false,
  message: "Storage is full",
};

describe("document write failure state", () => {
  it("keeps independent immutable failure lists per document", () => {
    const store = createDocumentWriteFailureStore();

    store.getState().setDocumentFailures("feat/export", [firstFailure]);
    store.getState().setDocumentFailures("feat/import", [secondFailure]);

    expect(store.getState().documentKeys()).toEqual([
      "feat/export",
      "feat/import",
    ]);
    expect(store.getState().getDocumentFailures("feat/export")).toEqual([
      firstFailure,
    ]);
    expect(store.getState().getDocumentFailures("feat/import")).toEqual([
      secondFailure,
    ]);
    expect(
      Object.isFrozen(store.getState().getDocumentFailures("feat/export")),
    ).toBe(true);
  });

  it("removes a document when its last failure is cleared", () => {
    const store = createDocumentWriteFailureStore();
    store.getState().setDocumentFailures("feat/export", [firstFailure]);

    store.getState().setDocumentFailures("feat/export", []);

    expect(store.getState().documentKeys()).toEqual([]);
    expect(store.getState().getDocumentFailures("feat/export")).toEqual([]);
  });

  it("does not notify subscribers when clearing an absent document", () => {
    const store = createDocumentWriteFailureStore();
    const changes: number[] = [];
    store.subscribe((state) => changes.push(state.byDocument.size));

    store.getState().setDocumentFailures("feat/missing", []);

    expect(changes).toEqual([]);
  });

  it("clears failures from the previous host", () => {
    const store = createDocumentWriteFailureStore();
    store.getState().setDocumentFailures("feat/export", [firstFailure]);
    store.getState().setDocumentFailures("idea/notes", [secondFailure]);

    store.getState().clearAll();

    expect(store.getState().documentKeys()).toEqual([]);
    expect(store.getState().getDocumentFailures("feat/export")).toEqual([]);
    expect(store.getState().getDocumentFailures("idea/notes")).toEqual([]);
  });

  it("isolates independent panel instances", () => {
    const first = createDocumentWriteFailureStore();
    const second = createDocumentWriteFailureStore();

    first.getState().setDocumentFailures("feat/export", [firstFailure]);

    expect(first.getState().documentKeys()).toEqual(["feat/export"]);
    expect(second.getState().documentKeys()).toEqual([]);
  });
});
