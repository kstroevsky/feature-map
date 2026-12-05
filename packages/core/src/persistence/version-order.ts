/** Metadata carried by both current writes and older, partially populated documents. */
export interface DocumentVersion {
  operationId?: unknown;
  at?: unknown;
  by?: unknown;
}

function operationSequence(operationId: unknown, sessionId: string): number {
  const prefix = sessionId + "-";
  if (typeof operationId !== "string" || !operationId.startsWith(prefix)) {
    return 0;
  }
  const suffix = operationId.slice(prefix.length);
  if (!/^[0-9a-z]+$/i.test(suffix)) return 0;
  const sequence = parseInt(suffix, 36);
  return Number.isSafeInteger(sequence) ? sequence : 0;
}

/** Match the legacy snapshot watermark ordering, including same-session counters. */
export function compareDocumentVersions(
  a: DocumentVersion | null | undefined,
  b: DocumentVersion | null | undefined,
  sessionId: string,
): number {
  if (!a) return b ? -1 : 0;
  if (!b) return 1;

  const aSequence = operationSequence(a.operationId, sessionId);
  const bSequence = operationSequence(b.operationId, sessionId);
  if (aSequence && bSequence && aSequence !== bSequence) {
    return aSequence > bSequence ? 1 : -1;
  }

  // Date.parse coerces missing and legacy metadata exactly as in the page.
  const aTime = Date.parse(a.at as string);
  const bTime = Date.parse(b.at as string);
  const aHasTime = Number.isFinite(aTime);
  const bHasTime = Number.isFinite(bTime);
  if (aHasTime && bHasTime && aTime !== bTime) return aTime > bTime ? 1 : -1;
  if (aHasTime !== bHasTime) return aHasTime ? 1 : -1;

  const aOperationId = typeof a.operationId === "string" ? a.operationId : "";
  const bOperationId = typeof b.operationId === "string" ? b.operationId : "";
  if (aOperationId !== bOperationId)
    return aOperationId > bOperationId ? 1 : -1;
  const aBy = a.by == null ? "" : String(a.by);
  const bBy = b.by == null ? "" : String(b.by);
  if (aBy !== bBy) return aBy > bBy ? 1 : -1;
  return 0;
}
