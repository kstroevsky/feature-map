export interface DocumentSnapshotRefreshStore {
  clearAll(): void;
  isPending(key: string): boolean;
  markPending(key: string): void;
  clearPending(key: string): void;
  isRequested(key: string): boolean;
  markRequested(key: string): void;
  clearRequested(key: string): void;
  getInFlight(key: string): Promise<boolean> | undefined;
  setInFlight(key: string, refresh: Promise<boolean>): void;
  clearInFlightIfCurrent(key: string, refresh: Promise<boolean>): boolean;
  inFlightDocumentIdsForKind(kind: string): string[];
}

/** Track pending, requested, and active canonical snapshot refreshes per document. */
export function createDocumentSnapshotRefreshStore(): DocumentSnapshotRefreshStore {
  const pending = new Set<string>();
  const requested = new Set<string>();
  const inFlight = new Map<string, Promise<boolean>>();

  return {
    clearAll() {
      pending.clear();
      requested.clear();
      inFlight.clear();
    },
    isPending(key) {
      return pending.has(key);
    },
    markPending(key) {
      pending.add(key);
    },
    clearPending(key) {
      pending.delete(key);
    },
    isRequested(key) {
      return requested.has(key);
    },
    markRequested(key) {
      requested.add(key);
    },
    clearRequested(key) {
      requested.delete(key);
    },
    getInFlight(key) {
      return inFlight.get(key);
    },
    setInFlight(key, refresh) {
      inFlight.set(key, refresh);
    },
    clearInFlightIfCurrent(key, refresh) {
      if (inFlight.get(key) !== refresh) return false;
      return inFlight.delete(key);
    },
    inFlightDocumentIdsForKind(kind) {
      const prefix = `${kind}/`;
      return [...inFlight.keys()]
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length));
    },
  };
}
