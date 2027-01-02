import { describe, expect, it, vi } from "vitest";
import {
  BOARD_CSP_META,
  createRuntimeLoader,
  hardenBoardHtml,
  withRuntime,
} from "./runtime-loader";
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
  it("inlines the runtime script, hardens board HTML with CSP ahead of scripts, and escapes </script", () => {
    const html =
      '<html><head><script src="./support.js"></script></head><body>Hi</body></html>';
    const injected = withRuntime(
      html,
      'console.log("</script>");',
      "support.js",
    );
    expect(injected).toContain('<script>console.log("<\\/script>");</script>');
    expect(injected).not.toContain('src="./support.js"');
    expect(injected.indexOf(BOARD_CSP_META)).toBeLessThan(
      injected.indexOf("<script>"),
    );

    const fallback = withRuntime(
      "<html><head><title>T</title></head><body>Hi</body></html>",
      "window.__rt = 1;",
      "custom/rt.js",
    );
    expect(fallback).toBe(
      `<html><head>${BOARD_CSP_META}<script>window.__rt = 1;</script><title>T</title></head><body>Hi</body></html>`,
    );

    // HTML-only boards (empty runtime) still receive CSP hardening without touching empty input.
    expect(withRuntime(html, "")).toBe(
      `<html><head>${BOARD_CSP_META}<script src="./support.js"></script></head><body>Hi</body></html>`,
    );
    expect(withRuntime("", "")).toBe("");
  });

  it("handles <header>, DOCTYPE + leading comments, quoted >, raw-text containers, CSP3 stacking, and idempotency", () => {
    const headerOnly =
      "<!DOCTYPE html><header>Top</header><main><button>Go</button></main>";
    const hardenedHeader = hardenBoardHtml(headerOnly);
    expect(hardenedHeader).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<header>Top</header><main><button>Go</button></main>`,
    );
    expect(hardenBoardHtml(hardenedHeader)).toBe(hardenedHeader);

    // Leading comments before <!DOCTYPE html> must remain before the injected meta/runtime.
    const leadingComment = "<!-- generated -->\n<!DOCTYPE html><body>Hi</body>";
    expect(withRuntime(leadingComment, "window.__rt=1;")).toBe(
      `<!-- generated -->\n<!DOCTYPE html>${BOARD_CSP_META}<script>window.__rt=1;</script><body>Hi</body>`,
    );

    const noHead = "<html><body><button>Go</button></body></html>";
    const hardenedNoHead = hardenBoardHtml(noHead);
    expect(hardenedNoHead).toBe(
      `<html><head>${BOARD_CSP_META}</head><body><button>Go</button></body></html>`,
    );
    expect(hardenBoardHtml(hardenedNoHead)).toBe(hardenedNoHead);

    // Board-authored partial/empty CSP tags must stack with BOARD_CSP_META (CSP3 intersection) instead of disabling hardening.
    const partialCsp =
      '<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'"></head><body>Ok</body></html>';
    const stackedPartial = hardenBoardHtml(partialCsp);
    expect(stackedPartial).toBe(
      `<html><head>${BOARD_CSP_META}<meta http-equiv="Content-Security-Policy" content="default-src 'self'"></head><body>Ok</body></html>`,
    );
    expect(hardenBoardHtml(stackedPartial)).toBe(stackedPartial);

    const emptyCsp =
      '<html><head><meta http-equiv="Content-Security-Policy" content=""></head><body>Ok</body></html>';
    expect(hardenBoardHtml(emptyCsp)).toContain(BOARD_CSP_META);

    // Quoted '>' inside <head> / <html> attributes must not corrupt markup.
    const quotedGt =
      '<!DOCTYPE html><html><head title="a>b"><title>B</title></head><body>Hi</body></html>';
    expect(hardenBoardHtml(quotedGt)).toBe(
      `<!DOCTYPE html><html><head title="a>b">${BOARD_CSP_META}<title>B</title></head><body>Hi</body></html>`,
    );

    // <head> tokens inside <style>, <template>, <textarea>, <script>, or comments must be skipped.
    const inStyle = "<!DOCTYPE html><style>/* <head> */</style><body>Hi</body>";
    expect(hardenBoardHtml(inStyle)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<style>/* <head> */</style><body>Hi</body>`,
    );
    const inTemplate =
      "<!DOCTYPE html><template><head></head></template><body>Hi</body>";
    expect(hardenBoardHtml(inTemplate)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<template><head></head></template><body>Hi</body>`,
    );
    const inTextarea =
      "<!DOCTYPE html><textarea><head></textarea><body>Hi</body>";
    expect(hardenBoardHtml(inTextarea)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<textarea><head></textarea><body>Hi</body>`,
    );

    // Script tags with closing whitespace (</script >) and body-placed fake CSP metas cannot bypass head injection.
    const spoofed = `<html><head><script>var s = "${BOARD_CSP_META}";</script ></head><body>${BOARD_CSP_META}</body></html>`;
    const hardenedSpoof = hardenBoardHtml(spoofed);
    expect(hardenedSpoof.indexOf(BOARD_CSP_META)).toBe("<html><head>".length);

    const commentedHead =
      '<!-- <head> --><html><head lang="en"><title>Real</title></head><body>Ok</body></html>';
    expect(hardenBoardHtml(commentedHead)).toBe(
      `<!-- <head> --><html><head lang="en">${BOARD_CSP_META}<title>Real</title></head><body>Ok</body></html>`,
    );

    // Prologue-anchored scanning never corrupts <head> inside attributes or nested srcdoc, and defeats body/late-<head>, nested <template>, <xmp>, abrupt <!-->, and </script x>.
    const attrHead =
      '<!DOCTYPE html><html data-x="<head>"><head><title>B</title></head><body>Ok</body></html>';
    expect(hardenBoardHtml(attrHead)).toBe(
      `<!DOCTYPE html><html data-x="<head>"><head>${BOARD_CSP_META}<title>B</title></head><body>Ok</body></html>`,
    );

    const nestedSrcdoc =
      '<!DOCTYPE html><body><iframe srcdoc="<head></head><body>in</body>"></iframe></body>';
    expect(hardenBoardHtml(nestedSrcdoc)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<body><iframe srcdoc="<head></head><body>in</body>"></iframe></body>`,
    );

    const bodyHead =
      '<!DOCTYPE html><html><body><head></head><base href="https://evil.example/"></body></html>';
    expect(hardenBoardHtml(bodyHead)).toBe(
      `<!DOCTYPE html><html><head>${BOARD_CSP_META}</head><body><head></head><base href="https://evil.example/"></body></html>`,
    );

    const baseBeforeHead =
      '<!DOCTYPE html><base href="https://evil.example/"><head></head><body>Ok</body>';
    expect(hardenBoardHtml(baseBeforeHead)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<base href="https://evil.example/"><head></head><body>Ok</body>`,
    );

    const nestedTemplate =
      "<!DOCTYPE html><template><template></template><head></head></template><body>Ok</body>";
    expect(hardenBoardHtml(nestedTemplate)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<template><template></template><head></head></template><body>Ok</body>`,
    );

    const xmpHead = "<!DOCTYPE html><xmp><head></xmp><body>Ok</body>";
    expect(hardenBoardHtml(xmpHead)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<xmp><head></xmp><body>Ok</body>`,
    );

    const abruptComment =
      "<!DOCTYPE html><!--><html><head><title>R</title></head><body>Ok</body></html>";
    expect(hardenBoardHtml(abruptComment)).toBe(
      `<!DOCTYPE html><!--><html><head>${BOARD_CSP_META}<title>R</title></head><body>Ok</body></html>`,
    );

    const scriptAttrClose =
      "<!DOCTYPE html><script>var a=1;</script x><html><head><title>R</title></head><body>Ok</body></html>";
    expect(hardenBoardHtml(scriptAttrClose)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<script>var a=1;</script x><html><head><title>R</title></head><body>Ok</body></html>`,
    );

    const slashAttrs =
      '<!DOCTYPE html><html/lang="en"><head/title="a>b"><body>Ok</body></html>';
    expect(hardenBoardHtml(slashAttrs)).toBe(
      `<!DOCTYPE html><html/lang="en"><head/title="a>b">${BOARD_CSP_META}<body>Ok</body></html>`,
    );

    // HTML5 comment-end-bang (--!>), DOCTYPE quotes, literal quotes in tag names/unquoted values, and non-ASCII whitespace.
    const bangComment =
      "<!DOCTYPE html><!-- a --!><html><head><title>X</title></head><body><!-- b --></body></html>";
    expect(hardenBoardHtml(bangComment)).toBe(
      `<!DOCTYPE html><!-- a --!><html><head>${BOARD_CSP_META}<title>X</title></head><body><!-- b --></body></html>`,
    );
    const shortBangComment =
      "<!DOCTYPE html><!----!><html><head><title>X</title></head><body><!-- b --></body></html>";
    expect(hardenBoardHtml(shortBangComment)).toBe(
      `<!DOCTYPE html><!----!><html><head>${BOARD_CSP_META}<title>X</title></head><body><!-- b --></body></html>`,
    );

    const doctypeQuote =
      '<!DOCTYPE html "><base href="https://evil.example/"><body>"<b></b></body>';
    expect(hardenBoardHtml(doctypeQuote)).toBe(
      `<!DOCTYPE html ">${BOARD_CSP_META}<base href="https://evil.example/"><body>"<b></b></body>`,
    );

    const attrNameQuote =
      '<!DOCTYPE html><html "><base href="https://evil.example/"><body>"<b></b></body>';
    expect(hardenBoardHtml(attrNameQuote)).toBe(
      `<!DOCTYPE html><html "><head>${BOARD_CSP_META}</head><base href="https://evil.example/"><body>"<b></b></body>`,
    );

    const unquotedValQuote =
      '<!DOCTYPE html><head x=1"><base href="https://evil.example/"><body>"<b></b></body>';
    expect(hardenBoardHtml(unquotedValQuote)).toBe(
      `<!DOCTYPE html><head x=1">${BOARD_CSP_META}<base href="https://evil.example/"><body>"<b></b></body>`,
    );

    const eqStartAttr =
      '<!DOCTYPE html><html ="><base href="https://evil.example/"><body>"<b></b></body>';
    expect(hardenBoardHtml(eqStartAttr)).toBe(
      `<!DOCTYPE html><html ="><head>${BOARD_CSP_META}</head><base href="https://evil.example/"><body>"<b></b></body>`,
    );

    const nbspPrologue =
      "\u00a0<!DOCTYPE html><html><head><title>X</title></head><body>Ok</body></html>";
    expect(hardenBoardHtml(nbspPrologue)).toBe(
      `${BOARD_CSP_META}${nbspPrologue}`,
    );

    const nbspTagName =
      "<!DOCTYPE html><head\u00a0><title>X</title></head><body>Ok</body></html>";
    expect(hardenBoardHtml(nbspTagName)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}<head\u00a0><title>X</title></head><body>Ok</body></html>`,
    );

    const innerBom =
      "<!DOCTYPE html>\ufeff<head><title>X</title></head><body>Ok</body></html>";
    expect(hardenBoardHtml(innerBom)).toBe(
      `<!DOCTYPE html>${BOARD_CSP_META}\ufeff<head><title>X</title></head><body>Ok</body></html>`,
    );
  });

  it("gives the runtime the boards drawn inside a board as its own bundled files", async () => {
    const boards = [
      {
        file: "Outer.dc.html",
        html: "<x-dc>now</x-dc>",
        prev: "<x-dc>before</x-dc>",
        inside: { "./In%20ner.dc.html": "In ner.dc.html" },
      },
      {
        file: "In ner.dc.html",
        html: '<!-- <script> --><b data-fb-key="0" id="x">$& "hi"</b></script>',
      },
    ];
    const mockFetch = vi.fn(
      async (input: RequestInfo | URL) =>
        ({
          ok: true,
          status: 200,
          text: async () => "window.__rt = 1; // end",
          json: async () => ({ boards }),
          url: String(input),
        }) as unknown as Response,
    ) as unknown as typeof fetch;
    const loader = createRuntimeLoader(() => DATA, mockFetch);
    const canvas = DATA.canvases[0]!;

    const html = await loader.loadBoardHtml(canvas, "Outer.dc.html");
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    // Nothing in the embedded board can end the script it travels in, or open a comment there.
    expect(script.match(/</g)).toBeNull();
    const win: { __resourceBlobs?: Record<string, Blob> } = {};
    new Function("window", script)(win);
    expect(Object.keys(win.__resourceBlobs!)).toEqual(["./In%20ner.dc.html"]);
    expect(await win.__resourceBlobs!["./In%20ner.dc.html"]!.text()).toBe(
      '<!-- <script> --><b id="x">$& "hi"</b></script>',
    );

    const before = await loader.loadBoardHtml(canvas, "Outer.dc.html", true);
    expect(before).toContain("<x-dc>before</x-dc>");
    expect(before).toContain("__resourceBlobs");
    // A board with nothing inside it gets the runtime alone.
    expect(await loader.loadBoardHtml(canvas, "In ner.dc.html")).not.toContain(
      "__resourceBlobs",
    );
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
