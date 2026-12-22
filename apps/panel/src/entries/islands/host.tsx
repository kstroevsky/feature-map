import {
  createElement,
  render,
  type ComponentChildren,
  type ComponentType,
} from "preact";
import { flushSync } from "../../ui/shared/preact-runtime";

const mounted = new WeakSet<Element>();

export function mountIsland(host: Element, contents: ComponentChildren): void {
  if (!mounted.has(host)) {
    host.textContent = "";
    mounted.add(host);
  }
  render(contents, host);
}

export function unmountIsland(host: Element): void {
  if (mounted.delete(host)) render(null, host);
}

export function createSyncMount<P extends object, H extends Element = Element>(
  Component: ComponentType<P>,
): (host: H, props: P) => () => void {
  return (host: H, props: P) => {
    flushSync(() => mountIsland(host, createElement(Component, props)));
    return () => unmountIsland(host);
  };
}
