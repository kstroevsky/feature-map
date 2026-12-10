import { describe, expect, it } from "vitest";
import { computeWorkspaceLayout } from "./layout";

describe("workspace layout", () => {
  it("calculates deterministic force positions without mutating its inputs", () => {
    const options = {
      mode: "force" as const,
      labelWidth: 84,
      areas: [
        {
          area: "Share",
          features: [{ id: "f:export" }, { id: "f:share-link" }],
        },
        { area: "Nav", features: [{ id: "f:breadcrumbs" }] },
        {
          area: "Core",
          features: [{ id: "f:settings" }, { id: "f:deep-setting" }],
        },
      ],
      flowEdges: [
        { a: "Share", b: "Nav" },
        { a: "Nav", b: "Core" },
        { a: "Share", b: "Nav" },
      ],
      savedAreaPositions: { Share: [150, 200] as [number, number] },
    };
    const original = structuredClone(options);
    const first = computeWorkspaceLayout(options);
    const second = computeWorkspaceLayout(options);

    expect(first).toEqual(second);
    expect(options).toEqual(original);
    expect(first.boxes.map((box) => box.area)).toEqual([
      "Share",
      "Nav",
      "Core",
    ]);
    expect(Object.keys(first.positions).sort()).toEqual([
      "f:breadcrumbs",
      "f:deep-setting",
      "f:export",
      "f:settings",
      "f:share-link",
    ]);
    expect(
      [
        ...first.boxes,
        ...Object.values(first.positions).map(([x, y]) => ({ x, y })),
      ].every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
    ).toBe(true);
    for (let i = 0; i < first.boxes.length; i++) {
      for (let j = i + 1; j < first.boxes.length; j++) {
        const a = first.boxes[i]!;
        const b = first.boxes[j]!;
        expect(
          Math.abs(a.x - b.x) >= (a.width + b.width) / 2 + 46 ||
            Math.abs(a.y - b.y) >= (a.height + b.height) / 2 + 46,
        ).toBe(true);
      }
    }
  });

  it("places hierarchy ranks in non-overlapping lanes using the available aspect ratio", () => {
    const result = computeWorkspaceLayout({
      mode: "hierarchy",
      labelWidth: 84,
      aspectRatio: 1.6,
      areas: [
        {
          area: "Share",
          features: [
            { id: "f:export", rank: 0 },
            { id: "f:share-link", rank: 1 },
            { id: "f:save", rank: 2 },
          ],
        },
        {
          area: "Nav",
          features: [
            { id: "f:breadcrumbs", rank: 0 },
            { id: "f:home", rank: 0 },
            { id: "f:menu", rank: 0 },
            { id: "f:search", rank: 0 },
          ],
        },
      ],
    });

    expect(result.boxes).toEqual([
      { area: "Share", x: 76, y: 179, width: 152, height: 358 },
      { area: "Nav", x: 228, y: 571, width: 456, height: 246 },
    ]);
    expect(result.positions).toEqual({
      "f:export": [76, 64],
      "f:share-link": [76, 162],
      "f:save": [76, 260],
      "f:breadcrumbs": [76, 512],
      "f:home": [228, 512],
      "f:menu": [380, 512],
      "f:search": [76, 596],
    });
  });

  it("returns empty geometry for an empty workspace", () => {
    expect(
      computeWorkspaceLayout({
        mode: "force",
        areas: [],
        labelWidth: 84,
      }),
    ).toEqual({ positions: {}, boxes: [] });
    expect(
      computeWorkspaceLayout({
        mode: "hierarchy",
        areas: [],
        labelWidth: 84,
      }),
    ).toEqual({ positions: {}, boxes: [] });
  });

  it("keeps empty force-layout areas finite", () => {
    const result = computeWorkspaceLayout({
      mode: "force",
      areas: [{ area: "Empty", features: [] }],
      labelWidth: 84,
    });

    expect(result.positions).toEqual({});
    expect(result.boxes).toHaveLength(1);
    expect(result.boxes[0]).toMatchObject({
      area: "Empty",
      width: 140,
      height: 128,
    });
    expect(
      [result.boxes[0]!.x, result.boxes[0]!.y].every(Number.isFinite),
    ).toBe(true);
  });

  it("preserves prototype-like feature IDs as ordinary position keys", () => {
    const features = [
      { id: "__proto__" },
      { id: "constructor" },
      { id: "toString" },
    ];

    for (const mode of ["force", "hierarchy"] as const) {
      const result = computeWorkspaceLayout({
        mode,
        areas: [{ area: "Core", features }],
        labelWidth: 84,
      });

      expect(Object.keys(result.positions).sort()).toEqual([
        "__proto__",
        "constructor",
        "toString",
      ]);
      expect(Object.hasOwn(result.positions, "__proto__")).toBe(true);
      expect(result.positions["__proto__"]).toEqual([
        expect.any(Number),
        expect.any(Number),
      ]);
    }
  });
});
