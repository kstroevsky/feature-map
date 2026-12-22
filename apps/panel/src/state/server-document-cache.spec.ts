import { describe, expect, it } from "vitest";
import { createServerDocumentCacheStore } from "./server-document-cache";

describe("server document cache store", () => {
  it("keeps document snapshots isolated by kind and preserves body identity", () => {
    const store = createServerDocumentCacheStore();
    const feature = { title: "Feature" };
    const idea = { title: "Idea" };
    const features = { first: feature };

    store.setDocumentsForKind("feat", features);
    store.setDocumentsForKind("idea", { first: idea });

    expect(store.getDocument("feat", "first")).toBe(feature);
    expect(store.getDocument("idea", "first")).toBe(idea);
    expect(store.getDocumentsForKind("feat")).toBe(features);
    expect(store.getDocument("feat", "missing")).toBeUndefined();
  });

  it("replaces a kind snapshot without changing another kind", () => {
    const store = createServerDocumentCacheStore();
    const previous = { title: "Previous" };
    const current = { title: "Current" };
    const ideas = { item: { title: "Idea" } };

    store.setDocumentsForKind("feat", { item: previous });
    store.setDocumentsForKind("idea", ideas);
    store.setDocumentsForKind("feat", { item: current });

    expect(store.getDocument("feat", "item")).toBe(current);
    expect(store.getDocumentsForKind("idea")).toBe(ideas);

    store.setDocumentsForKind("feat", {});

    expect(store.getDocument("feat", "item")).toBeUndefined();
    expect(store.getDocument("idea", "item")).toBe(ideas.item);
  });

  it("keeps server revisions independent for each document", () => {
    const store = createServerDocumentCacheStore();

    expect(store.getVersion("feat/one")).toBeUndefined();
    store.setVersion("feat/one", 3);
    store.setVersion("feat/two", 7);

    expect(store.getVersion("feat/one")).toBe(3);
    expect(store.getVersion("feat/two")).toBe(7);
  });

  it("clears server documents and revisions when the host changes", () => {
    const store = createServerDocumentCacheStore();
    store.setDocumentsForKind("feat", { item: { title: "Feature" } });
    store.setVersion("feat/item", 3);

    store.clearAll();

    expect(store.getDocument("feat", "item")).toBeUndefined();
    expect(store.getDocumentsForKind("feat")).toEqual({});
    expect(store.getVersion("feat/item")).toBeUndefined();
  });

  it("projects only the requested kind and safely handles prototype-like IDs", () => {
    const store = createServerDocumentCacheStore();

    store.setVersion("feat/export", 2);
    store.setVersion("idea/export", 4);
    store.setVersion("feature/export", 6);
    store.setVersion("feat/__proto__", 8);

    const versions = store.versionsForKind("feat");

    expect(versions).toEqual(
      Object.fromEntries([
        ["export", 2],
        ["__proto__", 8],
      ]),
    );
    expect(Object.hasOwn(versions, "__proto__")).toBe(true);
    expect(versions["__proto__"]).toBe(8);
  });

  it("isolates independent panel instances", () => {
    const first = createServerDocumentCacheStore();
    const second = createServerDocumentCacheStore();

    first.setDocumentsForKind("feat", { item: { title: "Feature" } });
    first.setVersion("feat/item", 1);

    expect(second.getDocument("feat", "item")).toBeUndefined();
    expect(second.getVersion("feat/item")).toBeUndefined();
  });
});
