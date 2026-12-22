/** Serialize writes per document and release settled queue tails. */
export function createDocumentWriteScheduler() {
  const tails = new Map<string, Promise<unknown>>();

  return {
    enqueue<T>(key: string, operation: () => T | PromiseLike<T>): Promise<T> {
      const previous = tails.get(key) ?? Promise.resolve();
      const next = previous.then(operation, operation);
      tails.set(key, next);

      const clear = () => {
        if (tails.get(key) === next) tails.delete(key);
      };

      void next.then(clear, clear);
      return next;
    },
  };
}
