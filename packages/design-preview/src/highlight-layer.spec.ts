import { describe, expect, it } from "vitest";
import {
  ZOOM_MAX,
  actionOf,
  boxesFor,
  computePanePlacement,
  focusBox,
  inBoard,
  padded,
  stepBox,
} from "./highlight-layer";
import type { ViewerFrame, ViewerItem, ViewerSession } from "./types";

function fakeElement(clickable: boolean): Element {
  return {
    matches: (selector: string) => clickable && selector.includes("button"),
    contains: () => false,
  } as unknown as Element;
}

function fakeFrame(
  rects: ViewerFrame["rects"],
  w = 1000,
  h = 800,
): ViewerFrame {
  return {
    key: "app/B1.dc.html",
    cid: "app",
    file: "B1.dc.html",
    b: { file: "B1.dc.html", title: "B1", w, h },
    wrap: {} as HTMLDivElement,
    ifr: {} as HTMLIFrameElement,
    svg: {} as SVGSVGElement,
    doc: {
      elementFromPoint: () => null,
    } as unknown as Document,
    rects,
    failed: false,
    timers: [],
    ready: Promise.resolve(true),
    variant: "compact",
  };
}

describe("design-preview highlight layer geometry", () => {
  it("computes board bounds, padded boxes, multi-part union boxes, and focus/step regions", () => {
    const el1 = fakeElement(true);
    const el2 = fakeElement(false);
    const fr = fakeFrame({
      "1": [{ x: 100, y: 120, w: 80, h: 40, el: el1 }],
      "2": [{ x: 200, y: 150, w: 60, h: 50, el: el2 }],
    });

    expect(inBoard(fr, { x: -50, y: 0, w: 40, h: 40 })).toBe(false);
    expect(inBoard(fr, { x: 10, y: 10, w: 40, h: 40 })).toBe(true);
    expect(padded(fr, { x: 2, y: 3, w: 10, h: 10 })).toEqual({
      x: 0,
      y: 0,
      w: 17,
      h: 18,
    });

    const groupedItem: ViewerItem = {
      i: 0,
      step: 1,
      canvas: "app",
      board: "B1.dc.html",
      variant: "compact",
      recs: [
        { canvas: "app", board: "B1.dc.html", order: 1, label: "Btn", step: 1 },
        {
          canvas: "app",
          board: "B1.dc.html",
          order: 2,
          label: "Icon",
          step: 1,
        },
      ],
      prefix: "",
      label: "Btn",
      note: "",
    };
    expect(boxesFor(fr, groupedItem, false)).toEqual([
      { x: 95, y: 115, w: 170, h: 90 },
    ]);

    const singleItem: ViewerItem = {
      ...groupedItem,
      recs: [groupedItem.recs[0]!],
    };
    const sb = stepBox(fr, singleItem);
    expect(sb).toEqual({ x: 0, y: 0, w: 300, h: 280 });

    const session = { items: [groupedItem] } as ViewerSession;
    const fb = focusBox(session, fr);
    expect(fb).toEqual({ x: 0, y: 0, w: 400, h: 340 });
  });

  it("resolves step actions from explicit do overrides or element clickability", () => {
    const btnEl = fakeElement(true);
    const divEl = fakeElement(false);
    const fr = fakeFrame({
      "1": [{ x: 10, y: 10, w: 50, h: 30, el: btnEl }],
      "2": [{ x: 10, y: 50, w: 50, h: 30, el: divEl }],
    });

    const base: ViewerItem = {
      i: 0,
      step: 1,
      canvas: "app",
      board: "B1.dc.html",
      variant: "",
      recs: [
        { canvas: "app", board: "B1.dc.html", order: 1, label: "Go", step: 1 },
      ],
      prefix: "",
      label: "Go",
      note: "",
    };

    expect(actionOf(base, fr)).toBe("click");
    expect(
      actionOf({ ...base, recs: [{ ...base.recs[0]!, do: "none" }] }, fr),
    ).toBeNull();
    expect(
      actionOf({ ...base, recs: [{ ...base.recs[0]!, do: "select" }] }, fr),
    ).toBe("select");
    expect(
      actionOf({ ...base, recs: [{ ...base.recs[0]!, order: 2 }] }, fr),
    ).toBeNull();
    expect(actionOf({ ...base, step: null }, fr)).toBeNull();
  });

  it("interpolates and clamps compare pane placement between whole board and feature zoom", () => {
    const whole = computePanePlacement(
      500,
      400,
      1000,
      800,
      { x: 100, y: 100, w: 200, h: 200 },
      0,
      null,
    );
    expect(whole.scale).toBeCloseTo(0.5);
    expect(whole.tx).toBeCloseTo(0);
    expect(whole.ty).toBeCloseTo(0);

    const zoomed = computePanePlacement(
      500,
      400,
      1000,
      800,
      { x: 100, y: 100, w: 200, h: 200 },
      1,
      { x: 9999, y: -9999 },
    );
    expect(zoomed.scale).toBe(ZOOM_MAX);
    expect(zoomed.tx).toBe(0);
    expect(zoomed.ty).toBe(400 - 800 * ZOOM_MAX);
  });
});
