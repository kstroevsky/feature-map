import { shortTitle, variantTitle, variantsOf } from "./binding-resolver";
import { dispatchMouse } from "./dom";
import type {
  RectInstance,
  ViewerContext,
  ViewerFrame,
  ViewerItem,
} from "./types";

export function captionFor(
  it: ViewerItem,
  action: "click" | "select" | null,
  el: Element | null,
): string {
  const rec = it.recs[0];
  const c = it.note
    ? it.note
    : action === "select"
      ? it.label
      : action === "click"
        ? (el && el.matches("a[href]") ? "Open" : "Press") +
          " “" +
          it.label +
          "”"
        : rec && rec.tag === "textarea"
          ? "Write in “" + it.label + "”"
          : it.label;
  return it.prefix ? it.prefix + " — " + c : c;
}

export function stepCaption(
  ctx: ViewerContext,
  it: ViewerItem,
  action: "click" | "select" | null,
  el: Element | null,
): void {
  const cur = ctx.cur!;
  const ui = ctx.ui!;
  const n = cur.steps.indexOf(it);
  const where =
    shortTitle(ctx.data, it.canvas, it.board) +
    (it.variant && variantsOf(ctx.data, cur.fid).length > 1
      ? " · " + variantTitle(ctx.data, cur.fid, it.variant)
      : "");
  const pos =
    n < 0
      ? it.step != null
        ? "Step " + it.step
        : "Bound element"
      : (it.step != null ? "Step " : "Element ") +
        (n + 1) +
        " of " +
        cur.steps.length;
  ui.capMeta.textContent = pos + " · " + where;
  ui.cap.textContent = captionFor(it, action, el);
}

export function overviewCaption(ctx: ViewerContext): void {
  const cur = ctx.cur!;
  const ui = ctx.ui!;
  const st = cur.steps.some((x) => x.step != null)
    ? new Set(cur.steps.map((x) => x.step)).size
    : 0;
  ui.capMeta.textContent = "Overview";
  ui.cap.textContent = st
    ? "Every bound element is outlined. Press Play to walk through " +
      st +
      (st === 1 ? " step" : " steps") +
      "."
    : "Every bound element is outlined. This feature has no walkthrough steps; Tour visits each element.";
}

export function performAction(
  fr: ViewerFrame,
  q: RectInstance,
  action: "click" | "select",
): void {
  const win = fr.ifr.contentWindow;
  if (!win) return;
  const el = q.el;
  if (action === "click") {
    dispatchMouse(win, el, "click", q.x + q.w / 2, q.y + q.h / 2);
    return;
  }
  if (action === "select" && fr.doc) {
    const doc = fr.doc;
    const walker = doc.createTreeWalker(el, 4);
    let node: Node | null;
    let found: Node | null = null;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && /\S{2,}\s+\S{2,}/.test(node.nodeValue)) {
        found = node;
        break;
      }
    }
    if (!found || !found.nodeValue) return;
    const text = found.nodeValue;
    const start = text.search(/\S/);
    const m = /^(?:\S+\s+){0,4}\S+/.exec(text.slice(start));
    const range = doc.createRange();
    range.setStart(found, start);
    range.setEnd(
      found,
      start + (m ? m[0].length : Math.min(30, text.length - start)),
    );
    const sel = win.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    const r = range.getBoundingClientRect();
    dispatchMouse(win, el, "mouseup", r.right, r.bottom);
  }
}
