import {
  boardDef,
  boardRank,
  canvasDef,
  countBindings,
  defaultVariant,
  recsFor,
} from "./binding-resolver";
import { div, h, on, setSize, svgEl } from "./dom";
import { clickBoardView, visibleBound } from "./frame-manager";
import type { RuntimeLoader } from "./runtime-loader";
import type {
  BindingRecord,
  FeatureBindData,
  FeatureBindOptions,
  PreviewHandle,
  PreviewOptions,
} from "./types";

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
  const H = (options && options.height) || 220;
  const stage = div("fb-prev-stage");
  const ifr = h("iframe", {
    title: "",
    scrolling: "no",
    tabindex: "-1",
    "aria-hidden": "true",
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
  const waitEl = div("fb-prev-wait", null, ["Loading the design…"]);
  const frame = div("fb-prev-frame", null, [stage, waitEl]);
  frame.style.height = H + "px";
  const box = h(
    "figure",
    {
      class: "fb-prev",
      role: "img",
      "aria-label": "How it looks on " + b.title,
    },
    [
      frame,
      h("figcaption", { class: "fb-prev-cap" }, [
        b.title +
          (keys.length > 1 ? " · and " + (keys.length - 1) + " more" : ""),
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

  const show = (doc: Document) => {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const want: Record<string, number> = {};
    mine.forEach((r) => {
      want[String(r.order)] = 1;
    });
    const els = doc.querySelectorAll("[data-fb-key]");
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (let i = 0; i < els.length; i++) {
      const el = els[i]!;
      if (!want[el.getAttribute("data-fb-key") || ""]) continue;
      const q = el.getBoundingClientRect();
      if (
        q.width < 1 ||
        q.height < 1 ||
        q.right < 0 ||
        q.bottom < 0 ||
        q.left > b.w ||
        q.top > b.h
      ) {
        continue;
      }
      svg.appendChild(
        svgEl("rect", {
          class: "fb-prev-box",
          x: q.left - 4,
          y: q.top - 4,
          width: q.width + 8,
          height: q.height + 8,
          rx: 6,
        }),
      );
      x1 = Math.min(x1, q.left);
      y1 = Math.min(y1, q.top);
      x2 = Math.max(x2, q.right);
      y2 = Math.max(y2, q.bottom);
    }
    if (!isFinite(x1)) {
      x1 = 0;
      y1 = 0;
      x2 = b.w;
      y2 = b.h;
    }
    place(x1, y1, x2, y2);
    box.classList.add("is-ready");
  };

  const t0 = Date.now();
  let viewed = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let showTimer: ReturnType<typeof setTimeout> | null = null;
  const poll = () => {
    if (dead) return;
    let doc: Document | null;
    try {
      doc = ifr.contentDocument;
    } catch {
      doc = null;
    }
    if (
      doc &&
      !viewed &&
      clickBoardView(b, doc, ifr.contentWindow, firstRec.view)
    ) {
      viewed = true;
    }
    if (doc && visibleBound(doc)) {
      const readyDoc = doc;
      showTimer = setTimeout(() => {
        if (!dead) show(readyDoc);
      }, 250);
      return;
    }
    if (Date.now() - t0 > 9000) {
      box.classList.add("is-failed");
      waitEl.textContent =
        "The design did not load here; open it on the design.";
      return;
    }
    pollTimer = setTimeout(poll, 150);
  };

  on(ifr, "load", poll);
  loader
    .loadBoardHtml(c, file)
    .then((srcdoc) => {
      if (!dead) ifr.srcdoc = srcdoc;
    })
    .catch(() => {
      if (dead) return;
      box.classList.add("is-failed");
      waitEl.textContent = "The design did not load here.";
    });

  return {
    board: b.title,
    destroy: () => {
      dead = true;
      if (pollTimer) clearTimeout(pollTimer);
      if (showTimer) clearTimeout(showTimer);
      ifr.srcdoc = "";
      if (box.parentNode) box.parentNode.removeChild(box);
    },
  };
}
