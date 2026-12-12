import type { CollectionSnapshot, DatabasePort } from "../platform/hosts/ports";

export interface CollectionSubscriptionControllerDependencies {
  isCurrentDatabase(database: DatabasePort): boolean;
  isPending(): boolean;
  currentOperationSequence(): number;
  applySnapshot(kind: string, snapshot: CollectionSnapshot): void;
  reportReadError(error: unknown): void;
  scheduleRefresh?(callback: () => void, delayMs: number): void;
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
) => void {
  const scheduleRefresh =
    dependencies.scheduleRefresh ??
    ((callback: () => void, delayMs: number) => {
      setTimeout(callback, delayMs);
    });

  return function subscribeCollections(
    database,
    kinds,
    collectionNames,
    permission,
  ) {
    const guestReads: Array<() => Promise<void>> = [];

    kinds.forEach((kind) => {
      const collectionName = collectionNames[kind];
      if (!collectionName) {
        throw new Error(`No database collection configured for ${kind}`);
      }
      const collection = database.collection(collectionName);
      const getCollection = collection.get;
      const applySnapshot = (snapshot: CollectionSnapshot) => {
        if (dependencies.isCurrentDatabase(database)) {
          dependencies.applySnapshot(kind, snapshot);
        }
      };
      const reportReadError = (error: unknown) => {
        if (dependencies.isCurrentDatabase(database)) {
          dependencies.reportReadError(error);
        }
      };

      if (permission === null && typeof getCollection === "function") {
        guestReads.push(async () => {
          if (dependencies.isPending()) return;
          const operation = dependencies.currentOperationSequence();

          try {
            const snapshot = await getCollection.call(collection);
            if (
              snapshot &&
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
        collection.onSnapshot(applySnapshot, reportReadError);
      }
    });

    if (!guestReads.length) return;

    const refreshGuestCollections = async () => {
      for (const read of guestReads) {
        if (!dependencies.isCurrentDatabase(database)) return;
        await read();
      }
      if (dependencies.isCurrentDatabase(database)) {
        scheduleRefresh(refreshGuestCollections, GUEST_POLL_INTERVAL_MS);
      }
    };

    void refreshGuestCollections();
  };
}
