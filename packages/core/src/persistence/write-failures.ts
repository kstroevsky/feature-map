import type { DocumentFields, DocumentOperation } from "./document-operation";

export interface DocumentWriteFailure {
  operationId: string;
  patch: DocumentFields;
  sequence: number;
  deleted: boolean;
  message: string;
}

function sameServerValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

function hasSamePatchValues(
  document: DocumentFields | null | undefined,
  patch: DocumentFields,
): boolean {
  if (!document) return false;
  return Object.keys(patch).every(
    (field) =>
      Object.prototype.hasOwnProperty.call(document, field) &&
      sameServerValue(document[field], patch[field]),
  );
}

function keepUnresolvedWriteFailure(
  failure: DocumentWriteFailure,
  isSuperseded: (field: string) => boolean,
): DocumentWriteFailure | null {
  const patch = Object.fromEntries(
    Object.entries(failure.patch).filter(([field]) => !isSuperseded(field)),
  );
  return Object.keys(patch).length ? { ...failure, patch } : null;
}

/** Remove failures confirmed by a canonical server snapshot. */
export function reconcileDocumentWriteFailures(
  failures: readonly DocumentWriteFailure[],
  saved: DocumentFields | null | undefined,
  previous: DocumentFields | null | undefined,
): DocumentWriteFailure[] {
  const remaining: DocumentWriteFailure[] = [];

  for (const failure of failures) {
    if (
      (saved && saved.operationId === failure.operationId) ||
      (!saved && failure.deleted && previous)
    ) {
      continue;
    }
    if (failure.deleted || !saved) {
      remaining.push(failure);
      continue;
    }

    const unresolved = keepUnresolvedWriteFailure(failure, (field) =>
      hasSamePatchValues(saved, { [field]: failure.patch[field] }),
    );
    if (unresolved) remaining.push(unresolved);
  }

  return remaining;
}

/** Keep only fields that a later document operation has not superseded. */
export function supersedeDocumentWriteFailures(
  failures: readonly DocumentWriteFailure[],
  entry: Pick<DocumentOperation, "remove" | "patch" | "body">,
  confirmedBody = false,
): DocumentWriteFailure[] {
  const remaining: DocumentWriteFailure[] = [];

  for (const failure of failures) {
    // Any later operation on this document supersedes an earlier delete.
    if (failure.deleted || entry.remove) continue;

    const unresolved = keepUnresolvedWriteFailure(
      failure,
      (field) =>
        Object.prototype.hasOwnProperty.call(entry.patch, field) ||
        (confirmedBody &&
          hasSamePatchValues(entry.body, { [field]: failure.patch[field] })),
    );
    if (unresolved) remaining.push(unresolved);
  }

  return remaining;
}
