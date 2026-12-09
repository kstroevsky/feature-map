export type DocumentFields = Record<string, unknown>;

export interface DocumentOperation {
  body: DocumentFields;
  patch: DocumentFields;
  prev: DocumentFields | null;
  existed: boolean;
  remove: boolean;
  by: string | null;
  at: string;
  operationId: string;
  serverDocVersion: number;
  usedUpdate?: boolean;
}

/** Capture one user intent and the exact fields to send across retries. */
export function createDocumentOperation(
  current: DocumentFields | null,
  patch: DocumentFields,
  remove: boolean,
  by: string | null,
  at: string,
  operationId: string,
  serverDocVersion: number,
): { entry: DocumentOperation; fields: DocumentFields } {
  const fields = { ...patch, by, at, operationId };
  return {
    entry: {
      body: remove
        ? { _deleted: true, by, at, operationId }
        : { ...current, ...fields },
      patch: { ...patch },
      prev: current ? { ...current } : null,
      existed: !!current,
      remove,
      by,
      at,
      operationId,
      serverDocVersion,
    },
    fields,
  };
}

/** Rebase an unsent operation after its preceding write fails. */
export function rebaseDocumentOperation(
  entry: DocumentOperation,
  saved: DocumentFields | null,
  serverDocVersion: number,
): Pick<DocumentOperation, "prev" | "body" | "existed" | "serverDocVersion"> {
  return {
    prev: saved ? { ...saved } : null,
    existed: !!saved,
    serverDocVersion,
    body: entry.remove
      ? {
          _deleted: true,
          by: entry.by,
          at: entry.at,
          operationId: entry.operationId,
        }
      : {
          ...saved,
          ...entry.patch,
          by: entry.by,
          at: entry.at,
          operationId: entry.operationId,
        },
  };
}
