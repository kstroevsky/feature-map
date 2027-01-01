import { shortTitle, variantTitle, variantsOf } from "./binding-resolver";
import { tr } from "./dom";
import { postBridgeCommand } from "./preview-bridge";
import type {
  RectInstance,
  ViewerContext,
  ViewerFrame,
  ViewerItem,
} from "./types";

export function captionFor(
  it: ViewerItem,
  action: "click" | "select" | null,
  q: RectInstance | null,
): string {
  const rec = it.recs[0];
  const c = it.note
    ? it.note
    : action === "select"
      ? it.label
      : action === "click"
        ? tr((q && q.isLink ? "Open" : "Press") + " “" + it.label + "”")
        : rec && rec.tag === "textarea"
          ? tr("Write in “" + it.label + "”")
          : it.label;
  return it.prefix ? it.prefix + " — " + c : c;
}

export function stepCaption(
  ctx: ViewerContext,
  it: ViewerItem,
  action: "click" | "select" | null,
  q: RectInstance | null,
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
  ui.capMeta.textContent = tr(pos) + " · " + where;
  ui.cap.textContent = captionFor(it, action, q);
}

export function overviewCaption(ctx: ViewerContext): void {
  const cur = ctx.cur!;
  const ui = ctx.ui!;
  const st = cur.steps.some((x) => x.step != null)
    ? new Set(cur.steps.map((x) => x.step)).size
    : 0;
  ui.capMeta.textContent = tr("Overview");
  ui.cap.textContent = tr(
    st
      ? "Every bound element this screen shows is outlined. Press Play to walk through " +
          st +
          (st === 1 ? " step" : " steps") +
          "."
      : "Every bound element this screen shows is outlined. This feature has no walkthrough steps; Tour visits each element.",
  );
}

export function performAction(
  fr: ViewerFrame,
  key: string,
  q: RectInstance,
  action: "click" | "select",
): void {
  postBridgeCommand(fr.ifr.contentWindow, fr.nonce, {
    type: "action",
    key,
    inst: q.inst,
    action,
  });
}
