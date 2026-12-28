// Features to light while the pointer rests on a row of the key, a list or an open item; nothing is chosen yet.
let ids: readonly string[] | null = null;
const watchers = new Set<() => void>();

export const preview = {
  get: () => ids,
  subscribe(run: () => void): () => void {
    watchers.add(run);
    return () => watchers.delete(run);
  },
};

let timer: ReturnType<typeof setTimeout> | undefined;

/** Wait a moment, so a pointer that only crosses the column does not make the map blink. */
export function showPreview(next: readonly string[] | null): void {
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      if (ids === next) return;
      ids = next;
      watchers.forEach((run) => run());
    },
    next ? 120 : 60,
  );
}
