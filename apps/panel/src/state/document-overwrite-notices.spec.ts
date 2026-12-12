import { describe, expect, it } from "vitest";
import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import type { DocumentWriteFailure } from "../../../../packages/core/src/persistence/write-failures";
import { createDocumentOverwriteNoticePlanner } from "./document-overwrite-notices";
import type { RecentDocumentWrite } from "./recent-document-writes";

const NOW = Date.UTC(2026, 11, 12, 12);
const RECENT_AT = new Date(NOW - 1_000).toISOString();

function createHarness() {
  const recentWrites = new Map<string, RecentDocumentWrite>();
  const pendingKeys = new Set<string>();
  const localVersions = new Map<string, DocumentFields>();
  const writeFailures = new Map<
    string,
    readonly Pick<DocumentWriteFailure, "deleted" | "operationId">[]
  >();

  const plan = createDocumentOverwriteNoticePlanner({
    recentDocumentWrites: {
      get: (key) => recentWrites.get(key),
    },
    pendingWrites: {
      has: (key) => pendingKeys.has(key),
    },
    localVersions: {
      get: (key) => localVersions.get(key),
    },
    getWriteFailures: (key) => writeFailures.get(key) || [],
  });

  function recordRecentWrite(
    key: string,
    overrides: Partial<RecentDocumentWrite> = {},
  ) {
    recentWrites.set(key, {
      at: RECENT_AT,
      operationId: "local-operation",
      by: "user-1",
      ...overrides,
    });
  }

  return {
    plan,
    recordRecentWrite,
    pendingKeys,
    localVersions,
    writeFailures,
  };
}

function document(
  operationId: string,
  by: string | null = "user-2",
): DocumentFields {
  return { operationId, by };
}

describe("document overwrite notice planner", () => {
  it("notifies about another user's recent change and consumes the local write", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");

    expect(
      harness.plan(
        "feature",
        { one: document("remote-operation") },
        {},
        "user-1",
        () => NOW,
      ),
    ).toEqual([
      { type: "clearRecentWrite", key: "feature/one" },
      { type: "changed", id: "one", by: "user-2" },
    ]);
  });

  it("keeps recent-write tracking when the snapshot contains the same operation", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");

    expect(
      harness.plan(
        "feature",
        { one: document("local-operation", "user-1") },
        {},
        "user-1",
        () => NOW,
      ),
    ).toEqual([]);
  });

  it("consumes a changed operation authored by the current user without notifying", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");

    expect(
      harness.plan(
        "feature",
        { one: document("replacement-operation", "user-1") },
        {},
        "user-1",
        () => NOW,
      ),
    ).toEqual([{ type: "clearRecentWrite", key: "feature/one" }]);
  });

  it("expires recent-write tracking after five minutes", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one", {
      at: new Date(NOW - 5 * 60 * 1000 - 1).toISOString(),
    });

    expect(
      harness.plan(
        "feature",
        { one: document("remote-operation") },
        {},
        "user-1",
        () => NOW,
      ),
    ).toEqual([{ type: "clearRecentWrite", key: "feature/one" }]);
  });

  it("leaves recent-write tracking untouched while a write is pending", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");
    harness.pendingKeys.add("feature/one");

    expect(
      harness.plan(
        "feature",
        { one: document("remote-operation") },
        {},
        "user-1",
        () => NOW,
      ),
    ).toEqual([]);
  });

  it("notifies when another user deletes a recently changed record", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");

    expect(
      harness.plan(
        "feature",
        {},
        { one: document("local-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([
      { type: "clearRecentWrite", key: "feature/one" },
      { type: "deleted", id: "one" },
    ]);
  });

  it("does not report a deletion while a write is pending", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");
    harness.pendingKeys.add("feature/one");

    expect(
      harness.plan(
        "feature",
        {},
        { one: document("local-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([]);
  });

  it("does not report a deletion represented by a local tombstone", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");
    harness.localVersions.set("feature/one", { _deleted: true });

    expect(
      harness.plan(
        "feature",
        {},
        { one: document("local-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([]);
  });

  it("consumes a failed local deletion without reporting a remote deletion", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");
    harness.writeFailures.set("feature/one", [
      { deleted: true, operationId: "local-operation" },
    ]);

    expect(
      harness.plan(
        "feature",
        {},
        { one: document("local-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([{ type: "clearRecentWrite", key: "feature/one" }]);
  });

  it("reports a deletion when the recorded failure belongs to another operation", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");
    harness.writeFailures.set("feature/one", [
      { deleted: true, operationId: "different-operation" },
    ]);

    expect(
      harness.plan(
        "feature",
        {},
        { one: document("local-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([
      { type: "clearRecentWrite", key: "feature/one" },
      { type: "deleted", id: "one" },
    ]);
  });

  it("expires a deletion notice after five minutes", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one", {
      at: new Date(NOW - 5 * 60 * 1000 - 1).toISOString(),
    });

    expect(
      harness.plan(
        "feature",
        {},
        { one: document("local-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([{ type: "clearRecentWrite", key: "feature/one" }]);
  });

  it("prefers the present snapshot record over the deletion path", () => {
    const harness = createHarness();
    harness.recordRecentWrite("feature/one");

    expect(
      harness.plan(
        "feature",
        { one: document("local-operation", "user-1") },
        { one: document("previous-operation") },
        "user-1",
        () => NOW,
      ),
    ).toEqual([]);
  });
});
