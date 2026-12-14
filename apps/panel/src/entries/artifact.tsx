import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BoardTableBody, type BoardTableProps } from "../ui/boards/board-table";

// Used by the incremental island migration. The old panel remains the entry
// point until these mounts are introduced in the compiled Artifact template.
const roots = new WeakMap<Element, Root>();

export function mountIsland(host: Element, contents: ReactNode): void {
  let root = roots.get(host);
  if (!root) {
    root = createRoot(host);
    roots.set(host, root);
  }
  root.render(contents);
}

export function unmountIsland(host: Element): void {
  roots.get(host)?.unmount();
  roots.delete(host);
}

/** The board table island receives prepared rows and delegates all actions. */
export function mountBoardTable(host: Element, props: BoardTableProps): void {
  mountIsland(host, <BoardTableBody {...props} />);
}
