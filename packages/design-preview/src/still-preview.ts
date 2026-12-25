import {
  boardDef,
  boardRank,
  canvasDef,
  countBindings,
  defaultVariant,
  recsFor,
} from "./binding-resolver";
import { div, h, on, setSize, svgEl, tr } from "./dom";
import {
  PREVIEW_SANDBOX,
  createPreviewNonce,
  injectPreviewBridge,
  isBootedMessage,
  parseBridgeMessage,
  postBridgeCommand,
} from "./preview-bridge";
import type { RuntimeLoader } from "./runtime-loader";
import type {
  BindingRecord,
  FeatureBindData,
  FeatureBindOptions,
  PreviewHandle,
  PreviewOptions,
  RectInstance,
} from "./types";

const READY_TIMEOUT_MS = 9000;

/**
 * A still preview of a feature on its board, without opening the full viewer:
 * picks the board with most of its elements (the chosen way, else the first not rejected),
 * zooms to them and outlines them. Nothing in it can be pressed.
 */
export function renderStillPreview(
  data: FeatureBindData | null,
  opts: FeatureBindOptions,
  loader: RuntimeLoader,
  id: string,
  host: Element | null | undefined,
  options?: PreviewOptions,
): PreviewHandle | null {
  if (!data || !countBindings(data, id) || !host) return null;
  const recs = recsFor(data, id, defaultVariant(data, opts, id));
  const by: Record<string, BindingRecord[]> = {};
  recs.forEach((r) => {
    const k = r.canvas + "\n" + r.board;
    (by[k] = by[k] || []).push(r);
  });
  const keys = Object.keys(by).sort((a, b) => {
    const la = by[a]!;
    const lb = by[b]!;
    const x = la[0]!;
    const y = lb[0]!;
    return (
      lb.length - la.length ||
      boardRank(data, x.canvas, x.board) - boardRank(data, y.canvas, y.board)
    );
  });
  const mine = keys[0] ? by[keys[0]] : undefined;
  const firstRec = mine && mine[0];
  if (!mine || !firstRec) return null;
  const cid = firstRec.canvas;
  const file = firstRec.board;
  const b = boardDef(data, cid, file);
  const c = canvasDef(data, cid);
  if (!b || !c) return null;

  let dead = false;
  const nonce = createPreviewNonce();
  const H = (options && options.height) || 220;
  const stage = div("fb-prev-stage");
  const ifr = h("iframe", {
    title: "",
    scrolling: "no",
    tabindex: "-1",
    "aria-hidden": "true",
    sandbox: PREVIEW_SANDBOX,
  });
  setSize(ifr, b.w, b.h);
  const svg = svgEl("svg", {
    class: "fb-prev-ov",
    width: b.w,
    height: b.h,
    viewBox: "0 0 " + b.w + " " + b.h,
    "aria-hidden": "true",
  });
  stage.appendChild(ifr);
  stage.appendChild(svg);
  const waitEl = div("fb-prev-wait", null, [tr("Loading the design…")]);
  const frame = div("fb-prev-frame", null, [stage, waitEl]);
  frame.style.height = H + "px";
  const box = h(
    "figure",
    {
      class: "fb-prev",
      role: "img",
      "aria-label": tr("How it looks on " + b.title),
    },
    [
      frame,
      h("figcaption", { class: "fb-prev-cap" }, [
        b.title +
          (keys.length > 1
            ? " · " + tr("and " + (keys.length - 1) + " more")
            : ""),
      ]),
    ],
  );
  host.appendChild(box);

  const place = (x1: number, y1: number, x2: number, y2: number) => {
    const W = frame.clientWidth || 320;
    const m = Math.max(40, Math.max(x2 - x1, y2 - y1) * 0.35);
    const px1 = Math.max(0, x1 - m);
    const py1 = Math.max(0, y1 - m);
    const px2 = Math.min(b.w, x2 + m);
    const py2 = Math.min(b.h, y2 + m);
    const sc = Math.min(W / (px2 - px1), H / (py2 - py1), 1);
    const cx = (px1 + px2) / 2;
    const cy = (py1 + py2) / 2;
    const tx = Math.min(0, Math.max(W - b.w * sc, W / 2 - cx * sc));
    const ty = Math.min(0, Math.max(H - b.h * sc, H / 2 - cy * sc));
    stage.style.transform =
      "translate(" + tx + "px," + ty + "px) scale(" + sc + ")";
    svg.setAttribute("stroke-width", String(Math.max(2, 2.5 / sc)));
  };

  const show = (rects: Record<string, RectInstance[]>) => {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const want: Record<string, number> = {};
    mine.forEach((r) => {
      want[String(r.order)] = 1;
    });
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    Object.keys(want).forEach((k) => {
      const list = rects[k] || [];
      for (let i = 0; i < list.length; i++) {
        const q = list[i]!;
        const right = q.x + q.w;
        const bottom = q.y + q.h;
        if (
          q.w < 1 ||
          q.h < 1 ||
          right < 0 ||
          bottom < 0 ||
          q.x > b.w ||
          q.y > b.h
        ) {
          continue;
        }
        svg.appendChild(
          svgEl("rect", {
            class: "fb-prev-box",
            x: q.x - 4,
            y: q.y - 4,
            width: q.w + 8,
            height: q.h + 8,
            rx: 6,
          }),
        );
        x1 = Math.min(x1, q.x);
        y1 = Math.min(y1, q.y);
        x2 = Math.max(x2, right);
        y2 = Math.max(y2, bottom);
      }
    });
    if (!isFinite(x1)) {
      x1 = 0;
      y1 = 0;
      x2 = b.w;
      y2 = b.h;
    }
    place(x1, y1, x2, y2);
    box.classList.add("is-ready");
  };

  let failTimer: ReturnType<typeof setTimeout> | null = null;
  let showTimer: ReturnType<typeof setTimeout> | null = null;
  let latestRects: Record<string, RectInstance[]> = Object.create(null);
  let showScheduled = false;

  const detach = () => {
    if (failTimer) {
      clearTimeout(failTimer);
      failTimer = null;
    }
    window.removeEventListener("message", onMsg);
    ifr.removeEventListener("load", onLoad);
  };

  const startDeadline = () => {
    if (dead || showScheduled) return;
    if (!failTimer) {
      failTimer = setTimeout(() => {
        if (dead || showScheduled) return;
        detach();
        box.classList.add("is-failed");
        waitEl.textContent = tr(
          "The design did not load here; open it on the design.",
        );
      }, READY_TIMEOUT_MS);
    }
    postBridgeCommand(ifr.contentWindow, nonce, { type: "measure" });
  };

  const onLoad = () => {
    startDeadline();
  };

  const onMsg = (e: MessageEvent) => {
    if (dead) return;
    if (isBootedMessage(e, ifr.contentWindow)) {
      startDeadline();
      return;
    }
    const msg = parseBridgeMessage(e, ifr.contentWindow, nonce);
    if (!msg || msg.type !== "measure") return;
    latestRects = msg.rects;
    if (msg.ready && !showScheduled) {
      showScheduled = true;
      if (failTimer) {
        clearTimeout(failTimer);
        failTimer = null;
      }
      showTimer = setTimeout(() => {
        if (dead) return;
        detach();
        show(latestRects);
      }, 250);
    }
  };

  on(window, "message", onMsg as EventListener);
  on(ifr, "load", onLoad);

  const viewDef =
    firstRec.view && b.views
      ? b.views.find((x) => x.id === firstRec.view)
      : undefined;

  loader
    .loadBoardHtml(c, file)
    .then((srcdoc) => {
      if (dead) return;
      ifr.srcdoc = injectPreviewBridge(srcdoc, {
        nonce,
        bw: b.w,
        bh: b.h,
        hasViews: false,
        canNavigate: false,
        ...(viewDef && viewDef.click ? { viewSelector: viewDef.click } : {}),
      });
    })
    .catch(() => {
      if (dead) return;
      detach();
      box.classList.add("is-failed");
      waitEl.textContent = tr("The design did not load here.");
    });

  return {
    board: b.title,
    destroy: () => {
      dead = true;
      detach();
      if (showTimer) clearTimeout(showTimer);
      ifr.srcdoc = "";
      if (box.parentNode) box.parentNode.removeChild(box);
    },
  };
}
