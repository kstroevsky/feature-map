import { describe, expect, it } from "vitest";
import type { DocumentOperation } from "../../../../packages/core/src/persistence/document-operation";
import { createPendingWriteQueue } from "./pending-writes";

function operation(operationId: string): DocumentOperation {
  return {
    body: { operationId },
    patch: { priority: "must" },
    prev: null,
    existed: false,
    remove: false,
    by: "user-1",
    at: "2026-12-09T12:00:00.000Z",
    operationId,
    serverDocVersion: 0,
  };
}

describe("pending document writes", () => {
  it("keeps FIFO order independently for each document", () => {
    const queue = createPendingWriteQueue();
    const first = operation("first");
    const second = operation("second");
    const other = operation("other");

    queue.enqueue("feat/export", first);
    queue.enqueue("feat/export", second);
    queue.enqueue("dec/security", other);

    expect(queue.get("feat/export")).toEqual([first, second]);
    expect(queue.get("dec/security")).toEqual([other]);
    expect(queue.keys()).toEqual(["feat/export", "dec/security"]);
    expect(Object.isFrozen(queue.get("feat/export"))).toBe(true);
  });

  it("shifts one operation and removes an empty document queue", () => {
    const queue = createPendingWriteQueue();
    const first = operation("first");
    const second = operation("second");
    queue.enqueue("feat/export", first);
    queue.enqueue("feat/export", second);

    expect(queue.shift("feat/export")).toBe(first);
    expect(queue.get("feat/export")).toEqual([second]);
    expect(queue.shift("feat/export")).toBe(second);
    expect(queue.has("feat/export")).toBe(false);
    expect(queue.get("feat/export")).toBeUndefined();
    expect(queue.shift("feat/export")).toBeUndefined();
  });

  it("takes and clears all queued dependents", () => {
    const queue = createPendingWriteQueue();
    const entries = [operation("first"), operation("second")];
    entries.forEach((entry) => queue.enqueue("feat/export", entry));

    expect(queue.take("feat/export")).toEqual(entries);
    expect(queue.has("feat/export")).toBe(false);
    expect(queue.take("feat/export")).toEqual([]);
  });

  it("updates rebased entries without changing their identity or order", () => {
    const queue = createPendingWriteQueue();
    const first = operation("first");
    const second = operation("second");
    queue.enqueue("feat/export", first);
    queue.enqueue("feat/export", second);
    const previousSnapshot = queue.get("feat/export");

    expect(
      queue.update("feat/export", first, {
        body: { priority: "should", operationId: "first" },
        serverDocVersion: 3,
      }),
    ).toBe(first);

    expect(first.body).toEqual({ priority: "should", operationId: "first" });
    expect(first.serverDocVersion).toBe(3);
    expect(queue.get("feat/export")?.[0]).toBe(first);
    expect(queue.get("feat/export")?.[1]).toBe(second);
    expect(queue.get("feat/export")).not.toBe(previousSnapshot);
  });

  it("ignores a rebase for an operation that has left the queue", () => {
    const queue = createPendingWriteQueue();
    const entry = operation("settled");
    queue.enqueue("feat/export", entry);
    queue.shift("feat/export");

    expect(
      queue.update("feat/export", entry, {
        body: { operationId: "stale-rebase" },
      }),
    ).toBeUndefined();
    expect(queue.has("feat/export")).toBe(false);
    expect(entry.body).toEqual({ operationId: "settled" });
  });

  it("clears every document queue when the host changes", () => {
    const queue = createPendingWriteQueue();
    queue.enqueue("feat/export", operation("first"));
    queue.enqueue("idea/notes", operation("second"));

    queue.clearAll();

    expect(queue.keys()).toEqual([]);
    expect(queue.has("feat/export")).toBe(false);
    expect(queue.has("idea/notes")).toBe(false);
  });

  it("isolates pending writes between panel instances", () => {
    const first = createPendingWriteQueue();
    const second = createPendingWriteQueue();
    first.enqueue("feat/export", operation("first"));

    expect(first.has("feat/export")).toBe(true);
    expect(second.has("feat/export")).toBe(false);
  });
});
