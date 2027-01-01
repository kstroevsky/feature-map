import type { ServerThread } from "../link";

/** What a comment is about: the page's address after `#`, the same for a feature and its design. */
export function placeOf(hash: string): string {
  const at = hash.replace(/^#/, "");
  if (at.startsWith("design-flow-")) return at.slice("design-".length);
  if (at.startsWith("design-")) return `f-${at.slice("design-".length)}`;
  return at || "features";
}

const lastWord = (thread: ServerThread) => thread.messages.at(-1)?.at ?? "";

export function sortThreads(threads: readonly ServerThread[], place: string) {
  const sorted = [...threads].sort((a, b) =>
    lastWord(b).localeCompare(lastWord(a)),
  );
  const open = sorted.filter((thread) => !thread.resolved);
  return {
    here: open.filter((thread) => thread.place === place),
    elsewhere: open.filter((thread) => thread.place !== place),
    resolved: sorted.filter((thread) => thread.resolved),
  };
}

export const countOpen = (threads: readonly ServerThread[]) =>
  threads.filter((thread) => !thread.resolved).length;
