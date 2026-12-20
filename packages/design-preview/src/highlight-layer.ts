import { div, on, setSize, svgEl } from "./dom";
import type {
  BindingRecord,
  Box,
  RectInstance,
  ViewerContext,
  ViewerFrame,
  ViewerItem,
  ViewerSession,
} from "./types";

/** Slightly above the design's own size: close enough to read with surroundings. */
export const ZOOM_MAX = 1.25;

let maskSeq = 0;

// One binding can render many times (a tag in a template that draws every turn), so a
// record has instances. A step acts on one instance: the visible one nearest the middle.
export function instances(fr: ViewerFrame, rec: BindingRecord): RectInstance[] {
  return fr.rects[String(rec.order)] || [];
}

export function inBoard(fr: ViewerFrame, q: Box): boolean {
  return q.x + q.w > 0 && q.y + q.h > 0 && q.x < fr.b.w && q.y < fr.b.h;
}

export function hits(fr: ViewerFrame, q: RectInstance): boolean {
  const cx = q.x + q.w / 2;
  const cy = q.y + q.h / 2;
  if (cx < 0 || cy < 0 || cx > fr.b.w || cy > fr.b.h || !fr.doc) return false;
  try {
    const target = fr.doc.elementFromPoint(cx, cy);
    return (
      !!target &&
      (target === q.el || q.el.contains(target) || target.contains(q.el))
    );
  } catch {
    return false;
  }
}

export function pickInstance(
  fr: ViewerFrame,
  rec: BindingRecord,
): RectInstance | null {
  const list = instances(fr, rec);
  if (list.length < 2) return list[0] || null;
  const visible = list.filter((q) => hits(fr, q));
  if (!visible.length) {
    return list.find((q) => inBoard(fr, q)) || list[0] || null;
  }
  const mid = fr.b.h / 2;
  return (
    visible.sort(
      (a, b) => Math.abs(a.y + a.h / 2 - mid) - Math.abs(b.y + b.h / 2 - mid),
    )[0] || null
  );
}

export function clickable(el: Element): boolean {
  return (
    el.matches(
      "button, a[href], [role=button], input[type=checkbox], input[type=radio], summary",
    ) || typeof (el as HTMLElement).onclick === "function"
  );
}

/** What a step does: "click", "select" or null. data-feature-do overrides the guess. */
export function actionOf(
  it: ViewerItem,
  fr: ViewerFrame | null,
): "click" | "select" | null {
  if (it.step == null || it.recs.length !== 1) return null;
  const rec = it.recs[0];
  if (!rec || rec.do === "none") return null;
  if (rec.do === "select" || rec.do === "click") return rec.do;
  const q = fr ? pickInstance(fr, rec) : null;
  return q && clickable(q.el) ? "click" : null;
}

export function padded(fr: ViewerFrame, q: Box): Box | null {
  const pad = 5;
  const x1 = Math.max(0, q.x - pad);
  const y1 = Math.max(0, q.y - pad);
  const x2 = Math.min(fr.b.w, q.x + q.w + pad);
  const y2 = Math.min(fr.b.h, q.y + q.h + pad);
  return x2 > x1 && y2 > y1 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null;
}

/** Boxes for an item: a group of elements is one box; one repeated element is a box per visible instance. */
export function boxesFor(
  fr: ViewerFrame,
  it: ViewerItem,
  acting: boolean,
): Box[] {
  if (it.recs.length > 1) {
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    let count = 0;
    it.recs.forEach((rec) => {
      const q = pickInstance(fr, rec);
      if (!q || !inBoard(fr, q)) return;
      count++;
      x1 = Math.min(x1, q.x);
      y1 = Math.min(y1, q.y);
      x2 = Math.max(x2, q.x + q.w);
      y2 = Math.max(y2, q.y + q.h);
    });
    const union = count
      ? padded(fr, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 })
      : null;
    return union ? [union] : [];
  }
  const rec = it.recs[0];
  if (!rec) return [];
  const list = instances(fr, rec);
  if (list.length <= 1 || acting) {
    const one = pickInstance(fr, rec);
    const box = one && inBoard(fr, one) ? padded(fr, one) : null;
    return box ? [box] : [];
  }
  return list
    .filter((x) => hits(fr, x))
    .slice(0, 12)
    .map((q) => padded(fr, q))
    .filter((b): b is Box => !!b);
}

/** The area a compare pane zooms to: this way's own bound elements on the board (else shared ones), with room around them. */
export function focusBox(session: ViewerSession, fr: ViewerFrame): Box | null {
  const mine = (shared: boolean) =>
    session.items.filter(
      (it) =>
        it.canvas === fr.cid &&
        it.board === fr.file &&
        (shared ? !it.variant : it.variant === fr.variant),
    );
  let items = mine(false);
  if (!items.length) items = mine(true);
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  items.forEach((it) => {
    it.recs.forEach((rec) => {
      const q = pickInstance(fr, rec);
      if (!q || !inBoard(fr, q)) return;
      x1 = Math.min(x1, q.x);
      y1 = Math.min(y1, q.y);
      x2 = Math.max(x2, q.x + q.w);
      y2 = Math.max(y2, q.y + q.h);
    });
  });
  if (!isFinite(x1)) return null;
  const margin = Math.max(140, Math.max(x2 - x1, y2 - y1) * 0.6);
  x1 = Math.max(0, x1 - margin);
  y1 = Math.max(0, y1 - margin);
  x2 = Math.min(fr.b.w, x2 + margin);
  y2 = Math.min(fr.b.h, y2 + margin);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** The step's element with room around it, in board pixels; null when it is not on the board. */
export function stepBox(fr: ViewerFrame, it: ViewerItem | null): Box | null {
  const rec = it && it.recs[0];
  const q = rec ? pickInstance(fr, rec) : null;
  if (!q || !inBoard(fr, q)) return null;
  const margin = Math.max(120, Math.max(q.w, q.h) * 0.8);
  const x1 = Math.max(0, q.x - margin);
  const y1 = Math.max(0, q.y - margin);
  const x2 = Math.min(fr.b.w, q.x + q.w + margin);
  const y2 = Math.min(fr.b.h, q.y + q.h + margin);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function clampOffset(
  value: number,
  size: number,
  viewport: number,
): number {
  return size <= viewport
    ? (viewport - size) / 2
    : Math.min(0, Math.max(viewport - size, value));
}

export function computePanePlacement(
  W: number,
  H: number,
  bw: number,
  bh: number,
  box: Box | null,
  t: number,
  pan: { x: number; y: number } | null,
): { tx: number; ty: number; scale: number; pan: { x: number; y: number } } {
  const whole = Math.min(1, W / bw, H / bh);
  const feat = box
    ? Math.max(whole, Math.min(ZOOM_MAX, W / box.w, H / box.h))
    : whole;
  const k = whole * Math.pow(feat / whole, t);
  const cx =
    bw / 2 +
    ((box ? box.x + box.w / 2 : bw / 2) - bw / 2) * Math.min(1, t * 1.5);
  const cy =
    bh / 2 +
    ((box ? box.y + box.h / 2 : bh / 2) - bh / 2) * Math.min(1, t * 1.5);
  const baseX = W / 2 - cx * k;
  const baseY = H / 2 - cy * k;
  const p = pan || { x: 0, y: 0 };
  const tx = clampOffset(baseX + p.x, bw * k, W);
  const ty = clampOffset(baseY + p.y, bh * k, H);
  return { tx, ty, scale: k, pan: { x: tx - baseX, y: ty - baseY } };
}

export function drawFrameOverlay(
  cur: ViewerSession | null,
  fr: ViewerFrame,
): void {
  const svg = fr.svg;
  const sc = fr.scale || (cur ? cur.scale || 1 : 1);
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  if (!cur || fr.failed) return;
  const mine = cur.items.filter(
    (it) =>
      it.canvas === fr.cid &&
      it.board === fr.file &&
      (!fr.variant || !it.variant || it.variant === fr.variant),
  );
  const focus = cur.focus;
  const shown: { it: ViewerItem; box: Box; first: boolean }[] = [];
  mine.forEach((it) => {
    const focused = !!focus && focus.includes(it.i);
    // While a step is focused, other items show one box each, so repeated elements do not crowd the board.
    boxesFor(
      fr,
      it,
      (focused && !!actionOf(it, fr)) ||
        (!!focus && !focused && cur.hover !== it.i),
    ).forEach((box, k) => {
      shown.push({ it, box, first: k === 0 });
    });
  });
  const holes = shown.filter(
    (x) => !focus || focus.includes(x.it.i) || cur.hover === x.it.i,
  );
  const id = "fbm" + ++maskSeq;
  const defs = svgEl("defs");
  const mask = svgEl("mask", {
    id,
    maskUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width: fr.b.w,
    height: fr.b.h,
  });
  mask.appendChild(
    svgEl("rect", {
      x: 0,
      y: 0,
      width: fr.b.w,
      height: fr.b.h,
      fill: "#fff",
    }),
  );
  holes.forEach((x) => {
    mask.appendChild(
      svgEl("rect", {
        x: x.box.x,
        y: x.box.y,
        width: x.box.w,
        height: x.box.h,
        rx: 6,
        fill: "#000",
      }),
    );
  });
  defs.appendChild(mask);
  svg.appendChild(defs);
  svg.appendChild(
    svgEl("rect", {
      class: "fb-dim" + (focus ? " is-focus" : ""),
      x: 0,
      y: 0,
      width: fr.b.w,
      height: fr.b.h,
      mask: "url(#" + id + ")",
    }),
  );
  const sw = Math.max(1.5, 2 / sc);
  shown.forEach((x) => {
    const on = focus ? focus.includes(x.it.i) : true;
    const hov = cur.hover === x.it.i;
    svg.appendChild(
      svgEl("rect", {
        class:
          "fb-box" +
          (on ? " is-on" : "") +
          (hov ? " is-hover" : "") +
          (focus && on ? " is-focus" : ""),
        x: x.box.x,
        y: x.box.y,
        width: x.box.w,
        height: x.box.h,
        rx: 6,
        "stroke-width": sw,
      }),
    );
  });
  const r = Math.max(9, 11 / sc);
  const fs = Math.max(10, 12 / sc);
  shown.forEach((x) => {
    if (x.it.step == null || !x.first) return;
    const on = focus ? focus.includes(x.it.i) : true;
    const g = svgEl("g", { class: "fb-badge" + (on ? " is-on" : "") });
    const cx = Math.max(r, x.box.x);
    const cy = Math.max(r, x.box.y);
    g.appendChild(svgEl("circle", { cx, cy, r }));
    const t = svgEl("text", {
      x: cx,
      y: cy,
      "font-size": fs,
      "text-anchor": "middle",
      "dominant-baseline": "central",
    });
    t.textContent = String(x.it.step);
    g.appendChild(t);
    svg.appendChild(g);
  });
  if (cur.press && cur.press.fr === fr) {
    const p = cur.press;
    svg.appendChild(
      svgEl("circle", {
        class: "fb-press",
        cx: p.x,
        cy: p.y,
        r: Math.max(14, 22 / sc),
      }),
    );
  }
}

export function placeComparePane(cur: ViewerSession, fr: ViewerFrame): void {
  const vp = fr.fitEl;
  if (!cur.cmp || !vp) return;
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  if (!W || !H) return;
  const placed = computePanePlacement(
    W,
    H,
    fr.b.w,
    fr.b.h,
    focusBox(cur, fr),
    cur.cmp.t,
    fr.pan || null,
  );
  fr.pan = placed.pan;
  fr.scale = placed.scale;
  fr.wrap.style.transform =
    "translate(" +
    placed.tx +
    "px, " +
    placed.ty +
    "px) scale(" +
    placed.scale +
    ")";
  drawFrameOverlay(cur, fr);
}

export function measureFrame(cur: ViewerSession | null, fr: ViewerFrame): void {
  fr.rects = {};
  if (!fr.doc) {
    drawFrameOverlay(cur, fr);
    return;
  }
  const els = fr.doc.querySelectorAll("[data-fb-key]");
  for (let i = 0; i < els.length; i++) {
    const el = els[i]!;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const k = el.getAttribute("data-fb-key") || "";
    (fr.rects[k] = fr.rects[k] || []).push({
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      el,
    });
  }
  if (cur && cur.cmp && fr.fitEl && !fr.userPanned) {
    placeComparePane(cur, fr);
    return;
  }
  drawFrameOverlay(cur, fr);
}

export function redrawSession(cur: ViewerSession | null): void {
  if (!cur) return;
  if (cur.cmp) cur.cmp.frames.forEach((fr) => drawFrameOverlay(cur, fr));
  else if (cur.active) drawFrameOverlay(cur, cur.active);
}

export function fitSession(ctx: ViewerContext): void {
  const cur = ctx.cur;
  const ui = ctx.ui;
  if (!cur || !ui) return;
  if (cur.cmp) {
    cur.cmp.frames.forEach((fr) => placeComparePane(cur, fr));
    ctx.renderZoom();
    return;
  }
  if (!cur.active) return;
  const fr = cur.active;
  const b = fr.b;
  const W = ui.stage.clientWidth - 24;
  const H = ui.stage.clientHeight - 24;
  let sc = Math.min(1, W / b.w, H > 160 ? H / b.h : Infinity);
  if (!isFinite(sc) || sc <= 0) sc = Math.min(1, W / b.w);
  // A walkthrough step on a board shown much smaller than its size: zoom to the step's element, as compare does.
  const z =
    cur.zoomTo && cur.zoomTo.fr === fr ? stepBox(fr, cur.zoomTo.it) : null;
  const k =
    z && sc < 0.6 ? Math.max(sc, Math.min(ZOOM_MAX, W / z.w, H / z.h)) : sc;
  if (z && k > sc * 1.15) {
    const vw = Math.min(W, b.w * k);
    const vh = Math.min(H, b.h * k);
    const tx = clampOffset(vw / 2 - (z.x + z.w / 2) * k, b.w * k, vw);
    const ty = clampOffset(vh / 2 - (z.y + z.h / 2) * k, b.h * k, vh);
    cur.scale = k;
    fr.scale = k;
    cur.zoomed = true;
    fr.wrap.style.transform =
      "translate(" + tx + "px, " + ty + "px) scale(" + k + ")";
    if (fr.prevWrap) fr.prevWrap.style.transform = fr.wrap.style.transform;
    setSize(ui.fit, Math.round(vw), Math.round(vh));
    drawFrameOverlay(cur, fr);
    return;
  }
  cur.zoomed = false;
  cur.scale = sc;
  fr.scale = sc;
  fr.wrap.style.transform = "scale(" + sc + ")";
  if (fr.prevWrap) fr.prevWrap.style.transform = fr.wrap.style.transform;
  setSize(ui.fit, Math.round(b.w * sc), Math.round(b.h * sc));
  drawFrameOverlay(cur, fr);
}

/** Drag to move a pane's board; scroll moves it too; pinch or Ctrl/⌘ + scroll zooms both panes. */
export function createPanLayer(
  ctx: ViewerContext,
  fr: ViewerFrame,
): HTMLDivElement {
  const layer = div("fb-panlayer", { "aria-hidden": "true" });
  let drag: { x: number; y: number } | null = null;
  on(layer, "pointerdown", ((e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY };
    layer.setPointerCapture(e.pointerId);
    layer.classList.add("is-dragging");
  }) as EventListener);
  on(layer, "pointermove", ((e: PointerEvent) => {
    if (!drag || !ctx.cur) return;
    const p = fr.pan || { x: 0, y: 0 };
    fr.pan = { x: p.x + e.clientX - drag.x, y: p.y + e.clientY - drag.y };
    fr.userPanned = true;
    drag = { x: e.clientX, y: e.clientY };
    placeComparePane(ctx.cur, fr);
  }) as EventListener);
  const end = () => {
    drag = null;
    layer.classList.remove("is-dragging");
  };
  on(layer, "pointerup", end);
  on(layer, "pointercancel", end);
  on(
    layer,
    "wheel",
    ((e: WheelEvent) => {
      e.preventDefault();
      if (!ctx.cur || !ctx.cur.cmp) return;
      if (e.ctrlKey || e.metaKey) {
        ctx.setZoom(ctx.cur.cmp.t - e.deltaY / 400);
        return;
      }
      const p = fr.pan || { x: 0, y: 0 };
      fr.pan = { x: p.x - e.deltaX, y: p.y - e.deltaY };
      fr.userPanned = true;
      placeComparePane(ctx.cur, fr);
    }) as EventListener,
    { passive: false },
  );
  return layer;
}
