// Feature Graph view controller: SVG projection, tooltips, popovers, peek card, queue panel, and pointer/keyboard handling.
import {
  addToList,
  basePeekProps,
  buildPairLinkItems,
  buildPhaseMenuItems,
  buildPrioMenuItems,
  dropFromQueue,
  handleShiftDigitPriority,
  linkTo,
  moveInQueue,
  needSelect,
  newList,
  placeBefore,
  setCond,
  setPhase,
  setPrio,
  toQueueEnd,
  toTop,
  unlink,
  wsDeleteList,
} from "./commands";
import {
  byId,
  dict,
  el,
  hideTip,
  plural,
  showTip,
  sv,
  T,
  tipAt,
  tipLine,
  toast,
} from "./dom";
import { fmCore, type AppFeatureRow } from "./globals";
import { createBag } from "./islands";
import {
  BUNDLE_T,
  BYID,
  COND,
  CONDK,
  FB,
  feats,
  FLOWBY,
  FLOWS,
  hasFB,
  LAYERS,
  PH,
  seqBound,
} from "./project-data";
import {
  rtBuildFilterPopover,
  rtGo,
  rtOpenDrawer,
  rtRenderWork,
} from "./runtime";
import {
  approvalOutdated,
  condAuto,
  condOf,
  connectionsOf,
  doneDesign,
  effPhase,
  filtersOn,
  gLayout,
  groupState,
  isFeat,
  linkEdges,
  mapPeekConnections,
  match,
  myLists,
  NEWS,
  pmF,
  projectListsFor,
  queue,
  queuePos,
  rankOf,
} from "./selectors";
import {
  featureFilters,
  panelGraphInteraction,
  panelViewState,
  persist,
  PM,
  st,
} from "./ui-state";

const DOT = 8;
const BEND: Record<string, number> = {
  flows: 1,
  decisions: -1,
  screens: 0.45,
  links: 1.6,
};

interface GraphSourceEdge {
  a: string;
  b: string;
  layer: string;
  dir?: boolean;
  s?: string;
  kind?: string;
  group?: string | { id: string; kind: string; t: string; ids: string[] };
}

interface GraphBundle {
  A: string;
  B: string;
  layer: string;
  n: number;
}

function quadraticPath(curve: {
  start: { x: number; y: number };
  control: { x: number; y: number };
  end: { x: number; y: number };
}): string {
  const s = curve.start;
  const c = curve.control;
  const e = curve.end;
  return `M${s.x.toFixed(1)} ${s.y.toFixed(1)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
}

const overlayBag = createBag();

function targets() {
  return st.gsel.length ? st.gsel.slice() : st.peek ? [st.peek] : [];
}

function selectIds(ids: readonly string[], addTo?: boolean) {
  const base = addTo ? st.gsel.slice() : [];
  for (const id of ids) {
    if (BYID[id] && !base.includes(id)) base.push(id);
  }
  panelGraphInteraction.setGraphSelection(base);
  panelGraphInteraction.setPeek("");
  panelGraphInteraction.setGraphPopup("");
  panelGraphInteraction.setListCreationOpen(false);
  rtRenderWork();
}

export function togglePop(name: string): void {
  panelGraphInteraction.toggleGraphPopup(name);
  rtRenderWork();
}

function toggleLayer(k: string) {
  panelViewState.toggleLayer(k);
  persist();
  rtRenderWork();
}

function activeEdges(): GraphSourceEdge[] {
  const L = gLayout();
  const out: GraphSourceEdge[] = [];
  if (st.layers.flows) {
    for (const e of L.flows as unknown as GraphSourceEdge[]) {
      if (!st.flowsOff[String(e.group || "")]) out.push(e);
    }
  }
  if (st.layers.decisions)
    out.push(...(L.dEdges as unknown as GraphSourceEdge[]));
  if (st.layers.screens)
    out.push(...(L.sEdges as unknown as GraphSourceEdge[]));
  if (st.layers.links)
    out.push(...(linkEdges() as unknown as GraphSourceEdge[]));
  return out;
}

function graphSvgProjection(
  L: ReturnType<typeof gLayout>,
  on: boolean,
  lit: (r: AppFeatureRow) => boolean,
  conds: Record<string, string>,
  selMap: Record<string, number>,
) {
  const core = fmCore();
  const edges = activeEdges();
  const bund = dict<GraphBundle>();
  const bl: GraphBundle[] = [];
  let maxB = 1;
  for (const e of edges) {
    const A = BYID[e.a]!.area;
    const B = BYID[e.b]!.area;
    if (A === B) continue;
    const k = (A < B ? A + "\n" + B : B + "\n" + A) + "\n" + e.layer;
    if (!bund[k]) {
      bund[k] = { A: A < B ? A : B, B: A < B ? B : A, layer: e.layer, n: 0 };
      bl.push(bund[k]!);
    }
    maxB = Math.max(maxB, ++bund[k]!.n);
  }

  const areas = L.areas.map((A) => {
    const rows = A.rows as unknown as AppFeatureRow[];
    const n = rows.length;
    const done = rows.filter(doneDesign).length;
    const ringRadius = A.r + 4;
    const circumference = 2 * Math.PI * ringRadius;
    return {
      id: A.a,
      name: A.a,
      x: A.x,
      y: A.y,
      radius: A.r,
      ringRadius,
      progressDashArray: done
        ? `${((circumference * done) / n).toFixed(1)} ${circumference.toFixed(1)}`
        : null,
      progressTransform: `rotate(-90 ${A.x.toFixed(1)} ${A.y.toFixed(1)})`,
      countLabel: `${done}/${n}`,
      ariaLabel: `${A.a}: ${T(`${done} of ${n} designed and decided`)}. ${T("Select its features")}.`,
    };
  });

  const bundles = bl.map((b, i) => {
    const A = L.AI[b.A];
    const C = L.AI[b.B];
    if (!A || !C) return null;
    const dx = C.x - A.x;
    const dy = C.y - A.y;
    const d = Math.hypot(dx, dy) || 1;
    const p = { x: A.x + (dx / d) * (A.r + 7), y: A.y + (dy / d) * (A.r + 7) };
    const q = { x: C.x - (dx / d) * (C.r + 7), y: C.y - (dy / d) * (C.r + 7) };
    const curve = core.computeQuadraticCurveGeometry(p, q, {
      bend: BEND[b.layer] ?? 1,
      bendLimit: 50,
      bendRatio: 0.12,
      // From center to center: the points sit on the circles' edges.
      bendDistance: d,
    });
    return {
      index: i,
      path: quadraticPath(curve),
      layer: b.layer,
      strokeWidth: (1.5 + 6 * Math.sqrt(b.n / maxB)).toFixed(1),
    };
  });

  const edgeViews = edges.map((e, i) => {
    const p = L.pos[e.a];
    const q = L.pos[e.b];
    if (!p || !q) return null;
    const curve = core.computeQuadraticCurveGeometry(p, q, {
      bend: BEND[e.layer] ?? 1,
      bendLimit: 70,
      bendRatio: 0.2,
      startInset: DOT + 1,
      endInset: DOT + 3,
    });
    return {
      index: i,
      path: quadraticPath(curve),
      a: e.a,
      b: e.b,
      layer: e.layer,
      dim: on && !(lit(BYID[e.a]!) && lit(BYID[e.b]!)),
      dir: !!e.dir,
    };
  });

  const qpos = dict<number>();
  const nodes: Array<{
    id: string;
    name: string;
    condition: string;
    x: number;
    y: number;
    dim: boolean;
    selected: boolean;
    peek: boolean;
    queuePosition: number | null;
    isNew: boolean;
    ariaLabel: string;
    tabIndex: number;
  }> = [];
  const newsIds = NEWS().ids;
  queue().forEach((r, i) => {
    qpos[r.id] = i + 1;
  });
  for (const A of L.areas) {
    for (const r of A.rows as unknown as AppFeatureRow[]) {
      const p = L.pos[r.id]!;
      const c = conds[r.id] || "develop";
      nodes.push({
        id: r.id,
        name: r.name,
        condition: c,
        x: p.x,
        y: p.y,
        dim: !lit(r),
        selected: !!selMap[r.id],
        peek: st.peek === r.id,
        queuePosition: qpos[r.id] || null,
        isNew: !!newsIds[r.id],
        ariaLabel:
          `${r.name} · ${T(CONDK[c]?.t || c)}` +
          (qpos[r.id] ? ` · ${T(`#${qpos[r.id]} in your queue`)}` : ""),
        tabIndex: -1,
      });
    }
  }
  const preferred = st.peek || st.gsel[0] || st.sel || "";
  const roving = nodes.some((node) => node.id === preferred)
    ? preferred
    : (nodes.find((node) => !node.dim) || nodes[0])?.id || "";
  for (const node of nodes) node.tabIndex = node.id === roving ? 0 : -1;

  return {
    viewBox: L.vb.map((v) => v.toFixed(1)).join(" "),
    ariaLabel: T("Features by area, with their connections"),
    areas,
    bundles,
    edges: edgeViews,
    nodes,
    nav: nodes.map((node) => node.id),
    sourceEdges: edges,
    sourceBundles: bl,
  };
}

function edgeTip(e: GraphSourceEdge) {
  const a = BYID[e.a]!.name;
  const b = BYID[e.b]!.name;
  if (e.layer === "flows") {
    const flow = FLOWBY[String(e.group || "")];
    return [
      el("b", { text: flow?.title || "" }),
      tipLine(e.s || ""),
      tipLine(`${a} → ${b}`, "d"),
    ];
  }
  if (e.layer === "decisions" && e.group && typeof e.group === "object") {
    return [
      el("b", { text: e.group.t }),
      tipLine(groupState(e.group)),
      tipLine(T(plural(e.group.ids.length, "feature")), "d"),
    ];
  }
  if (e.layer === "screens" && e.group && typeof e.group === "object") {
    return [
      el("b", { text: e.group.t }),
      tipLine(
        T(`${plural(e.group.ids.length, "feature")} bound on this board`),
      ),
    ];
  }
  return [
    el("b", {
      text: T(a + (e.kind === "needs" ? " needs " : " is related to ") + b),
    }),
    tipLine(T("Your link")),
  ];
}

function gTip(r: AppFeatureRow) {
  const c = condOf(r);
  const p = effPhase(r);
  const pos = queuePos(r.id);
  return [
    el("b", { text: r.name }),
    tipLine(`${r.area} · ${PH[p] ? T(PH[p]!.t) : p}`),
    el("span", { class: "k" }, [
      el("span", { class: "g-sw c-" + c }),
      T(CONDK[c]?.t || c),
      pmF(r.id).cond ? tipLine(T(" (set by you)")) : null,
    ]),
    pos ? tipLine(T(`#${pos} in your queue`)) : null,
    tipLine(T("Click to read it · Enter for details")),
  ];
}

function buildGraphPeekProps(r: AppFeatureRow) {
  const c = condOf(r);
  const outdated = approvalOutdated(r);
  return basePeekProps(r, "pk", {
    cond: c,
    savedCond: pmF(r.id).cond || "",
    autoCond: CONDK[condAuto(r)]?.t || "",
    conds: COND,
    queuePos: queuePos(r.id),
    queueLen: queue().length,
    conns: mapPeekConnections(connectionsOf(r.id)),
    canApprove: (doneDesign(r) && c !== "approved") || outdated,
    onClose: () => {
      panelGraphInteraction.setPeek("");
      rtRenderWork();
    },
    onCond: (value: string) => setCond([r.id], value),
    onQueue: (action: string) => {
      if (action === "top") toTop([r.id]);
      else if (action === "up") moveInQueue(r.id, -1);
      else if (action === "down") moveInQueue(r.id, 1);
      else if (action === "drop") dropFromQueue([r.id]);
      else toQueueEnd([r.id]);
    },
    onPickPeer: (id: string) => {
      panelGraphInteraction.setPeek(id);
      st.sel = id;
      rtRenderWork();
    },
    onUnlink: (otherId: string) => unlink(r.id, otherId),
    onLink: () => togglePop("link"),
    onApprove: () => setCond([r.id], "approved"),
  });
}

function placePeek(card: HTMLElement, wrap: Element) {
  const n = wrap.querySelector(`.g-n[data-id="${st.peek}"]`);
  if (!n) return;
  const w = wrap.getBoundingClientRect();
  const b = n.getBoundingClientRect();
  const cw = card.offsetWidth;
  const ch = card.offsetHeight;
  const right = b.right - w.left + 16;
  const left = b.left - w.left - cw - 16;
  const x =
    right + cw <= w.width - 8
      ? right
      : left >= 8
        ? left
        : Math.max(8, w.width - cw - 8);
  const y = Math.min(
    Math.max(8, b.top - w.top - 48),
    Math.max(8, w.height - ch - 8),
  );
  card.style.left = x + "px";
  card.style.top = y + "px";
}

function closeGraphPopover() {
  panelGraphInteraction.setGraphPopup("");
  panelGraphInteraction.setListCreationOpen(false);
  rtRenderWork();
}

function buildGraphPopoverProps() {
  const tg = targets();
  const atBar = !!st.gsel.length;
  const pickMenu = (fn: () => void) => () => {
    panelGraphInteraction.setGraphPopup("");
    fn();
    rtRenderWork();
  };
  if (st.gpop === "lists") {
    const mine = myLists();
    const projectedLists = projectListsFor({
      savedLists: [],
      statusDefinitions: COND,
      features: feats,
      statusOf: condOf,
      allPhases: true,
      savedOrders: {},
      includeOut: true,
    });
    const listIdsById = dict<string[]>();
    const toEntry = (
      list: { id: string; title?: string; t?: string; ids?: string[] },
      isMine: boolean,
    ) => {
      const id = isMine ? list.id : list.id.replace(/^smart:/, "c:");
      const ids = (list.ids || []).filter(isFeat);
      listIdsById[id] = ids;
      return {
        id,
        title: list.title || list.t || "",
        count: ids.length,
        mine: isMine,
      };
    };
    return {
      kind: "lists",
      targetCount: tg.length,
      selPlural: plural(tg.length, "selected feature"),
      showNew: !!st.listNew,
      delId: st.listDel || "",
      mine: mine.map((l) => toEntry(l, true)),
      built: projectedLists
        .filter((l) => l.kind === "queue" || l.kind === "smart")
        .map((l) => toEntry(l, false)),
      flows: projectedLists
        .filter((l) => l.kind === "flow")
        .map((l) => toEntry(l, false)),
      onCreate: (title: string) => {
        newList(title, tg);
        closeGraphPopover();
      },
      onSelect: (id: string, title: string, additive: boolean) => {
        const ids = listIdsById[id] || [];
        selectIds(ids, additive);
        toast(`Selected ${plural(ids.length, "feature")}: ${title}`);
      },
      onAdd: (id: string) => addToList(id, tg),
      onDelete: (id: string, title: string) => {
        if (st.listDel === id) {
          wsDeleteList(id, title);
          panelGraphInteraction.setListDeleteConfirmation("");
        } else {
          panelGraphInteraction.setListDeleteConfirmation(id);
        }
        rtRenderWork();
      },
      onClose: closeGraphPopover,
      t: T,
    };
  }
  if (st.gpop === "filters") return rtBuildFilterPopover(closeGraphPopover);
  if (st.gpop === "flows") {
    return {
      kind: "flows",
      flows: FLOWS.map((fl) => ({
        id: fl.id,
        title: fl.title,
        count: fl.featureIds.filter(isFeat).length,
        enabled: !st.flowsOff[fl.id],
      })),
      onSetAll: (enabled: boolean) => {
        panelViewState.setAllFlowsEnabled(
          FLOWS.map((flow) => flow.id),
          enabled,
        );
        if (enabled) panelViewState.setLayerEnabled("flows", true);
        persist();
        rtRenderWork();
      },
      onToggleFlow: (id: string, enabled: boolean) => {
        panelViewState.setFlowEnabled(id, enabled);
        panelViewState.setLayerEnabled("flows", true);
        persist();
        rtRenderWork();
      },
      onClose: closeGraphPopover,
      t: T,
    };
  }
  if (st.gpop === "link") {
    if (tg.length === 2) {
      return {
        kind: "menu",
        title: "Link two features",
        atBar,
        items: buildPairLinkItems(tg, pickMenu, linkTo),
        onClose: closeGraphPopover,
        t: T,
      };
    }
    const src = tg[0];
    return {
      kind: "link",
      atBar,
      sourceName: src ? BYID[src]?.name || null : null,
      linkKind: st.linkKind,
      candidates: src
        ? feats
            .filter((r) => r.id !== src)
            .map((r) => ({ id: r.id, name: r.name, area: r.area }))
        : [],
      onLinkKind: (kind: string) => {
        panelGraphInteraction.setLinkKind(kind);
        rtRenderWork();
      },
      onPick: (targetId: string) => {
        if (src) linkTo(src, targetId, st.linkKind);
        panelGraphInteraction.setGraphPopup("");
        rtRenderWork();
      },
      onClose: closeGraphPopover,
      t: T,
    };
  }
  if (st.gpop === "mark") {
    return {
      kind: "menu",
      title: `Mark ${plural(tg.length, "feature")} as`,
      atBar,
      items: [
        ...COND.map((c) => ({
          label: c.t,
          swatch: c.k,
          shortcut: c.k === "approved" ? "a" : undefined,
          onSelect: pickMenu(() => setCond(tg, c.k)),
        })),
        {
          label: "As the map works it out",
          onSelect: pickMenu(() => setCond(tg, "")),
        },
      ],
      onClose: closeGraphPopover,
      t: T,
    };
  }
  if (st.gpop === "prio") {
    return {
      kind: "menu",
      title: `Priority of ${plural(tg.length, "feature")}`,
      atBar,
      items: buildPrioMenuItems(tg, pickMenu, setPrio),
      onClose: closeGraphPopover,
      t: T,
    };
  }
  if (st.gpop === "phase") {
    return {
      kind: "menu",
      title: `Move ${plural(tg.length, "feature")} to`,
      atBar,
      items: buildPhaseMenuItems(tg, pickMenu, setPhase),
      onClose: closeGraphPopover,
      t: T,
    };
  }
  return null;
}

function queuePanel() {
  const q = queue();
  const box = el("aside", { class: "g-q", "aria-label": T("Your queue") });
  if (
    overlayBag.mount("mountFeatureQueue", box, {
      items: q.map((r) => {
        const condition = condOf(r);
        return {
          id: r.id,
          name: r.name,
          area: r.area,
          condition,
          conditionLabel: T(CONDK[condition]?.t || condition),
        };
      }),
      canWrite: PM.canWrite,
      peekedId: st.peek,
      onOpen: (id: string) => {
        panelGraphInteraction.setPeek(id);
        st.sel = id;
        panelGraphInteraction.setGraphSelection([]);
        rtRenderWork();
      },
      onMove: moveInQueue,
      onRemove: (id: string) => dropFromQueue([id]),
      onDragStart: (id: string) => panelGraphInteraction.setQueueDrag(id),
      onDragEnd: () => panelGraphInteraction.setQueueDrag(""),
      onDropBefore: (id: string, beforeId: string) => {
        panelGraphInteraction.setQueueDrag("");
        if (id) placeBefore(id, beforeId);
      },
      t: T,
    })
  ) {
    box.setAttribute("data-react-feature-queue", "");
  }
  return box;
}

export function unmountGraphIslands(): void {
  overlayBag.clear();
}

function focusOn(svg: SVGSVGElement, ids: string | readonly string[]) {
  const mine = dict<number>();
  const near = dict<number>();
  const list = Array.isArray(ids) ? ids : [ids];
  for (const id of list) {
    mine[id] = 1;
    near[id] = 1;
  }
  svg.querySelectorAll(".g-e, .g-hit").forEach((p) => {
    const a = p.getAttribute("data-a") || "";
    const b = p.getAttribute("data-b") || "";
    const hit = !!(mine[a] || mine[b]);
    p.classList.toggle("on", hit);
    if (hit) {
      near[a] = 1;
      near[b] = 1;
    }
  });
  svg.querySelectorAll(".g-n").forEach((n) => {
    const id = n.getAttribute("data-id") || "";
    n.classList.toggle("on", !!near[id]);
  });
  svg.classList.add("is-focus");
}

function unfocus(svg: SVGSVGElement) {
  const keep = st.peek ? [st.peek] : st.gsel;
  if (keep.length) {
    focusOn(svg, keep);
    return;
  }
  svg.classList.remove("is-focus");
  svg.querySelectorAll(".on").forEach((n) => n.classList.remove("on"));
}

function nodeClick(id: string, addTo: boolean) {
  hideTip();
  if (addTo) {
    const s = st.gsel.slice();
    if (!s.length && st.peek && st.peek !== id) s.push(st.peek);
    const i = s.indexOf(id);
    if (i >= 0) s.splice(i, 1);
    else s.push(id);
    panelGraphInteraction.setGraphSelection(s);
    panelGraphInteraction.setPeek("");
  } else {
    panelGraphInteraction.setGraphSelection([]);
    panelGraphInteraction.setPeek(st.peek === id ? "" : id);
  }
  st.sel = id;
  panelGraphInteraction.setGraphPopup("");
  rtRenderWork();
}

function nearestInDir(id: string, key: string) {
  const P = gLayout().pos;
  const p = P[id]!;
  return fmCore().findDirectionalTarget(
    { id, x: p.x, y: p.y },
    feats.map((r) => {
      const q = P[r.id]!;
      return { id: r.id, x: q.x, y: q.y };
    }),
    key as "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
  );
}

function wireGraph(
  svg: SVGSVGElement,
  edges: readonly GraphSourceEdge[],
  lit: (r: AppFeatureRow) => boolean,
  bl: readonly GraphBundle[],
) {
  let drag: {
    x0: number;
    y0: number;
    p0: { x: number; y: number };
    node: string;
    area: string;
    moved: boolean;
    add: boolean;
  } | null = null;
  const pt = (e: PointerEvent) => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    let p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    p = p.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const areaIds = (a: string) =>
    feats.filter((r) => r.area === a && lit(r)).map((r) => r.id);

  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const target = e.target as Element | null;
    const n = target?.closest(".g-n");
    const a = target?.closest(".g-alab");
    drag = {
      x0: e.clientX,
      y0: e.clientY,
      p0: pt(e),
      node: n ? n.getAttribute("data-id") || "" : "",
      area: a ? a.getAttribute("data-area") || "" : "",
      moved: false,
      add: e.shiftKey || e.metaKey || e.ctrlKey,
    };
    if (!n && !a) {
      e.preventDefault();
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        /* older engines */
      }
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (!drag || drag.node || drag.area) return;
    if (
      !drag.moved &&
      Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5
    ) {
      return;
    }
    drag.moved = true;
    const p = pt(e);
    let r = svg.querySelector<SVGRectElement>(".g-lasso");
    if (!r) {
      r = sv("rect", { class: "g-lasso" });
      svg.appendChild(r);
    }
    r.setAttribute("x", String(Math.min(p.x, drag.p0.x)));
    r.setAttribute("y", String(Math.min(p.y, drag.p0.y)));
    r.setAttribute("width", String(Math.abs(p.x - drag.p0.x)));
    r.setAttribute("height", String(Math.abs(p.y - drag.p0.y)));
  });
  svg.addEventListener("pointerup", () => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.node) {
      nodeClick(d.node, d.add);
      return;
    }
    if (d.area) {
      selectIds(areaIds(d.area), d.add);
      return;
    }
    const lasso = svg.querySelector(".g-lasso");
    if (d.moved && lasso) {
      const x = Number(lasso.getAttribute("x"));
      const y = Number(lasso.getAttribute("y"));
      const w = Number(lasso.getAttribute("width"));
      const h = Number(lasso.getAttribute("height"));
      const P = gLayout().pos;
      lasso.remove();
      selectIds(
        feats
          .filter((r) => {
            const p = P[r.id]!;
            return (
              lit(r) && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h
            );
          })
          .map((r) => r.id),
        d.add,
      );
      return;
    }
    if (!d.add && (st.peek || st.gsel.length || st.gpop)) {
      panelGraphInteraction.setPeek("");
      panelGraphInteraction.setGraphSelection([]);
      panelGraphInteraction.setGraphPopup("");
      rtRenderWork();
    }
  });
  svg.addEventListener("pointercancel", () => {
    drag = null;
    const l = svg.querySelector(".g-lasso");
    if (l) l.remove();
  });
  const focusNode = (n: Element) => {
    const id = n.getAttribute("data-id") || "";
    focusOn(svg, id);
    const row = BYID[id];
    if (st.peek !== id && row) showTip(n, gTip(row));
  };
  svg.addEventListener("pointerover", (e) => {
    if (drag && drag.moved) return;
    const target = e.target as Element | null;
    const n = target?.closest(".g-n");
    if (n) {
      focusNode(n);
      return;
    }
    const at = {
      left: e.clientX - 1,
      top: e.clientY - 1,
      width: 2,
      bottom: e.clientY + 1,
    };
    const h = target?.closest(".g-hit");
    if (h) {
      const ed = edges[Number(h.getAttribute("data-e"))];
      if (ed) tipAt(at, edgeTip(ed));
      return;
    }
    const bh = target?.closest(".g-bh");
    if (bh) {
      const b = bl[Number(bh.getAttribute("data-b"))];
      if (b) {
        tipAt(at, [
          el("b", { text: `${b.A} — ${b.B}` }),
          tipLine(T(`${plural(b.n, "connection")} ${BUNDLE_T[b.layer] || ""}`)),
          tipLine(T("Point at a feature to see its own")),
        ]);
      }
    }
  });
  svg.addEventListener("pointerout", (e) => {
    const target = e.target as Element | null;
    const n = target?.closest(".g-n, .g-hit, .g-bh");
    if (n && !n.contains(e.relatedTarget as Node | null)) {
      hideTip();
      unfocus(svg);
    }
  });
  svg.addEventListener("focusin", (e) => {
    const n = (e.target as Element | null)?.closest(".g-n");
    if (n) focusNode(n);
  });
  svg.addEventListener("focusout", () => {
    hideTip();
    unfocus(svg);
  });
  svg.addEventListener("keydown", (e) => {
    const target = e.target as Element | null;
    const a = target?.closest(".g-alab");
    const n = target?.closest(".g-n");
    if (a && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      selectIds(areaIds(a.getAttribute("data-area") || ""), e.shiftKey);
      return;
    }
    if (!n) return;
    const id = n.getAttribute("data-id") || "";
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (st.peek === id) rtOpenDrawer(id, true);
      else {
        panelGraphInteraction.setPeek(id);
        st.sel = id;
        panelGraphInteraction.setGraphSelection([]);
        rtRenderWork();
      }
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      nodeClick(id, true);
      return;
    }
    if (/^Arrow/.test(e.key) && !e.altKey) {
      e.preventDefault();
      const to = nearestInDir(id, e.key);
      const t = to
        ? svg.querySelector<HTMLElement>(`.g-n[data-id="${to}"]`)
        : null;
      if (!to || !t) return;
      n.setAttribute("tabindex", "-1");
      t.setAttribute("tabindex", "0");
      t.focus();
      st.sel = to;
    }
  });
}

export function renderGraph(): void {
  const box = byId("gView")!;
  const L = gLayout();
  const old = box.querySelector(".g-scroll");
  const sx = old ? old.scrollLeft : 0;
  const sy = old ? old.scrollTop : 0;
  unmountGraphIslands();
  box.textContent = "";
  if (!feats.length) {
    box.appendChild(el("p", { class: "g-empty", text: T("No features yet.") }));
    return;
  }
  if (st.peek && !BYID[st.peek]) panelGraphInteraction.setPeek("");
  panelGraphInteraction.setGraphSelection(st.gsel.filter((id) => !!BYID[id]));
  const on = filtersOn();
  const lit = (r: AppFeatureRow) => !on || match(r);
  const conds = dict<string>();
  for (const r of feats) conds[r.id] = condOf(r);
  const selMap = dict<number>();
  for (const id of st.gsel) selMap[id] = 1;

  const condIds = dict<string[]>();
  const headerConditions: Array<{
    key: string;
    label: string;
    summary: string;
    count: number;
  }> = [];
  for (const c of COND) {
    const ids = feats.filter((r) => conds[r.id] === c.k).map((r) => r.id);
    condIds[c.k] = ids;
    if (!ids.length && c.k === "out") continue;
    headerConditions.push({
      key: c.k,
      label: c.t,
      summary: c.s,
      count: ids.length,
    });
  }
  const headHost = el("div", { class: "g-head", "data-i18n-skip": "" });
  box.appendChild(headHost);
  overlayBag.mount("mountGraphHeader", headHost, {
    conditions: headerConditions,
    doneCount: feats.filter(doneDesign).length,
    totalCount: feats.length,
    layers: LAYERS.map((ly) => ({
      key: ly.k,
      label: ly.t,
      summary: ly.s,
      shortcut: ly.key,
      count:
        ly.k === "flows"
          ? FLOWS.length
          : ly.k === "decisions"
            ? L.dgroups.length
            : ly.k === "screens"
              ? L.sgroups.length
              : linkEdges().length,
      active: !!st.layers[ly.k],
    })),
    hasFlows: !!FLOWS.length,
    flowsOpen: st.gpop === "flows",
    onSelectCond: (key: string, additive: boolean) => {
      const ids = condIds[key] || [];
      selectIds(
        ids.filter((id) => lit(BYID[id]!)),
        additive,
      );
    },
    onToggleLayer: toggleLayer,
    onToggleFlows: () => togglePop("flows"),
    t: T,
  });

  const graph = graphSvgProjection(L, on, lit, conds, selMap);
  const svg = sv("svg", {
    class: "g-svg",
    viewBox: graph.viewBox,
    role: "group",
    "aria-label": graph.ariaLabel,
  });
  const edges = graph.sourceEdges;
  const bl = graph.sourceBundles;
  const nav = graph.nav;
  const scroll = el("div", { class: "g-scroll" });
  scroll.appendChild(svg);
  const wrap = el("div", { class: "g-wrap" }, [scroll]);
  const main = el("div", { class: "g-main" + (st.qOpen ? " with-q" : "") }, [
    wrap,
    st.qOpen ? queuePanel() : null,
  ]);
  box.appendChild(main);
  if (overlayBag.mount("mountFeatureGraph", svg, graph)) {
    svg.setAttribute("data-react-feature-graph", "");
  }
  box.appendChild(
    el("p", {
      class: "g-hint",
      text: T(
        "Click a feature to read it, Enter for its details. Shift-click or drag to select several; click an area to select it. ? lists every key.",
      ),
    }),
  );
  if (st.gsel.length) {
    const barHost = el("div", { "data-graph-slot": "", "data-i18n-skip": "" });
    box.appendChild(barHost);
    overlayBag.mount("mountGraphActionBar", barHost, {
      selectedCount: st.gsel.length,
      activePopup: st.gpop,
      onApprove: () => setCond(st.gsel.slice(), "approved"),
      onTogglePop: togglePop,
      onToTop: () => toTop(st.gsel.slice()),
      onNewList: () => {
        panelGraphInteraction.openListCreation();
        rtRenderWork();
      },
      onShowTable: () => {
        featureFilters.setOnlyFilter({
          t: "Selected on the graph",
          ids: st.gsel.slice(),
        });
        rtGo("table");
      },
      onClear: () => {
        panelGraphInteraction.setGraphSelection([]);
        panelGraphInteraction.setGraphPopup("");
        rtRenderWork();
      },
      t: T,
    });
  }
  const popProps = buildGraphPopoverProps();
  let pop: Element | null = null;
  if (popProps) {
    const popHost = el("div", { "data-graph-slot": "", "data-i18n-skip": "" });
    box.appendChild(popHost);
    if (overlayBag.mount("mountGraphPopover", popHost, popProps)) {
      pop = popHost.querySelector(".g-pop");
    }
  }
  if (st.peek && !st.drawer) {
    const peekRow = BYID[st.peek];
    if (peekRow) {
      const card = el("section", {
        class: "g-peek",
        role: "dialog",
        "aria-label": peekRow.name,
        "data-id": peekRow.id,
        "data-i18n-skip": "",
      });
      wrap.appendChild(card);
      overlayBag.mount(
        "mountGraphPeekCard",
        card,
        buildGraphPeekProps(peekRow),
      );
      placePeek(card, wrap);
    }
  }
  scroll.scrollLeft = sx;
  scroll.scrollTop = sy;
  wireGraph(svg, edges, lit, bl);
  unfocus(svg);
  if (pop && st.popFocus) {
    panelGraphInteraction.setPopupFocus("");
    const first = pop.querySelector<HTMLElement>(
      "input:not([disabled]), button.pick, .g-menu button",
    );
    if (first) first.focus({ preventScroll: true });
  }
  st.nav = nav;
  byId("count")!.textContent = T(
    `${on ? feats.filter(lit).length : feats.length} of ${feats.length} features`,
  );
  seqBound(nav);
}

export function graphKey(e: KeyboardEvent): boolean {
  if (
    st.view !== "features" ||
    st.mode !== "graph" ||
    (hasFB && FB?.isOpen && FB.isOpen())
  ) {
    return false;
  }
  const k = e.key;
  const low = k.length === 1 ? k.toLowerCase() : k;
  const tg = targets();
  if (e.metaKey || e.ctrlKey) {
    if (low !== "a") return false;
    e.preventDefault();
    selectIds(feats.filter((r) => !filtersOn() || match(r)).map((r) => r.id));
    return true;
  }
  if (k === "Escape") {
    if (st.gpop) {
      panelGraphInteraction.setGraphPopup("");
      panelGraphInteraction.setListCreationOpen(false);
      rtRenderWork();
      return true;
    }
    if (st.peek) {
      const was = st.peek;
      panelGraphInteraction.setPeek("");
      rtRenderWork();
      const nd = document.querySelector<HTMLElement>(`.g-n[data-id="${was}"]`);
      if (nd) nd.focus({ preventScroll: true });
      return true;
    }
    if (st.gsel.length) {
      panelGraphInteraction.setGraphSelection([]);
      rtRenderWork();
      return true;
    }
    return false;
  }
  if (e.altKey) {
    if ((k === "ArrowUp" || k === "ArrowDown") && tg.length === 1) {
      e.preventDefault();
      const id = tg[0]!;
      if (rankOf(id) == null) toQueueEnd(tg);
      else moveInQueue(id, k === "ArrowUp" ? -1 : 1);
      return true;
    }
    return false;
  }
  if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
    return handleShiftDigitPriority(e, tg, setPrio);
  }
  if (e.shiftKey) return false;
  const acts: Record<string, () => void> = {
    t: () => toTop(tg),
    a: () => setCond(tg, "approved"),
    m: () => togglePop("mark"),
    c: () => togglePop("link"),
    l: () => togglePop("lists"),
    n: () => {
      panelGraphInteraction.openListCreation();
      rtRenderWork();
    },
    q: () => {
      panelViewState.toggleQueue();
      persist();
      rtRenderWork();
    },
    ".": () => togglePop("filters"),
    f: () => toggleLayer("flows"),
    d: () => toggleLayer("decisions"),
    w: () => toggleLayer("screens"),
    y: () => toggleLayer("links"),
  };
  const act = acts[low];
  if (act) {
    e.preventDefault();
    if ("tamcn".includes(low) && !tg.length) {
      needSelect();
      return true;
    }
    act();
    return true;
  }
  if ((low === "j" || low === "k") && st.peek && !st.drawer) {
    e.preventDefault();
    const i = st.nav.indexOf(st.peek);
    const to = st.nav[i + (low === "j" ? 1 : -1)];
    if (to) {
      panelGraphInteraction.setPeek(to);
      st.sel = to;
      rtRenderWork();
    }
    return true;
  }
  const target = e.target as Element | null;
  if (
    k === "Enter" &&
    st.peek &&
    !(
      target &&
      typeof target.closest === "function" &&
      target.closest("button, a, input, select, textarea, .g-n, .g-alab")
    )
  ) {
    e.preventDefault();
    rtOpenDrawer(st.peek, true);
    return true;
  }
  return false;
}

export function initGraphController(): void {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!st.gpop || st.view !== "features" || st.mode !== "graph") return;
      const target = e.target as Element | null;
      if (
        target &&
        typeof target.closest === "function" &&
        target.closest(".g-pop, [data-pop], .g-bar")
      ) {
        return;
      }
      panelGraphInteraction.setGraphPopup("");
      panelGraphInteraction.setListCreationOpen(false);
      rtRenderWork();
    },
    true,
  );
  window.addEventListener("resize", () => {
    if (st.view === "features" && st.mode === "graph" && st.peek) {
      const w = document.querySelector(".g-wrap");
      const c = w?.querySelector<HTMLElement>(".g-peek");
      if (w && c) placePeek(c, w);
    }
  });
}
