import { canvasDef } from "./binding-resolver";
import type { CanvasDef, CanvasPayload, FeatureBindData } from "./types";

/**
 * A board's HTML with the design runtime inlined, as the viewer renders it
 * (used by `bind.mjs render-check` as well as iframe srcdoc playback).
 */
export function withRuntime(html: string, rt: string, ref?: string): string {
  if (!rt) return html;
  const tag =
    "<script>" + rt.replace(/<\/script/gi, "<\\/script") + "</" + "script>";
  const name = String(ref || "support.js")
    .replace(/^\.?\//, "")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    "<script\\s+src=[\"']\\.?/?" + name + "[\"']\\s*>\\s*</script>",
    "i",
  );
  if (re.test(html)) return html.replace(re, () => tag);
  return html.replace(/<head[^>]*>/i, (match) => match + tag);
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
    // Boards share this page's storage; clear what a board remembers so every run starts the same.
    (canvas.clearStorage || []).forEach((k) => {
      try {
        window.localStorage.removeItem(k);
      } catch {
        /* storage blocked */
      }
    });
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
