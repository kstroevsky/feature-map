// Workspace graph scene, AntV G6 adapter, layout territories, camera, selection, and hover states.
import { historyStore } from "../commands";
import {
  byId,
  dict,
  el,
  hideTip,
  plural,
  store,
  sv,
  T,
  tipAt,
  tipLine,
} from "../dom";
import {
  fmCore,
  fmState,
  type AppFeatureRow,
  type ResolvedFlow,
} from "../globals";
import {
  AREAS,
  BYID,
  feats,
  FLOWBY,
  PH,
  STORE_KEY,
  WREL,
  WSTAT,
  WSTK,
} from "../project-data";
import {
  rtOpenDrawer,
  rtOperationSequence,
  rtRenderWork,
  rtWsChrome,
  rtWsKeyRefresh,
} from "../runtime";
import {
  effPhase,
  filtersOn,
  gLayout,
  match,
  needsVariant,
  NEWS,
  openCount,
  pendingSugg,
  pmF,
  wsList,
  wsSetBy,
  wsShown,
  wsStatus,
} from "../selectors";
import { getSeen, panelAssistantState, PM, st, stores } from "../ui-state";

export interface WorkspaceViewerPrefs {
  layout: string;
  expanded: Record<string, boolean>;
  layers: Record<string, boolean>;
  rail: boolean;
  flow?: string;
  lines: boolean;
  areaLinks: boolean;
  screenLines: boolean;
  key: boolean;
  apos: Record<string, Record<string, [number, number]>>;
  mpos: Record<string, Record<string, [number, number]>>;
}

export interface WorkspaceEdgeRecord {
  id?: string;
  source: string;
  target: string;
  data: {
    kind?: string;
    layer: string;
    dir?: boolean;
    label: string;
    why?: Array<{
      flow?: string;
      s?: string;
      g?: { id: string; kind: string; t: string };
      board?: string;
    }>;
  };
}

interface WorkspaceNodeRecord {
  id: string;
  data: {
    kind?: string;
    area?: string;
    fid?: string;
    name?: string;
    ok?: number;
    n?: number;
    mix?: Record<string, number>;
    st?: string;
    by?: boolean;
    flowSteps?: number[];
    deg?: number;
    size?: number;
    on?: boolean;
    lit?: boolean;
  };
}

export interface WorkspaceSessionState {
  sel: string[];
  peek: string;
  focus: string;
  afocus?: string;
  list: string;
  menu: string;
  menuFocus?: boolean;
  listQuery?: string;
  confirmDeleteList: string;
  drag?: string;
  lastQ?: string;
  keyFlip?: Record<string, boolean>;
  level?: "macro" | "micro";
  lod?: boolean;
  sliding?: boolean;
  flight?: Promise<unknown> | null;
  pos?: Record<string, [number, number]>;
  territoryBounds?: unknown[];
  boxes?: Array<{
    a: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    ok: number;
    n: number;
    features: Array<{
      id: string;
      data: { fid: string; st: string; by: boolean; lit: boolean };
    }>;
  }>;
  graph: WorkspaceGraphAdapterLike | null;
  undo: unknown[];
  redo: unknown[];
  forceLayout?: unknown;
  lib?: string;
  edge?: WorkspaceEdgeRecord | null;
  hover?: string;
  lasso?: boolean;
  busy?: boolean;
  again?: boolean;
  drawn?: boolean;
  sig?: string;
  fitted?: boolean;
  themeDirty?: boolean;
}

interface WorkspaceGraphAdapterLike {
  getNodes: () => WorkspaceNodeRecord[];
  getNode: (id: string) => WorkspaceNodeRecord | undefined;
  getEdges: () => WorkspaceEdgeRecord[];
  getEdge: (id: string) => WorkspaceEdgeRecord | undefined;
  getElementPosition: (id: string) => [number, number];
  getElementStates: (id: string) => string[];
  setElementStates: (states: Record<string, string[]>) => Promise<unknown>;
  setElementVisibility: (
    ids: readonly string[],
    visible: boolean,
    opts?: { animate?: boolean },
  ) => Promise<unknown>;
  getCamera: () => { zoom: number; center: [number, number] };
  setCamera: (camera: { zoom: number; center: [number, number] }) => void;
  canvasToClient: (point: [number, number]) => [number, number];
  fitBoxes: (
    boxes: Array<{ x1: number; y1: number; x2: number; y2: number }>,
    pad: number,
    opts: { minZoom: number; maxZoom: number },
  ) => Promise<unknown>;
  translateBy: (delta: [number, number]) => Promise<unknown>;
  observeResize: (
    stage: HTMLElement,
    canvas: HTMLElement,
    onResize: () => void,
  ) => void;
  subscribe: (
    listener: (event: { type: string; event: WorkspacePointerEvent }) => void,
  ) => void;
  onCameraChange: (listener: () => void) => void;
}

interface WorkspacePointerEvent {
  target: { id: string };
  targetType?: string;
  canvas?: { x: number; y: number };
  client?: { x?: number; y?: number };
  pointer?: { clientX?: number; clientY?: number };
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
}

const WS_LABEL_WIDTH = 84;
const WS_LABEL_LINES = 3;
const WS_TERRITORY =
  "M .46 .04 C .65 .015 .85 .002 .93 .12 C 1 .22 .965 .42 .986 .58" +
  " C 1 .77 .96 .916 .81 .958 C .63 1 .49 .948 .32 .972 C .145 .997 .034 .92 .027 .76" +
  " C .018 .61 .058 .48 .031 .33 C .006 .197 .08 .053 .23 .032 C .315 .019 .4 .048 .46 .04 Z";

let WSK = "";
export let WSV!: WorkspaceViewerPrefs;
export let WS!: WorkspaceSessionState;
export let workspacePositions!: ReturnType<
  ReturnType<typeof fmState>["createWorkspacePositions"]
>;
export let wsViewer!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceViewer"]
>;
export let wsSelection!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceSelection"]
>;
export let workspaceGraphRuntime!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceGraphRuntime"]
>;
let workspaceForceLayoutCache!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceForceLayoutCache"]
>;
export let workspaceGraphLibrary!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceGraphLibrary"]
>;
export let workspaceGraphLibraryController!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceGraphLibraryController"]
>;
let workspaceG6Styles!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceG6Styles"]
>;
let workspaceScene!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceSceneController"]
>;
let workspaceGraphAdapter: WorkspaceGraphAdapterLike | null = null;
let workspaceGraphLayers: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceGraphLayers"]
> | null = null;
let wsOverviewHits: ReturnType<
  ReturnType<typeof fmCore>["computeWorkspaceOverviewGrid"]
> = [];
let hoverT: ReturnType<typeof setTimeout> | undefined;

export function getWorkspaceLayers() {
  return workspaceGraphLayers;
}

export function setWorkspaceLayers(
  layers: ReturnType<
    ReturnType<typeof fmState>["createWorkspaceGraphLayers"]
  > | null,
): void {
  workspaceGraphLayers = layers;
}

function tok(name: string) {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    "#888"
  );
}

function wsStage() {
  return byId("wsStage");
}

export function featOf(gid: string): string {
  return gid && gid.slice(0, 2) === "f:" ? gid.slice(2) : "";
}

export function wsSave(): void {
  store(WSK, {
    layout: WSV.layout,
    layers: WSV.layers,
    rail: WSV.rail,
    apos: WSV.apos,
    mpos: WSV.mpos,
    lines: WSV.lines,
    areaLinks: WSV.areaLinks,
    key: WSV.key,
    flow: WSV.flow,
    screenLines: WSV.screenLines,
  });
}

function wsRelsAll(rows?: AppFeatureRow[]) {
  const L = gLayout();
  const core = fmCore();
  return core.projectWorkspaceRelationships(
    (rows || wsShown()) as unknown as Parameters<
      typeof core.projectWorkspaceRelationships
    >[0],
    L.flows as unknown as Parameters<
      typeof core.projectWorkspaceRelationships
    >[1],
    L.dgroups as unknown as Parameters<
      typeof core.projectWorkspaceRelationships
    >[2],
    feats as unknown as Parameters<
      typeof core.projectWorkspaceRelationships
    >[3],
    (id) => pmF(id).links || [],
  );
}

function wsActiveFlow(): ResolvedFlow | null {
  return (WSV.layers.flow && WSV.flow ? FLOWBY[WSV.flow] : null) || null;
}

export function wsVisibleRelationships(
  shown: AppFeatureRow[],
  relationships?: ReturnType<typeof wsRelsAll>,
) {
  const core = fmCore();
  const flow = wsActiveFlow();
  const all = relationships || wsRelsAll(shown);
  const layout = WSV.layers.screen && WSV.screenLines ? gLayout() : null;
  return core.visibleWorkspaceRelationships(
    all,
    shown as unknown as Parameters<
      typeof core.visibleWorkspaceRelationships
    >[1],
    WSV.layers,
    flow ? flow.id : null,
    !!WSV.screenLines,
    (layout ? layout.sgroups : []) as unknown as Parameters<
      typeof core.visibleWorkspaceRelationships
    >[5],
    layout ? layout.pos : {},
  );
}

function wsEdgeLabel(
  e: Parameters<ReturnType<typeof fmCore>["workspaceRelationshipLabel"]>[0],
  flow: ResolvedFlow | null,
) {
  return fmCore().workspaceRelationshipLabel(e, {
    activeFlow: !!flow,
    flowTitleFor: (id) => FLOWBY[id]?.title,
    translate: T,
  });
}

function wsAreaEdges(
  links: ReturnType<typeof wsVisibleRelationships>,
  flow: ResolvedFlow | null,
) {
  return fmCore().workspaceAreaEdges(
    links,
    (id) => BYID[id]!.area,
    !!WSV.areaLinks,
    !!flow,
    T,
  );
}

function wsBuild() {
  const core = fmCore();
  const shown = wsShown();
  const relationships = wsRelsAll(shown);
  const flow = wsActiveFlow();
  const listL = WS.list ? wsList(WS.list) : null;
  const filtered = filtersOn();
  const newsIds = NEWS().ids;
  const projection = core.projectWorkspaceGraphNodes({
    areas: AREAS,
    features: shown.map((r) => ({
      id: r.id,
      name: r.name,
      area: r.area,
      status: wsStatus(r),
      setBy: wsSetBy(r),
      calls: openCount(r) + (needsVariant(r) ? 1 : 0) + pendingSugg(r),
      quality: !!r.quality,
      isNew: !!newsIds[r.id],
    })),
    relationships,
    activeFlowSteps: flow ? flow.steps : null,
    listActive: !!listL,
    listIds: listL ? listL.ids : [],
    hasFilters: filtered,
    matchingFeatureIds: filtered
      ? shown.filter((r) => match(r)).map((r) => r.id)
      : [],
    selectedFeatureAreas: WS.sel
      .map((id) => BYID[id]?.area)
      .filter((area): area is string => !!area),
  });
  const links = wsVisibleRelationships(shown, relationships);
  return fmState().createWorkspaceG6Scene({
    projection,
    relationships: links,
    areaEdges: wsAreaEdges(links, flow),
    getRelationshipLabel: (relationship) =>
      wsEdgeLabel(
        relationship as unknown as Parameters<
          ReturnType<typeof fmCore>["workspaceRelationshipLabel"]
        >[0],
        flow,
      ),
  });
}

function wsRanks(ids: string[]) {
  const core = fmCore();
  const edges = core.buildWorkspaceRankEdges(
    gLayout().flows,
    feats.map((r) => ({ id: r.id, links: pmF(r.id).links || [] })),
  );
  return core.workspaceRanks(ids, edges);
}

function wsPlace(D: ReturnType<typeof wsBuild>) {
  const core = fmCore();
  const lay = WSV.layout;
  const positionState = workspacePositions.getState();
  const man = positionState.manualPositionsFor(lay);
  const apos = positionState.areaPositionsFor(lay);
  const forceKey =
    lay !== "hierarchy"
      ? JSON.stringify(
          D.layoutAreas.map((A) => [
            A.area,
            A.features.map((feature) => feature.id),
          ]),
        )
      : "";
  const cached = forceKey
    ? workspaceForceLayoutCache.getState().getForKey(forceKey)
    : null;

  let layout: ReturnType<typeof core.computeWorkspaceLayout>;
  if (cached) {
    layout = {
      boxes: cached.boxes.map((b) => ({
        area: b.a,
        x: b.x,
        y: b.y,
        width: b.w,
        height: b.h,
      })),
      positions: Object.fromEntries(
        Object.entries(cached.positions).map(([k, v]) => [
          k,
          [v[0], v[1]] as [number, number],
        ]),
      ),
    };
  } else {
    const ids = D.layoutAreas.flatMap((A) =>
      A.features.map((feature) => feature.featureId),
    );
    const ranks = lay === "hierarchy" ? wsRanks(ids) : {};
    const stage = lay === "hierarchy" ? wsStage() : null;
    layout = core.computeWorkspaceLayout({
      mode: lay === "hierarchy" ? "hierarchy" : "force",
      areas: D.layoutAreas.map((A) => ({
        area: A.area,
        features: A.features.map((feature) => ({
          id: feature.id,
          rank: ranks[feature.featureId] || 0,
        })),
      })),
      flowEdges:
        lay === "hierarchy"
          ? []
          : gLayout().flows.map((e) => ({
              a: BYID[e.a]!.area,
              b: BYID[e.b]!.area,
            })),
      savedAreaPositions: apos,
      aspectRatio: stage
        ? Math.max(1, stage.clientWidth / Math.max(1, stage.clientHeight))
        : 1.6,
      labelWidth: WS_LABEL_WIDTH,
    });
    if (forceKey) {
      const savedPositions: Record<string, [number, number]> = {};
      for (const [k, v] of Object.entries(apos))
        savedPositions[k] = [v[0], v[1]];
      for (const b of layout.boxes) {
        savedPositions[b.area] = [Math.round(b.x), Math.round(b.y)];
      }
      workspacePositions
        .getState()
        .setAreaPositionsForLayout(lay, savedPositions);
      workspaceForceLayoutCache.getState().replace({
        key: forceKey,
        positions: layout.positions,
        boxes: layout.boxes.map((b) => ({
          a: b.area,
          x: b.x,
          y: b.y,
          w: b.width,
          h: b.height,
        })),
      });
    }
  }

  const placement = core.projectWorkspacePlacement({
    layout,
    areas: D.layoutAreas.map((A) => ({
      area: A.area,
      features: A.features.map((feature) => ({ status: feature.status })),
    })),
    manualPositions: man,
    nodes: D.placementNodes,
  });
  const boxes = fmState().applyWorkspaceG6Placement(D, placement);
  WS.pos = placement.positions as Record<string, [number, number]>;
  WS.territoryBounds = placement.boxes;
  WS.boxes = boxes as unknown as NonNullable<WorkspaceSessionState["boxes"]>;
  if (!cached) wsSave();
}

function wsSceneKey() {
  const seen = getSeen();
  return JSON.stringify([
    PM.ver,
    rtOperationSequence(),
    PM.uid,
    seen.base,
    seen.entryBase,
    st.f,
    st.q,
    st.source,
    st.only && st.only.ids,
    WSV.layout,
    WSV.layers,
    WSV.flow,
    WSV.screenLines,
    WSV.areaLinks,
    WS.list,
    WS.sel,
  ]);
}

export function wsFit(): Promise<unknown> {
  if (!workspaceGraphAdapter) return Promise.resolve();
  return workspaceGraphAdapter.fitBoxes(WS.boxes || [], 28, {
    minZoom: 0.05,
    maxZoom: 1.2,
  });
}

function wsZoomLabel() {
  const z = byId("wsZoom");
  if (!z || !workspaceGraphAdapter) return;
  try {
    z.textContent =
      Math.round(workspaceGraphAdapter.getCamera().zoom * 100) + "%";
  } catch {
    /* before first draw */
  }
}

function wsAreaMix(
  box: NonNullable<WorkspaceSessionState["boxes"]>[number],
  glyph: { on?: boolean; lit?: boolean },
  x: number,
  y: number,
  diameter: number,
) {
  const group = sv("g", {
    class: "ws-area-mix",
    "data-area": box.a,
    transform: `translate(${x} ${y}) scale(${diameter / 100})`,
  });
  const ring = sv("g", { opacity: glyph.on && !glyph.lit ? 0.35 : 1 });
  const radius = 47;
  const circumference = 2 * Math.PI * radius;
  ring.appendChild(sv("circle", { r: radius, class: "k-trk" }));
  if (box.ok) {
    ring.appendChild(
      sv("circle", {
        r: radius,
        class: "k-arc",
        transform: "rotate(-90)",
        "stroke-dasharray": `${(circumference * box.ok) / box.n} ${circumference}`,
      }),
    );
  }
  group.appendChild(ring);
  const classes: Record<string, string> = {
    decision: "k-dec",
    refine: "k-ref",
    experimental: "k-exp",
    out: "k-neu",
  };
  const grid = fmCore().computeWorkspaceOverviewGrid(
    box.features.map((feature) => feature.id),
    x,
    y,
    diameter,
  );
  box.features.forEach((feature, i) => {
    const d = feature.data;
    const point = grid[i]!;
    const cls =
      d.st === "approved"
        ? d.by
          ? "k-okby"
          : "k-ok"
        : classes[d.st] || "k-neu";
    wsOverviewHits.push(point);
    group.appendChild(
      sv("circle", {
        class: `ws-feature-mark ${cls}`,
        "data-feature-id": d.fid,
        cx: point.cx,
        cy: point.cy,
        r: point.dotRadius,
        opacity: d.lit ? 1 : 0.22,
      }),
    );
  });
  return group;
}

function wsTerr() {
  const g = WS.graph;
  const svg = workspaceGraphLayers?.underlay;
  const stg = wsStage();
  wsOverviewHits = [];
  if (!g || !workspaceGraphAdapter || !svg || !stg || !WS.boxes) return;
  let z: number;
  try {
    z = workspaceGraphAdapter.getCamera().zoom;
  } catch {
    return;
  }
  const r = stg.getBoundingClientRect();
  const micro = fmCore().workspaceLevelForZoom(z) === "micro";
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  for (const b of WS.boxes) {
    const p = workspaceGraphAdapter.canvasToClient([b.x1, b.y1]);
    const q = workspaceGraphAdapter.canvasToClient([b.x2, b.y2]);
    const x = p[0] - r.left;
    const y = p[1] - r.top;
    const w = q[0] - p[0];
    const h = q[1] - p[1];
    if (x > r.width || y > r.height || x + w < 0 || y + h < 0) continue;
    if (micro) {
      const mirror = AREAS.indexOf(b.a) % 2 !== 0;
      svg.appendChild(
        sv("path", {
          class: "ws-territory",
          d: WS_TERRITORY,
          transform: `translate(${mirror ? x + w : x} ${y}) scale(${mirror ? -w : w} ${h})`,
        }),
      );
      const fs = Math.max(10, Math.min(24, 15 * z));
      const t = sv("text", {
        x: (x + w / 2).toFixed(1),
        y: (y + 34 * z).toFixed(1),
        "font-size": fs.toFixed(1),
      });
      const a1 = sv("tspan");
      const a2 = sv("tspan", { class: "c", dx: (fs * 0.6).toFixed(1) });
      a1.textContent = b.a;
      a2.textContent = `${b.ok}/${b.n}`;
      t.appendChild(a1);
      t.appendChild(a2);
      svg.appendChild(t);
    } else {
      const glyph = g.getNode("a:" + b.a);
      const pos = WS.pos?.["a:" + b.a];
      if (!glyph || !pos) continue;
      const c = workspaceGraphAdapter.canvasToClient(pos);
      svg.appendChild(
        wsAreaMix(
          b,
          glyph.data,
          c[0] - r.left,
          c[1] - r.top,
          (glyph.data.size || 60) * z,
        ),
      );
    }
  }
}

function wsPinnedFeatures() {
  return WS.peek ? [WS.peek] : WS.sel;
}

function wsCanHover(gid: string) {
  const core = fmCore();
  const pinned = wsPinnedFeatures();
  const screenLayerEnabled = !!WSV.layers.screen;
  const screenGroups =
    screenLayerEnabled && pinned.length ? gLayout().sgroups : [];
  return core.canHoverWorkspaceNode(
    gid,
    pinned,
    (WS.graph?.getEdges() || []) as unknown as Parameters<
      typeof core.canHoverWorkspaceNode
    >[2],
    screenLayerEnabled,
    screenGroups as unknown as Parameters<typeof core.canHoverWorkspaceNode>[4],
  );
}

function wsHover(id: string) {
  if (id && WS.flight) return;
  clearTimeout(hoverT);
  hoverT = setTimeout(
    () => {
      if (WS.hover !== id) {
        WS.hover = id;
        wsStates();
      }
    },
    id ? 70 : 160,
  );
}

function wsStates(): void {
  const core = fmCore();
  const g = WS.graph;
  if (!g || WS.busy || WS.lod) return;
  const nodesNow = g.getNodes();
  const here = dict<number>();
  for (const n of nodesNow) here[n.id] = 1;
  if (WS.hover && !here[WS.hover]) WS.hover = "";
  const pinned = wsPinnedFeatures();
  const edges = g.getEdges();
  const screenLayerEnabled = !!WSV.layers.screen;
  let screenGroups =
    screenLayerEnabled && pinned.length ? gLayout().sgroups : [];
  const hov =
    WS.hover &&
    core.canHoverWorkspaceNode(
      WS.hover,
      pinned,
      edges as unknown as Parameters<typeof core.canHoverWorkspaceNode>[2],
      screenLayerEnabled,
      screenGroups as unknown as Parameters<
        typeof core.canHoverWorkspaceNode
      >[4],
    )
      ? featOf(WS.hover)
      : "";
  if (screenLayerEnabled && hov && !pinned.length) {
    screenGroups = gLayout().sgroups;
  }
  const map = core.computeWorkspaceElementStates(
    nodesNow as unknown as Parameters<
      typeof core.computeWorkspaceElementStates
    >[0],
    edges as unknown as Parameters<
      typeof core.computeWorkspaceElementStates
    >[1],
    {
      level: WS.level === "micro" ? "micro" : "macro",
      hoveredFeatureId: hov,
      pinnedFeatureIds: pinned,
      selectedFeatureIds: WS.sel,
      peekFeatureId: WS.peek,
      focusedFeatureId: WS.focus,
      activeFlow: !!wsActiveFlow(),
      screenLayerEnabled,
      showAllLines: !!WSV.lines,
      screenGroups: screenGroups as unknown as NonNullable<
        Parameters<typeof core.computeWorkspaceElementStates>[2]
      >["screenGroups"],
    },
  );

  const changed: Record<string, string[]> = {};
  for (const id of Object.keys(map)) {
    const before = g.getElementStates(id) || [];
    const next = map[id]!;
    if (before.length !== next.length || next.some((s, i) => s !== before[i])) {
      changed[id] = next;
    }
  }
  if (Object.keys(changed).length) {
    g.setElementStates(changed).catch(() => {
      /* drawn next time */
    });
  }
}

function wsLevelCheck() {
  const core = fmCore();
  const g = WS.graph;
  if (!g || !workspaceGraphAdapter || WS.busy) return;
  let z: number;
  try {
    z = workspaceGraphAdapter.getCamera().zoom;
  } catch {
    return;
  }
  const lv = core.workspaceLevelForZoom(z);
  if (lv === WS.level) return;
  const transition = core.planWorkspaceLevelTransition(
    lv,
    WS.level ?? null,
    g.getNodes().map((n) => n.id),
  );
  if (!transition) return;
  WS.level = lv;
  const vb = byId("wsView");
  if (vb) vb.classList.toggle("is-macro", lv === "macro");
  WS.lod = true;
  Promise.all([
    g.setElementVisibility(transition.hideNodeIds, false, { animate: false }),
    g.setElementVisibility(transition.showNodeIds, true, { animate: false }),
  ]).then(
    () => {
      WS.lod = false;
      wsStates();
    },
    () => {
      WS.lod = false;
      wsStates();
    },
  );
  document.querySelectorAll<HTMLElement>("[data-fkey^='wlv:']").forEach((x) => {
    x.setAttribute("aria-pressed", String(x.dataset.fkey === "wlv:" + lv));
  });
  rtWsKeyRefresh();
}

export function wsPlaceCards(): void {
  const g = WS.graph;
  const stg = wsStage();
  if (!g || !workspaceGraphAdapter || !stg || !workspaceGraphLayers) return;
  const card =
    workspaceGraphLayers.overlay.querySelector<HTMLElement>(".ws-peek");
  if (!card || !WS.peek || WS.sliding || WS.level !== "micro") return;
  const gid = "f:" + WS.peek;
  let c: [number, number];
  try {
    c = workspaceGraphAdapter.canvasToClient(g.getElementPosition(gid));
  } catch {
    return;
  }
  const r = stg.getBoundingClientRect();
  const edge = r.right - card.offsetWidth - 48;
  if (c[0] > edge && c[0] < r.right + 40) {
    WS.sliding = true;
    workspaceGraphAdapter.translateBy([edge - c[0] - 40, 0]).then(
      () => {
        WS.sliding = false;
      },
      () => {
        WS.sliding = false;
      },
    );
  }
}

function wsAt(e: WorkspacePointerEvent) {
  const c = e.client || {};
  const p = e.pointer || {};
  const x = c.x != null ? c.x : p.clientX || 0;
  const y = c.y != null ? c.y : p.clientY || 0;
  return { left: x - 1, top: y - 1, width: 2, bottom: y + 1 };
}

function wsOverviewHit(e: WorkspacePointerEvent) {
  const stg = wsStage();
  if (WS.level !== "macro" || !wsOverviewHits.length || !stg) return "";
  const at = wsAt(e);
  const rect = stg.getBoundingClientRect();
  return fmCore().findWorkspaceOverviewHit(
    at.left + 1 - rect.left,
    at.top + 1 - rect.top,
    wsOverviewHits,
  );
}

function wsKeep(ids: readonly string[]) {
  const g = WS.graph;
  if (!g) return;
  const layout = WSV.layout;
  const m = workspacePositions.getState().manualPositionsFor(layout);
  const savedPositions: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(m)) savedPositions[k] = [v[0], v[1]];
  for (const id of ids) {
    if (!featOf(id)) continue;
    try {
      const p = g.getElementPosition(id);
      savedPositions[id] = [Math.round(p[0]), Math.round(p[1])];
      if (WS.pos) WS.pos[id] = p;
    } catch {
      /* gone */
    }
  }
  workspacePositions
    .getState()
    .setManualPositionsForLayout(layout, savedPositions);
  wsSave();
}

function wsKeyInset() {
  const k = document.querySelector<HTMLElement>("#wsStage .ws-key");
  return k && WSV.key ? k.offsetLeft + k.offsetWidth + 12 : 0;
}

function wsFlyBox(x1: number, y1: number, x2: number, y2: number) {
  clearTimeout(hoverT);
  WS.hover = "";
  const flight = workspaceGraphAdapter
    ? workspaceGraphAdapter.fitBoxes([{ x1, y1, x2, y2 }], 60, {
        minZoom: fmCore().WORKSPACE_MICRO_THRESHOLD + 0.08,
        maxZoom: 1.25,
      })
    : Promise.resolve();
  WS.flight = flight;
  return flight.finally(() => {
    if (WS.flight === flight) {
      WS.flight = null;
      wsStates();
    }
  });
}

function wsBoxOf(ids: readonly string[]) {
  return fmCore().workspaceFeatureBounds(ids as string[], WS.pos || {});
}

export function wsFlyArea(area: string): Promise<unknown> {
  const b = wsBoxOf(
    wsShown()
      .filter((r) => r.area === area)
      .map((r) => r.id),
  );
  return b
    ? wsFlyBox(b[0] - 30, b[1] - 70, b[2] + 30, b[3] + 30)
    : Promise.resolve();
}

export function wsFlyTo(ids: readonly string[]): void {
  const b = wsBoxOf(ids);
  if (b) void wsFlyBox(b[0], b[1], b[2], b[3]);
}

function wsCanvasClick() {
  if (WS.peek || WS.edge || WS.menu) {
    WS.peek = "";
    WS.edge = null;
    WS.menu = "";
    wsStates();
    rtWsChrome();
  }
}

export function wsSelect(ids: readonly string[], addTo?: boolean): void {
  const base = addTo ? WS.sel.slice() : [];
  for (const id of ids) {
    if (BYID[id] && !base.includes(id)) base.push(id);
  }
  WS.sel = base;
  WS.edge = null;
  WS.menu = "";
  rtRenderWork();
}

export function wsClick(
  gid: string,
  e?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean },
): void {
  hideTip();
  const addTo = !!(e && (e.shiftKey || e.metaKey || e.ctrlKey));
  if (gid.slice(0, 2) === "a:") {
    const a = gid.slice(2);
    if (addTo) {
      wsSelect(
        wsShown()
          .filter((r) => r.area === a && (!filtersOn() || match(r)))
          .map((r) => r.id),
        true,
      );
      return;
    }
    WS.hover = "";
    void wsFlyArea(a);
    return;
  }
  const id = featOf(gid);
  if (!id) return;
  if (addTo) wsSelection.getState().toggleSelectedId(id);
  else {
    WS.peek = WS.peek === id ? "" : id;
    if (WS.peek && st.drawer) rtOpenDrawer(id, false);
  }
  WS.focus = id;
  st.sel = id;
  WS.edge = null;
  WS.menu = "";
  rtRenderWork();
}

export function wsFocusList(id: string, e?: { shiftKey?: boolean }): void {
  const L = wsList(id);
  if (!L) return;
  if (e && e.shiftKey) {
    wsSelect(L.ids, true);
    wsFlyTo(L.ids);
    return;
  }
  WS.list = WS.list === id ? "" : id;
  rtRenderWork();
  if (WS.list && L.ids.length) wsFlyTo(L.ids);
}

function wsLassoStart(e: WorkspacePointerEvent) {
  const stg = wsStage();
  const svg = workspaceGraphLayers?.overlay.querySelector(".ws-lasso");
  if (!svg || !stg) return;
  const pts: Array<[number, number]> = [];
  const start = wsAt(e);
  WS.lasso = true;
  const path = sv("path", { class: "ws-lasso-p" });
  svg.appendChild(path);
  const rect = stg.getBoundingClientRect();
  const addPoint = (x: number, y: number) => {
    pts.push([x, y]);
    path.setAttribute(
      "d",
      "M" +
        pts
          .map(
            (p) =>
              `${(p[0] - rect.left).toFixed(1)} ${(p[1] - rect.top).toFixed(1)}`,
          )
          .join("L") +
        "Z",
    );
  };
  addPoint(start.left + 1, start.top + 1);
  const mv = (ev: PointerEvent) => addPoint(ev.clientX, ev.clientY);
  const up = () => {
    window.removeEventListener("pointermove", mv, true);
    window.removeEventListener("pointerup", up, true);
    path.remove();
    WS.lasso = false;
    if (pts.length < 3 || !WS.graph || !workspaceGraphAdapter) return;
    const g = WS.graph;
    const hit: string[] = [];
    for (const n of g.getNodes()) {
      const id = featOf(n.id);
      const row = id ? BYID[id] : undefined;
      if (!id || !row || (filtersOn() && !match(row))) continue;
      const c = workspaceGraphAdapter.canvasToClient(
        g.getElementPosition(n.id),
      );
      if (fmCore().workspacePointInPolygon(c[0], c[1], pts)) hit.push(id);
    }
    wsSelect(hit, true);
  };
  window.addEventListener("pointermove", mv, true);
  window.addEventListener("pointerup", up, true);
}

function wsAnnounce() {
  const n = byId("wsLive");
  if (!n) return;
  if (WS.level === "micro" && WS.focus && BYID[WS.focus]) {
    const r = BYID[WS.focus]!;
    n.textContent = `${r.name} · ${T(WSTK[wsStatus(r)]?.t || "")} · ${r.area}`;
  } else if (WS.afocus) {
    n.textContent = `${WS.afocus} · ${T("Enter to zoom in")}`;
  }
}

export function wsArrow(key: string): void {
  const g = WS.graph;
  if (!g) return;
  const micro = WS.level === "micro";
  const ids = g
    .getNodes()
    .map((n) => n.id)
    .filter((id) => (micro ? !!featOf(id) : id.slice(0, 2) === "a:"));
  if (!ids.length) return;
  const curId = micro
    ? WS.focus
      ? "f:" + WS.focus
      : ""
    : WS.afocus
      ? "a:" + WS.afocus
      : "";
  if (!curId || !ids.includes(curId)) {
    if (micro) WS.focus = featOf(ids[0]!);
    else WS.afocus = ids[0]!.slice(2);
    wsStates();
    wsAnnounce();
    return;
  }
  const positions = ids.map((id) => {
    const p = g.getElementPosition(id);
    return { id, x: p[0], y: p[1] };
  });
  const current = positions[ids.indexOf(curId)];
  const best = current
    ? fmCore().findWorkspaceDirectionalTarget(
        current,
        positions,
        key as "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
      )
    : null;
  if (!best) return;
  if (micro) {
    WS.focus = featOf(best);
    st.sel = WS.focus;
  } else {
    WS.afocus = best.slice(2);
  }
  wsStates();
  wsAnnounce();
}

export function wsTargets(): string[] {
  return WS.sel.length
    ? WS.sel.slice()
    : WS.peek
      ? [WS.peek]
      : WS.focus
        ? [WS.focus]
        : [];
}

function wsTipNode(gid: string, e: WorkspacePointerEvent) {
  const d = WS.graph?.getNode(gid);
  if (!d) return;
  let out: HTMLElement[];
  if (d.data.kind === "glyph") {
    const mix = d.data.mix || {};
    out = [
      el("b", { text: d.data.area || "" }),
      tipLine(T(`${d.data.ok || 0} of ${d.data.n || 0} approved`)),
      ...WSTAT.filter((x) => !!mix[x.k]).map((x) =>
        el("span", { class: "k" }, [
          el("span", { class: "ws-sw s-" + x.k }),
          T(x.t),
          el("b", { text: " " + mix[x.k] }),
        ]),
      ),
      tipLine(T("Click to zoom in · Shift-click to select its features")),
    ];
  } else {
    const r = BYID[d.data.fid || ""];
    if (!r || WS.peek === r.id) return;
    const stKey = d.data.st || "refine";
    const phase = PH[effPhase(r)];
    const flowSteps = d.data.flowSteps || [];
    out = [
      el("b", { text: r.name }),
      tipLine(`${r.area} · ${phase ? T(phase.t) : ""}`),
      el("span", { class: "k" }, [
        el("span", { class: `ws-sw s-${stKey}${d.data.by ? " by" : ""}` }),
        T(WSTK[stKey]?.t || stKey),
        d.data.by ? T(" (set by you)") : "",
      ]),
      ...(flowSteps.length
        ? [tipLine(`${T("Flow steps")} ${flowSteps.join(", ")}`)]
        : []),
      tipLine(T(plural(d.data.deg || 0, "connection"))),
    ];
  }
  tipAt(wsAt(e), out);
}

function wsEdgeTip(d: WorkspaceEdgeRecord) {
  const x = d.data;
  const nm = (id: string) => {
    const n = WS.graph?.getNode(id);
    return n ? (n.data.kind === "glyph" ? n.data.area : n.data.name) || id : id;
  };
  const ends = el("b", {
    text: nm(d.source) + (x.dir ? " → " : " — ") + nm(d.target),
  });
  const flow = wsActiveFlow();
  if (x.kind === "area") {
    return [
      ends,
      tipLine(
        T(x.label) + (flow && x.layer === "flow" ? " · " + flow.title : ""),
      ),
      tipLine(T("Click to see each one")),
    ];
  }
  const rel = WREL.find((r) => r.k === x.layer);
  const why = x.why && x.why[0];
  const reason =
    why &&
    (why.flow && FLOWBY[why.flow]
      ? `${FLOWBY[why.flow]!.title} · ${T(why.s || "")}`
      : why.g
        ? why.g.t
        : why.board);
  return [
    ends,
    tipLine(`${T(rel?.t || x.layer)} · ${reason || T(x.label)}`),
    tipLine(T("Click for details")),
  ];
}

export function wsCreate(G: unknown): WorkspaceGraphAdapterLike {
  if (!workspaceGraphLayers) {
    throw new Error("Workspace graph layers not initialized");
  }
  let lastTerr = "";
  const terrAt = (e: WorkspacePointerEvent) => {
    if (!WS.territoryBounds || !e.canvas) return "";
    const core = fmCore();
    return (
      core.findWorkspaceTerritoryAtPoint(
        e.canvas.x,
        e.canvas.y,
        WS.territoryBounds as Parameters<
          typeof core.findWorkspaceTerritoryAtPoint
        >[2],
      ) || ""
    );
  };
  const overviewTip = (e: WorkspacePointerEvent, area: string) => {
    const id = wsOverviewHit(e) || area;
    if (id === lastTerr) return;
    lastTerr = id;
    hideTip();
    if (id) wsTipNode(id, e);
  };
  const edgeTipHandler = (e: WorkspacePointerEvent) => {
    const hit = wsOverviewHit(e);
    if (hit) {
      overviewTip(e, "");
      return;
    }
    lastTerr = "";
    const d = workspaceGraphAdapter?.getEdge(e.target.id);
    if (d) {
      clearTimeout(hoverT);
      tipAt(wsAt(e), wsEdgeTip(d));
    }
  };

  workspaceGraphAdapter = fmState().createWorkspaceGraphAdapter({
    library: G as Parameters<
      ReturnType<typeof fmState>["createWorkspaceGraphAdapter"]
    >[0]["library"],
    host: workspaceGraphLayers.canvas,
    minimap: workspaceGraphLayers.minimap,
    layers: workspaceGraphLayers,
    minimapBorder: tok("--accent"),
    getViewport: () => {
      const stage = wsStage();
      return {
        width: stage ? stage.clientWidth : 0,
        height: stage ? stage.clientHeight : 0,
        leftInset: wsKeyInset(),
      };
    },
    zoomForBounds: (bounds, width, height, minZoom, maxZoom, pad) =>
      fmCore().workspaceZoomForBounds(
        bounds,
        width,
        height,
        minZoom,
        maxZoom,
        pad,
      ),
    node: {
      type: workspaceG6Styles.nodeType,
      style: workspaceG6Styles.nodeStyle,
      state: workspaceG6Styles.nodeStateStyles(),
    },
    edge: {
      style: workspaceG6Styles.edgeStyle,
      state: {
        shown: { visibility: "visible", labelOpacity: 1 },
        preview: { visibility: "visible", opacity: 0.6, labelOpacity: 1 },
        trail: { visibility: "visible", opacity: 0.65 },
        faint: { visibility: "visible", opacity: 0.16, labelOpacity: 0 },
        lod: { visibility: "visible" },
      },
    },
    callbacks: {
      canPan: (e) =>
        !(e && (e as { shiftKey?: boolean }).shiftKey) && !WS.lasso,
      isFeatureNode: (id) => !!featOf(id),
      canStartFeatureDrag: (e, id) => {
        const ev = e as WorkspacePointerEvent;
        return (
          WS.level === "micro" &&
          !WS.lasso &&
          !ev.shiftKey &&
          ev.targetType === "node" &&
          !!featOf(id)
        );
      },
      onFeatureDragEnd: (id) => wsKeep([id]),
    },
  }) as unknown as WorkspaceGraphAdapterLike;

  workspaceGraphAdapter.subscribe((event) => {
    const e = event.event;
    switch (event.type) {
      case "node:click":
        wsClick(wsOverviewHit(e) || e.target.id, e);
        break;
      case "node:dblclick": {
        const id = featOf(e.target.id);
        if (id) rtOpenDrawer(id, true);
        break;
      }
      case "canvas:click": {
        const hit = wsOverviewHit(e);
        if (hit) {
          wsClick(hit, e);
          break;
        }
        const area = WS.level !== "micro" ? terrAt(e) : "";
        if (area && (e.shiftKey || e.metaKey || e.ctrlKey)) {
          wsSelect(
            wsShown()
              .filter((r) => r.area === area && (!filtersOn() || match(r)))
              .map((r) => r.id),
            true,
          );
        } else if (area) {
          hideTip();
          void wsFlyArea(area);
        } else {
          wsCanvasClick();
        }
        break;
      }
      case "canvas:pointermove":
        if (WS.level === "macro") {
          const area = terrAt(e);
          overviewTip(e, area ? "a:" + area : "");
        } else if (lastTerr) {
          lastTerr = "";
          hideTip();
        }
        break;
      case "canvas:pointerleave":
        lastTerr = "";
        hideTip();
        break;
      case "node:pointerenter": {
        const id = e.target.id;
        if (WS.level === "macro") {
          overviewTip(e, id);
        } else if (!wsCanHover(id)) {
          wsHover("");
          hideTip();
        } else {
          wsHover(id);
          wsTipNode(id, e);
        }
        break;
      }
      case "node:pointermove":
        if (WS.level === "macro") overviewTip(e, e.target.id);
        break;
      case "node:pointerleave":
        lastTerr = "";
        wsHover("");
        hideTip();
        break;
      case "edge:pointerenter":
        edgeTipHandler(e);
        break;
      case "edge:pointermove":
        if (WS.level === "macro" && (lastTerr || wsOverviewHit(e))) {
          edgeTipHandler(e);
        }
        break;
      case "edge:pointerleave":
        lastTerr = "";
        wsHover("");
        hideTip();
        break;
      case "edge:click": {
        const hit = wsOverviewHit(e);
        if (hit) {
          wsClick(hit, e);
          break;
        }
        const edge = workspaceGraphAdapter?.getEdge(e.target.id);
        if (edge) {
          WS.edge = edge;
          hideTip();
          rtWsChrome();
        }
        break;
      }
      case "canvas:pointerdown":
        if (e.shiftKey) wsLassoStart(e);
        break;
    }
  });

  workspaceGraphAdapter.onCameraChange(() => {
    wsTerr();
    wsLevelCheck();
    wsPlaceCards();
    wsZoomLabel();
  });

  return workspaceGraphAdapter;
}

export function wsSync() {
  return workspaceScene.sync();
}

export function wsRefreshTheme() {
  return workspaceScene.refreshTheme();
}

export function wsRelayout(): void {
  workspacePositions.getState().resetLayout(WSV.layout);
  workspaceScene.invalidate();
  workspaceForceLayoutCache.getState().clear();
  wsSave();
  void wsSync();
}

export function wsGo(id: string): void {
  WS.peek = id;
  WS.focus = id;
  WS.edge = null;
  st.sel = id;
  rtRenderWork();
  wsFlyTo([id]);
}

export function wsSetLevel(lv: string): void {
  if (lv === "macro") {
    void wsFit();
    return;
  }
  const a = (WS.peek && BYID[WS.peek]?.area) || WS.afocus || wsShown()[0]?.area;
  if (a) void wsFlyArea(a);
}

export function wsLayer(k: string): void {
  wsViewer.getState().toggleLayer(k);
  WS.edge = null;
  wsSave();
  rtRenderWork();
}

export function wsSetLayout(k: string): void {
  if (WSV.layout === k) return;
  WSV.layout = k;
  workspaceScene.resetFit();
  wsSave();
  rtRenderWork();
}

export function wsWatchSize(): void {
  const stg = wsStage();
  const canvas = byId("wsCanvas");
  if (!workspaceGraphAdapter || !stg || !canvas) return;
  workspaceGraphAdapter.observeResize(stg, canvas, () => {
    wsTerr();
    wsPlaceCards();
  });
}

export function wsZoom(factor: number): void {
  if (!workspaceGraphAdapter) return;
  const camera = workspaceGraphAdapter.getCamera();
  workspaceGraphAdapter.setCamera({
    zoom: camera.zoom * factor,
    center: camera.center,
  });
}

export function initWorkspaceScene(): void {
  const FMS = fmState();
  const loadG6 = FMS.createWorkspaceGraphLibraryLoader({
    document,
    search: () => location.search,
    getLibrary: () => {
      const g6 = (window as unknown as { G6?: { Graph?: unknown } }).G6;
      return g6 && g6.Graph ? g6 : null;
    },
  });

  WSK = STORE_KEY + "-ws";
  const savedWs = store<Partial<WorkspaceViewerPrefs>>(WSK);
  WSV = Object.assign(
    {
      layout: "force",
      expanded: {},
      layers: {
        flow: true,
        decision: false,
        screen: false,
        needs: true,
        related: true,
      },
      rail: true,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
      apos: {},
      mpos: {},
    },
    savedWs || {},
  ) as WorkspaceViewerPrefs;

  if (!WSV.apos || typeof WSV.apos !== "object") WSV.apos = {};
  if (!WSV.mpos || typeof WSV.mpos !== "object") WSV.mpos = {};
  if (WSV.lines == null) WSV.lines = false;
  if (WSV.areaLinks == null) WSV.areaLinks = false;
  if (WSV.screenLines == null) WSV.screenLines = false;
  if (WSV.key == null) WSV.key = true;
  if (!savedWs && window.innerWidth < 900) WSV.rail = false;

  const defProp = (
    target: object,
    key: string,
    get: () => unknown,
    set?: (value: never) => void,
  ) =>
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      get,
      ...(set ? { set } : {}),
    });

  workspacePositions = FMS.createWorkspacePositions({
    apos: WSV.apos,
    mpos: WSV.mpos,
  });
  defProp(
    WSV,
    "apos",
    () => workspacePositions.getState().apos,
    (positions: Record<string, Record<string, [number, number]>>) =>
      workspacePositions.getState().replaceAreaPositions(positions),
  );
  defProp(
    WSV,
    "mpos",
    () => workspacePositions.getState().mpos,
    (positions: Record<string, Record<string, [number, number]>>) =>
      workspacePositions.getState().replaceManualPositions(positions),
  );

  wsViewer = FMS.createWorkspaceViewer({
    layout: WSV.layout,
    layers: WSV.layers,
    rail: WSV.rail,
    flow: WSV.flow,
    lines: WSV.lines,
    areaLinks: WSV.areaLinks,
    screenLines: WSV.screenLines,
    key: WSV.key,
  });
  const viewerSetters = {
    layout: "setLayout",
    layers: "setLayers",
    rail: "setRail",
    flow: "setFlow",
    lines: "setLines",
    areaLinks: "setAreaLinks",
    screenLines: "setScreenLines",
    key: "setKey",
  } as const;
  for (const key of Object.keys(viewerSetters) as Array<
    keyof typeof viewerSetters
  >) {
    const setter = viewerSetters[key];
    defProp(
      WSV,
      key,
      () => wsViewer.getState()[key],
      (value: never) => {
        (wsViewer.getState()[setter] as (v: unknown) => void)(value);
      },
    );
  }

  WS = {
    sel: [],
    peek: "",
    focus: "",
    list: "",
    menu: "",
    confirmDeleteList: "",
    graph: null,
    undo: [],
    redo: [],
  };

  workspaceGraphRuntime = FMS.createWorkspaceGraphRuntime();
  workspaceForceLayoutCache = FMS.createWorkspaceForceLayoutCache();
  workspaceGraphLibrary = FMS.createWorkspaceGraphLibrary();
  workspaceGraphLibraryController = FMS.createWorkspaceGraphLibraryController({
    library: workspaceGraphLibrary,
    load: loadG6,
  });

  defProp(
    WS,
    "forceLayout",
    () => workspaceForceLayoutCache.getState().getEntry(),
    (entry: unknown) => {
      if (entry == null) workspaceForceLayoutCache.getState().clear();
      else {
        workspaceForceLayoutCache
          .getState()
          .replace(
            entry as Parameters<
              ReturnType<typeof workspaceForceLayoutCache.getState>["replace"]
            >[0],
          );
      }
    },
  );
  defProp(
    WS,
    "lib",
    () => workspaceGraphLibrary.getState().status,
    (status: "idle" | "loading" | "ready" | "failed") =>
      workspaceGraphLibrary.getState().setStatus(status),
  );
  defProp(
    WS,
    "edge",
    () => workspaceGraphRuntime.getState().edge,
    (edge: unknown) => workspaceGraphRuntime.getState().setEdge(edge),
  );
  defProp(
    WS,
    "hover",
    () => workspaceGraphRuntime.getState().hover,
    (id: string) => workspaceGraphRuntime.getState().setHover(id),
  );
  defProp(
    WS,
    "lasso",
    () => workspaceGraphRuntime.getState().lasso,
    (active: boolean) => workspaceGraphRuntime.getState().setLasso(!!active),
  );

  workspaceG6Styles = FMS.createWorkspaceG6Styles({
    getLevel: () => (WS.level === "micro" ? "micro" : "macro"),
    getToken: tok,
    translate: T,
    labelWidth: WS_LABEL_WIDTH,
    labelLines: WS_LABEL_LINES,
  });

  workspaceScene = FMS.createWorkspaceSceneController({
    getRenderer: () =>
      workspaceGraphAdapter as unknown as ReturnType<
        Parameters<typeof FMS.createWorkspaceSceneController>[0]["getRenderer"]
      >,
    getSceneKey: wsSceneKey,
    buildScene: wsBuild as unknown as Parameters<
      typeof FMS.createWorkspaceSceneController
    >[0]["buildScene"],
    placeScene: wsPlace as unknown as Parameters<
      typeof FMS.createWorkspaceSceneController
    >[0]["placeScene"],
    fit: wsFit as () => Promise<void>,
    isActive: () => st.view === "features" && st.mode === "ws",
    nodeStateStyles: workspaceG6Styles.nodeStateStyles,
    afterDraw: (phase) => {
      if (phase === "unchanged") {
        wsStates();
        return;
      }
      wsTerr();
      wsLevelCheck();
      wsStates();
      wsPlaceCards();
      if (phase === "scene") wsZoomLabel();
    },
    onError: (error, phase) => {
      console.warn(phase === "theme" ? "workspace theme" : "workspace", error);
    },
  });

  for (const [prop, field] of [
    ["busy", "busy"],
    ["again", "again"],
    ["drawn", "drawn"],
    ["sig", "signature"],
    ["fitted", "fitted"],
    ["themeDirty", "themeDirty"],
  ] as const) {
    defProp(WS, prop, () => workspaceScene.getState()[field]);
  }

  stores.push(
    FMS.bindWorkspaceSession(
      WS as unknown as Parameters<typeof FMS.bindWorkspaceSession>[0],
    ),
    workspaceGraphRuntime,
    workspaceGraphLibrary,
    panelAssistantState,
  );

  wsSelection = FMS.createWorkspaceSelection();
  defProp(
    WS,
    "sel",
    () => wsSelection.getState().selectedIds,
    (ids: string[]) => wsSelection.getState().setSelectedIds(ids),
  );

  (["undo", "redo"] as const).forEach((key) => {
    defProp(
      WS,
      key,
      () => historyStore.getState()[key],
      (commands: unknown[]) => {
        const current = historyStore.getState();
        historyStore.getState().replaceHistory({
          undo:
            key === "undo" ? (commands as typeof current.undo) : current.undo,
          redo:
            key === "redo" ? (commands as typeof current.redo) : current.redo,
        });
      },
    );
  });

  window.addEventListener("resize", () => {
    if (st.view === "features" && st.mode === "ws") wsPlaceCards();
  });
  try {
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", () => {
        if (!WS.graph) return;
        workspaceScene.markThemeDirty();
        void wsRefreshTheme();
      });
  } catch {
    /* older engines */
  }
}
