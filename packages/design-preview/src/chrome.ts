import {
  boardsFor,
  shortTitle,
  variantState,
  variantTitle,
  variantsOf,
} from "./binding-resolver";
import { btn, div, h, on, svgIcon, tr } from "./dom";
import type {
  ComparisonPaneHost,
  FeatureMapIslandsBridge,
  ViewerChrome,
  ViewerContext,
  ViewerItem,
} from "./types";

export function trapDialogFocus(root: HTMLElement, e: KeyboardEvent): void {
  const focusable = Array.from(
    root.querySelectorAll<HTMLElement>(
      "button:not([disabled]), a[href], iframe",
    ),
  ).filter((x) => x.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export function buildViewerChrome(): ViewerChrome {
  const leftArrow = "M15 18l-6-6 6-6";
  const rightArrow = "M9 18l6-6-6-6";
  const root = div("fb", {
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "fb-title",
    hidden: "",
  });
  const close = btn(
    { class: "fb-close", "aria-label": tr("Close design view (Esc)") },
    [svgIcon(leftArrow)],
  );
  const eyebrow = div("fb-eyebrow");
  const title = h("h2", { id: "fb-title", class: "fb-title" });
  const meta = div("fb-meta");
  const open = h("a", { class: "fb-open", target: "_blank", rel: "noopener" }, [
    tr("Open canvas in Claude") + " ",
    h("span", { "aria-hidden": "true", text: "↗" }),
  ]);
  const seqPrev = btn(
    { class: "fb-btn", "aria-label": tr("Previous feature ([)") },
    [svgIcon(leftArrow)],
  );
  const seqNext = btn(
    { class: "fb-btn", "aria-label": tr("Next feature (])") },
    [svgIcon(rightArrow)],
  );
  const seqPos = h("span", { class: "fb-seqpos" });
  const seq = div(
    "fb-seqnav",
    { role: "group", "aria-label": tr("Features in the list"), hidden: "" },
    [seqPrev, seqPos, seqNext],
  );
  const bar = h("header", { class: "fb-bar" }, [
    close,
    div("fb-head", null, [eyebrow, title]),
    meta,
    open,
    seq,
  ]);
  const vbar = div("fb-vbar", {
    role: "group",
    "aria-label": tr("Ways this feature is drawn"),
    hidden: "",
  });
  const tabs = div("fb-tabs", { role: "tablist", "aria-label": tr("Boards") });
  const fitEl = div("fb-fit");
  const split = div("fb-split", { hidden: "" });
  const loading = div("fb-loading", { role: "status" });
  const failed = div("fb-failed", { hidden: "" }, [
    h("strong", { text: tr("This board did not render here.") }),
    h("span", {
      text: tr(
        "Its runtime could not start inside this page. The list on the right still shows what is bound; open the canvas in Claude to see it.",
      ),
    }),
  ]);
  const stage = div("fb-stage", null, [fitEl, split, loading, failed]);
  const play = btn({ class: "fb-btn fb-primary" });
  const prev = btn({ class: "fb-btn", "aria-label": tr("Previous step") }, [
    svgIcon(leftArrow),
  ]);
  const next = btn({ class: "fb-btn", "aria-label": tr("Next step") }, [
    svgIcon(rightArrow),
  ]);
  const reset = btn({ class: "fb-btn fb-ghost", text: tr("Reset boards") });
  const before = btn({
    class: "fb-btn fb-ghost",
    "aria-pressed": "false",
    hidden: "",
    text: tr("Before the last change"),
  });
  const zoomWhole = btn({
    class: "fb-btn",
    "aria-pressed": "false",
    text: tr("Whole boards"),
    title: tr("Zoom both out to the whole board (0)"),
  });
  const zoomOut = btn({
    class: "fb-btn",
    "aria-label": tr("Zoom both out (−)"),
    title: tr("Zoom both out (−)"),
    text: "−",
  });
  const zoomIn = btn({
    class: "fb-btn",
    "aria-label": tr("Zoom both in (+)"),
    title: tr("Zoom both in (+)"),
    text: "+",
  });
  const zoomFeat = btn({
    class: "fb-btn",
    "aria-pressed": "true",
    text: tr("Fit the feature"),
    title: tr("Zoom both to the feature (F)"),
  });
  const zoom = div(
    "fb-zoom",
    { role: "group", "aria-label": tr("Zoom both boards"), hidden: "" },
    [zoomWhole, zoomOut, zoomIn, zoomFeat],
  );
  const capMeta = div("fb-capmeta");
  const cap = h("p", { class: "fb-cap", "aria-live": "polite" });
  const player = div("fb-player", null, [
    div("fb-ctl", null, [play, prev, next, reset, before, zoom]),
    div("fb-capwrap", null, [capMeta, cap]),
  ]);
  const list = h("ol", { class: "fb-list" });
  const rail = h(
    "aside",
    { class: "fb-rail", "aria-label": tr("Bound elements") },
    [
      div("fb-eyebrow", { text: tr("Bound elements") }),
      list,
      h("p", {
        class: "fb-how",
        text: tr(
          "Numbered elements form the walkthrough; buttons and links with a number are pressed during playback. Elements marked · are bound without a step. You can also click the board itself. The element names here were written by Claude when binding; the boards are the designers'.",
        ),
      }),
    ],
  );
  const main = div("fb-main", null, [vbar, tabs, stage, player]);
  root.appendChild(bar);
  root.appendChild(div("fb-body", null, [main, rail]));
  document.body.appendChild(root);

  return {
    root,
    close,
    eyebrow,
    title,
    meta,
    open,
    seq,
    seqPrev,
    seqNext,
    seqPos,
    vbar,
    tabs,
    fit: fitEl,
    split,
    stage,
    loading,
    failed,
    play,
    prev,
    next,
    reset,
    before,
    zoom,
    zoomWhole,
    zoomOut,
    zoomIn,
    zoomFeat,
    cap,
    capMeta,
    list,
  };
}

export function renderPlayerControls(ctx: ViewerContext): void {
  const ui = ctx.ui!;
  const cur = ctx.cur!;
  const hasSteps = cur.steps.some((x) => x.step != null);
  ui.play.textContent = tr(
    cur.playing
      ? "Pause"
      : cur.stepIdx == null
        ? hasSteps
          ? "Play walkthrough"
          : "Tour elements"
        : cur.stepIdx >= cur.steps.length - 1
          ? "Play again"
          : "Resume",
  );
  ui.play.setAttribute("aria-pressed", String(!!cur.playing));
  ui.prev.disabled = cur.stepIdx == null || cur.stepIdx <= 0;
  ui.next.disabled = cur.stepIdx != null && cur.stepIdx >= cur.steps.length - 1;
}

export function renderZoomControls(ctx: ViewerContext): void {
  const ui = ctx.ui;
  const cur = ctx.cur;
  if (!ui || !cur || !cur.cmp) return;
  const t = cur.cmp.t;
  ui.zoomOut.disabled = t <= 0;
  ui.zoomIn.disabled = t >= 1;
  ui.zoomWhole.setAttribute("aria-pressed", String(t <= 0));
  ui.zoomFeat.setAttribute("aria-pressed", String(t >= 1));
}

export function renderSequenceNav(ctx: ViewerContext): void {
  const ui = ctx.ui;
  const cur = ctx.cur;
  const seq = ctx.seq;
  if (!ui || !cur) return;
  const i = seq ? seq.indexOf(cur.fid) : -1;
  ui.seq.hidden = !(seq && seq.length > 1 && i >= 0);
  if (ui.seq.hidden || !seq) return;
  ui.seqPos.textContent = i + 1 + " / " + seq.length;
  ui.seqPrev.disabled = i <= 0;
  ui.seqNext.disabled = i >= seq.length - 1;
}

/** The ways a feature is drawn, as switches above the boards, and the compare toggle. */
export function renderVariantBar(ctx: ViewerContext): void {
  const ui = ctx.ui!;
  const cur = ctx.cur!;
  const fid = cur.fid;
  const sessionToken = cur.token;
  const vs = variantsOf(ctx.data, fid);
  ui.vbar.textContent = "";
  ui.vbar.hidden = vs.length < 2;
  if (vs.length < 2) return;
  ui.vbar.appendChild(h("span", { class: "fb-vlab", text: tr("Ways drawn") }));
  vs.forEach((v) => {
    const stt = variantState(ctx.data, ctx.opts, fid, v.name);
    const active = cur.cmp
      ? v.name === cur.cmp.a || v.name === cur.cmp.b
      : v.name === cur.variant;
    const b = btn(
      {
        class: "fb-vchip" + (stt === "rejected" ? " is-rejected" : ""),
        "aria-pressed": String(active),
      },
      [
        v.title,
        stt
          ? h("small", {
              text: tr(stt === "chosen" ? "chosen" : "not chosen"),
            })
          : null,
      ],
    );
    on(b, "click", () => {
      const live = ctx.cur;
      if (!live || live.token !== sessionToken) return;
      if (live.cmp) {
        if (v.name !== live.cmp.a)
          ctx.open(fid, { compare: [live.cmp.a, v.name] });
      } else if (v.name !== live.variant) {
        ctx.open(fid, { variant: v.name });
      }
    });
    ui.vbar.appendChild(b);
  });
  const cmpBtn = btn({
    class: "fb-btn fb-cmp",
    "aria-pressed": String(!!cur.cmp),
    text: tr(cur.cmp ? "Show one" : "Compare side by side"),
  });
  on(cmpBtn, "click", () => {
    const live = ctx.cur;
    if (!live || live.token !== sessionToken) return;
    if (live.cmp) ctx.open(fid, { variant: live.cmp.a });
    else ctx.open(fid, { compare: true });
  });
  ui.vbar.appendChild(cmpBtn);
}

export function renderBoardTabs(
  ctx: ViewerContext,
  onSelectBoard: (cid: string, file: string) => void,
): void {
  const ui = ctx.ui!;
  const cur = ctx.cur!;
  ui.tabs.textContent = "";
  const bs = cur.cmp ? [] : boardsFor(ctx.data, cur.fid, cur.variant);
  ui.tabs.hidden = bs.length < 2;
  bs.forEach((x) => {
    const n = cur.items.filter(
      (it) => it.canvas === x.canvas && it.board === x.board,
    ).length;
    const active =
      cur.active && cur.active.cid === x.canvas && cur.active.file === x.board;
    const b = btn(
      { class: "fb-tab", role: "tab", "aria-selected": String(!!active) },
      [
        shortTitle(ctx.data, x.canvas, x.board),
        h("span", { class: "fb-n", text: String(n) }),
      ],
    );
    on(b, "click", () => onSelectBoard(x.canvas, x.board));
    ui.tabs.appendChild(b);
  });
}

export function renderElementRail(
  ctx: ViewerContext,
  onSelectItem: (it: ViewerItem) => void,
  onHoverItem: (index: number | null) => void,
): void {
  const ui = ctx.ui!;
  const cur = ctx.cur!;
  ui.list.textContent = "";
  cur.items.forEach((it) => {
    const active = !!cur.focus && cur.focus.includes(it.i);
    const b = btn(
      {
        class: "fb-item",
        "data-i": it.i,
        "aria-current": active ? "step" : null,
      },
      [
        h("span", {
          class: "fb-step" + (it.step == null ? " is-plain" : ""),
          text: it.step == null ? "·" : String(it.step),
        }),
        h("span", { class: "fb-lab" }, [
          h("span", { text: it.label }),
          h("small", {
            text:
              (it.prefix ? it.prefix + " · " : "") +
              (cur.cmp && it.variant
                ? variantTitle(ctx.data, cur.fid, it.variant) + " · "
                : "") +
              shortTitle(ctx.data, it.canvas, it.board) +
              (it.recs.length > 1 ? " · " + it.recs.length + " parts" : ""),
          }),
        ]),
      ],
    );
    on(b, "click", () => onSelectItem(it));
    on(b, "mouseenter", () => onHoverItem(it.i));
    on(b, "mouseleave", () => onHoverItem(null));
    ui.list.appendChild(h("li", null, [b]));
  });
}

/**
 * Mounts compare panes through the React `FeatureMapIslands.mountFeatureComparison` bridge when
 * available, falling back cleanly to the viewer's own DOM chrome if disabled or unavailable.
 */
export function mountComparePanes(
  ctx: ViewerContext,
  names: [string, string],
): ComparisonPaneHost[] {
  const ui = ctx.ui!;
  const cur = ctx.cur!;
  const fid = cur.fid;
  const sessionToken = cur.token;
  const islands = (
    window as unknown as { FeatureMapIslands?: FeatureMapIslandsBridge }
  ).FeatureMapIslands;
  if (islands && typeof islands.mountFeatureComparison === "function") {
    try {
      const mounted = islands.mountFeatureComparison(ui.split, {
        panes: names.map((name) => ({
          name,
          title: variantTitle(ctx.data, fid, name),
          state: variantState(ctx.data, ctx.opts, fid, name),
        })),
        onPlay: (name) => {
          const live = ctx.cur;
          if (live && live.token === sessionToken && live.cmp) {
            ctx.open(fid, { variant: name });
          }
        },
        t: tr,
      });
      if (
        mounted &&
        Array.isArray(mounted.panes) &&
        mounted.panes.length === 2 &&
        mounted.panes.every((pane) => pane && pane.fitHost && pane.errorHost) &&
        typeof mounted.unmount === "function"
      ) {
        cur.compareUnmount = mounted.unmount;
        return mounted.panes;
      }
      if (mounted && typeof mounted.unmount === "function") {
        mounted.unmount();
      }
    } catch (err) {
      console.warn(
        "Could not mount React comparison panes; using the legacy renderer.",
        err,
      );
    }
  }
  ui.split.textContent = "";
  return names.map((name) => {
    const stt = variantState(ctx.data, ctx.opts, fid, name);
    const playBtn = btn({
      class: "fb-btn fb-ghost",
      text: tr("Play this one"),
    });
    on(playBtn, "click", () => {
      const live = ctx.cur;
      if (live && live.token === sessionToken && live.cmp) {
        ctx.open(fid, { variant: name });
      }
    });
    const fitEl = div("fb-fit fb-vp");
    const errorHost = div("fb-pfail-host");
    const pane = h(
      "section",
      { class: "fb-pane", "aria-label": variantTitle(ctx.data, fid, name) },
      [
        div("fb-phead", null, [
          h("b", { text: variantTitle(ctx.data, fid, name) }),
          stt
            ? h("span", {
                class: "fb-vst " + stt,
                text: tr(stt === "chosen" ? "chosen" : "not chosen"),
              })
            : null,
          playBtn,
        ]),
        div("fb-pstage", null, [fitEl, errorHost]),
      ],
    );
    ui.split.appendChild(pane);
    return { name, fitHost: fitEl, errorHost };
  });
}
