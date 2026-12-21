import { canvasDef } from "./binding-resolver";
import type { CanvasDef, CanvasPayload, FeatureBindData } from "./types";

/**
 * Non-breaking Phase 10 (§11.1) preview hardening policy: blocks embedded plugins,
 * `<base>` URL hijacking, and external form submission without restricting React,
 * inline board scripts, fonts, or local data-URI assets.
 */
export const BOARD_CSP_POLICY =
  "object-src 'none'; base-uri 'none'; form-action 'none';";

export const BOARD_CSP_META = `<meta http-equiv="Content-Security-Policy" content="${BOARD_CSP_POLICY}">`;

const WS_RE = /[ \t\n\f\r]/;
const TRIVIA_RE = /(?:[ \t\n\f\r]|<!-{2}(?:>|->|[\s\S]*?--!?>))*/y;
const DOCTYPE_RE = /<!doctype[^>]*>/iy;

function skipTrivia(html: string, pos: number): number {
  TRIVIA_RE.lastIndex = pos;
  TRIVIA_RE.exec(html);
  return TRIVIA_RE.lastIndex;
}

/**
 * Linear-time WHATWG HTML5 §13.2.5.32–40 start-tag scanner for `<name ...>` at `start`.
 * Handles quoted values strictly after `=`, literal quotes in names/unquoted values,
 * ASCII whitespace boundaries, and self-closing slashes without regex backtracking.
 */
function scanStartTag(html: string, start: number, name: string): number {
  const end = start + 1 + name.length;
  if (
    html[start] !== "<" ||
    end >= html.length ||
    html.slice(start + 1, end).toLowerCase() !== name
  ) {
    return -1;
  }
  const sep = html[end]!;
  if (sep !== ">" && sep !== "/" && !WS_RE.test(sep)) return -1;
  // s: 0=beforeAttrName, 1=attrName, 2=afterAttrName, 3=beforeAttrVal, 4=unquotedVal
  for (let i = end, s = 0; i < html.length; i++) {
    const ch = html[i]!;
    if (ch === ">") return i + 1;
    if (s === 3) {
      if (ch === '"' || ch === "'") {
        i = html.indexOf(ch, i + 1);
        if (i < 0) return -1;
        s = 0;
      } else if (!WS_RE.test(ch)) s = 4;
    } else if (s === 4) {
      if (WS_RE.test(ch)) s = 0;
    } else if (ch === "/") s = 0;
    else if (ch === "=" && s > 0) s = 3;
    else if (WS_RE.test(ch)) {
      if (s === 1) s = 2;
    } else s = 1;
  }
  return -1;
}

/**
 * Prologue-anchored insertion following HTML5's initial / before-html / before-head
 * states so body markup, quoted attributes, and inert containers can never hijack
 * `<head>` placement.
 */
function findHeadInsertPos(html: string): {
  pos: number;
  wrapInHead: boolean;
} {
  let pos = skipTrivia(html, html[0] === "\ufeff" ? 1 : 0);
  DOCTYPE_RE.lastIndex = pos;
  if (DOCTYPE_RE.exec(html)) pos = skipTrivia(html, DOCTYPE_RE.lastIndex);
  const htmlEnd = scanStartTag(html, pos, "html");
  if (htmlEnd >= 0) pos = skipTrivia(html, htmlEnd);
  const headEnd = scanStartTag(html, pos, "head");
  if (headEnd >= 0) pos = headEnd;
  return { pos, wrapInHead: htmlEnd >= 0 && headEnd < 0 };
}

function insertInHead(
  html: string,
  insertion: string,
  skipIfPresent = false,
): string {
  const { pos, wrapInHead } = findHeadInsertPos(html);
  if (skipIfPresent && html.startsWith(insertion, pos)) return html;
  const wrapped = wrapInHead ? `<head>${insertion}</head>` : insertion;
  return html.slice(0, pos) + wrapped + html.slice(pos);
}

/**
 * Ensures the preview CSP `<meta>` is first inside `<head>`, then inserts `insertion`
 * immediately after it (ahead of all board scripts) using the same prologue scanner.
 */
export function insertAfterCsp(html: string, insertion: string): string {
  if (!html) return html;
  const hardened = hardenBoardHtml(html);
  const { pos } = findHeadInsertPos(hardened);
  const after = hardened.startsWith(BOARD_CSP_META, pos)
    ? pos + BOARD_CSP_META.length
    : pos;
  return hardened.slice(0, after) + insertion + hardened.slice(after);
}

/**
 * Inject the preview CSP `<meta>` at the start of `<head>` ahead of all board scripts.
 * Stacks alongside any board-authored CSP (CSP3 intersection) and stays idempotent
 * while preserving `<!DOCTYPE>` and quoted attributes.
 */
export function hardenBoardHtml(html: string): string {
  return html ? insertInHead(html, BOARD_CSP_META, true) : html;
}

/**
 * A board's HTML with the design runtime inlined and preview CSP hardening applied,
 * as the viewer renders it (used by `bind.mjs render-check` as well as iframe srcdoc playback).
 */
export function withRuntime(html: string, rt: string, ref?: string): string {
  if (!html) return html;
  let result = html;
  if (rt) {
    // Avoid literal HTML script-open tokens in compiled classic bundles so single-file exports stay safe.
    const s = rt ? "script" : "";
    const tag = `<${s}>${rt.replace(/<\/script/gi, "<\\/script")}</${s}>`;
    const name = String(ref || "support.js")
      .replace(/^\.?\//, "")
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(
      `[<]${s}\\s+src=["']\\.?/?${name}["']\\s*>\\s*[<]/${s}>`,
      "i",
    );
    result = re.test(result)
      ? result.replace(re, () => tag)
      : insertInHead(result, tag);
  }
  return hardenBoardHtml(result);
}

export interface RuntimeLoader {
  getCanvas: (cid: string) => Promise<CanvasPayload>;
  getRuntime: () => Promise<string>;
  loadBoardHtml: (canvas: CanvasDef, file: string) => Promise<string>;
  prevOf: (
    cid: string,
    file: string,
  ) => Promise<{ html: string; at: string } | null>;
  reset: () => void;
}

export function createRuntimeLoader(
  getData: () => FeatureBindData | null,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): RuntimeLoader {
  let runtimeText: Promise<string> | null = null;
  const canvasCache = new Map<string, Promise<CanvasPayload>>();

  function getCanvas(cid: string): Promise<CanvasPayload> {
    let pending = canvasCache.get(cid);
    if (!pending) {
      const def = canvasDef(getData(), cid);
      if (!def) {
        return Promise.reject(new Error("canvas missing: " + cid));
      }
      const req = fetchFn(def.src).then((response) => {
        if (!response.ok) throw new Error("boards file " + response.status);
        return response.json() as Promise<CanvasPayload>;
      });
      req.catch(() => {
        if (canvasCache.get(cid) === req) canvasCache.delete(cid);
      });
      canvasCache.set(cid, req);
      pending = req;
    }
    return pending;
  }

  function getRuntime(): Promise<string> {
    const data = getData();
    const runtimeUrl = data && data.runtime;
    if (!runtimeUrl) return Promise.resolve("");
    if (!runtimeText) {
      const req = fetchFn(runtimeUrl).then((response) => {
        if (!response.ok) throw new Error("runtime " + response.status);
        return response.text();
      });
      req.catch(() => {
        if (runtimeText === req) runtimeText = null;
      });
      runtimeText = req;
    }
    return runtimeText;
  }

  function loadBoardHtml(canvas: CanvasDef, file: string): Promise<string> {
    return Promise.all([
      getCanvas(canvas.id),
      canvas.kind === "html" ? Promise.resolve("") : getRuntime(),
    ]).then(([payload, runtime]) => {
      const entry = payload.boards.find((x) => x.file === file);
      if (!entry) throw new Error("board missing");
      return withRuntime(entry.html, runtime, canvas.runtimeRef);
    });
  }

  function prevOf(
    cid: string,
    file: string,
  ): Promise<{ html: string; at: string } | null> {
    return getCanvas(cid)
      .then((payload) => {
        const entry = payload.boards.find((x) => x.file === file);
        return entry && entry.prev
          ? { html: entry.prev, at: entry.prevAt || "" }
          : null;
      })
      .catch(() => null);
  }

  function reset(): void {
    runtimeText = null;
    canvasCache.clear();
  }

  return { getCanvas, getRuntime, loadBoardHtml, prevOf, reset };
}
