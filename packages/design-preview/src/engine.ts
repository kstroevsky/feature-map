import {
  boardsFor,
  canvasDef,
  countBindings,
  countSteps,
  defaultVariant,
  itemsFor,
  variantState,
  variantTitle,
  variantsOf,
} from "./binding-resolver";
import {
  buildViewerChrome,
  mountComparePanes,
  renderBoardTabs,
  renderElementRail,
  renderPlayerControls,
  renderSequenceNav,
  renderVariantBar,
  renderZoomControls,
  trapDialogFocus,
} from "./chrome";
import {
  div,
  h,
  isField,
  isReducedMotion,
  on,
  setSize,
  sleep,
  slug,
  tr,
} from "./dom";
import {
  destroyBoardFrame,
  makeBoardFrame,
  openBoardView,
  revealItem,
} from "./frame-manager";
import {
  actionOf,
  createPanLayer,
  drawFrameOverlay,
  fitSession,
  measureFrame,
  pickInstance,
  redrawSession,
} from "./highlight-layer";
import { PREVIEW_SANDBOX, injectStorageShim } from "./preview-bridge";
import { createRuntimeLoader, withRuntime } from "./runtime-loader";
import { renderStillPreview } from "./still-preview";
import type {
  BindingRecord,
  FeatureBindApi,
  FeatureBindData,
  FeatureBindOptions,
  FeatureMeta,
  OpenOptions,
  PreviewHandle,
  PreviewOptions,
  ViewerChrome,
  ViewerContext,
  ViewerSession,
  ViewerStateSnapshot,
} from "./types";
import {
  overviewCaption,
  performAction,
  stepCaption,
} from "./walkthrough-player";

const HASH = "design-";

export function createDesignPreviewEngine(
  fetchFn?: typeof fetch,
): FeatureBindApi {
  let runId = 0;
  let sessionToken = 0;
  let hashListening = false;
  let resizeListening = false;

  const ctx: ViewerContext = {
    data: null,
    ui: null,
    cur: null,
    seq: null,
    opts: {},
    rm: isReducedMotion(),
    loader: createRuntimeLoader(() => ctx.data, fetchFn),
    open,
    showBoard,
    setZoom,
    renderZoom,
  };

  function renderZoom(): void {
    renderZoomControls(ctx);
  }

  function fit(): void {
    fitSession(ctx);
  }

  function setZoom(t: number): void {
    if (!ctx.cur || !ctx.cur.cmp) return;
    ctx.cur.cmp.t = Math.max(0, Math.min(1, Math.round(t * 100) / 100));
    ctx.cur.cmp.frames.forEach((fr) => {
      fr.pan = null;
      fr.userPanned = false;
    });
    fit();
  }

  function renderTabs(): void {
    if (!ctx.ui || !ctx.cur) return;
    renderBoardTabs(ctx, (cid, file) => {
      pause();
      setFocus(null);
      void showBoard(cid, file);
    });
  }

  function renderRail(): void {
    if (!ctx.ui || !ctx.cur) return;
    renderElementRail(
      ctx,
      (it) => {
        if (!ctx.cur || !ctx.ui) return;
        pause();
        if (ctx.cur.cmp) {
          setFocus([it.i]);
          stepCaption(ctx, it, null, null);
          return;
        }
        const idx = ctx.cur.steps.indexOf(it);
        if (idx >= 0) ctx.cur.stepIdx = idx;
        void showBoard(it.canvas, it.board)
          .then(() =>
            ctx.cur && ctx.cur.active
              ? revealItem(ctx, ctx.cur.active, it)
              : Promise.resolve(),
          )
          .then(() => {
            if (!ctx.cur || !ctx.ui) return;
            setFocus([it.i]);
            stepCaption(ctx, it, null, null);
            renderPlayerControls(ctx);
          });
      },
      (index) => {
        if (!ctx.cur) return;
        ctx.cur.hover = index;
        redrawSession(ctx.cur);
      },
    );
  }

  function setFocus(list: number[] | null): void {
    if (!ctx.cur) return;
    ctx.cur.focus = list;
    renderRail();
    redrawSession(ctx.cur);
  }

  function syncBeforeBtn(): void {
    if (!ctx.cur || !ctx.cur.active || !ctx.ui) return;
    const fr = ctx.cur.active;
    void ctx.loader.prevOf(fr.cid, fr.file).then((p) => {
      if (!ctx.cur || ctx.cur.active !== fr || !ctx.ui) return;
      ctx.ui.before.hidden = !p;
      ctx.ui.before.setAttribute("aria-pressed", String(!!ctx.cur.before));
      ctx.ui.before.textContent = tr(
        ctx.cur.before
          ? "Back to the current design"
          : "Before the last change",
      );
    });
  }

  function showBefore(onFlag: boolean): void {
    if (!ctx.cur || !ctx.cur.active || !ctx.ui) return;
    const fr = ctx.cur.active;
    if (!onFlag) {
      ctx.cur.before = false;
      if (fr.prevWrap) fr.prevWrap.hidden = true;
      fr.wrap.hidden = false;
      fit();
      overviewCaption(ctx);
      syncBeforeBtn();
      return;
    }
    pause();
    void ctx.loader.prevOf(fr.cid, fr.file).then((p) => {
      if (!p || !ctx.cur || ctx.cur.active !== fr || !ctx.ui) return;
      if (!fr.prevWrap) {
        const c = canvasDef(ctx.data, fr.cid)!;
        const w = div("fb-board");
        const i = h("iframe", {
          title: tr("Before the last change: " + fr.b.title),
          scrolling: "no",
          sandbox: PREVIEW_SANDBOX,
        });
        setSize(w, fr.b.w, fr.b.h);
        setSize(i, fr.b.w, fr.b.h);
        w.appendChild(i);
        ctx.ui.fit.appendChild(w);
        fr.prevWrap = w;
        void (
          c.kind === "html" ? Promise.resolve("") : ctx.loader.getRuntime()
        ).then((rt) => {
          if (!ctx.cur || ctx.cur.active !== fr || fr.prevWrap !== w) return;
          i.srcdoc = injectStorageShim(withRuntime(p.html, rt, c.runtimeRef));
        });
      }
      ctx.cur.before = true;
      fr.wrap.hidden = true;
      fr.prevWrap.hidden = false;
      fit();
      ctx.ui.capMeta.textContent = tr(
        "Before the last design change" +
          (p.at ? " · replaced " + p.at.slice(0, 10) : ""),
      );
      ctx.ui.cap.textContent = tr(
        "The board as it was before the last change. Outlines show on the current design only.",
      );
      syncBeforeBtn();
    });
  }

  function showBoard(cid: string, file: string): Promise<void> {
    if (!ctx.cur || !ctx.ui) return Promise.resolve();
    const fr = makeBoardFrame(ctx, cid, file, ctx.ui.fit);
    ctx.cur.before = false;
    ctx.cur.zoomTo = null;
    Object.keys(ctx.cur.frames).forEach((k) => {
      const f = ctx.cur!.frames[k]!;
      f.wrap.hidden = f !== fr;
      if (f.prevWrap) f.prevWrap.hidden = true;
    });
    ctx.cur.active = fr;
    renderTabs();
    fit();
    ctx.ui.loading.hidden = false;
    ctx.ui.loading.textContent = tr("Loading " + fr.b.title + "…");
    ctx.ui.failed.hidden = true;
    return fr.ready.then((ok) => {
      if (!ctx.cur || ctx.cur.active !== fr || !ctx.ui) return;
      ctx.ui.loading.hidden = true;
      syncBeforeBtn();
      if (!ok) {
        ctx.ui.failed.hidden = false;
        return;
      }
      measureFrame(ctx.cur, fr);
      // Every element of this feature on this board is in one view: open it, so the outlines show.
      const views = ctx.cur.items
        .filter((it) => it.canvas === cid && it.board === file)
        .map((it) => (it.recs[0] && it.recs[0].view) || "");
      const firstView = views[0];
      if (views.length && firstView && views.every((v) => v === firstView)) {
        return openBoardView(ctx, fr, { recs: [{ view: firstView }] });
      }
    });
  }

  function resetFrames(): Promise<void> {
    if (!ctx.cur) return Promise.resolve();
    Object.keys(ctx.cur.frames).forEach((k) =>
      destroyBoardFrame(ctx.cur!.frames[k]!),
    );
    ctx.cur.frames = {};
    ctx.cur.active = null;
    ctx.cur.stepIdx = null;
    const first = ctx.cur.steps[0] || ctx.cur.items[0];
    return first ? showBoard(first.canvas, first.board) : Promise.resolve();
  }

  function goStep(i: number, act: boolean, my: number): Promise<void> {
    const it = ctx.cur && ctx.cur.steps[i];
    if (!ctx.cur || !ctx.ui || !it) return Promise.resolve();
    if (ctx.cur.before) showBefore(false);
    ctx.cur.stepIdx = i;
    return showBoard(it.canvas, it.board).then(() => {
      if (my !== runId || !ctx.cur || !ctx.cur.active) return;
      const fr = ctx.cur.active;
      return openBoardView(ctx, fr, it)
        .then(() => revealItem(ctx, fr, it))
        .then(() => {
          if (my !== runId || !ctx.cur || !ctx.ui) return;
          ctx.cur.zoomTo = { fr, it };
          fit();
          let action = act ? actionOf(it, fr) : null;
          let q = action && it.recs[0] ? pickInstance(fr, it.recs[0]) : null;
          if (!q) action = null;
          setFocus([it.i]);
          stepCaption(ctx, it, action, q);
          renderPlayerControls(ctx);
          const item = ctx.ui.list.querySelector('[data-i="' + it.i + '"]');
          if (item && item.scrollIntoView) {
            item.scrollIntoView({ block: "nearest" });
          }
          if (!action || !q || !it.recs[0]) return;
          const actionKey = String(it.recs[0].order);
          return sleep(ctx.rm ? 500 : 1100).then(() => {
            if (my !== runId || !ctx.cur || !q) return;
            q = (it.recs[0] ? pickInstance(fr, it.recs[0]) : null) || q;
            ctx.cur.press = { fr, x: q.x + q.w / 2, y: q.y + q.h / 2 };
            drawFrameOverlay(ctx.cur, fr);
            performAction(fr, actionKey, q, action);
            return sleep(ctx.rm ? 150 : 500).then(() => {
              if (!ctx.cur) return;
              ctx.cur.press = null;
              if (ctx.cur.active) {
                measureFrame(ctx.cur, ctx.cur.active);
                void ctx.cur.active.requestMeasure?.();
              }
            });
          });
        });
    });
  }

  function pause(): void {
    runId++;
    if (ctx.cur && ctx.ui) {
      ctx.cur.playing = false;
      renderPlayerControls(ctx);
    }
  }

  function play(): void {
    if (!ctx.cur || !ctx.ui) return;
    if (ctx.cur.playing) {
      pause();
      return;
    }
    const my = ++runId;
    ctx.cur.playing = true;
    renderPlayerControls(ctx);
    const start =
      ctx.cur.stepIdx == null || ctx.cur.stepIdx >= ctx.cur.steps.length - 1
        ? -1
        : ctx.cur.stepIdx;
    const ready =
      start === -1 && ctx.cur.stepIdx != null
        ? resetFrames()
        : Promise.resolve();
    void ready.then(() => {
      let i = start + 1;
      function next(): void {
        if (my !== runId || !ctx.cur || !ctx.ui) return;
        if (i >= ctx.cur.steps.length) {
          ctx.cur.playing = false;
          ctx.ui.cap.textContent = tr(
            "Done · " +
              ctx.cur.steps.length +
              (ctx.cur.steps.length === 1 ? " step" : " steps") +
              ". Play again, or click any element on the right.",
          );
          renderPlayerControls(ctx);
          return;
        }
        void goStep(i, true, my)
          .then(() => sleep(ctx.rm ? 1600 : 1500))
          .then(() => {
            i++;
            next();
          });
      }
      next();
    });
  }

  function stepBy(d: number): void {
    if (!ctx.cur) return;
    pause();
    const i = ctx.cur.stepIdx == null ? 0 : ctx.cur.stepIdx + d;
    if (i < 0 || i >= ctx.cur.steps.length) return;
    void goStep(i, d > 0, runId);
  }

  function showCompare(): void {
    if (!ctx.cur || !ctx.cur.cmp || !ctx.ui) return;
    const cmp = ctx.cur.cmp;
    ctx.ui.fit.hidden = true;
    ctx.ui.loading.hidden = true;
    ctx.ui.failed.hidden = true;
    ctx.ui.split.hidden = false;
    ctx.ui.split.textContent = "";
    cmp.frames = [];
    const names: [string, string] = [cmp.a, cmp.b];
    const paneHosts = mountComparePanes(ctx, names);
    paneHosts.forEach((pane, k) => {
      if (!ctx.cur || !ctx.cur.cmp) return;
      const name = pane.name || names[k] || "";
      const fitEl = pane.fitHost;
      const errorHost = pane.errorHost;
      const boards = boardsFor(ctx.data, ctx.cur.fid, name);
      const variantItems = itemsFor(ctx.data, ctx.cur.fid, name);
      const b0 =
        boards.find((x) =>
          variantItems.some(
            (it) =>
              it.variant === name &&
              it.canvas === x.canvas &&
              it.board === x.board,
          ),
        ) || boards[0];
      if (!b0) {
        errorHost.appendChild(
          h("p", {
            class: "fb-pfail",
            text: tr("No design board is bound to this way."),
          }),
        );
        return;
      }
      const fr = makeBoardFrame(
        ctx,
        b0.canvas,
        b0.board,
        fitEl,
        "v" + k + ":",
        name,
      );
      fr.fitEl = fitEl;
      fr.wrap.hidden = false;
      fr.panLayer = createPanLayer(ctx, fr);
      fitEl.appendChild(fr.panLayer);
      ctx.cur.cmp.frames.push(fr);
      void fr.ready.then((ok) => {
        if (!ctx.cur || !ctx.cur.cmp || !ctx.cur.cmp.frames.includes(fr))
          return;
        if (!ok) {
          errorHost.appendChild(
            h("p", {
              class: "fb-pfail",
              text: tr("This board did not render here."),
            }),
          );
          fit();
          return;
        }
        measureFrame(ctx.cur, fr);
        // Bring this way's own first element into view, as a walkthrough step would.
        const first = ctx.cur.items.find(
          (it) =>
            it.variant === name && it.canvas === fr.cid && it.board === fr.file,
        );
        void (first ? revealItem(ctx, fr, first) : Promise.resolve()).then(
          () => {
            if (ctx.cur && ctx.cur.cmp) fit();
          },
        );
      });
    });
    requestAnimationFrame(fit);
    ctx.ui.capMeta.textContent = tr(
      "Comparing " +
        variantTitle(ctx.data, ctx.cur.fid, cmp.a) +
        " and " +
        variantTitle(ctx.data, ctx.cur.fid, cmp.b),
    );
    ctx.ui.cap.textContent = tr(
      "Each way is zoomed to its own elements. Zoom out to see both whole boards; drag or scroll to move one. Play one to walk through it.",
    );
  }

  function ensureChrome(): ViewerChrome {
    if (!ctx.ui) {
      const ui = (ctx.ui = buildViewerChrome());
      on(ui.close, "click", () => closeView());
      on(ui.seqPrev, "click", () => seqGo(-1, ui.seqPrev));
      on(ui.before, "click", () => {
        if (ctx.cur) showBefore(!ctx.cur.before);
      });
      on(ui.seqNext, "click", () => seqGo(1, ui.seqNext));
      on(ui.zoomWhole, "click", () => setZoom(0));
      on(ui.zoomOut, "click", () => {
        if (ctx.cur && ctx.cur.cmp) setZoom(ctx.cur.cmp.t - 0.25);
      });
      on(ui.zoomIn, "click", () => {
        if (ctx.cur && ctx.cur.cmp) setZoom(ctx.cur.cmp.t + 0.25);
      });
      on(ui.zoomFeat, "click", () => setZoom(1));
      on(ui.play, "click", play);
      on(ui.prev, "click", () => stepBy(-1));
      on(ui.next, "click", () => stepBy(1));
      on(ui.reset, "click", () => {
        if (!ctx.cur || ctx.cur.cmp) return;
        pause();
        ctx.cur.focus = null;
        void resetFrames().then(() => {
          if (!ctx.cur || !ctx.ui) return;
          overviewCaption(ctx);
          renderRail();
          renderPlayerControls(ctx);
        });
      });
      on(ui.root, "keydown", ((e: KeyboardEvent) => {
        const k = e.key;
        if (k === "Escape") {
          e.preventDefault();
          closeView();
          return;
        }
        if (k === "Tab") {
          trapDialogFocus(ui.root, e);
          return;
        }
        if (isField(e.target)) return;
        const cmp = ctx.cur && ctx.cur.cmp;
        if (!cmp && (k === "ArrowRight" || k === "ArrowLeft")) {
          e.preventDefault();
          stepBy(k === "ArrowRight" ? 1 : -1);
        } else if (cmp && (k === "-" || k === "_")) {
          e.preventDefault();
          setZoom(cmp.t - 0.25);
        } else if (cmp && (k === "=" || k === "+")) {
          e.preventDefault();
          setZoom(cmp.t + 0.25);
        } else if (cmp && (k === "0" || k === "f" || k === "F")) {
          e.preventDefault();
          setZoom(k === "0" ? 0 : 1);
        } else if (k === "]" || k === "[") {
          e.preventDefault();
          seqGo(k === "]" ? 1 : -1);
        }
      }) as EventListener);
    }
    if (!resizeListening) {
      resizeListening = true;
      on(window, "resize", () => {
        if (ctx.cur) fit();
      });
    }
    return ctx.ui;
  }

  function teardown(): void {
    runId++;
    if (!ctx.cur) return;
    const prev = ctx.cur;
    ctx.cur = null;
    Object.keys(prev.frames).forEach((k) => destroyBoardFrame(prev.frames[k]!));
    prev.frames = {};
    prev.active = null;
    if (prev.cmp) prev.cmp.frames = [];
    if (prev.compareUnmount) {
      prev.compareUnmount();
      delete prev.compareUnmount;
    }
    if (ctx.ui) {
      ctx.ui.vbar.textContent = "";
      ctx.ui.tabs.textContent = "";
      ctx.ui.list.textContent = "";
      ctx.ui.split.textContent = "";
      ctx.ui.fit.textContent = "";
    }
  }

  function seqGo(d: number, btn?: HTMLButtonElement): void {
    if (!ctx.seq || !ctx.cur) return;
    const j = ctx.seq.indexOf(ctx.cur.fid) + d;
    if (j < 0 || j >= ctx.seq.length) return;
    const nextId = ctx.seq[j];
    if (!nextId) return;
    open(nextId);
    if (btn && !btn.disabled) btn.focus();
  }

  function open(id: string, options?: OpenOptions | null): boolean {
    if (!ctx.data || !ctx.data.bindings[id]) return false;
    const openOpts: OpenOptions = options || {};
    const chrome = ensureChrome();
    // Switching features inside the view keeps where the person came from, so closing returns there.
    const keep = ctx.cur
      ? {
          lastFocus: ctx.cur.lastFocus,
          scrollY: ctx.cur.scrollY,
          prevHash: ctx.cur.prevHash,
          zoom: ctx.cur.cmp ? ctx.cur.cmp.t : null,
        }
      : null;
    if (ctx.cur) teardown();
    const f = ctx.data.features[id] || { name: id, area: "", phase: "" };
    const vs = variantsOf(ctx.data, id);
    const names = vs.map((v) => v.name);
    const variant = vs.length
      ? openOpts.variant && names.includes(openOpts.variant)
        ? openOpts.variant
        : defaultVariant(ctx.data, ctx.opts, id)
      : "";
    let cmp: ViewerSession["cmp"] = null;
    if (openOpts.compare && vs.length >= 2) {
      const other =
        names.find(
          (n) =>
            n !== variant &&
            variantState(ctx.data, ctx.opts, id, n) !== "rejected",
        ) || names.find((n) => n !== variant);
      let pair = Array.isArray(openOpts.compare)
        ? openOpts.compare.slice(0, 2)
        : [variant, other || ""];
      if (
        pair.length !== 2 ||
        !pair[0] ||
        !pair[1] ||
        !names.includes(pair[0]) ||
        !names.includes(pair[1]) ||
        pair[0] === pair[1]
      ) {
        pair = [variant, other || ""];
      }
      if (pair[0] && pair[1]) {
        cmp = {
          a: pair[0],
          b: pair[1],
          frames: [],
          t: keep && keep.zoom != null ? keep.zoom : 1,
        };
      }
    }
    const items = cmp
      ? itemsFor(ctx.data, id, "").filter(
          (it) => !it.variant || it.variant === cmp.a || it.variant === cmp.b,
        )
      : itemsFor(ctx.data, id, variant);
    items.forEach((it, k) => {
      it.i = k;
    });
    const stepped = items.filter((it) => it.step != null);
    const hashNow = location.hash.slice(1);
    ctx.cur = {
      token: ++sessionToken,
      fid: id,
      variant,
      cmp,
      items,
      steps: stepped.length ? stepped : items,
      frames: {},
      active: null,
      focus: null,
      hover: null,
      stepIdx: null,
      playing: false,
      scale: 1,
      lastFocus: keep ? keep.lastFocus : document.activeElement,
      scrollY: keep ? keep.scrollY : window.scrollY,
      prevHash: keep
        ? keep.prevHash
        : hashNow.indexOf(HASH) === 0
          ? ""
          : hashNow,
    };
    renderSequenceNav(ctx);
    showPlace(id);
    chrome.title.textContent = f.name;
    const bs = boardsFor(ctx.data, id, cmp ? "" : variant);
    const total = countBindings(ctx.data, id);
    chrome.meta.textContent = tr(
      total +
        (total === 1 ? " element" : " elements") +
        " · " +
        bs.length +
        (bs.length === 1 ? " board" : " boards"),
    );
    const firstBoard = bs[0];
    const c = firstBoard ? canvasDef(ctx.data, firstBoard.canvas) : undefined;
    chrome.open.hidden = !(c && c.url);
    if (c && c.url) chrome.open.href = c.url;
    chrome.root.hidden = false;
    document.documentElement.classList.add("fb-lock");
    renderVariantBar(ctx);
    renderRail();
    renderPlayerControls(ctx);
    [chrome.play, chrome.prev, chrome.next, chrome.reset].forEach((b) => {
      b.hidden = !!cmp;
    });
    chrome.zoom.hidden = !cmp;
    chrome.split.hidden = !cmp;
    chrome.fit.hidden = !!cmp;
    if (cmp) {
      chrome.before.hidden = true;
      renderTabs();
      showCompare();
    } else if (firstBoard) {
      overviewCaption(ctx);
      void showBoard(firstBoard.canvas, firstBoard.board);
    }
    chrome.close.focus();
    if (location.hash.slice(1) !== HASH + id) {
      try {
        location.hash = HASH + id;
      } catch {
        /* ignore */
      }
    }
    return true;
  }

  function closeView(fromHash = false): void {
    if (!ctx.cur || !ctx.ui) return;
    const back = ctx.cur.lastFocus as HTMLElement | null;
    const y = ctx.cur.scrollY;
    const prevHash = ctx.cur.prevHash;
    teardown();
    ctx.ui.root.hidden = true;
    document.documentElement.classList.remove("fb-lock");
    if (!fromHash && location.hash.slice(1).indexOf(HASH) === 0) {
      // Put back the host page's own hash (a view or a selected feature) without firing hashchange.
      try {
        history.replaceState(
          null,
          "",
          location.href.split("#")[0] + (prevHash ? "#" + prevHash : ""),
        );
      } catch {
        /* ignore */
      }
    }
    window.scrollTo(0, y);
    if (back && typeof back.focus === "function") back.focus();
  }

  function fromHash(): void {
    const hsh = location.hash.slice(1);
    if (hsh.indexOf(HASH) === 0) {
      const id = hsh.slice(HASH.length);
      if (!ctx.cur || ctx.cur.fid !== id) open(id);
    } else if (ctx.cur) {
      closeView(true);
    }
  }

  function init(nextData: FeatureBindData | null | undefined): void {
    ctx.data = nextData || null;
    ctx.loader.reset();
    if (!ctx.data) return;
    if (!hashListening) {
      hashListening = true;
      on(window, "hashchange", fromHash);
    }
    fromHash();
  }

  function sequence(ids: string[] | null | undefined): void {
    ctx.seq =
      ids && ids.length
        ? ids.filter((x) => !!(ctx.data && ctx.data.bindings[x]))
        : null;
    renderSequenceNav(ctx);
  }

  function register(
    id: string,
    meta: FeatureMeta | null | undefined,
    records: BindingRecord[] | null | undefined,
  ): boolean {
    if (!ctx.data || !records || !records.length) return false;
    ctx.data.bindings[id] = records;
    ctx.data.features[id] = meta || { name: id, area: "", phase: "" };
    return true;
  }

  /** The feature's area and phase, above its name. */
  function showPlace(id: string): void {
    const { area, phase = "" } = ctx.data!.features[id] || {};
    ensureChrome().eyebrow.textContent = [
      area,
      ctx.opts.phaseName
        ? ctx.opts.phaseName(phase, id)
        : phase === "-"
          ? "not phased"
          : phase && "Phase " + phase,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  function configure(nextOpts?: FeatureBindOptions): void {
    ctx.opts = { ...ctx.opts, ...nextOpts };
    // A link straight to a design opens it before the page says how it names phases.
    if (ctx.cur) showPlace(ctx.cur.fid);
  }

  function preview(
    id: string,
    host: Element | null | undefined,
    options?: PreviewOptions,
  ): PreviewHandle | null {
    return renderStillPreview(
      ctx.data,
      ctx.opts,
      ctx.loader,
      id,
      host,
      options,
    );
  }

  function state(): ViewerStateSnapshot | null {
    if (!ctx.cur) return null;
    return {
      id: ctx.cur.fid,
      playing: !!ctx.cur.playing,
      step: ctx.cur.stepIdx,
      steps: ctx.cur.steps.length,
      board: ctx.cur.active ? ctx.cur.active.file : null,
      ready: !!(ctx.cur.active && ctx.cur.active.loaded),
      scale: ctx.cur.active ? (ctx.cur.active.scale ?? null) : null,
      zoomed: !!ctx.cur.zoomed,
      compare: !!ctx.cur.cmp,
    };
  }

  return {
    init,
    open,
    register,
    configure,
    variants: (id: string) => variantsOf(ctx.data, id),
    close: () => closeView(),
    isOpen: () => !!ctx.cur,
    withRuntime,
    preview,
    state,
    sequence,
    count: (id: string) => countBindings(ctx.data, id),
    steps: (id: string) => countSteps(ctx.data, id),
    boardsFor: (id: string, variant?: string) =>
      boardsFor(ctx.data, id, variant),
    slug,
  };
}
