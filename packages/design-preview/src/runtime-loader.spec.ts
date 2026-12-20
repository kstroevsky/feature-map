import { describe, expect, it, vi } from "vitest";
import { createRuntimeLoader, withRuntime } from "./runtime-loader";
import type { FeatureBindData } from "./types";

const DATA: FeatureBindData = {
  runtime: "dc-runtime.js",
  canvases: [
    {
      id: "app",
      title: "App",
      src: "boards/app.json",
      boards: [{ file: "B1.dc.html", title: "B1", w: 1200, h: 800 }],
    },
  ],
  bindings: {},
  features: {},
};

describe("design-preview runtime loader", () => {
  it("inlines the runtime script at the referenced script tag or <head> and escapes </script", () => {
    const html =
      '<html><head><script src="./support.js"></script></head><body>Hi</body></html>';
    const injected = withRuntime(
      html,
      'console.log("</script>");',
      "support.js",
    );
    expect(injected).toContain('<script>console.log("<\\/script>");</script>');
    expect(injected).not.toContain('src="./support.js"');

    const fallback = withRuntime(
      "<html><head><title>T</title></head><body>Hi</body></html>",
      "window.__rt = 1;",
      "custom/rt.js",
    );
    expect(fallback).toBe(
      "<html><head><script>window.__rt = 1;</script><title>T</title></head><body>Hi</body></html>",
    );

    expect(withRuntime(html, "")).toBe(html);
  });

  it("caches successful canvas and runtime fetches and evicts failures for retry", async () => {
    let runtimeAttempts = 0;
    let canvasAttempts = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "dc-runtime.js") {
        runtimeAttempts++;
        if (runtimeAttempts === 1) {
          return { ok: false, status: 500, text: async () => "" } as Response;
        }
        return {
          ok: true,
          status: 200,
          text: async () => "window.__rt = true;",
        } as Response;
      }
      if (url === "boards/app.json") {
        canvasAttempts++;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            boards: [
              {
                file: "B1.dc.html",
                html: "<div/>",
                prev: "<div>old</div>",
                prevAt: "2026-12-19T10:00:00Z",
              },
            ],
          }),
        } as Response;
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as unknown as typeof fetch;

    const loader = createRuntimeLoader(() => DATA, mockFetch);

    await expect(loader.getRuntime()).rejects.toThrow("runtime 500");
    await expect(loader.getRuntime()).resolves.toBe("window.__rt = true;");
    await expect(loader.getRuntime()).resolves.toBe("window.__rt = true;");
    expect(runtimeAttempts).toBe(2);

    const first = await loader.getCanvas("app");
    const second = await loader.getCanvas("app");
    expect(first).toBe(second);
    expect(canvasAttempts).toBe(1);

    await expect(loader.prevOf("app", "B1.dc.html")).resolves.toEqual({
      html: "<div>old</div>",
      at: "2026-12-19T10:00:00Z",
    });
    await expect(loader.prevOf("app", "missing.dc.html")).resolves.toBeNull();
  });

  it("does not let a pre-reset failure evict a post-reset cached request", async () => {
    let rejectFirstCanvas!: (err: Error) => void;
    let rejectFirstRuntime!: (err: Error) => void;
    let canvasCalls = 0;
    let runtimeCalls = 0;

    const mockFetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "boards/app.json") {
        canvasCalls++;
        if (canvasCalls === 1) {
          return new Promise<Response>((_, reject) => {
            rejectFirstCanvas = reject;
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            boards: [{ file: "B1.dc.html", html: "<div/>" }],
          }),
        } as Response);
      }
      if (url === "dc-runtime.js") {
        runtimeCalls++;
        if (runtimeCalls === 1) {
          return new Promise<Response>((_, reject) => {
            rejectFirstRuntime = reject;
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => "window.__rt = 2;",
        } as Response);
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as unknown as typeof fetch;

    const loader = createRuntimeLoader(() => DATA, mockFetch);

    const staleCanvas = loader.getCanvas("app");
    const staleRuntime = loader.getRuntime();
    staleCanvas.catch(() => {});
    staleRuntime.catch(() => {});

    loader.reset();

    const freshCanvas = await loader.getCanvas("app");
    const freshRuntime = await loader.getRuntime();
    expect(freshCanvas.boards[0]?.file).toBe("B1.dc.html");
    expect(freshRuntime).toBe("window.__rt = 2;");

    rejectFirstCanvas(new Error("aborted"));
    rejectFirstRuntime(new Error("aborted"));
    await expect(staleCanvas).rejects.toThrow("aborted");
    await expect(staleRuntime).rejects.toThrow("aborted");

    // Replacement cache entries must stay intact (2 fetches total, not 3).
    expect(await loader.getCanvas("app")).toBe(freshCanvas);
    expect(await loader.getRuntime()).toBe(freshRuntime);
    expect(canvasCalls).toBe(2);
    expect(runtimeCalls).toBe(2);
  });
});
