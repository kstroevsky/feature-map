import { describe, expect, it } from "vitest";
import { createWorkspaceForceLayoutCache } from "./workspace-force-layout-cache";

const entry = {
  key: '[ ["Product",["a","b"]] ]',
  positions: { a: [120, 240] as const, b: [360, 480] as const },
  boxes: [{ a: "Product", x: 120, y: 240, w: 300, h: 180 }],
};

describe("workspace force-layout cache", () => {
  it("starts empty and returns entries only for the matching membership key", () => {
    const cache = createWorkspaceForceLayoutCache();

    expect(cache.getState().getEntry()).toBeNull();
    expect(cache.getState().getForKey(entry.key)).toBeNull();

    cache.getState().replace(entry);

    expect(cache.getState().getForKey(entry.key)).toEqual(entry);
    expect(cache.getState().getForKey('[ ["Product",["a"]] ]')).toBeNull();
  });

  it("replaces stale membership and clears the cached result", () => {
    const cache = createWorkspaceForceLayoutCache();
    cache.getState().replace(entry);
    cache.getState().replace({ ...entry, key: "changed-membership" });

    expect(cache.getState().getForKey(entry.key)).toBeNull();
    expect(cache.getState().getForKey("changed-membership")).toEqual({
      ...entry,
      key: "changed-membership",
    });

    cache.getState().clear();

    expect(cache.getState().getEntry()).toBeNull();
  });

  it("copies positions and boxes on both write and read", () => {
    const cache = createWorkspaceForceLayoutCache();
    const input = {
      key: "membership",
      positions: { a: [10, 20] as [number, number] },
      boxes: [{ a: "Product", x: 10, y: 20, w: 30, h: 40 }],
    };

    cache.getState().replace(input);
    input.positions.a[0] = 999;
    input.boxes[0]!.x = 999;

    const firstRead = cache.getState().getEntry()!;
    expect(firstRead.positions).toEqual({ a: [10, 20] });
    expect(firstRead.boxes[0]?.x).toBe(10);

    (firstRead.positions.a as [number, number])[0] = 777;
    (firstRead.boxes[0] as { x: number }).x = 777;

    expect(cache.getState().getEntry()).toEqual({
      key: "membership",
      positions: { a: [10, 20] },
      boxes: [{ a: "Product", x: 10, y: 20, w: 30, h: 40 }],
    });
  });
});
