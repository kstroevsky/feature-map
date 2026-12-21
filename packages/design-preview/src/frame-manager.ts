import { boardDef, canvasDef } from "./binding-resolver";
import { div, h, on, setSize, sleep, svgEl } from "./dom";
import { hits, instances, measureFrame, pickInstance } from "./highlight-layer";
import {
  PREVIEW_SANDBOX,
  createPreviewNonce,
  injectPreviewBridge,
  isBootedMessage,
  parseBridgeMessage,
  postBridgeCommand,
} from "./preview-bridge";
import type {
  ViewerContext,
  ViewerFrame,
  ViewerItem,
  ViewerSession,
} from "./types";

const READY_TIMEOUT_MS = 9000;
const MEASURE_WAIT_MS = 150;
const CLICK_VIEW_WAIT_MS = 1000;

export function isFrameShown(
  cur: ViewerSession | null,
  fr: ViewerFrame,
): boolean {
  return (
    !!cur && (cur.active === fr || (!!cur.cmp && cur.cmp.frames.includes(fr)))
  );
}

export function destroyBoardFrame(fr: ViewerFrame): void {
  if (fr.dispose) {
    fr.dispose();
    delete fr.dispose;
  }
  delete fr.requestMeasure;
  delete fr.clickView;
  fr.timers.forEach(clearTimeout);
  fr.timers.length = 0;
  if (fr.prevWrap) {
    const prevIfr = fr.prevWrap.querySelector("iframe");
    if (prevIfr) prevIfr.srcdoc = "";
  }
  [fr.wrap, fr.prevWrap, fr.panLayer].forEach((node) => {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  });
  fr.loaded = false;
  fr.rects = {};
  delete fr.prevWrap;
  delete fr.panLayer;
  delete fr.fitEl;
}

export function makeBoardFrame(
  ctx: ViewerContext,
  cid: string,
  file: string,
  host: HTMLElement,
  prefix = "",
  variant?: string,
): ViewerFrame {
  const cur = ctx.cur!;
  const key = prefix + cid + "/" + file;
  if (cur.frames[key]) return cur.frames[key]!;
  const b = boardDef(ctx.data, cid, file)!;
  const c = canvasDef(ctx.data, cid)!;
  const nonce = createPreviewNonce();
  const wrap = div("fb-board");
  const ifr = h("iframe", {
    title: b.title + " · " + c.title,
    scrolling: "no",
    sandbox: PREVIEW_SANDBOX,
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
    nonce,
    loaded: false,
    rects: {},
    failed: false,
    timers: [],
    ready: Promise.resolve(false),
    ...(variant ? { variant } : {}),
  };
  cur.frames[key] = fr;

  let disposed = false;
  let readyDone = false;
  let readyTimer: ReturnType<typeof setTimeout> | null = null;
  let measureSeq = 0;
  const waiters: Array<{
    seq: number;
    exact: boolean;
    timer: ReturnType<typeof setTimeout>;
    resolve: (clicked: boolean) => void;
  }> = [];

  const flushWaiters = (ackSeq?: number, clicked = false, forceAll = false) => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i]!;
      const matched = forceAll
        ? true
        : w.exact
          ? ackSeq === w.seq
          : ackSeq === undefined || ackSeq >= w.seq;
      if (matched) {
        clearTimeout(w.timer);
        waiters.splice(i, 1);
        w.resolve(!forceAll && ackSeq === w.seq ? clicked : false);
      }
    }
  };

  let resolveReady!: (ok: boolean) => void;
  fr.ready = new Promise<boolean>((resolve) => {
    resolveReady = resolve;
  });

  const detachListeners = () => {
    if (readyTimer) {
      clearTimeout(readyTimer);
      readyTimer = null;
    }
    window.removeEventListener("message", onMsg);
    ifr.removeEventListener("load", onLoad);
  };

  const finishReady = (ok: boolean) => {
    if (readyDone) return;
    readyDone = true;
    fr.loaded = ok;
    fr.failed = !ok;
    if (readyTimer) {
      clearTimeout(readyTimer);
      readyTimer = null;
    }
    if (!ok) {
      detachListeners();
    }
    resolveReady(ok);
  };

  const startReadyDeadline = () => {
    if (disposed || readyDone) return;
    if (!readyTimer) {
      readyTimer = setTimeout(() => {
        if (!readyDone) finishReady(false);
      }, READY_TIMEOUT_MS);
    }
    postBridgeCommand(ifr.contentWindow, nonce, { type: "measure" });
  };

  const onLoad = () => {
    startReadyDeadline();
  };

  const onMsg = (e: MessageEvent) => {
    if (disposed) return;
    if (!ctx.cur || ctx.cur.frames[key] !== fr) {
      fr.dispose?.();
      return;
    }
    if (isBootedMessage(e, ifr.contentWindow)) {
      startReadyDeadline();
      return;
    }
    const msg = parseBridgeMessage(e, ifr.contentWindow, nonce);
    if (!msg) return;
    if (msg.type === "navigate") {
      if (
        !fr.variant &&
        isFrameShown(ctx.cur, fr) &&
        boardDef(ctx.data, fr.cid, msg.href)
      ) {
        void ctx.showBoard(fr.cid, msg.href);
      }
      return;
    }
    fr.rects = msg.rects;
    flushWaiters(msg.seq, msg.clicked === true);
    if (!readyDone && msg.ready) {
      finishReady(true);
      return;
    }
    if (fr.loaded && isFrameShown(ctx.cur, fr)) {
      measureFrame(ctx.cur, fr);
    }
  };

  const sendAndWait = (
    command:
      | { type: "measure"; seq: number }
      | { type: "clickView"; selector: string; seq: number },
    exact: boolean,
    timeoutMs: number,
  ): Promise<boolean> => {
    if (disposed || !fr.loaded) return Promise.resolve(false);
    if (!postBridgeCommand(ifr.contentWindow, nonce, command)) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      const waiter = {
        seq: command.seq,
        exact,
        resolve,
        timer: setTimeout(() => {
          const idx = waiters.indexOf(waiter);
          if (idx >= 0) waiters.splice(idx, 1);
          resolve(false);
        }, timeoutMs),
      };
      waiters.push(waiter);
    });
  };

  fr.requestMeasure = () =>
    sendAndWait(
      { type: "measure", seq: ++measureSeq },
      false,
      MEASURE_WAIT_MS,
    ).then(() => {});

  fr.clickView = (selector: string) =>
    sendAndWait(
      { type: "clickView", selector, seq: ++measureSeq },
      true,
      CLICK_VIEW_WAIT_MS,
    );

  fr.dispose = () => {
    if (disposed) return;
    disposed = true;
    detachListeners();
    flushWaiters(undefined, false, true);
    finishReady(false);
    ifr.srcdoc = "";
  };

  on(window, "message", onMsg as EventListener);
  on(ifr, "load", onLoad);

  ctx.loader
    .loadBoardHtml(c, file)
    .then((srcdoc) => {
      if (disposed || !ctx.cur || ctx.cur.frames[key] !== fr) return;
      ifr.srcdoc = injectPreviewBridge(srcdoc, {
        nonce,
        bw: b.w,
        bh: b.h,
        hasViews: !!(b.views && b.views.length > 0),
        canNavigate: !fr.variant,
      });
    })
    .catch(() => {
      finishReady(false);
    });

  return fr;
}

/**
 * A board with views (tabs of one page): an element that belongs to a view needs that view open first.
 * The view's `click` selector is pressed inside the sandboxed board once, then the board is measured again.
 */
export function openBoardView(
  ctx: ViewerContext,
  fr: ViewerFrame,
  it: { recs?: Array<{ view?: string }> },
): Promise<void> {
  const view = it.recs && it.recs[0] && it.recs[0].view;
  if (!view || !fr.loaded || fr.view === view || !fr.clickView) {
    return Promise.resolve();
  }
  const board = boardDef(ctx.data, fr.cid, fr.file);
  const v = board && board.views && board.views.find((x) => x.id === view);
  if (!v || !v.click) return Promise.resolve();
  return fr.clickView(v.click).then((clicked) => {
    if (!clicked) return;
    fr.view = view;
    return sleep(ctx.rm ? 60 : 250).then(() =>
      fr.requestMeasure ? fr.requestMeasure() : Promise.resolve(),
    );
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
  if (
    !postBridgeCommand(fr.ifr.contentWindow, fr.nonce, {
      type: "reveal",
      key: String(rec.order),
      inst: q.inst,
      smooth: !ctx.rm,
    })
  ) {
    return Promise.resolve();
  }
  return sleep(ctx.rm ? 80 : 550).then(() =>
    fr.requestMeasure ? fr.requestMeasure() : Promise.resolve(),
  );
}
