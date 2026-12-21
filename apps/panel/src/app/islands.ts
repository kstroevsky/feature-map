// Unified React island lifecycle management for slots and dynamic overlays.

export type UnmountFn = () => void;

type IslandBundle = Record<string, unknown> & {
  unmountIsland?: (host: Element) => void;
};

function currentIslands(): IslandBundle | null {
  return (
    (window as unknown as { FeatureMapIslands?: IslandBundle })
      .FeatureMapIslands || null
  );
}

export interface UnmountBag {
  track: (unmount: unknown) => void;
  mount: (method: string, host: Element, props: unknown) => boolean;
  clear: () => void;
}

const mountedSlots: Record<string, IslandBundle | null> = Object.create(null);

export function isSlotMounted(method: string): boolean {
  return !!mountedSlots[method];
}

function toHostList(hosts: Element | readonly Element[]): readonly Element[] {
  return Array.isArray(hosts) ? hosts : [hosts as Element];
}

export function unmountSlot(
  method: string,
  hosts: Element | readonly Element[],
): void {
  const current = mountedSlots[method] || null;
  if (current && typeof current.unmountIsland === "function") {
    for (const host of toHostList(hosts)) current.unmountIsland(host);
  }
  mountedSlots[method] = null;
}

export function mountSlot(
  method: string,
  hosts: Element | readonly Element[],
  props: unknown,
): boolean {
  const list = toHostList(hosts);
  const islands = currentIslands();
  const current = mountedSlots[method] || null;
  const fn = islands?.[method];
  if (islands && typeof fn === "function") {
    if (current && current !== islands) unmountSlot(method, list);
    if (current !== islands) {
      for (const host of list) host.textContent = "";
    }
    mountedSlots[method] = islands;
    (fn as (...args: unknown[]) => unknown).apply(islands, [...list, props]);
    return true;
  }
  unmountSlot(method, list);
  return false;
}

function mountTracked(
  track: (unmount: UnmountFn) => void,
  method: string,
  host: Element,
  props: unknown,
): boolean {
  const islands = currentIslands();
  const fn = islands?.[method];
  if (islands && typeof fn === "function") {
    const unmount = (fn as (target: Element, p: unknown) => unknown)(
      host,
      props,
    );
    track(() => {
      if (typeof islands.unmountIsland === "function")
        islands.unmountIsland(host);
      else if (typeof unmount === "function") (unmount as UnmountFn)();
    });
    return true;
  }
  return false;
}

export function createBag(): UnmountBag {
  let unmounts: UnmountFn[] = [];
  const track = (unmount: unknown) => {
    if (typeof unmount === "function") unmounts.push(unmount as UnmountFn);
  };
  const clear = () => {
    const list = unmounts;
    unmounts = [];
    for (let i = list.length - 1; i >= 0; i--) list[i]?.();
  };
  return {
    track,
    mount: (method, host, props) => mountTracked(track, method, host, props),
    clear,
  };
}
