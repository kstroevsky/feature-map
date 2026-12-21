import { insertAfterCsp } from "./runtime-loader";
import type { RectInstance } from "./types";

export const PREVIEW_BRIDGE_CHANNEL = "fb-preview";
export const PREVIEW_SANDBOX = "allow-scripts";

const MAX_BRIDGE_KEYS = 2000;
const MAX_BRIDGE_INSTANCES = 200;
const MAX_HREF_LENGTH = 512;

export interface PreviewBridgeConfig {
  nonce: string;
  bw: number;
  bh: number;
  hasViews: boolean;
  canNavigate: boolean;
  viewSelector?: string;
}

interface SerializedBridgeConfig {
  c: string;
  n: string;
  w: number;
  h: number;
  v: boolean;
  g: boolean;
  s: string;
}

export type ParentToBridgeCommand =
  | { type: "measure"; seq?: number }
  | { type: "clickView"; selector: string; seq?: number }
  | { type: "reveal"; key: string; inst: number; smooth: boolean; seq?: number }
  | {
      type: "action";
      key: string;
      inst: number;
      action: "click" | "select";
      seq?: number;
    };

export type BridgeToParentMessage =
  | {
      type: "measure";
      ready: boolean;
      rects: Record<string, RectInstance[]>;
      seq?: number;
      clicked?: boolean;
    }
  | { type: "navigate"; href: string };

let fallbackNonceSeq = 0;

/**
 * Generates a per-frame 128-bit nonce used alongside `event.source` and opaque
 * `"null"` origin checks to bind bridge messages to one preview frame instance.
 */
export function createPreviewNonce(): string {
  const cryptoObj =
    typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
      out += bytes[i]!.toString(16).padStart(2, "0");
    }
    return out;
  }
  fallbackNonceSeq += 1;
  return (
    Date.now().toString(16) +
    "-" +
    fallbackNonceSeq.toString(16) +
    "-" +
    Math.random().toString(16).slice(2, 14) +
    Math.random().toString(16).slice(2, 14)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isOpaqueOrigin(origin: unknown): boolean {
  return typeof origin !== "string" || origin === "" || origin === "null";
}

export function isBootedMessage(
  event: Pick<MessageEvent, "source" | "origin" | "data">,
  expectedSource: MessageEventSource | null | undefined,
): boolean {
  return (
    !!expectedSource &&
    event.source === expectedSource &&
    isOpaqueOrigin(event.origin) &&
    isPlainRecord(event.data) &&
    event.data.type === "__dc_booted"
  );
}

function sanitizeRectInstance(raw: unknown): RectInstance | null {
  if (!isPlainRecord(raw)) return null;
  const { x, y, w, h, inst, hit, clickable, isLink } = raw;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof w !== "number" ||
    typeof h !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w < 1 ||
    h < 1 ||
    typeof inst !== "number" ||
    !Number.isInteger(inst) ||
    inst < 0 ||
    typeof hit !== "boolean" ||
    typeof clickable !== "boolean" ||
    typeof isLink !== "boolean"
  ) {
    return null;
  }
  return { x, y, w, h, inst, hit, clickable, isLink };
}

/**
 * Strictly validates an incoming `MessageEvent` from a sandboxed preview frame.
 * Enforces exact `source`, opaque origin (`"null"`), channel, per-frame nonce,
 * discriminated schema, finite coordinates, and bounded collection sizes.
 */
export function parseBridgeMessage(
  event: Pick<MessageEvent, "source" | "origin" | "data">,
  expectedSource: MessageEventSource | null | undefined,
  expectedNonce: string,
): BridgeToParentMessage | null {
  if (
    !expectedSource ||
    !expectedNonce ||
    event.source !== expectedSource ||
    !isOpaqueOrigin(event.origin) ||
    !isPlainRecord(event.data) ||
    event.data.channel !== PREVIEW_BRIDGE_CHANNEL ||
    event.data.nonce !== expectedNonce
  ) {
    return null;
  }
  const type = event.data.type;
  if (type === "navigate") {
    const href = event.data.href;
    if (
      typeof href !== "string" ||
      href.length === 0 ||
      href.length > MAX_HREF_LENGTH
    ) {
      return null;
    }
    return { type: "navigate", href };
  }
  if (type === "measure") {
    const ready = event.data.ready;
    const rawRects = event.data.rects;
    if (typeof ready !== "boolean" || !isPlainRecord(rawRects)) return null;
    const rawSeq = event.data.seq;
    let seq: number | undefined;
    if (rawSeq !== undefined) {
      if (typeof rawSeq !== "number" || !Number.isInteger(rawSeq) || rawSeq < 0)
        return null;
      seq = rawSeq;
    }
    const rawClicked = event.data.clicked;
    let clicked: boolean | undefined;
    if (rawClicked !== undefined) {
      if (typeof rawClicked !== "boolean") return null;
      clicked = rawClicked;
    }
    const rects: Record<string, RectInstance[]> = Object.create(null);
    const keys = Object.keys(rawRects);
    if (keys.length > MAX_BRIDGE_KEYS) return null;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]!;
      if (k === "__proto__" || k === "constructor" || k === "prototype") {
        return null;
      }
      const list = rawRects[k];
      if (!Array.isArray(list) || list.length > MAX_BRIDGE_INSTANCES) {
        return null;
      }
      const clean: RectInstance[] = [];
      for (let j = 0; j < list.length; j++) {
        const item = sanitizeRectInstance(list[j]);
        if (!item) return null;
        clean.push(item);
      }
      rects[k] = clean;
    }
    const out: BridgeToParentMessage = { type: "measure", ready, rects };
    if (seq !== undefined) out.seq = seq;
    if (clicked !== undefined) out.clicked = clicked;
    return out;
  }
  return null;
}

export function postBridgeCommand(
  target: Window | null | undefined,
  nonce: string,
  command: ParentToBridgeCommand,
): boolean {
  if (!target || typeof target.postMessage !== "function" || !nonce) {
    return false;
  }
  try {
    target.postMessage(
      Object.assign({ channel: PREVIEW_BRIDGE_CHANNEL, nonce }, command),
      "*",
    );
    return true;
  } catch {
    return false;
  }
}

function escapeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function wrapScriptTag(body: string, dynamicNonEmpty: string): string {
  const tagName = dynamicNonEmpty ? "script" : "";
  return `<${tagName}>${body.replace(/<\/script/gi, "<\\/script")}</${tagName}>`;
}

/**
 * Self-contained iframe runtime serialized with `Function.prototype.toString()`
 * so Vite/Oxc minifies it cleanly in `fm-viewer.js` while keeping it readable in
 * `tool/viewer.js`. Must reference ONLY `C` and standard iframe globals.
 */
function previewBridgeRuntime(C: SerializedBridgeConfig | 0): void {
  "use strict";
  const W = window;
  const D = document;
  const P = W.parent;
  const O = Object;
  const K = O.keys;
  const cr = O.create;
  const cs = D.currentScript;
  if (cs && cs.parentNode) {
    try {
      cs.parentNode.removeChild(cs);
    } catch {
      /* ignore */
    }
  }
  (["localStorage", "sessionStorage"] as const).forEach((name) => {
    try {
      void W[name];
    } catch {
      let map: Record<string, string> = cr(null);
      const shim = {
        get length() {
          return K(map).length;
        },
        key(index: number) {
          const keys = K(map);
          return index >= 0 && index < keys.length ? keys[index]! : null;
        },
        getItem(key: string) {
          const k = String(key);
          return k in map ? map[k]! : null;
        },
        setItem(key: string, value: string) {
          map[String(key)] = String(value);
        },
        removeItem(key: string) {
          delete map[String(key)];
        },
        clear() {
          map = cr(null);
        },
      };
      try {
        O.defineProperty(W, name, {
          configurable: true,
          enumerable: true,
          get: () => shim,
        });
      } catch {
        /* ignore */
      }
    }
  });
  if (!C) return;

  const post =
    P && P !== W && typeof P.postMessage === "function"
      ? P.postMessage.bind(P)
      : null;
  const qsa = D.querySelectorAll.bind(D);
  const qs = D.querySelector.bind(D);
  const efp =
    typeof D.elementFromPoint === "function"
      ? D.elementFromPoint.bind(D)
      : null;
  const raf =
    typeof W.requestAnimationFrame === "function"
      ? W.requestAnimationFrame.bind(W)
      : (fn: FrameRequestCallback) => W.setTimeout(fn, 16);
  const st = W.setTimeout.bind(W);
  const ct = W.clearTimeout.bind(W);
  const MO = W.MutationObserver;
  const ME = W.MouseEvent;
  const CLICK =
    "button,a[href],[role=button],input[type=checkbox],input[type=radio],summary";
  let last: Record<string, Element[]> = cr(null);
  let hooked = false;
  let pending = false;
  let viewed = false;
  let pollT: number | null = null;
  let polling = false;

  const emit = (msg: Record<string, unknown>) => {
    if (!post) return;
    try {
      const out = O.assign(cr(null), msg) as Record<string, unknown>;
      out.channel = C.c;
      out.nonce = C.n;
      post(out, "*");
    } catch {
      /* ignore */
    }
  };

  const mouse = (el: Element, type: string, x?: number, y?: number) => {
    if (!ME) return;
    el.dispatchEvent(
      new ME(
        type,
        x != null && y != null
          ? {
              bubbles: true,
              cancelable: true,
              view: W,
              clientX: x,
              clientY: y,
              button: 0,
            }
          : { bubbles: true, cancelable: true, view: W },
      ),
    );
  };

  const clickSel = (sel: string): boolean => {
    let el: Element | null = null;
    if (sel) {
      try {
        el = qs(sel);
      } catch {
        el = null;
      }
    }
    if (!el) return false;
    mouse(el, "click");
    return true;
  };

  const soon = () => {
    if (pending) return;
    pending = true;
    raf(() => {
      pending = false;
      measure();
    });
  };

  const installHooks = () => {
    if (hooked) return;
    hooked = true;
    if (pollT) {
      ct(pollT);
      pollT = null;
    }
    try {
      if (MO) {
        new MO(soon).observe(D.body || D.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      }
    } catch {
      /* ignore */
    }
    D.addEventListener("scroll", soon, true);
    if (D.fonts && D.fonts.ready) void D.fonts.ready.then(soon);
    [250, 900, 2200].forEach((ms) => {
      st(soon, ms);
    });
  };

  const measure = (seq?: number, clicked?: boolean): boolean => {
    const els = qsa("[data-fb-key]");
    let anyVis = false;
    const rects: Record<string, RectInstance[]> = cr(null);
    const nodes: Record<string, Element[]> = cr(null);
    for (let i = 0; i < els.length; i++) {
      const el = els[i]!;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) anyVis = true;
      if (r.width < 1 || r.height < 1) continue;
      const k = el.getAttribute("data-fb-key") || "";
      const rl = rects[k] || (rects[k] = []);
      const nl = nodes[k] || (nodes[k] = []);
      const inst = rl.length;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let hit = false;
      if (efp && cx >= 0 && cy >= 0 && cx <= C.w && cy <= C.h) {
        try {
          const t = efp(cx, cy);
          hit = !!t && (t === el || el.contains(t) || t.contains(el));
        } catch {
          hit = false;
        }
      }
      let clk = false;
      let lnk = false;
      try {
        clk =
          el.matches(CLICK) ||
          typeof (el as HTMLElement).onclick === "function";
        lnk = el.matches("a[href]");
      } catch {
        /* ignore */
      }
      nl.push(el);
      rl.push({
        x: r.left,
        y: r.top,
        w: r.width,
        h: r.height,
        inst,
        hit,
        clickable: clk,
        isLink: lnk,
      });
    }
    last = nodes;
    const ready = anyVis || (C.v && els.length > 0);
    const msg: Record<string, unknown> = cr(null);
    msg.type = "measure";
    msg.ready = ready;
    msg.rects = rects;
    if (typeof seq === "number") msg.seq = seq;
    if (typeof clicked === "boolean") msg.clicked = clicked;
    emit(msg);
    if (ready) installHooks();
    return ready;
  };

  const findNode = (k: string, inst: number): Element | null => {
    const nl = last[k];
    if (nl && nl[inst] && nl[inst]!.isConnected) return nl[inst]!;
    const els = qsa("[data-fb-key]");
    let n = 0;
    for (let i = 0; i < els.length; i++) {
      const el = els[i]!;
      if ((el.getAttribute("data-fb-key") || "") !== k) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (n === inst) return el;
      n++;
    }
    return null;
  };

  const act = (k: string, inst: number, kind: string) => {
    const el = findNode(k, inst);
    if (!el) return;
    if (kind === "click") {
      const r = el.getBoundingClientRect();
      mouse(el, "click", r.left + r.width / 2, r.top + r.height / 2);
      return;
    }
    if (kind === "select") {
      const tw = D.createTreeWalker(el, 4);
      let nd: Node | null;
      let found: Node | null = null;
      while ((nd = tw.nextNode())) {
        if (nd.nodeValue && /\S{2,}\s+\S{2,}/.test(nd.nodeValue)) {
          found = nd;
          break;
        }
      }
      if (!found || !found.nodeValue) return;
      const tx = found.nodeValue;
      const s0 = tx.search(/\S/);
      const m = /^(?:\S+\s+){0,4}\S+/.exec(tx.slice(s0));
      const rg = D.createRange();
      rg.setStart(found, s0);
      rg.setEnd(found, s0 + (m ? m[0].length : Math.min(30, tx.length - s0)));
      const sl = W.getSelection();
      if (sl) {
        sl.removeAllRanges();
        sl.addRange(rg);
      }
      const rr = rg.getBoundingClientRect();
      mouse(el, "mouseup", rr.right, rr.bottom);
    }
  };

  D.addEventListener(
    "click",
    (e) => {
      const t = e.target as Element | null;
      const a = t && t.closest ? t.closest("a[href]") : null;
      if (!a) return;
      e.preventDefault();
      if (!C.g) return;
      const href = (a.getAttribute("href") || "")
        .split("#")[0]!
        .replace(/^\.\//, "");
      if (href) {
        const nm: Record<string, unknown> = cr(null);
        nm.type = "navigate";
        nm.href = href;
        emit(nm);
      }
    },
    true,
  );

  W.addEventListener("message", (e) => {
    if (e.source !== P) return;
    const d = e.data as Record<string, unknown> | null;
    if (!d || typeof d !== "object" || d.channel !== C.c || d.nonce !== C.n) {
      return;
    }
    const seq = typeof d.seq === "number" ? d.seq : undefined;
    if (d.type === "measure") {
      measure(seq);
      return;
    }
    if (d.type === "clickView") {
      const ok = typeof d.selector === "string" && clickSel(d.selector);
      measure(seq, ok);
      if (ok) soon();
      return;
    }
    if (d.type === "reveal") {
      const el =
        typeof d.key === "string" && typeof d.inst === "number"
          ? findNode(d.key, d.inst)
          : null;
      if (el) {
        try {
          el.scrollIntoView({
            block: "center",
            inline: "nearest",
            behavior: d.smooth ? "smooth" : "auto",
          });
        } catch {
          /* ignore */
        }
      }
      measure(seq);
      return;
    }
    if (d.type === "action") {
      if (
        typeof d.key === "string" &&
        typeof d.inst === "number" &&
        (d.action === "click" || d.action === "select")
      ) {
        act(d.key, d.inst, d.action);
      }
      measure(seq);
      soon();
    }
  });

  const startPoll = () => {
    if (polling || hooked) return;
    polling = true;
    const t0 = Date.now();
    const tick = () => {
      if (hooked) return;
      if (C.s && !viewed && clickSel(C.s)) viewed = true;
      if (measure()) return;
      if (Date.now() - t0 > 9000) return;
      pollT = st(tick, 120);
    };
    tick();
  };

  if (D.readyState === "loading") {
    D.addEventListener("DOMContentLoaded", startPoll, { once: true });
  } else {
    startPoll();
  }
  W.addEventListener("load", startPoll, { once: true });
}

function serializeBridge(argExpr: string): string {
  return `(${previewBridgeRuntime.toString()})(${argExpr});`;
}

/**
 * Injects only the ephemeral in-memory storage shim right after CSP in `<head>`
 * for static sandboxed preview frames (such as `showBefore`) that do not use the
 * interactive measurement bridge.
 */
export function injectStorageShim(html: string): string {
  if (!html) return html;
  return insertAfterCsp(html, wrapScriptTag(serializeBridge("0"), html));
}

/**
 * Self-contained bridge script injected at `<head>` start (right after CSP) inside
 * every interactive sandboxed preview iframe. Installs the ephemeral in-memory
 * storage shim, captures DOM/messaging references before board scripts run, and
 * validates incoming parent commands against `window.parent` and the frame nonce.
 */
export function buildBridgeScript(config: PreviewBridgeConfig): string {
  return serializeBridge(
    escapeInlineJson({
      c: PREVIEW_BRIDGE_CHANNEL,
      n: config.nonce,
      w: config.bw,
      h: config.bh,
      v: !!config.hasViews,
      g: !!config.canNavigate,
      s: config.viewSelector || "",
    }),
  );
}

/**
 * Injects the sandboxed preview bridge script immediately after the preview CSP
 * `<meta>` inside `<head>`, avoiding literal script-open tokens in compiled classic bundles.
 */
export function injectPreviewBridge(
  html: string,
  config: PreviewBridgeConfig,
): string {
  if (!html) return html;
  return insertAfterCsp(
    html,
    wrapScriptTag(buildBridgeScript(config), config.nonce),
  );
}
