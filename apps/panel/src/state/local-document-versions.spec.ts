import { describe, expect, it } from "vitest";
import { createLocalDocumentVersionStore } from "./local-document-versions";

describe("local document version store", () => {
  it("keeps independent document versions and clears only the selected key", () => {
    const store = createLocalDocumentVersionStore();
    const first = { operationId: "session-1", title: "First" };
    const second = { operationId: "session-2", title: "Second" };

    store.set("feat/first", first);
    store.set("feat/second", second);

    expect(store.get("feat/first")).toBe(first);
    expect(store.get("feat/second")).toBe(second);
    expect(store.get("feat/missing")).toBeUndefined();

    store.clear("feat/first");

    expect(store.get("feat/first")).toBeUndefined();
    expect(store.get("feat/second")).toBe(second);
  });

  it("projects only the requested kind into a fresh snapshot", () => {
    const store = createLocalDocumentVersionStore();
    const featureVersion = { operationId: "session-1", title: "Feature" };
    const ideaVersion = { operationId: "session-2", title: "Idea" };
    const similarlyPrefixedVersion = {
      operationId: "session-3",
      title: "Other kind",
    };

    store.set("feat/export", featureVersion);
    store.set("idea/export", ideaVersion);
    store.set("feature/export", similarlyPrefixedVersion);

    const snapshot = store.snapshotForKind("feat");

    expect(snapshot).toEqual({ export: featureVersion });
    expect(snapshot).not.toBe(store.snapshotForKind("feat"));
    expect(snapshot.export).toBe(featureVersion);
    expect(store.snapshotForKind("idea")).toEqual({ export: ideaVersion });
  });

  it("preserves deletion tombstones in collection snapshots", () => {
    const store = createLocalDocumentVersionStore();
    const tombstone = {
      _deleted: true,
      operationId: "session-1",
    };

    store.set("feat/deleted", tombstone);

    expect(store.snapshotForKind("feat")).toEqual({ deleted: tombstone });
  });

  it("safely projects prototype-like document IDs", () => {
    const store = createLocalDocumentVersionStore();
    const version = { operationId: "session-1", title: "Prototype" };

    store.set("feat/__proto__", version);

    const snapshot = store.snapshotForKind("feat");

    expect(Object.hasOwn(snapshot, "__proto__")).toBe(true);
    expect(snapshot["__proto__"]).toBe(version);
  });

  it("clears all acknowledged bodies when the host changes", () => {
    const store = createLocalDocumentVersionStore();
    store.set("feat/export", { operationId: "session-1" });
    store.set("idea/notes", { operationId: "session-2" });

    store.clearAll();

    expect(store.get("feat/export")).toBeUndefined();
    expect(store.get("idea/notes")).toBeUndefined();
    expect(store.snapshotForKind("feat")).toEqual({});
  });

  it("isolates independent panel instances", () => {
    const first = createLocalDocumentVersionStore();
    const second = createLocalDocumentVersionStore();
    first.set("feat/export", { operationId: "session-1" });

    expect(second.get("feat/export")).toBeUndefined();
  });
});
