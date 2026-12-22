import { createElement, type ComponentType, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";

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

export function createSyncMount<P extends object, H extends Element = Element>(
  Component: ComponentType<P>,
): (host: H, props: P) => () => void {
  return (host: H, props: P) => {
    flushSync(() => mountIsland(host, createElement(Component, props)));
    return () => unmountIsland(host);
  };
}
