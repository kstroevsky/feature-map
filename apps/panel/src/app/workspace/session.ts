// Workspace session: what the viewer has open, picked and switched on, and the choices saved in this browser (C5, C6).
import { historyStore } from "../commands";
import { store } from "../dom";
import { fmState } from "../globals";
import { STORE_KEY } from "../project-data";
import { panelAssistantState, stores } from "../ui-state";

export interface WorkspaceViewerPrefs {
  /** The kinds of links the tile map shows when a feature is pointed at or open. */
  links: Record<string, boolean>;
  /** The left column, and the key under its lists. */
  rail: boolean;
  key: boolean;
  /** The rest are choices of the earlier graph: kept as they were stored (C5), not used by the tile map. */
  layout: string;
  layers: Record<string, boolean>;
  flow?: string;
  lines: boolean;
  areaLinks: boolean;
  screenLines: boolean;
  apos: Record<string, Record<string, [number, number]>>;
  mpos: Record<string, Record<string, [number, number]>>;
}

export interface WorkspaceBox {
  a: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ok: number;
  n: number;
}

export interface WorkspaceSessionState {
  sel: string[];
  /** The feature whose card is open. */
  peek: string;
  /** The feature the keyboard is on. */
  focus: string;
  list: string;
  menu: string;
  menuFocus?: boolean;
  listQuery?: string;
  confirmDeleteList: string;
  drag?: string;
  /** One group lit on the map: a status, a kind, an open item, a screen (see marks.ts). */
  mark: string;
  /** The area opened as a list; empty for the whole map. */
  area: string;
  /** The status tab of the open area. */
  tab: string;
  /** The card shows its full description or every linked feature. */
  more: { desc?: boolean; links?: boolean };
  level?: "macro" | "micro";
  pos?: Record<string, [number, number]>;
  boxes?: WorkspaceBox[];
  busy?: boolean;
  drawn?: boolean;
  undo: unknown[];
  redo: unknown[];
}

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

const DEFAULTS: WorkspaceViewerPrefs = {
  links: {
    flow: true,
    decision: true,
    screen: false,
    needs: true,
    related: true,
  },
  layout: "force",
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
};

export function wsSave(): void {
  store(WSK, {
    links: WSV.links,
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

function defProp(
  target: object,
  key: string,
  get: () => unknown,
  set?: (value: never) => void,
): void {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    get,
    ...(set ? { set } : {}),
  });
}

function savedPrefs(): WorkspaceViewerPrefs {
  const saved = store<Partial<WorkspaceViewerPrefs>>(WSK);
  const prefs = { ...DEFAULTS } as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(saved || {})) {
    if (value != null) prefs[key] = value;
  }
  for (const key of ["apos", "mpos", "layers", "links"] as const) {
    if (typeof prefs[key] !== "object") prefs[key] = DEFAULTS[key];
  }
  // The left column covers the map on a narrow screen, so it starts closed there.
  if (!saved && window.innerWidth < 900) prefs.rail = false;
  return prefs as unknown as WorkspaceViewerPrefs;
}

function initPrefs(): void {
  const FMS = fmState();
  WSV = savedPrefs();
  workspacePositions = FMS.createWorkspacePositions({
    apos: WSV.apos,
    mpos: WSV.mpos,
  });
  defProp(
    WSV,
    "apos",
    () => workspacePositions.getState().apos,
    (positions: WorkspaceViewerPrefs["apos"]) =>
      workspacePositions.getState().replaceAreaPositions(positions),
  );
  defProp(
    WSV,
    "mpos",
    () => workspacePositions.getState().mpos,
    (positions: WorkspaceViewerPrefs["mpos"]) =>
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
  const setters = {
    layout: "setLayout",
    layers: "setLayers",
    rail: "setRail",
    flow: "setFlow",
    lines: "setLines",
    areaLinks: "setAreaLinks",
    screenLines: "setScreenLines",
    key: "setKey",
  } as const;
  for (const key of Object.keys(setters) as Array<keyof typeof setters>) {
    defProp(
      WSV,
      key,
      () => wsViewer.getState()[key],
      (value: never) =>
        (wsViewer.getState()[setters[key]] as (v: unknown) => void)(value),
    );
  }
}

export function initWorkspaceSession(): void {
  const FMS = fmState();
  WSK = STORE_KEY + "-ws";
  initPrefs();
  WS = {
    sel: [],
    peek: "",
    focus: "",
    list: "",
    menu: "",
    confirmDeleteList: "",
    mark: "",
    area: "",
    tab: "",
    more: {},
    busy: false,
    drawn: false,
    undo: [],
    redo: [],
  };
  defProp(WS, "level", () => (WS.area ? "micro" : "macro"));
  stores.push(
    FMS.bindWorkspaceSession(
      WS as unknown as Parameters<typeof FMS.bindWorkspaceSession>[0],
    ),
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
        const { undo, redo, replaceHistory } = historyStore.getState();
        replaceHistory({
          undo,
          redo,
          [key]: commands,
        } as Parameters<typeof replaceHistory>[0]);
      },
    );
  });
}
