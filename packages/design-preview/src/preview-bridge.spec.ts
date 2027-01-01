import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  destroyBoardFrame,
  makeBoardFrame,
  openBoardView,
} from "./frame-manager";
import {
  PREVIEW_BRIDGE_CHANNEL,
  PREVIEW_SANDBOX,
  buildBridgeScript,
  createPreviewNonce,
  injectPreviewBridge,
  injectStorageShim,
  parseBridgeMessage,
  postBridgeCommand,
} from "./preview-bridge";
import { BOARD_CSP_META } from "./runtime-loader";

describe("design-preview opaque-origin sandbox bridge", () => {
  it("generates unique nonces and exposes strict allow-scripts sandbox mode", () => {
    expect(PREVIEW_SANDBOX).toBe("allow-scripts");
    const a = createPreviewNonce();
    const b = createPreviewNonce();
    expect(a.length).toBeGreaterThanOrEqual(24);
    expect(b.length).toBeGreaterThanOrEqual(24);
    expect(a).not.toBe(b);
  });

  it("validates source, opaque origin, nonce, schema, bounds, and strips extra fields", () => {
    const src = {} as MessageEventSource;
    const other = {} as MessageEventSource;
    const nonce = "abc123def456";

    const validMeasure = parseBridgeMessage(
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          seq: 3,
          rects: {
            "1": [
              {
                x: 10,
                y: 20,
                w: 80,
                h: 32,
                inst: 0,
                hit: true,
                clickable: true,
                isLink: false,
                extraUntrusted: "drop-me",
              },
            ],
          },
        },
      },
      src,
      nonce,
    );
    expect(validMeasure).toEqual({
      type: "measure",
      ready: true,
      seq: 3,
      rects: {
        "1": [
          {
            x: 10,
            y: 20,
            w: 80,
            h: 32,
            inst: 0,
            hit: true,
            clickable: true,
            isLink: false,
          },
        ],
      },
    });
    expect(
      Object.prototype.hasOwnProperty.call(
        validMeasure && validMeasure.type === "measure"
          ? validMeasure.rects["1"]![0]!
          : {},
        "extraUntrusted",
      ),
    ).toBe(false);

    expect(
      parseBridgeMessage(
        {
          source: src,
          origin: "null",
          data: {
            channel: PREVIEW_BRIDGE_CHANNEL,
            nonce,
            type: "navigate",
            href: "Board2.html",
          },
        },
        src,
        nonce,
      ),
    ).toEqual({ type: "navigate", href: "Board2.html" });

    // Wrong source, non-opaque origin, wrong nonce, wrong channel, malformed rects/hrefs must all be rejected.
    const invalidEvents = [
      {
        source: other,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "navigate",
          href: "B.html",
        },
      },
      {
        source: src,
        origin: "https://evil.example",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "navigate",
          href: "B.html",
        },
      },
      {
        source: src,
        origin: "http://127.0.0.1:4173",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          rects: {},
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce: "wrong",
          type: "navigate",
          href: "B.html",
        },
      },
      {
        source: src,
        origin: "null",
        data: { channel: "other", nonce, type: "navigate", href: "B.html" },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "navigate",
          href: "",
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "navigate",
          href: "x".repeat(600),
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          seq: -1,
          rects: {},
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          rects: {
            "1": [
              {
                x: Number.NaN,
                y: 0,
                w: 10,
                h: 10,
                inst: 0,
                hit: true,
                clickable: false,
                isLink: false,
              },
            ],
          },
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          rects: {
            "1": [
              {
                x: 0,
                y: 0,
                w: 0.5,
                h: 10,
                inst: 0,
                hit: true,
                clickable: false,
                isLink: false,
              },
            ],
          },
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          rects: {
            "1": [
              {
                x: 0,
                y: 0,
                w: 10,
                h: 10,
                inst: 0.5,
                hit: true,
                clickable: false,
                isLink: false,
              },
            ],
          },
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "measure",
          ready: true,
          rects: Object.defineProperty({}, "__proto__", {
            enumerable: true,
            value: [],
          }),
        },
      },
      {
        source: src,
        origin: "null",
        data: {
          channel: PREVIEW_BRIDGE_CHANNEL,
          nonce,
          type: "unknown",
        },
      },
    ];
    for (const ev of invalidEvents) {
      expect(parseBridgeMessage(ev, src, nonce)).toBeNull();
    }
  });

  it("injects the bridge strictly after CSP in <head> and escapes selector breakouts", () => {
    const html = `<!DOCTYPE html><html><head title="a>b"><script>window.__board=1;</script></head><body>${BOARD_CSP_META}</body></html>`;
    const injected = injectPreviewBridge(html, {
      nonce: "n-123",
      bw: 900,
      bh: 600,
      hasViews: false,
      canNavigate: true,
      viewSelector: "</script><img src=x onerror=alert(1)>",
    });

    const headStart =
      injected.indexOf('<head title="a>b">') + '<head title="a>b">'.length;
    expect(injected.startsWith(BOARD_CSP_META, headStart)).toBe(true);
    const bridgeStart = headStart + BOARD_CSP_META.length;
    expect(injected.startsWith("<script>", bridgeStart)).toBe(true);
    const boardScriptIdx = injected.indexOf(
      "<script>window.__board=1;</script>",
    );
    expect(boardScriptIdx).toBeGreaterThan(bridgeStart);
    expect(injected).not.toContain("</script><img src=x onerror=alert(1)>");
    expect(injected).toContain("\\u003c/script\\u003e");
  });

  it("executes bridge measurement, clickView, action, and link interception while rejecting spoofed commands", () => {
    const posted: Array<{ msg: unknown; origin: string }> = [];
    const dispatched: Array<{ target: string; type: string }> = [];
    let scrolled = false;
    const winHandlers: Record<string, Array<(e: unknown) => void>> = {};
    const docHandlers: Record<string, Array<(e: unknown) => void>> = {};

    const btnEl = {
      isConnected: true,
      getAttribute: (k: string) => (k === "data-fb-key" ? "0 1" : null),
      getBoundingClientRect: () => ({
        left: 10,
        top: 20,
        width: 80,
        height: 30,
      }),
      matches: (s: string) => s.includes("button"),
      contains: () => false,
      scrollIntoView: () => {
        scrolled = true;
      },
      dispatchEvent: (ev: { type: string }) => {
        dispatched.push({ target: "btn", type: ev.type });
      },
    };
    const tabEl = {
      dispatchEvent: (ev: { type: string }) => {
        dispatched.push({ target: "tab", type: ev.type });
      },
    };
    const parentWin = {
      postMessage: (msg: unknown, origin: string) => {
        posted.push({ msg, origin });
      },
    };

    const sandboxWin: Record<string, unknown> = {
      parent: parentWin,
      setTimeout,
      clearTimeout,
      requestAnimationFrame: (fn: () => void) => {
        fn();
        return 0;
      },
      MouseEvent: class FakeMouseEvent {
        type: string;
        opts: unknown;
        constructor(type: string, opts: unknown) {
          this.type = type;
          this.opts = opts;
        }
      },
      addEventListener: (ev: string, fn: (e: unknown) => void) => {
        (winHandlers[ev] ||= []).push(fn);
      },
    };
    // Simulate Chrome opaque-origin sandbox where reading localStorage/sessionStorage throws SecurityError.
    for (const storageKey of ["localStorage", "sessionStorage"] as const) {
      Object.defineProperty(sandboxWin, storageKey, {
        configurable: true,
        enumerable: true,
        get() {
          throw new DOMException("Sandboxed", "SecurityError");
        },
      });
    }
    let scriptRemoved = false;
    const currentScript = {
      parentNode: {
        removeChild: (node: unknown) => {
          if (node === currentScript) scriptRemoved = true;
        },
      },
    };
    const sandboxDoc = {
      readyState: "complete",
      currentScript,
      body: {},
      documentElement: {},
      querySelectorAll: (sel: string) =>
        sel === "[data-fb-key]" ? [btnEl] : [],
      querySelector: (sel: string) =>
        sel === '[data-tab="second"]' ? tabEl : null,
      elementFromPoint: () => btnEl,
      addEventListener: (ev: string, fn: (e: unknown) => void) => {
        (docHandlers[ev] ||= []).push(fn);
      },
    };

    // Verify Object.prototype setter cannot intercept nonce assignment inside emit().
    const leakedNonces: unknown[] = [];
    const vmObject = vm.runInNewContext("Object");
    vmObject.defineProperty(vmObject.prototype, "nonce", {
      configurable: true,
      set(v: unknown) {
        leakedNonces.push(v);
      },
    });

    const nonce = "secret-nonce-42";
    const script = buildBridgeScript({
      nonce,
      bw: 900,
      bh: 600,
      hasViews: false,
      canNavigate: true,
    });
    vm.runInNewContext(script, {
      window: sandboxWin,
      document: sandboxDoc,
      Date,
      Object: vmObject,
      Math,
    });

    // Bridge removes its own <script> tag and replaces throwing storage with an ephemeral in-memory shim.
    expect(scriptRemoved).toBe(true);
    expect(leakedNonces).toEqual([]);
    const ls = sandboxWin.localStorage as Storage;
    const ss = sandboxWin.sessionStorage as Storage;
    expect(ls.getItem("proto-ui")).toBeNull();
    ls.setItem("proto-ui", '{"open":true}');
    expect(ls.getItem("proto-ui")).toBe('{"open":true}');
    expect(ls.length).toBe(1);
    expect(ls.key(0)).toBe("proto-ui");
    ls.removeItem("proto-ui");
    expect(ls.length).toBe(0);
    ss.setItem("k", "v");
    ss.clear();
    expect(ss.length).toBe(0);

    // Initial startup poll emits a ready measurement with accurate metadata.
    expect(posted.length).toBeGreaterThanOrEqual(1);
    const first = parseBridgeMessage(
      {
        source: sandboxWin as unknown as MessageEventSource,
        origin: "null",
        data: posted[0]!.msg,
      },
      sandboxWin as unknown as MessageEventSource,
      nonce,
    );
    // Two features share the button, so both get its place.
    const place = {
      x: 10,
      y: 20,
      w: 80,
      h: 30,
      inst: 0,
      hit: true,
      clickable: true,
      isLink: false,
    };
    expect(first).toEqual({
      type: "measure",
      ready: true,
      rects: { "0": [place], "1": [place] },
    });

    // Spoofed command (wrong nonce or wrong source) must NOT click or reveal.
    const onWinMsg = winHandlers.message![0]!;
    onWinMsg({
      source: parentWin,
      data: {
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce: "forged",
        type: "action",
        key: "1",
        inst: 0,
        action: "click",
      },
    });
    onWinMsg({
      source: {},
      data: {
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce,
        type: "clickView",
        selector: '[data-tab="second"]',
      },
    });
    expect(dispatched).toEqual([]);
    expect(scrolled).toBe(false);

    // Authenticated commands execute clickView (reporting clicked true/false), reveal, and action.
    onWinMsg({
      source: parentWin,
      data: {
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce,
        type: "clickView",
        selector: '[data-tab="missing"]',
        seq: 0,
      },
    });
    const missingViewReply = parseBridgeMessage(
      {
        source: sandboxWin as unknown as MessageEventSource,
        origin: "null",
        data: posted[posted.length - 1]!.msg,
      },
      sandboxWin as unknown as MessageEventSource,
      nonce,
    );
    expect(
      missingViewReply && missingViewReply.type === "measure"
        ? missingViewReply.clicked
        : null,
    ).toBe(false);

    onWinMsg({
      source: parentWin,
      data: {
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce,
        type: "clickView",
        selector: '[data-tab="second"]',
        seq: 1,
      },
    });
    const matchedViewRaw = posted.find(
      (entry) => (entry.msg as { seq?: number }).seq === 1,
    )?.msg;
    const matchedViewReply = parseBridgeMessage(
      {
        source: sandboxWin as unknown as MessageEventSource,
        origin: "null",
        data: matchedViewRaw,
      },
      sandboxWin as unknown as MessageEventSource,
      nonce,
    );
    expect(
      matchedViewReply && matchedViewReply.type === "measure"
        ? matchedViewReply.clicked
        : null,
    ).toBe(true);
    expect(leakedNonces).toEqual([]);

    // Static showBefore storage shim installs right after CSP without adding a bridge listener.
    const staticShimmed = injectStorageShim(
      "<!DOCTYPE html><html><head><title>Prev</title></head><body>Hi</body></html>",
    );
    expect(staticShimmed).toContain(BOARD_CSP_META);
    expect(
      staticShimmed.indexOf(BOARD_CSP_META) <
        staticShimmed.indexOf("localStorage"),
    ).toBe(true);
    onWinMsg({
      source: parentWin,
      data: {
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce,
        type: "reveal",
        key: "1",
        inst: 0,
        smooth: false,
        seq: 2,
      },
    });
    onWinMsg({
      source: parentWin,
      data: {
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce,
        type: "action",
        key: "1",
        inst: 0,
        action: "click",
        seq: 3,
      },
    });
    expect(dispatched).toEqual([
      { target: "tab", type: "click" },
      { target: "btn", type: "click" },
    ]);
    expect(scrolled).toBe(true);

    // Link clicks prevent default navigation and emit validated navigate message.
    let prevented = false;
    const onDocClick = docHandlers.click![0]!;
    onDocClick({
      target: {
        closest: () => ({ getAttribute: () => "./Board2.html#section" }),
      },
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
    const navMsg = parseBridgeMessage(
      {
        source: sandboxWin as unknown as MessageEventSource,
        origin: "null",
        data: posted[posted.length - 1]!.msg,
      },
      sandboxWin as unknown as MessageEventSource,
      nonce,
    );
    expect(navMsg).toEqual({ type: "navigate", href: "Board2.html" });

    // postBridgeCommand handles missing/valid targets cleanly.
    const sent: unknown[] = [];
    expect(
      postBridgeCommand(
        { postMessage: (m: unknown) => sent.push(m) } as unknown as Window,
        nonce,
        { type: "measure", seq: 7 },
      ),
    ).toBe(true);
    expect(sent).toEqual([
      { channel: PREVIEW_BRIDGE_CHANNEL, nonce, type: "measure", seq: 7 },
    ]);
    expect(postBridgeCommand(null, nonce, { type: "measure" })).toBe(false);
  });

  it("openBoardView records fr.view only after the bridge confirms the view selector clicked", async () => {
    const calls: string[] = [];
    let shouldClick = false;
    let measureCalls = 0;
    const ctx = {
      rm: true,
      data: {
        canvases: [
          {
            id: "app",
            title: "App",
            src: "boards/app.json",
            boards: [
              {
                file: "B4.html",
                title: "B4",
                w: 900,
                h: 600,
                views: [{ id: "second", click: '[data-tab="second"]' }],
              },
            ],
          },
        ],
        bindings: {},
        features: {},
      },
    } as unknown as Parameters<typeof openBoardView>[0];
    const fr = {
      cid: "app",
      file: "B4.html",
      loaded: true,
      clickView: async (sel: string) => {
        calls.push(sel);
        return shouldClick;
      },
      requestMeasure: async () => {
        measureCalls++;
      },
    } as unknown as Parameters<typeof openBoardView>[1];

    // First attempt: view tab not yet in DOM -> fr.view must stay unset and no extra measure runs.
    await openBoardView(ctx, fr, { recs: [{ view: "second" }] });
    expect(calls).toEqual(['[data-tab="second"]']);
    expect(fr.view).toBeUndefined();
    expect(measureCalls).toBe(0);

    // Second attempt: view tab now exists -> clicks, sets fr.view, and re-measures.
    shouldClick = true;
    await openBoardView(ctx, fr, { recs: [{ view: "second" }] });
    expect(calls).toEqual(['[data-tab="second"]', '[data-tab="second"]']);
    expect(fr.view).toBe("second");
    expect(measureCalls).toBe(1);

    // Third attempt: already open -> skipped cleanly.
    await openBoardView(ctx, fr, { recs: [{ view: "second" }] });
    expect(calls).toHaveLength(2);
  });

  it("makeBoardFrame waiter matching keeps exact clickView waiters isolated from unsequenced measure messages", async () => {
    const winListeners: Record<string, Array<(e: unknown) => void>> = {};
    const sentCommands: Array<Record<string, unknown>> = [];
    const fakeFrameWin = {
      postMessage: (msg: Record<string, unknown>) => {
        sentCommands.push(msg);
      },
    };
    const makeFakeEl = (tag: string) => {
      const el: Record<string, unknown> = {
        tagName: tag.toUpperCase(),
        style: {},
        attrs: {} as Record<string, string>,
        children: [] as Array<Record<string, unknown>>,
        parentNode: null as Record<string, unknown> | null,
        hidden: false,
        contentWindow: tag === "iframe" ? fakeFrameWin : undefined,
        firstChild: null,
        setAttribute(k: string, v: string) {
          (el.attrs as Record<string, string>)[k] = String(v);
        },
        appendChild(c: Record<string, unknown>) {
          c.parentNode = el;
          (el.children as Array<Record<string, unknown>>).push(c);
          return c;
        },
        removeChild(c: Record<string, unknown>) {
          const list = el.children as Array<Record<string, unknown>>;
          const i = list.indexOf(c);
          if (i >= 0) list.splice(i, 1);
          c.parentNode = null;
          return c;
        },
        addEventListener() {},
        removeEventListener() {},
        querySelector: () => null,
      };
      return el;
    };

    const savedWindow = globalThis.window;
    const savedDocument = globalThis.document;
    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          addEventListener: (ev: string, fn: (e: unknown) => void) => {
            (winListeners[ev] ||= []).push(fn);
          },
          removeEventListener: (ev: string, fn: (e: unknown) => void) => {
            const list = winListeners[ev];
            if (!list) return;
            const i = list.indexOf(fn);
            if (i >= 0) list.splice(i, 1);
          },
        },
      });
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: {
          createElement: (tag: string) => makeFakeEl(tag),
          createElementNS: (_ns: string, tag: string) => makeFakeEl(tag),
        },
      });

      const cur = {
        frames: {} as Record<string, unknown>,
        items: [],
        active: null as unknown,
      };
      const ctx = {
        cur,
        rm: true,
        data: {
          canvases: [
            {
              id: "app",
              title: "App",
              src: "boards/app.json",
              kind: "html",
              boards: [
                {
                  file: "B4.html",
                  title: "B4",
                  w: 900,
                  h: 600,
                  views: [{ id: "second", click: '[data-tab="second"]' }],
                },
              ],
            },
          ],
          bindings: {},
          features: {},
        },
        loader: {
          loadBoardHtml: async () => "<html><body></body></html>",
        },
        showBoard: async () => {},
      } as unknown as Parameters<typeof makeBoardFrame>[0];

      const host = makeFakeEl("div") as unknown as HTMLElement;
      const fr = makeBoardFrame(ctx, "app", "B4.html", host);
      cur.active = fr;

      const emitFromFrame = (data: Record<string, unknown>) => {
        for (const fn of [...(winListeners.message || [])]) {
          fn({ source: fakeFrameWin, origin: "null", data });
        }
      };

      // Become ready via authenticated measure message.
      emitFromFrame({
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce: fr.nonce,
        type: "measure",
        ready: true,
        rects: {},
      });
      expect(await fr.ready).toBe(true);

      // Start an exact clickView waiter (seq: 1).
      let resolved: boolean | null = null;
      const clickPromise = fr.clickView!('[data-tab="second"]').then((v) => {
        resolved = v;
        return v;
      });
      const cmd = sentCommands[sentCommands.length - 1]!;
      expect(cmd.type).toBe("clickView");
      expect(cmd.seq).toBe(1);

      // An intervening unsequenced measure (e.g. MutationObserver) must update rects WITHOUT resolving clickView.
      emitFromFrame({
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce: fr.nonce,
        type: "measure",
        ready: true,
        rects: {
          "1": [
            {
              x: 10,
              y: 10,
              w: 40,
              h: 20,
              inst: 0,
              hit: true,
              clickable: true,
              isLink: false,
            },
          ],
        },
      });
      await Promise.resolve();
      expect(resolved).toBeNull();
      expect(fr.rects["1"]).toHaveLength(1);

      // Exact matching seq reply resolves clickView with clicked: true.
      emitFromFrame({
        channel: PREVIEW_BRIDGE_CHANNEL,
        nonce: fr.nonce,
        type: "measure",
        ready: true,
        seq: 1,
        clicked: true,
        rects: fr.rects,
      });
      expect(await clickPromise).toBe(true);

      destroyBoardFrame(fr);
      expect(winListeners.message || []).toHaveLength(0);
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: savedWindow,
      });
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: savedDocument,
      });
    }
  });
});
