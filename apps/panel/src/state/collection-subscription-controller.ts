import type { CollectionSnapshot, DatabasePort } from "../platform/hosts/ports";

export interface CollectionSubscriptionControllerDependencies {
  isCurrentDatabase(database: DatabasePort): boolean;
  isPending(): boolean;
  currentOperationSequence(): number;
  applySnapshot(kind: string, snapshot: CollectionSnapshot): void;
  reportReadError(error: unknown): void;
  scheduleRefresh?(callback: () => void, delayMs: number): (() => void) | void;
}

const GUEST_POLL_INTERVAL_MS = 5000;

/** Subscribe to live collections or serially poll invited viewers' collections. */
export function createCollectionSubscriptionController(
  dependencies: CollectionSubscriptionControllerDependencies,
): (
  database: DatabasePort,
  kinds: readonly string[],
  collectionNames: Readonly<Record<string, string>>,
  permission: boolean | null,
) => () => void {
  const scheduleRefresh =
    dependencies.scheduleRefresh ??
    ((callback: () => void, delayMs: number) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    });

  return function subscribeCollections(
    database,
    kinds,
    collectionNames,
    permission,
  ) {
    const guestReads: Array<() => Promise<void>> = [];
    const unsubscribe: Array<() => void> = [];
    let disposed = false;
    let cancelScheduledRefresh: (() => void) | null = null;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      cancelScheduledRefresh?.();
      cancelScheduledRefresh = null;
      unsubscribe.forEach((stop) => {
        try {
          stop();
        } catch {
          // A failed host cleanup must not prevent the remaining listeners closing.
        }
      });
    };

    try {
      kinds.forEach((kind) => {
        const collectionName = collectionNames[kind];
        if (!collectionName) {
          throw new Error(`No database collection configured for ${kind}`);
        }
        const collection = database.collection(collectionName);
        const getCollection = collection.get;
        const applySnapshot = (snapshot: CollectionSnapshot) => {
          if (!disposed && dependencies.isCurrentDatabase(database)) {
            dependencies.applySnapshot(kind, snapshot);
          }
        };
        const reportReadError = (error: unknown) => {
          if (!disposed && dependencies.isCurrentDatabase(database)) {
            dependencies.reportReadError(error);
          }
        };

        if (permission === null && typeof getCollection === "function") {
          guestReads.push(async () => {
            if (disposed || dependencies.isPending()) return;
            const operation = dependencies.currentOperationSequence();

            try {
              const snapshot = await getCollection.call(collection);
              if (
                snapshot &&
                !disposed &&
                dependencies.isCurrentDatabase(database) &&
                !dependencies.isPending() &&
                dependencies.currentOperationSequence() === operation &&
                !snapshot.metadata?.fromCache &&
                !snapshot.metadata?.hasPendingWrites
              ) {
                dependencies.applySnapshot(kind, snapshot);
              }
            } catch (error) {
              reportReadError(error);
            }
          });
        } else {
          const stop = collection.onSnapshot(applySnapshot, reportReadError);
          if (typeof stop === "function") unsubscribe.push(stop as () => void);
        }
      });
    } catch (error) {
      dispose();
      throw error;
    }

    if (!guestReads.length) return dispose;

    const refreshGuestCollections = async () => {
      for (const read of guestReads) {
        if (disposed || !dependencies.isCurrentDatabase(database)) return;
        await read();
      }
      if (!disposed && dependencies.isCurrentDatabase(database)) {
        cancelScheduledRefresh =
          scheduleRefresh(() => {
            cancelScheduledRefresh = null;
            void refreshGuestCollections();
          }, GUEST_POLL_INTERVAL_MS) || null;
      }
    };

    void refreshGuestCollections();
    return dispose;
  };
}
