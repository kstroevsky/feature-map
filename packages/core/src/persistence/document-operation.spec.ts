import { describe, expect, it } from "vitest";
import {
  createDocumentOperation,
  rebaseDocumentOperation,
  rebaseDocumentOperations,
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

  it("rebases queued updates in FIFO order against each preceding result", () => {
    const first = createDocumentOperation(
      { note: "optimistic" },
      { priority: "must" },
      false,
      "u1",
      at,
      "op-6",
      1,
    ).entry;
    const second = createDocumentOperation(
      { priority: "must" },
      { phase: "review" },
      false,
      "u2",
      at,
      "op-7",
      1,
    ).entry;
    const originalFirst = {
      body: { ...first.body },
      prev: first.prev && { ...first.prev },
      patch: { ...first.patch },
    };
    const originalSecond = {
      body: { ...second.body },
      prev: second.prev && { ...second.prev },
      patch: { ...second.patch },
    };
    const saved = { note: "server", owner: "team" };

    const result = rebaseDocumentOperations([first, second], saved, 7);
    const firstStep = result.operations[0]!;
    const secondStep = result.operations[1]!;
    const firstChanges = firstStep.changes;
    const secondChanges = secondStep.changes;

    expect(firstStep.entry).toBe(first);
    expect(secondStep.entry).toBe(second);
    expect(firstChanges).toEqual({
      prev: saved,
      existed: true,
      serverDocVersion: 7,
      body: {
        note: "server",
        owner: "team",
        priority: "must",
        by: "u1",
        at,
        operationId: "op-6",
      },
    });
    expect(secondChanges).toEqual({
      prev: firstChanges.body,
      existed: true,
      serverDocVersion: 7,
      body: {
        ...firstChanges.body,
        phase: "review",
        by: "u2",
        at,
        operationId: "op-7",
      },
    });
    expect(result.finalDocument).toEqual(secondChanges.body);
    expect(first).toMatchObject(originalFirst);
    expect(second).toMatchObject(originalSecond);
  });

  it("uses a deletion as the base for a later queued recreation", () => {
    const deletion = createDocumentOperation(
      { note: "optimistic" },
      {},
      true,
      "u1",
      at,
      "op-8",
      1,
    ).entry;
    const recreation = createDocumentOperation(
      { note: "optimistic", stale: true },
      { note: "recreated" },
      false,
      "u2",
      at,
      "op-9",
      1,
    ).entry;

    const result = rebaseDocumentOperations(
      [deletion, recreation],
      { note: "server", remote: true },
      4,
    );
    const deletionStep = result.operations[0]!;
    const recreationStep = result.operations[1]!;

    expect(deletionStep.changes.body).toEqual({
      _deleted: true,
      by: "u1",
      at,
      operationId: "op-8",
    });
    expect(recreationStep.changes).toEqual({
      prev: null,
      existed: false,
      serverDocVersion: 4,
      body: {
        note: "recreated",
        by: "u2",
        at,
        operationId: "op-9",
      },
    });
    expect(result.finalDocument).toEqual(recreationStep.changes.body);
  });
});
