import { describe, expect, it } from "vitest";
import {
  createDocumentOperation,
  rebaseDocumentOperation,
} from "./document-operation";

const at = "2026-12-09T12:00:00.000Z";

describe("document operations", () => {
  it("creates a missing document while preserving its original intent", () => {
    const planned = createDocumentOperation(
      null,
      { priority: "must" },
      false,
      "u1",
      at,
      "op-1",
      0,
    );
    expect(planned.entry.existed).toBe(false);
    expect(planned.entry.prev).toBeNull();
    expect(planned.entry.body).toEqual({
      priority: "must",
      by: "u1",
      at,
      operationId: "op-1",
    });
    expect(planned.fields).toEqual(planned.entry.body);
  });

  it("updates only intended fields and keeps retries stable", () => {
    const current = { priority: "should", note: "remote", by: "u2" };
    const patch = { priority: "must" };
    const planned = createDocumentOperation(
      current,
      patch,
      false,
      "u1",
      at,
      "op-2",
      3,
    );
    expect(planned.entry.prev).toEqual(current);
    expect(planned.entry.body).toMatchObject({
      priority: "must",
      note: "remote",
    });
    expect(planned.fields).toEqual({
      priority: "must",
      by: "u1",
      at,
      operationId: "op-2",
    });
    current.note = "changed after queueing";
    patch.priority = "could";
    expect(planned.fields.priority).toBe("must");
    expect(planned.entry.patch.priority).toBe("must");
  });

  it("rebases queued updates after predecessor failure without changing the original field patch", () => {
    const planned = createDocumentOperation(
      { note: "optimistic" },
      { priority: "must" },
      false,
      "u1",
      at,
      "op-3",
      1,
    );
    const rebased = rebaseDocumentOperation(
      planned.entry,
      { note: "server", newField: true },
      2,
    );
    expect(rebased).toEqual({
      prev: { note: "server", newField: true },
      existed: true,
      serverDocVersion: 2,
      body: {
        note: "server",
        newField: true,
        priority: "must",
        by: "u1",
        at,
        operationId: "op-3",
      },
    });
    expect(planned.fields).toEqual({
      priority: "must",
      by: "u1",
      at,
      operationId: "op-3",
    });
    expect(rebaseDocumentOperation(planned.entry, null, 3).existed).toBe(false);
  });

  it("keeps deletion markers and explicit null field values", () => {
    const deleted = createDocumentOperation(
      { note: "old" },
      {},
      true,
      null,
      at,
      "op-4",
      1,
    );
    expect(deleted.entry.body).toEqual({
      _deleted: true,
      by: null,
      at,
      operationId: "op-4",
    });
    expect(
      rebaseDocumentOperation(deleted.entry, { note: "new" }, 2).body,
    ).toEqual(deleted.entry.body);
    const cleared = createDocumentOperation(
      { note: "old" },
      { note: null },
      false,
      null,
      at,
      "op-5",
      1,
    );
    expect(cleared.fields.note).toBeNull();
  });
});
