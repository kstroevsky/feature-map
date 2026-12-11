import { describe, expect, it } from "vitest";
import {
  reconcileDocumentWriteFailures,
  supersedeDocumentWriteFailures,
  type DocumentWriteFailure,
} from "./write-failures";

function failure(
  patch: Record<string, unknown>,
  overrides: Partial<DocumentWriteFailure> = {},
): DocumentWriteFailure {
  return {
    operationId: "op-1",
    patch,
    sequence: 1,
    deleted: false,
    message: "Not saved",
    ...overrides,
  };
}

describe("document write failure reconciliation", () => {
  it("clears a failure when the canonical snapshot confirms its operation", () => {
    const failed = failure({ priority: "must" });
    expect(
      reconcileDocumentWriteFailures(
        [failed],
        { priority: "must", operationId: "op-1" },
        { priority: "could" },
      ),
    ).toEqual([]);
  });

  it("confirms individual fields while retaining the unresolved part of an operation", () => {
    const failed = failure({ priority: "must", phase: "mvp" });
    expect(
      reconcileDocumentWriteFailures(
        [failed],
        { priority: "must", phase: "design" },
        { priority: "could", phase: "design" },
      ),
    ).toEqual([{ ...failed, patch: { phase: "mvp" } }]);
  });

  it("keeps field failures while the document is absent", () => {
    const failed = failure({ priority: "must" });
    expect(reconcileDocumentWriteFailures([failed], null, null)).toEqual([
      failed,
    ]);
  });

  it("clears a failed deletion after a canonical snapshot confirms absence", () => {
    const failed = failure({}, { deleted: true, message: "Not deleted" });
    expect(
      reconcileDocumentWriteFailures([failed], null, { priority: "could" }),
    ).toEqual([]);
    expect(reconcileDocumentWriteFailures([failed], null, null)).toEqual([
      failed,
    ]);
  });

  it("supersedes only fields included in a later operation", () => {
    const failed = failure({ priority: "must", phase: "mvp" });
    expect(
      supersedeDocumentWriteFailures([failed], {
        remove: false,
        patch: { priority: "should" },
        body: { priority: "should", phase: "design" },
      }),
    ).toEqual([{ ...failed, patch: { phase: "mvp" } }]);
  });

  it("uses a confirmed full-document body to supersede unchanged fields", () => {
    const failed = failure({ priority: "must", phase: "mvp" });
    const entry = {
      remove: false,
      patch: { note: "updated" },
      body: { priority: "must", phase: "mvp", note: "updated" },
    };
    expect(supersedeDocumentWriteFailures([failed], entry)).toEqual([failed]);
    expect(supersedeDocumentWriteFailures([failed], entry, true)).toEqual([]);
  });

  it("lets a later deletion supersede all field failures", () => {
    const failed = failure({ priority: "must", phase: "mvp" });
    expect(
      supersedeDocumentWriteFailures([failed], {
        remove: true,
        patch: {},
        body: { _deleted: true },
      }),
    ).toEqual([]);
  });

  it("lets a later document operation supersede an earlier deletion failure", () => {
    const failed = failure({}, { deleted: true, message: "Not deleted" });
    expect(
      supersedeDocumentWriteFailures([failed], {
        remove: false,
        patch: { priority: "must" },
        body: { priority: "must" },
      }),
    ).toEqual([]);
  });

  it("preserves prototype-like patch field names as own properties", () => {
    const patch = Object.fromEntries([
      ["__proto__", "must"],
      ["constructor", "phase"],
      ["toString", "note"],
    ]);
    const failed = failure(patch);
    const remaining = supersedeDocumentWriteFailures([failed], {
      remove: false,
      patch: { constructor: "changed" },
      body: {},
    });
    expect(remaining).toEqual([
      {
        ...failed,
        patch: Object.fromEntries([
          ["__proto__", "must"],
          ["toString", "note"],
        ]),
      },
    ]);
    expect(Object.hasOwn(remaining[0]!.patch, "__proto__")).toBe(true);
  });
});
