// Workspace view chrome: top bar, rail, key panel, peek/edge cards, action bar, popovers, view mount, and keyboard shortcuts.
import {
  basePeekProps,
  buildPairLinkItems,
  buildPhaseMenuItems,
  buildPrioMenuItems,
  handleShiftDigitPriority,
  needSelect,
  unlinkPair,
  wsAddTo,
  wsComment,
  wsCount,
  wsDeleteList,
  wsLink,
  wsMove,
  wsMoveTo,
  wsNewList,
  wsNote,
  wsNudge,
  wsRedo,
  wsRemoveFrom,
  wsSetPhase,
  wsSetPrio,
  wsSetStatus,
  wsUndo,
} from "../commands";
import { add, byId, el, plural, sv, T, toast } from "../dom";
import { fmState, type AppFeatureRow } from "../globals";
import { createBag, mountSlot, unmountSlot } from "../islands";
import {
  BYID,
  FB,
  feats,
  FLOWBY,
  FLOWS,
  hasFB,
  IDEA_KINDS,
  PH,
  WREL,
  WSTAT,
  WSTK,
} from "../project-data";
import {
  rtBuildFilterPopover,
  rtGo,
  rtOpenDrawer,
  rtRenderWork,
} from "../runtime";
import {
  approvalOutdated,
  connectionsOf,
  effPhase,
  filtersOn,
  groupState,
  mapPeekConnections,
  match,
  queuePos,
  splitWsLists,
  wsList,
  wsLists,
  wsSetBy,
  wsShown,
  wsStatus,
  wsStatusAuto,
} from "../selectors";
import { featureFilters, persist, PM, st } from "../ui-state";
import {
  featOf,
  getWorkspaceLayers,
  setWorkspaceLayers,
  workspaceGraphLibrary,
  workspaceGraphLibraryController,
  WS,
  wsArrow,
  wsClick,
  wsCreate,
  wsFit,
  wsFlyArea,
  wsFlyTo,
  wsFocusList,
  wsGo,
  wsLayer,
  wsPlaceCards,
  wsRefreshTheme,
  wsRelayout,
  wsSave,
  wsSelect,
  wsSetLayout,
  wsSetLevel,
  wsSync,
  wsTargets,
  WSV,
  wsViewer,
  wsVisibleRelationships,
  wsWatchSize,
  wsZoom,
} from "./scene";

const chromeBag = createBag();
let wsKeyHost: HTMLElement | null = null;

export function unmountWsChromeIslands(): void {
  if (wsKeyHost) unmountSlot("mountWorkspaceKeyPanel", wsKeyHost);
  wsKeyHost = null;
  chromeBag.clear();
}

function buildWsPeekProps(r: AppFeatureRow) {
  const s = wsStatus(r);
  const outdated = approvalOutdated(r);
  const L = WS.list ? wsList(WS.list) : null;
  const pos = L ? L.ids.indexOf(r.id) + 1 : 0;
  const conns = connectionsOf(r.id);
  const ph = effPhase(r);
  return basePeekProps(r, "wpk", {
    crumb: `${T(r.area)} · ${T(PH[ph] ? PH[ph]!.t : "")}`,
    stKey: s,
    setBy: !!wsSetBy(r),
    autoSt: WSTK[wsStatusAuto(r)]?.t || "",
    stOpts: WSTAT.filter((x) => x.k !== "out"),
    list: L
      ? { title: L.t, mine: L.kind === "mine", pos, total: L.ids.length }
      : null,
    queuePos: queuePos(r.id),
    isFeature: r.kind === "feature",
    conns: mapPeekConnections(conns.slice(0, 6)),
    moreConns: conns.length > 6 ? conns.length - 6 : 0,
    canApprove: s !== "approved" || !wsSetBy(r) || outdated,
    onClose: () => {
      WS.peek = "";
      rtRenderWork();
    },
    onSt: (value: string) => wsSetStatus([r.id], value),
    onNudge: (delta: -1 | 1) => wsNudge(r.id, delta),
    onTop: () => wsMove([r.id], 1),
    onPickPeer: wsGo,
    onApprove: () => wsSetStatus([r.id], "approved"),
  });
}

function buildWsEdgeProps() {
  const d = WS.edge!;
  const x = d.data;
  const layerMap: Record<string, string> = {
    flow: "flows",
    decision: "decisions",
    screen: "screens",
    needs: "links",
    related: "related",
  };
  type EdgeRowItem = {
    layer: string;
    a: string;
    b: string;
    dir?: boolean;
    why: NonNullable<typeof x.why>;
  };
  let rows: EdgeRowItem[];
  let crumb: string;
  let title: string;
  if (x.kind === "area") {
    rows = [];
    const A = d.source.slice(2);
    const B = d.target.slice(2);
    for (const e of wsVisibleRelationships(wsShown())) {
      if (x.layer !== e.layer) continue;
      const a1 = BYID[e.a]!.area;
      const b1 = BYID[e.b]!.area;
      if ((a1 === A && b1 === B) || (a1 === B && b1 === A)) {
        rows.push(e as unknown as EdgeRowItem);
      }
    }
    crumb = x.label;
    title = T(A) + (x.dir ? " → " : " — ") + T(B);
  } else {
    rows = [
      {
        layer: x.layer,
        a: featOf(d.source),
        b: featOf(d.target),
        dir: !!x.dir,
        why: x.why || [],
      },
    ];
    const rel = WREL.find((r) => r.k === x.layer);
    crumb = rel?.t || x.layer;
    title = rel?.s || "";
  }
  return {
    crumb,
    title,
    rows: rows.slice(0, 40).map((e, idx) => {
      const why = (e.why || [])
        .map((w) =>
          w.flow && FLOWBY[w.flow]
            ? `${T(FLOWBY[w.flow]!.title)} · ${T(w.s || "")}`
            : w.g
              ? `${T(w.g.t)} · ${T(groupState(w.g))}`
              : w.board
                ? T(w.board)
                : "",
        )
        .filter(Boolean);
      return {
        key: `${e.layer}:${e.a}:${e.b}:${idx}`,
        layerClass: layerMap[e.layer] || e.layer,
        aId: e.a,
        aName: BYID[e.a]?.name || e.a,
        bId: e.b,
        bName: BYID[e.b]?.name || e.b,
        directed: !!e.dir,
        why: why.length ? why.slice(0, 3).join("; ") : null,
        removable: e.layer === "needs" || e.layer === "related",
      };
    }),
    onClose: () => {
      WS.edge = null;
      wsChrome();
    },
    onPick: wsGo,
    onUnlink: unlinkPair,
    t: T,
  };
}

function buildWsPopoverProps() {
  const tg = wsTargets();
  const m = WS.menu;
  const n = tg.length;
  if (!m) return null;
  const closeMenu = () => {
    WS.menu = "";
    rtRenderWork();
  };
  const pick = (fn: () => void) => () => {
    WS.menu = "";
    fn();
  };
  if (m === "lists") {
    const focusListsTrigger = () => {
      const btn = document.querySelector<HTMLElement>('[data-fkey="wt:lists"]');
      if (btn) btn.focus({ preventScroll: true });
    };
    return {
      kind: "lists",
      initQ: WS.listQuery || "",
      delId: WS.confirmDeleteList || "",
      onQ: (q: string) => {
        WS.listQuery = q;
      },
      onSelect: (id: string, additive: boolean) => {
        const L = wsList(id);
        if (!L) return;
        WS.peek = "";
        WS.list = L.id;
        WS.confirmDeleteList = "";
        wsSelect(L.ids, additive);
        focusListsTrigger();
      },
      onArmDel: (id: string) => {
        WS.confirmDeleteList = id;
      },
      onDel: (id: string, title: string) => {
        WS.confirmDeleteList = "";
        wsDeleteList(id, title, () => {
          if (WS.list === id) WS.list = "";
        });
      },
      onClose: () => {
        WS.menu = "";
        WS.confirmDeleteList = "";
        rtRenderWork();
        focusListsTrigger();
      },
      t: T,
      ...splitWsLists((L) => ({
        id: L.id,
        title: L.t,
        count: L.ids.length,
        mine: L.kind === "mine",
        deletable: L.kind === "mine" && !!PM.canWrite,
      })),
    };
  }
  const menuPop = (
    title: string,
    items: unknown[],
    extra?: Record<string, unknown>,
  ) => ({ kind: "menu", title, items, onClose: closeMenu, t: T, ...extra });
  if (m === "status") {
    return menuPop(`${T("Status of")} ${wsCount(n)}`, [
      ...WSTAT.filter((x) => x.k !== "out").map((x) => ({
        label: x.t,
        swatch: x.k,
        shortcut: x.k === "approved" ? "a" : undefined,
        onSelect: pick(() => wsSetStatus(tg, x.k)),
      })),
      {
        label: "As the map works it out",
        onSelect: pick(() => wsSetStatus(tg, "")),
      },
    ]);
  }
  if (m === "prio") {
    return menuPop(
      `${T("Priority of")} ${wsCount(n)}`,
      buildPrioMenuItems(tg, pick, wsSetPrio),
    );
  }
  if (m === "phase") {
    return menuPop(
      T("Move to phase"),
      buildPhaseMenuItems(tg, pick, wsSetPhase),
    );
  }
  if (m === "add") {
    const own = wsLists().filter(
      (l) => l.kind === "mine" || l.kind === "queue",
    );
    return {
      kind: "add",
      placeholder: `New list from the ${plural(n, "selected feature")}`,
      items: own.map((L) => ({
        label: L.t,
        raw: L.kind === "mine",
        count: L.ids.length,
        onSelect: pick(() => wsAddTo(L, tg)),
      })),
      onCreate: (title: string) => {
        WS.menu = "";
        wsNewList(title, tg);
      },
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "pos") {
    const L = wsList(WS.list) || wsList("smart:queue")!;
    const listLabel = L.kind === "mine" ? L.t : T(L.t);
    return {
      kind: "pos",
      title: `${T("Move to position in")} “${listLabel}”`,
      listTitle: listLabel,
      listLength: L.ids.length,
      onMove: (v: number) => {
        WS.menu = "";
        wsMove(tg, v);
      },
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "note" || m === "comment") {
    return {
      kind: m,
      title: `${m === "note" ? T("Note on") : T("Comment on")} ${wsCount(n)}`,
      kinds: m === "comment" ? IDEA_KINDS : undefined,
      onSave: (text: string, kind?: string) => {
        WS.menu = "";
        if (m === "note") wsNote(tg, text);
        else wsComment(tg, kind || "idea", text);
      },
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "link") {
    return menuPop(
      T("Link two features"),
      n === 2 ? buildPairLinkItems(tg, pick, wsLink) : [],
      {
        emptyText:
          n !== 2 ? "Select exactly two features, then press x." : undefined,
      },
    );
  }
  if (m === "filters") return rtBuildFilterPopover(closeMenu);
  return null;
}

function buildWsRailProps() {
  const L = WS.list ? wsList(WS.list) : null;
  return {
    activeListId: WS.list || "",
    focusedList: L
      ? {
          id: L.id,
          title: L.t,
          mine: L.kind === "mine",
          items: L.ids.map((id) => {
            const r = BYID[id]!;
            return {
              id,
              name: r.name,
              area: r.area,
              status: wsStatus(r),
              setBy: !!wsSetBy(r),
              selected: WS.sel.includes(id),
            };
          }),
        }
      : null,
    canWrite: !!PM.canWrite,
    onNewList: () => {
      WS.menu = "add";
      if (!WS.sel.length) toast("Select features first, then name the list.");
      rtRenderWork();
    },
    onFocusList: (id: string, additive: boolean) =>
      wsFocusList(id, { shiftKey: additive }),
    onCloseFocus: () => {
      WS.list = "";
      rtRenderWork();
    },
    onPickFeature: (id: string, additive: boolean) => {
      if (additive) wsSelect([id], true);
      else wsGo(id);
    },
    onDragStart: (id: string) => {
      WS.drag = id;
    },
    onDropOn: (targetId: string) => {
      const mv = WS.drag;
      WS.drag = "";
      if (!mv || mv === targetId || !L) return;
      const at = L.ids.filter((x) => x !== mv).indexOf(targetId) + 1;
      wsMoveTo(`Move “${BYID[mv]!.name}” to #${at} in “${L.t}”`, L, [mv], at);
    },
    t: T,
    ...splitWsLists((x) => ({
      id: x.id,
      title: x.t,
      count: x.ids.length,
      mine: x.kind === "mine",
    })),
  };
}

function buildWsKeyProps() {
  const micro = WS.level === "micro";
  const flip = WS.keyFlip || {};
  const counts = {
    decision: 0,
    approved: 0,
    approvedByYou: 0,
    refine: 0,
    experimental: 0,
  };
  for (const r of wsShown()) {
    const s = wsStatus(r);
    if (s === "decision") counts.decision += 1;
    else if (s === "approved") counts.approved += 1;
    else if (s === "refine") counts.refine += 1;
    else if (s === "experimental") counts.experimental += 1;
    if (s === "approved" && wsSetBy(r)) counts.approvedByYou += 1;
  }
  return {
    open: !!WSV.key,
    micro,
    areasOpen: !!(flip.areas ? micro : !micro),
    featsOpen: !!(flip.feats ? !micro : micro),
    counts,
    filters: st.f.cond || [],
    onToggle: () => {
      WSV.key = !WSV.key;
      wsSave();
      rtRenderWork();
    },
    onSec: (id: string) => {
      WS.keyFlip = { ...WS.keyFlip, [id]: !(WS.keyFlip && WS.keyFlip[id]) };
      wsKeyRefresh();
    },
    onFilter: (cond: string) => {
      const a = st.f.cond;
      const i = a.indexOf(cond);
      featureFilters.setFacet(
        "cond",
        i >= 0 ? a.filter((v) => v !== cond) : a.concat(cond),
      );
      persist();
      rtRenderWork();
    },
    onClear: () => {
      featureFilters.setFacet("cond", []);
      persist();
      rtRenderWork();
    },
    t: T,
  };
}

function mountWsKey(host: HTMLElement) {
  host.className = "ws-key" + (WSV.key ? "" : " shut");
  wsKeyHost = host;
  mountSlot("mountWorkspaceKeyPanel", host, buildWsKeyProps());
}

export function wsKeyRefresh(): void {
  if (wsKeyHost && wsKeyHost.isConnected) mountWsKey(wsKeyHost);
}

export function wsChrome(): void {
  const box = byId("wsView");
  if (!box || box.hidden) return;
  const overlay = getWorkspaceLayers()?.overlay;
  unmountWsChromeIslands();
  for (const selector of [
    "[data-ws-slot]",
    ".ws-top",
    ".ws-rail",
    ".ws-bar",
    ".g-pop",
    ".ws-legend",
    ".ws-key",
  ]) {
    box.querySelectorAll(selector).forEach((n) => n.remove());
  }
  const body = box.querySelector<HTMLElement>(".ws-body");
  if (!body || !overlay) return;
  const mkKeyHost = (parent: Element) => {
    const h = el("section", {
      class: "ws-key",
      "aria-label": T("Key"),
      "data-i18n-skip": "",
    });
    parent.appendChild(h);
    mountWsKey(h);
  };
  const topHost = el("div", { class: "ws-top", "data-i18n-skip": "" });
  box.insertBefore(topHost, body);
  chromeBag.mount("mountWorkspaceTopBar", topHost, {
    level: WS.level,
    layout: WSV.layout,
    lines: !!WSV.lines,
    areaLinks: !!WSV.areaLinks,
    screenLines: !!WSV.screenLines,
    hasScreen: !!WSV.layers.screen,
    layers: WREL.map((x) => ({
      key: x.k,
      label: x.t,
      summary: x.s,
      shortcut: x.key,
      active: !!WSV.layers[x.k],
    })),
    flows: FLOWS.map((fl) => ({ id: fl.id, title: fl.title })),
    activeFlow: WSV.flow && FLOWBY[WSV.flow] ? WSV.flow : "",
    onLevel: wsSetLevel,
    onLayout: wsSetLayout,
    onRelayout: wsRelayout,
    onToggle: (k: "lines" | "areaLinks" | "screenLines", value: boolean) => {
      WSV[k] = value;
      WS.edge = null;
      wsSave();
      rtRenderWork();
    },
    onLayer: wsLayer,
    onFlow: (flowId: string) => {
      wsViewer.getState().chooseFlow(flowId);
      WS.edge = null;
      wsSave();
      rtRenderWork();
    },
    t: T,
  });
  body.classList.toggle("no-rail", !WSV.rail);
  if (WSV.rail) {
    const rl = el("aside", {
      class: "ws-rail",
      "aria-label": T("Lists"),
      "data-i18n-skip": "",
    });
    const sc = el("div", { class: "ws-rail-sc" });
    rl.appendChild(sc);
    body.insertBefore(rl, body.firstChild);
    chromeBag.mount("mountWorkspaceRail", sc, buildWsRailProps());
    mkKeyHost(rl);
  }
  overlay.querySelectorAll(".g-peek, .ws-key").forEach((n) => n.remove());
  if (WS.peek && BYID[WS.peek] && !st.drawer) {
    const peekRow = BYID[WS.peek]!;
    const peekHost = el("section", {
      class: "g-peek ws-peek",
      role: "dialog",
      "aria-label": peekRow.name,
      "data-id": peekRow.id,
      "data-i18n-skip": "",
    });
    overlay.appendChild(peekHost);
    chromeBag.mount(
      "mountWorkspacePeekCard",
      peekHost,
      buildWsPeekProps(peekRow),
    );
  }
  if (WS.edge) {
    const edgeHost = el("section", {
      class: "g-peek ws-ecard",
      role: "dialog",
      "aria-label": T("Relationship"),
      "data-i18n-skip": "",
    });
    overlay.appendChild(edgeHost);
    chromeBag.mount("mountWorkspaceEdgeCard", edgeHost, buildWsEdgeProps());
  }
  if (WS.sel.length) {
    const ids = WS.sel;
    const L = WS.list ? wsList(WS.list) : null;
    const barHost = el("div", { "data-ws-slot": "", "data-i18n-skip": "" });
    box.appendChild(barHost);
    chromeBag.mount("mountWorkspaceActionBar", barHost, {
      selectedCount: ids.length,
      activeMenu: WS.menu,
      rmList: L && (L.kind === "mine" || L.kind === "queue") ? L.t : null,
      onApprove: () => wsSetStatus(ids, "approved"),
      onMenu: (k: string) => {
        WS.menu = WS.menu === k ? "" : k;
        rtRenderWork();
      },
      onRmList: () => {
        if (L) wsRemoveFrom(L, ids);
      },
      onTop: () => wsMove(ids, 1),
      onTable: () => {
        featureFilters.setOnlyFilter({
          t: "Selected in the workspace",
          ids: ids.slice(),
        });
        rtGo("table");
      },
      onClear: () => {
        WS.sel = [];
        WS.menu = "";
        rtRenderWork();
      },
      t: T,
    });
  }
  const popProps = buildWsPopoverProps();
  if (popProps) {
    const popHost = el("div", { "data-ws-slot": "", "data-i18n-skip": "" });
    box.appendChild(popHost);
    chromeBag.mount("mountWorkspacePopover", popHost, popProps);
    const pop = popHost.querySelector(".g-pop");
    if (pop && WS.menuFocus) {
      WS.menuFocus = false;
      const f = pop.querySelector<HTMLElement>(
        "textarea, input, .g-menu button:not([disabled])",
      );
      if (f) f.focus({ preventScroll: true });
    }
  }
  if (!WSV.rail) mkKeyHost(overlay);
  wsPlaceCards();
  box.classList.toggle("docked", !!st.drawer);
}

export function renderWsView(): void {
  const box = byId("wsView")!;
  if (!box.querySelector(".ws-body")) {
    box.textContent = "";
    const stage = el("div", { class: "ws-stage", id: "wsStage" });
    setWorkspaceLayers(fmState().createWorkspaceGraphLayers(stage));
    add(stage, [
      el("div", { class: "ws-zoom" }, [
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": T("Zoom out (-)"),
            title: T("Zoom out (-)"),
            onclick: () => wsZoom(1 / 1.25),
          },
          ["−"],
        ),
        el("span", { id: "wsZoom", class: "mono", text: "100%" }),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": T("Zoom in (+)"),
            title: T("Zoom in (+)"),
            onclick: () => wsZoom(1.25),
          },
          ["+"],
        ),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": T("Fit (0)"),
            title: T("Fit (0)"),
            onclick: () => void wsFit(),
          },
          [
            (() => {
              const s = sv("svg", { class: "icon", "aria-hidden": "true" });
              s.appendChild(sv("use", { href: "#i-frame" }));
              return s;
            })(),
          ],
        ),
      ]),
      el("p", { class: "ws-state", id: "wsState", role: "status" }),
      el("div", { id: "wsLive", class: "sr", "aria-live": "polite" }),
    ]);
    add(box, [el("div", { class: "ws-body" }, [stage])]);
  }
  wsChrome();
  const sEl = byId("wsState")!;
  if (WS.lib === "failed") {
    sEl.hidden = false;
    sEl.textContent = "";
    add(sEl, [
      T("The graph could not load here. "),
      el("button", {
        type: "button",
        class: "linkbtn",
        text: T("Try again"),
        onclick: () => {
          workspaceGraphLibraryController.retry();
          rtRenderWork();
        },
      }),
      " · ",
      el("a", { href: "#overview", text: T("Overview") }),
      " · ",
      el("a", { href: "#table", text: T("Table") }),
    ]);
    return;
  }
  if (!WS.graph) {
    sEl.hidden = false;
    sEl.textContent = T("Loading the graph…");
    workspaceGraphLibraryController.load({
      onLoaded: (G) => {
        try {
          WS.graph = wsCreate(G);
        } catch (error) {
          WS.graph = null;
          workspaceGraphLibrary.getState().setStatus("failed");
          console.warn("workspace", error);
          rtRenderWork();
          return;
        }
        sEl.hidden = true;
        wsWatchSize();
        void wsSync();
      },
      onFailed: rtRenderWork,
    });
    return;
  }
  sEl.hidden = true;
  void wsRefreshTheme();
  if (st.q !== WS.lastQ) {
    WS.lastQ = st.q;
    const hits = st.q
      ? wsShown()
          .filter((r) => match(r))
          .map((r) => r.id)
      : [];
    if (hits.length && hits.length <= 15) {
      setTimeout(() => wsFlyTo(hits), 60);
    }
  }
  const ids = wsShown().map((r) => r.id);
  st.nav = ids;
  byId("count")!.textContent = T(
    `${filtersOn() ? wsShown().filter((r) => match(r)).length : ids.length} of ${feats.length} features`,
  );
  void wsSync();
}

export function wsKey(e: KeyboardEvent): boolean {
  if (
    st.view !== "features" ||
    st.mode !== "ws" ||
    (hasFB && FB?.isOpen && FB.isOpen())
  ) {
    return false;
  }
  const k = e.key;
  const low = k.length === 1 ? k.toLowerCase() : k;
  const tg = wsTargets();
  if (e.metaKey || e.ctrlKey) {
    if (low === "z") {
      e.preventDefault();
      if (e.shiftKey) wsRedo();
      else wsUndo();
      return true;
    }
    if (low === "y") {
      e.preventDefault();
      wsRedo();
      return true;
    }
    if (low === "a") {
      e.preventDefault();
      wsSelect(
        wsShown()
          .filter((r) => !filtersOn() || match(r))
          .map((r) => r.id),
      );
      return true;
    }
    return false;
  }
  if (k === "Escape") {
    if (WS.menu) {
      WS.menu = "";
      rtRenderWork();
      return true;
    }
    if (WS.edge) {
      WS.edge = null;
      wsChrome();
      return true;
    }
    if (WS.peek) {
      WS.peek = "";
      rtRenderWork();
      return true;
    }
    if (WS.sel.length) {
      WS.sel = [];
      rtRenderWork();
      return true;
    }
    if (WS.list) {
      WS.list = "";
      rtRenderWork();
      return true;
    }
    return false;
  }
  if (e.altKey) {
    if ((k === "ArrowUp" || k === "ArrowDown") && tg.length === 1) {
      e.preventDefault();
      wsNudge(tg[0]!, k === "ArrowUp" ? -1 : 1);
      return true;
    }
    return false;
  }
  if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
    return handleShiftDigitPriority(e, tg, wsSetPrio);
  }
  if (e.shiftKey) return false;
  if (/^[1-5]$/.test(k)) {
    e.preventDefault();
    wsLayer(WREL[Number(k) - 1]!.k);
    return true;
  }
  if (/^Arrow/.test(k)) {
    e.preventDefault();
    wsArrow(k);
    return true;
  }
  if (k === " " && WS.focus) {
    e.preventDefault();
    wsClick("f:" + WS.focus, { shiftKey: true });
    return true;
  }
  const target = e.target as Element | null;
  if (
    k === "Enter" &&
    !(
      target &&
      typeof target.closest === "function" &&
      target.closest("button, a, input, select, textarea")
    )
  ) {
    if (WS.level !== "micro" && WS.afocus) {
      e.preventDefault();
      void wsFlyArea(WS.afocus);
      return true;
    }
    const id = WS.peek || WS.focus;
    if (!id) return false;
    e.preventDefault();
    if (WS.peek === id) rtOpenDrawer(id, true);
    else wsGo(id);
    return true;
  }
  const menu = (m: string) => () => {
    WS.menu = WS.menu === m ? "" : m;
    WS.menuFocus = true;
    rtRenderWork();
  };
  const acts: Record<string, () => void> = {
    e: () => wsSetLevel(WS.level === "micro" ? "macro" : "micro"),
    6: () => {
      WSV.lines = !WSV.lines;
      wsSave();
      rtRenderWork();
    },
    7: () => {
      WSV.areaLinks = !WSV.areaLinks;
      wsSave();
      rtRenderWork();
    },
    f: () => wsSetLayout("force"),
    h: () => wsSetLayout("hierarchy"),
    0: () => void wsFit(),
    "+": () => wsZoom(1.25),
    "=": () => wsZoom(1.25),
    "-": () => wsZoom(1 / 1.25),
    a: () => wsSetStatus(tg, "approved"),
    m: menu("status"),
    t: () => wsMove(tg, 1),
    p: menu("pos"),
    l: menu("add"),
    n: menu("note"),
    c: menu("comment"),
    x: menu("link"),
    ".": menu("filters"),
  };
  const act = acts[low];
  if (act) {
    e.preventDefault();
    if ("amtplncx".includes(low) && !tg.length) {
      needSelect();
      return true;
    }
    act();
    return true;
  }
  return false;
}
