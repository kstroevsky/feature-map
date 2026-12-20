import { boardDef, canvasDef } from "./binding-resolver";
import { dispatchMouse, div, h, on, setSize, sleep, svgEl } from "./dom";
import { hits, instances, measureFrame, pickInstance } from "./highlight-layer";
import type {
  BoardDef,
  ViewerContext,
  ViewerFrame,
  ViewerItem,
  ViewerSession,
} from "./types";

export function visibleBound(doc: Document): boolean {
  const els = doc.querySelectorAll("[data-fb-key]");
  for (let i = 0; i < els.length; i++) {
    const r = els[i]!.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
  }
  return false;
}

export function clickBoardView(
  board: BoardDef | undefined,
  doc: Document,
  win: Window | null,
  viewId: string | undefined,
): boolean {
  if (!viewId || !board || !board.views || !win) return false;
  const v = board.views.find((x) => x.id === viewId);
  let el: Element | null;
  try {
    el = v && v.click ? doc.querySelector(v.click) : null;
  } catch {
    el = null;
  }
  if (!el) return false;
  dispatchMouse(win, el, "click");
  return true;
}

export function isFrameShown(
  cur: ViewerSession | null,
  fr: ViewerFrame,
): boolean {
  return (
    !!cur && (cur.active === fr || (!!cur.cmp && cur.cmp.frames.includes(fr)))
  );
}

export function destroyBoardFrame(fr: ViewerFrame): void {
  if (fr.cancelReady) {
    fr.cancelReady();
    delete fr.cancelReady;
  }
  fr.timers.forEach(clearTimeout);
  fr.timers.length = 0;
  [fr.wrap, fr.prevWrap, fr.panLayer].forEach((node) => {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  });
  fr.doc = null;
  fr.rects = {};
  delete fr.prevWrap;
  delete fr.panLayer;
  delete fr.fitEl;
}

export function hookBoardDoc(ctx: ViewerContext, fr: ViewerFrame): void {
  const doc = fr.doc;
  if (!doc || fr.hooked) return;
  fr.hooked = true;
  on(
    doc,
    "click",
    (e) => {
      const target = e.target as Element | null;
      const anchor =
        target && target.closest ? target.closest("a[href]") : null;
      if (!anchor) return;
      e.preventDefault();
      if (fr.variant) return;
      const href = (anchor.getAttribute("href") || "")
        .split("#")[0]!
        .replace(/^\.\//, "");
      if (href && boardDef(ctx.data, fr.cid, href)) {
        void ctx.showBoard(fr.cid, href);
      }
    },
    true,
  );
  let pending = false;
  const soon = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (isFrameShown(ctx.cur, fr)) measureFrame(ctx.cur, fr);
    });
  };
  try {
    new MutationObserver(soon).observe(doc.body || doc.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  } catch {
    /* measure on demand */
  }
  on(doc, "scroll", soon, true);
  if (doc.fonts && doc.fonts.ready) void doc.fonts.ready.then(soon);
  [250, 900, 2200].forEach((ms) => {
    fr.timers.push(setTimeout(soon, ms));
  });
}

export function makeBoardFrame(
  ctx: ViewerContext,
  cid: string,
  file: string,
  host: HTMLElement,
  prefix = "",
): ViewerFrame {
  const cur = ctx.cur!;
  const key = prefix + cid + "/" + file;
  if (cur.frames[key]) return cur.frames[key]!;
  const b = boardDef(ctx.data, cid, file)!;
  const c = canvasDef(ctx.data, cid)!;
  const wrap = div("fb-board");
  const ifr = h("iframe", {
    title: b.title + " · " + c.title,
    scrolling: "no",
  });
  setSize(wrap, b.w, b.h);
  setSize(ifr, b.w, b.h);
  const svg = svgEl("svg", {
    class: "fb-ov",
    width: b.w,
    height: b.h,
    viewBox: "0 0 " + b.w + " " + b.h,
    "aria-hidden": "true",
  });
  wrap.appendChild(ifr);
  wrap.appendChild(svg);
  wrap.hidden = true;
  host.appendChild(wrap);
  const fr: ViewerFrame = {
    key,
    cid,
    file,
    b,
    wrap,
    ifr,
    svg,
    doc: null,
    rects: {},
    failed: false,
    timers: [],
    ready: Promise.resolve(false),
  };
  cur.frames[key] = fr;
  fr.ready = new Promise<boolean>((resolve) => {
    let done = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let polling = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      fr.failed = !ok;
      if (pollTimer) clearTimeout(pollTimer);
      window.removeEventListener("message", onMsg);
      ifr.removeEventListener("load", waitForElements);
      resolve(ok);
    };
    fr.cancelReady = () => finish(false);
    const onMsg = (e: MessageEvent) => {
      if (
        e.source === ifr.contentWindow &&
        e.data &&
        (e.data as { type?: string }).type === "__dc_booted"
      ) {
        waitForElements();
      }
    };
    const waitForElements = () => {
      if (done || polling) return;
      polling = true;
      const t0 = Date.now();
      const poll = () => {
        if (done) return;
        if (!ctx.cur || ctx.cur.frames[key] !== fr) {
          finish(false);
          return;
        }
        try {
          fr.doc = ifr.contentDocument;
        } catch {
          finish(false);
          return;
        }
        // Loaded once a bound element is visible; on a board with views, once one exists (it may wait on a closed tab).
        if (
          fr.doc &&
          (visibleBound(fr.doc) ||
            (b.views &&
              b.views.length > 0 &&
              !!fr.doc.querySelector("[data-fb-key]")))
        ) {
          hookBoardDoc(ctx, fr);
          finish(true);
          return;
        }
        if (Date.now() - t0 > 9000) {
          finish(false);
          return;
        }
        pollTimer = setTimeout(poll, 120);
      };
      poll();
    };
    on(window, "message", onMsg as EventListener);
    on(ifr, "load", waitForElements);
    ctx.loader
      .loadBoardHtml(c, file)
      .then((srcdoc) => {
        if (done || !ctx.cur || ctx.cur.frames[key] !== fr) return;
        ifr.srcdoc = srcdoc;
      })
      .catch(() => {
        finish(false);
      });
  });
  return fr;
}

/**
 * A board with views (tabs of one page): an element that belongs to a view needs that view open first.
 * The view's `click` selector is pressed inside the board once, then the board is measured again.
 */
export function openBoardView(
  ctx: ViewerContext,
  fr: ViewerFrame,
  it: { recs?: Array<{ view?: string }> },
): Promise<void> {
  const view = it.recs && it.recs[0] && it.recs[0].view;
  if (!view || !fr.doc || fr.view === view) return Promise.resolve();
  if (
    !clickBoardView(
      boardDef(ctx.data, fr.cid, fr.file),
      fr.doc,
      fr.ifr.contentWindow,
      view,
    )
  ) {
    return Promise.resolve();
  }
  fr.view = view;
  return sleep(ctx.rm ? 60 : 250).then(() => {
    if (isFrameShown(ctx.cur, fr)) measureFrame(ctx.cur, fr);
  });
}

/** Scrolls the item's element into view when it is off screen inside a scrolling board. */
export function revealItem(
  ctx: ViewerContext,
  fr: ViewerFrame,
  it: ViewerItem,
): Promise<void> {
  const rec = it.recs[0];
  const q = rec ? pickInstance(fr, rec) : null;
  if (!rec || !q || hits(fr, q)) return Promise.resolve();
  if (
    instances(fr, rec).length === 1 &&
    q.x >= 0 &&
    q.y >= 0 &&
    q.x + q.w <= fr.b.w &&
    q.y + q.h <= fr.b.h
  ) {
    return Promise.resolve();
  }
  try {
    q.el.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: ctx.rm ? "auto" : "smooth",
    });
  } catch {
    return Promise.resolve();
  }
  return sleep(ctx.rm ? 80 : 550).then(() => {
    if (isFrameShown(ctx.cur, fr)) measureFrame(ctx.cur, fr);
  });
}
