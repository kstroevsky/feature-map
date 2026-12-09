export type WriteRetryOperation<T> = () => Promise<T>;
export type WriteRetryWait = (milliseconds: number) => Promise<void>;

const waitFor = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** Retry transient Artifact writes while the current session retains permission. */
export function createWriteRetrier(
  canWrite: () => boolean,
  wait: WriteRetryWait = waitFor,
): <T>(operation: WriteRetryOperation<T>) => Promise<T> {
  function run<T>(
    operation: WriteRetryOperation<T>,
    attempt: number,
  ): Promise<T> {
    return Promise.resolve()
      .then(() => {
        if (!canWrite()) throw { code: "revoked" };
        return operation();
      })
      .catch((error: unknown) => {
        if (!canWrite()) throw { code: "revoked" };
        const code = (error as { code?: unknown } | null)?.code;
        if (code !== "unavailable" || attempt >= 3) throw error;
        return wait(250 * 2 ** attempt).then(() => run(operation, attempt + 1));
      });
  }

  return (operation) => run(operation, 0);
}
