import { canvasDef } from "./binding-resolver";
import type {
  CanvasBoardPayload,
  CanvasDef,
  CanvasPayload,
  FeatureBindData,
} from "./types";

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
 *
 * The boards drawn inside it (`inside`, found in `boards`) go in as the runtime's own bundled files, since a sandboxed
 * frame cannot fetch them. The runtime reads them once React is there, after this script. Their element keys belong to
 * the board they come from, so they are left out.
 */
export function withRuntime(
  html: string,
  rt: string,
  ref?: string,
  boards?: CanvasBoardPayload[],
  inside?: Record<string, string>,
): string {
  if (!html) return html;
  let result = html;
  if (rt) {
    if (inside) {
      const js = JSON.stringify;
      const parts = Object.keys(inside).map((url) => {
        const { html } = boards!.find((x) => x.file === inside[url])!;
        return `${js(url)}:new Blob([${js(html.replace(/ data-fb-key="\d+"/g, ""))}])`;
      });
      rt += `\nwindow.__resourceBlobs={${parts.join()}}`.replace(
        /</g,
        "\\u003c",
      );
    }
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
  /** `before` gives the board as it was before its last change. */
  loadBoardHtml: (
    canvas: CanvasDef,
    file: string,
    before?: boolean,
  ) => Promise<string>;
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
  const cache = new Map<string, Promise<unknown>>();

  /** Fetches a file once; a failed request is forgotten, so the next ask tries again. */
  function load<T>(
    url: string,
    what: string,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    let req = cache.get(url) as Promise<T> | undefined;
    if (!req) {
      const fresh = fetchFn(url).then((response) => {
        if (!response.ok) throw new Error(what + response.status);
        return read(response);
      });
      fresh.catch(() => {
        if (cache.get(url) === fresh) cache.delete(url);
      });
      cache.set(url, (req = fresh));
    }
    return req;
  }

  function getCanvas(cid: string): Promise<CanvasPayload> {
    const def = canvasDef(getData(), cid);
    return def
      ? load(def.src, "boards file ", (response) => response.json())
      : Promise.reject(new Error("canvas missing: " + cid));
  }

  function getRuntime(): Promise<string> {
    const url = getData()?.runtime;
    return url
      ? load(url, "runtime ", (response) => response.text())
      : Promise.resolve("");
  }

  function loadBoardHtml(
    canvas: CanvasDef,
    file: string,
    before?: boolean,
  ): Promise<string> {
    return Promise.all([
      getCanvas(canvas.id),
      canvas.kind === "html" ? Promise.resolve("") : getRuntime(),
    ]).then(([payload, runtime]) => {
      const entry = payload.boards.find((x) => x.file === file);
      if (!entry) throw new Error("board missing");
      return withRuntime(
        (before && entry.prev) || entry.html,
        runtime,
        canvas.runtimeRef,
        payload.boards,
        entry.inside,
      );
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
    cache.clear();
  }

  return { getCanvas, getRuntime, loadBoardHtml, prevOf, reset };
}
