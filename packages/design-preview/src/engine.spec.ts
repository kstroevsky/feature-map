import { describe, expect, it } from "vitest";
import { createDesignPreviewEngine } from "./engine";
import type { FeatureBindData } from "./types";

const DATA: FeatureBindData = {
  canvases: [
    {
      id: "app",
      title: "App",
      src: "boards/app.json",
      url: "https://claude.ai/artifact/app",
      boards: [
        { file: "B1.dc.html", title: "B1 · Main", w: 1200, h: 800 },
        { file: "B2.dc.html", title: "B2 · Alt", w: 1200, h: 800 },
      ],
    },
  ],
  features: {
    export: { name: "Export", area: "Share", phase: "1" },
  },
  variants: {
    export: {
      variants: [
        { name: "full", title: "Full" },
        { name: "compact", title: "Compact" },
      ],
    },
  },
  bindings: {
    export: [
      {
        canvas: "app",
        board: "B1.dc.html",
        order: 1,
        label: "Export",
        step: 1,
        variant: "full",
      },
      {
        canvas: "app",
        board: "B2.dc.html",
        order: 2,
        label: "Quick Export",
        step: 1,
        variant: "compact",
      },
    ],
  },
};

describe("design-preview engine C9 API surface", () => {
  it("exposes the full frozen C9 FeatureBind API and pure queries without DOM", () => {
    const api = createDesignPreviewEngine();
    for (const key of [
      "init",
      "open",
      "register",
      "configure",
      "variants",
      "close",
      "isOpen",
      "withRuntime",
      "preview",
      "state",
      "sequence",
      "count",
      "steps",
      "boardsFor",
      "slug",
    ] as const) {
      expect(api[key]).toBeTypeOf("function");
    }

    expect(api.isOpen()).toBe(false);
    expect(api.state()).toBeNull();
    expect(api.count("export")).toBe(0);
    expect(api.open("export")).toBe(false);
    expect(api.preview("export", null)).toBeNull();
    expect(api.register("flow-1", { name: "Flow 1" }, [])).toBe(false);

    // Works cleanly before init and with register after data is attached.
    const cloned: FeatureBindData = JSON.parse(JSON.stringify(DATA));
    const originalWindow = globalThis.window;
    const originalLocation = globalThis.location;
    try {
      const listeners: Record<string, Array<() => void>> = {};
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          addEventListener: (event: string, fn: () => void) => {
            (listeners[event] ||= []).push(fn);
          },
        },
      });
      Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: { hash: "" },
      });

      api.init(cloned);
      expect(listeners.hashchange).toHaveLength(1);
      // Re-init should not stack duplicate hashchange listeners.
      api.init(cloned);
      expect(listeners.hashchange).toHaveLength(1);

      expect(api.count("export")).toBe(2);
      expect(api.steps("export")).toBe(1);
      expect(api.variants("export")).toHaveLength(2);
      expect(api.boardsFor("export", "compact")).toEqual([
        { canvas: "app", board: "B2.dc.html" },
      ]);
      expect(
        api.register("flow-export", { name: "Export flow", area: "Flows" }, [
          {
            canvas: "app",
            board: "B1.dc.html",
            order: 1,
            label: "Export",
            step: 1,
            prefix: "Step 1",
          },
        ]),
      ).toBe(true);
      expect(api.count("flow-export")).toBe(1);
      expect(api.slug("Flow (Beta)")).toBe("flow");
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
      Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("handles null open options, clears chrome on teardown, ignores stale compare onPlay, and keeps HEAD still-preview clamp", async () => {
    interface FakeNode {
      tagName: string;
      attrs: Record<string, string>;
      children: FakeNode[];
      parentNode: FakeNode | null;
      listeners: Record<string, Array<(e?: unknown) => void>>;
      style: Record<string, string>;
      classList: {
        set: Set<string>;
        add: (c: string) => void;
        remove: (c: string) => void;
        contains: (c: string) => boolean;
      };
      hidden: boolean;
      disabled: boolean;
      href: string;
      clientWidth: number;
      clientHeight: number;
      srcdoc?: string;
      contentDocument?: unknown;
      contentWindow?: unknown;
      textContent: string;
      className: string;
      firstChild: FakeNode | null;
      setAttribute: (k: string, v: string) => void;
      getAttribute: (k: string) => string | null;
      removeAttribute: (k: string) => void;
      appendChild: (c: FakeNode) => FakeNode;
      removeChild: (c: FakeNode) => FakeNode;
      addEventListener: (ev: string, fn: (e?: unknown) => void) => void;
      removeEventListener: (ev: string, fn: (e?: unknown) => void) => void;
      dispatchEvent: (ev: { type: string }) => void;
      focus: () => void;
      querySelector: (sel: string) => FakeNode | null;
      querySelectorAll: (sel: string) => FakeNode[];
      closest: () => FakeNode | null;
    }

    const makeEl = (tag: string): FakeNode => {
      const classes = new Set<string>();
      const node: FakeNode = {
        tagName: tag.toUpperCase(),
        attrs: {},
        children: [],
        parentNode: null,
        listeners: {},
        style: {},
        classList: {
          set: classes,
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
        },
        hidden: false,
        disabled: false,
        href: "",
        clientWidth: 320,
        clientHeight: 220,
        get firstChild() {
          return node.children[0] || null;
        },
        get textContent() {
          return node.attrs.__text || "";
        },
        get className() {
          return [...classes].join(" ");
        },
        set className(v: string) {
          node.setAttribute("class", v);
        },
        set textContent(v: string) {
          node.attrs.__text = v;
          if (v === "") {
            for (const c of node.children) c.parentNode = null;
            node.children = [];
          }
        },
        setAttribute(k, v) {
          node.attrs[k] = String(v);
          if (k === "class") {
            classes.clear();
            String(v)
              .split(/\s+/)
              .filter(Boolean)
              .forEach((c) => classes.add(c));
          }
          if (k === "hidden") node.hidden = true;
        },
        getAttribute(k) {
          return k in node.attrs ? node.attrs[k]! : null;
        },
        removeAttribute(k) {
          delete node.attrs[k];
          if (k === "hidden") node.hidden = false;
        },
        appendChild(c) {
          if (c.parentNode) c.parentNode.removeChild(c);
          c.parentNode = node;
          node.children.push(c);
          return c;
        },
        removeChild(c) {
          const i = node.children.indexOf(c);
          if (i >= 0) node.children.splice(i, 1);
          c.parentNode = null;
          return c;
        },
        addEventListener(ev, fn) {
          (node.listeners[ev] ||= []).push(fn);
        },
        removeEventListener(ev, fn) {
          const list = node.listeners[ev];
          if (!list) return;
          const i = list.indexOf(fn);
          if (i >= 0) list.splice(i, 1);
        },
        dispatchEvent(ev) {
          for (const fn of [...(node.listeners[ev.type] || [])]) fn(ev);
        },
        focus() {},
        querySelector(sel) {
          return node.querySelectorAll(sel)[0] || null;
        },
        querySelectorAll(sel) {
          const out: FakeNode[] = [];
          const walk = (n: FakeNode) => {
            for (const c of n.children) {
              const matched = sel.startsWith(".")
                ? c.classList.contains(sel.slice(1))
                : c.tagName.toLowerCase() === sel.toLowerCase();
              if (matched) out.push(c);
              walk(c);
            }
          };
          walk(node);
          return out;
        },
        closest() {
          return null;
        },
      };
      return node;
    };

    const body = makeEl("body");
    const docEl = makeEl("html");
    const fakeDoc = {
      body,
      documentElement: docEl,
      activeElement: null,
      createElement: (tag: string) => makeEl(tag),
      createElementNS: (_ns: string, tag: string) => makeEl(tag),
      createTextNode: (t: string) => {
        const n = makeEl("#text");
        n.attrs.__text = t;
        return n;
      },
      querySelector: (sel: string) => body.querySelector(sel),
      querySelectorAll: (sel: string) => body.querySelectorAll(sel),
      addEventListener: () => {},
    };
    const fakeLoc = { hash: "#table", pathname: "/map/", search: "" };
    const fakeHistory = {
      replaceState: (_s: unknown, _t: string, url: string) => {
        const hashIdx = url.indexOf("#");
        fakeLoc.hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
      },
    };
    let capturedOnPlay: ((name: string) => void) | null = null;
    let unmountCount = 0;
    const winListeners: Record<string, Array<(e?: unknown) => void>> = {};
    const fakeWin = {
      location: fakeLoc,
      history: fakeHistory,
      scrollY: 0,
      scrollTo: () => {},
      matchMedia: () => ({ matches: false }),
      addEventListener: (ev: string, fn: (e?: unknown) => void) => {
        (winListeners[ev] ||= []).push(fn);
      },
      removeEventListener: (ev: string, fn: (e?: unknown) => void) => {
        const list = winListeners[ev];
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      dispatchMessage: (event: unknown) => {
        for (const fn of [...(winListeners.message || [])]) fn(event);
      },
      FeatureMapIslands: {
        mountFeatureComparison: (
          host: FakeNode,
          props: {
            panes: Array<{ name: string }>;
            onPlay: (name: string) => void;
          },
        ) => {
          capturedOnPlay = props.onPlay;
          return {
            panes: props.panes.map((p) => {
              const fitHost = makeEl("div");
              const errorHost = makeEl("div");
              host.appendChild(fitHost);
              host.appendChild(errorHost);
              return { name: p.name, fitHost, errorHost };
            }),
            unmount: () => {
              unmountCount++;
              host.textContent = "";
            },
          };
        },
      },
    };

    const saved = {
      window: globalThis.window,
      document: globalThis.document,
      location: globalThis.location,
      history: globalThis.history,
      fetch: globalThis.fetch,
      requestAnimationFrame: globalThis.requestAnimationFrame,
    };

    try {
      Object.defineProperty(globalThis, "requestAnimationFrame", {
        configurable: true,
        value: (fn: FrameRequestCallback) => {
          fn(0);
          return 0;
        },
      });
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: fakeWin,
      });
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: fakeDoc,
      });
      Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: fakeLoc,
      });
      Object.defineProperty(globalThis, "history", {
        configurable: true,
        value: fakeHistory,
      });
      Object.defineProperty(globalThis, "fetch", {
        configurable: true,
        value: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            boards: [
              { file: "B1.dc.html", html: "<html><body></body></html>" },
              { file: "B2.dc.html", html: "<html><body></body></html>" },
              { file: "S1.dc.html", html: "<html><body></body></html>" },
            ],
          }),
          text: async () => "",
        }),
      });

      const data: FeatureBindData = {
        canvases: [
          {
            id: "app",
            title: "App",
            src: "boards/app.json",
            kind: "html",
            boards: [
              { file: "B1.dc.html", title: "B1", w: 1200, h: 800 },
              { file: "B2.dc.html", title: "B2", w: 1200, h: 800 },
              { file: "S1.dc.html", title: "Small", w: 200, h: 100 },
            ],
          },
        ],
        features: {
          a: { name: "Alpha", area: "Core", phase: "1" },
          b: { name: "Beta", area: "Core", phase: "1" },
          small: { name: "Small", area: "Core", phase: "1" },
        },
        variants: {
          a: {
            variants: [
              { name: "v1", title: "V1" },
              { name: "v2", title: "V2" },
            ],
          },
        },
        bindings: {
          a: [
            {
              canvas: "app",
              board: "B1.dc.html",
              order: 1,
              label: "One",
              step: 1,
              variant: "v1",
            },
            {
              canvas: "app",
              board: "B2.dc.html",
              order: 2,
              label: "Two",
              step: 1,
              variant: "v2",
            },
          ],
          b: [
            {
              canvas: "app",
              board: "B1.dc.html",
              order: 1,
              label: "Beta",
              step: 1,
            },
          ],
          small: [
            {
              canvas: "app",
              board: "S1.dc.html",
              order: 1,
              label: "SmallBtn",
            },
          ],
        },
      };

      const api = createDesignPreviewEngine();
      api.init(data);

      // 1. open(id, null) after another open must succeed cleanly.
      expect(api.open("b")).toBe(true);
      expect(api.open("a", null)).toBe(true);
      expect(api.isOpen()).toBe(true);
      expect(api.state()?.id).toBe("a");

      // 2. Compare onPlay captured before close must not reopen a closed viewer.
      expect(api.open("a", { compare: true })).toBe(true);
      expect(capturedOnPlay).toBeTypeOf("function");
      api.close();
      expect(api.isOpen()).toBe(false);
      expect(unmountCount).toBe(1);

      // 3. Teardown clears dynamic chrome containers so no session closures stay attached.
      expect(body.querySelector(".fb-vbar")?.children.length).toBe(0);
      expect(body.querySelector(".fb-tabs")?.children.length).toBe(0);
      expect(body.querySelector(".fb-list")?.children.length).toBe(0);
      expect(body.querySelector(".fb-split")?.children.length).toBe(0);
      expect(body.querySelector(".fb-fit")?.children.length).toBe(0);

      capturedOnPlay!("v1");
      expect(api.isOpen()).toBe(false);
      expect(api.state()).toBeNull();

      // 4. Still preview uses sandbox="allow-scripts", validates the bridge nonce,
      // and keeps HEAD's (0,0) clamp for an undersized 200x100 board in a 320x220 host.
      const host = makeEl("div");
      body.appendChild(host);
      const prev = api.preview("small", host as unknown as Element, {
        height: 220,
      });
      expect(prev).not.toBeNull();
      const stage = host.querySelector(".fb-prev-stage")!;
      const ifr = host.querySelector("iframe")!;
      expect(ifr.getAttribute("sandbox")).toBe("allow-scripts");
      await new Promise((resolve) => setTimeout(resolve, 20));
      const nonceMatch = /"n":"([^"]+)"/.exec(String(ifr.srcdoc || ""));
      expect(nonceMatch).not.toBeNull();
      const nonce = nonceMatch![1]!;
      const fakeFrameWin = { postMessage: () => {} };
      ifr.contentWindow = fakeFrameWin;
      // Forged wrong-nonce message must be ignored.
      fakeWin.dispatchMessage({
        source: fakeFrameWin,
        origin: "null",
        data: {
          channel: "fb-preview",
          nonce: "wrong-nonce",
          type: "measure",
          ready: true,
          rects: {
            "1": [
              {
                x: 20,
                y: 20,
                w: 40,
                h: 30,
                inst: 0,
                hit: true,
                clickable: true,
                isLink: false,
              },
            ],
          },
        },
      });
      expect(
        host.querySelector(".fb-prev")?.classList.contains("is-ready"),
      ).toBe(false);
      // Authenticated opaque-origin message renders the still preview and removes its listener.
      fakeWin.dispatchMessage({
        source: fakeFrameWin,
        origin: "null",
        data: {
          channel: "fb-preview",
          nonce,
          type: "measure",
          ready: true,
          rects: {
            "1": [
              {
                x: 20,
                y: 20,
                w: 40,
                h: 30,
                inst: 0,
                hit: true,
                clickable: true,
                isLink: false,
              },
            ],
          },
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(stage.style.transform).toBe("translate(0px,0px) scale(1)");
      expect(winListeners.message || []).toHaveLength(0);
      prev?.destroy();
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: saved.window,
      });
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: saved.document,
      });
      Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: saved.location,
      });
      Object.defineProperty(globalThis, "history", {
        configurable: true,
        value: saved.history,
      });
      Object.defineProperty(globalThis, "fetch", {
        configurable: true,
        value: saved.fetch,
      });
      Object.defineProperty(globalThis, "requestAnimationFrame", {
        configurable: true,
        value: saved.requestAnimationFrame,
      });
    }
  });
});
