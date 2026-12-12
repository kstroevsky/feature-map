export interface DocumentOperationVersion {
  operationId?: unknown;
}

export interface DocumentOperationStamp {
  operationId: string;
  sequence: number;
}

export interface DocumentOperationCrypto {
  getRandomValues(bytes: Uint8Array): Uint8Array;
}

export interface DocumentOperationClockOptions {
  crypto?: DocumentOperationCrypto | null;
  now?: () => number;
  random?: () => number;
}

export interface DocumentOperationClock {
  readonly sessionId: string;
  currentSequence(): number;
  nextOperation(): DocumentOperationStamp;
  sameSessionVersion(
    a: DocumentOperationVersion | null | undefined,
    b: DocumentOperationVersion | null | undefined,
  ): boolean;
}

function createSessionId(options: DocumentOperationClockOptions): string {
  try {
    const cryptoSource =
      options.crypto === undefined ? globalThis.crypto : options.crypto;
    if (cryptoSource && typeof cryptoSource.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      cryptoSource.getRandomValues(bytes);
      return Array.from(bytes)
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Use the local fallback below when secure randomness is unavailable.
  }

  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  return `${now().toString(36)}-${random().toString(36).slice(2)}`;
}

/** Generate session-scoped write IDs and expose their shared invalidation sequence. */
export function createDocumentOperationClock(
  options: DocumentOperationClockOptions = {},
): DocumentOperationClock {
  const sessionId = createSessionId(options);
  let sequence = 0;

  return {
    sessionId,
    currentSequence() {
      return sequence;
    },
    nextOperation() {
      sequence += 1;
      return {
        operationId: `${sessionId}-${sequence.toString(36)}`,
        sequence,
      };
    },
    sameSessionVersion(a, b) {
      const prefix = `${sessionId}-`;
      return !!(
        a &&
        b &&
        typeof a.operationId === "string" &&
        a.operationId.indexOf(prefix) === 0 &&
        typeof b.operationId === "string" &&
        b.operationId.indexOf(prefix) === 0
      );
    },
  };
}
