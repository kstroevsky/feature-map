// UI state, Zustand store bindings, PM database state, persistence, and seen-visit tracking.
import { store } from "./dom";
import {
  fmCore,
  fmState,
  type PanelFilterState,
  type PanelState,
  type PmState,
  type SeenState,
} from "./globals";
import { CURRENT, NEWEST, PH, STORE_KEY } from "./project-data";

interface SavedUiBlob {
  mode?: string;
  ovColor?: string;
  ovNames?: boolean;
  layers?: Record<string, boolean>;
  flowsOff?: Record<string, boolean>;
  qOpen?: boolean;
  f?: Partial<Record<keyof PanelFilterState, string[]>>;
  sugg?: boolean;
  group?: string;
  sort?: string;
  dir?: number;
  collapsed?: Record<string, boolean>;
  sugFilter?: string;
  rphase?: string;
  fold?: Record<string, number>;
}

const VISIT_GAP_MS = 30 * 60_000;

export let COL: Record<string, string> = {};
export let KINDS: readonly string[] = [];
export let PM!: PmState;
export let pmDatabase!: ReturnType<
  ReturnType<typeof fmState>["createPmDatabaseState"]
>;
export let st!: PanelState;
export let featureFilters!: ReturnType<
  ReturnType<typeof fmState>["bindFeatureFilters"]
>;
export let panelViewState!: ReturnType<
  ReturnType<typeof fmState>["bindPanelViewState"]
>;
export let panelGraphInteraction!: ReturnType<
  ReturnType<typeof fmState>["bindPanelGraphInteraction"]
>;
export let panelDisclosureState!: ReturnType<
  ReturnType<typeof fmState>["bindPanelDisclosureState"]
>;
export let panelAssistantState!: ReturnType<
  ReturnType<typeof fmState>["bindPanelAssistantState"]
>;
export let stores: unknown[] = [];

let seenKey = "";
let seenPrevActive = 0;
let seenMarkRevision = 0;
let newsMemoVersion = 0;
let seenHadLocal = false;
let seen: SeenState = {
  base: "",
  entryBase: "",
  shown: "",
  active: 0,
};

export function getSeen(): SeenState {
  return seen;
}

export function getNewsMemoVersion(): number {
  return newsMemoVersion;
}

export function persist(): void {
  store(STORE_KEY, {
    f: st.f,
    sugg: st.sugg,
    group: st.group,
    sort: st.sort,
    dir: st.dir,
    collapsed: st.collapsed,
    sugFilter: st.sugFilter,
    rphase: st.rphase,
    fold: st.fold,
    ovColor: st.ovColor,
    ovNames: st.ovNames,
    mode: st.mode,
    layers: st.layers,
    flowsOff: st.flowsOff,
    qOpen: st.qOpen,
  });
}

export function visit(): boolean {
  const update = fmCore().advanceSeenVisit(
    seen,
    NEWEST,
    Date.now(),
    VISIT_GAP_MS,
  );
  seen = update.seen as SeenState;
  if (update.fresh) newsMemoVersion += 1;
  store(seenKey, seen);
  return update.fresh;
}

function seenDoc() {
  return PM.db && PM.uid
    ? PM.db.collection("data/users/" + PM.uid).doc("seen")
    : null;
}

export function saveSeen(): void {
  const doc = seenDoc();
  if (!doc) return;
  try {
    Promise.resolve(
      doc.set({
        base: seen.base,
        entryBase: seen.entryBase || "",
        shown: seen.shown || "",
        active: seen.active,
      }),
    ).catch(() => {});
  } catch {
    /* optional */
  }
}

export async function loadSeen(
  isCurrentConnection: () => boolean,
  scheduleRender: () => void,
): Promise<void> {
  const doc = seenDoc();
  if (!doc || typeof doc.get !== "function") return;
  const revision = seenMarkRevision;
  let snap: { exists?: boolean; data?: () => unknown } | null;
  try {
    snap = (await doc.get()) as {
      exists?: boolean;
      data?: () => unknown;
    } | null;
  } catch {
    return;
  }
  if (!isCurrentConnection()) return;
  const r = (
    snap && snap.exists && snap.data ? snap.data() : null
  ) as Partial<SeenState> | null;
  if (
    revision === seenMarkRevision &&
    r &&
    typeof r.active === "number" &&
    (!seenHadLocal || r.active > seenPrevActive)
  ) {
    const fresh = Date.now() - r.active > VISIT_GAP_MS;
    seen.base = fresh ? new Date(r.active).toISOString() : r.base || seen.base;
    seen.entryBase = fresh ? r.shown || r.entryBase || "" : r.entryBase || "";
    seen.shown = NEWEST > (r.shown || "") ? NEWEST : r.shown || NEWEST;
    store(seenKey, seen);
    newsMemoVersion += 1;
    scheduleRender();
  }
  saveSeen();
}

export function markSeen(scheduleRender: () => void): void {
  seenMarkRevision += 1;
  seen = fmCore().markSeenState(seen, NEWEST, Date.now()) as SeenState;
  seenHadLocal = true;
  seenPrevActive = seen.active;
  store(seenKey, seen);
  newsMemoVersion += 1;
  saveSeen();
  if (st.f.flags.includes("new")) {
    featureFilters.setFacet(
      "flags",
      st.f.flags.filter((x) => x !== "new"),
    );
    persist();
  }
  scheduleRender();
}

export function initUiState(): void {
  const FMS = fmState();
  COL = FMS.PM_COLLECTIONS as Record<string, string>;
  KINDS = FMS.PM_COLLECTION_KINDS as readonly string[];

  PM = {} as typeof PM;
  pmDatabase = FMS.createPmDatabaseState(
    PM as unknown as Parameters<typeof FMS.createPmDatabaseState>[0],
  );

  const saved = store<SavedUiBlob>(STORE_KEY) || {};
  st = {
    view: "features",
    mode: saved.mode || "ws",
    ovColor: saved.ovColor || "design",
    ovNames: !!saved.ovNames,
    ovPick: null,
    only: null,
    layers: saved.layers || {
      flows: true,
      decisions: false,
      screens: false,
      links: true,
    },
    flowsOff: saved.flowsOff || {},
    qOpen: saved.qOpen !== false,
    gsel: [],
    peek: "",
    gpop: "",
    listNew: false,
    popFocus: "",
    listDel: "",
    qDrag: "",
    linkKind: "needs",
    f: {
      cond: [],
      phase: [],
      ready: [],
      area: [],
      status: [],
      design: [],
      app: [],
      prio: [],
      flags: [],
      flow: [],
      list: [],
    },
    source: "",
    q: "",
    sugg: !!saved.sugg,
    group: saved.group || "area",
    sort: saved.sort || "",
    dir: saved.dir || 1,
    collapsed: saved.collapsed || {},
    sel: "",
    drawer: "",
    drTab: "",
    flow: "",
    flowStep: 0,
    nav: [],
    sugFilter: saved.sugFilter || "untriaged",
    rphase: saved.rphase && PH[saved.rphase] ? saved.rphase : CURRENT,
    fold: saved.fold || { flow: 1, area: 1 },
    openTA: {},
    allEls: {},
    actAll: false,
    ws: {},
  };

  if (saved.f) {
    for (const key of Object.keys(st.f) as Array<keyof PanelFilterState>) {
      const list = saved.f[key];
      if (Array.isArray(list)) st.f[key] = list.slice();
    }
  }

  featureFilters = FMS.bindFeatureFilters(
    st as unknown as Parameters<typeof FMS.bindFeatureFilters>[0],
  );
  panelViewState = FMS.bindPanelViewState(
    st as unknown as Parameters<typeof FMS.bindPanelViewState>[0],
  );
  panelGraphInteraction = FMS.bindPanelGraphInteraction(
    st as unknown as Parameters<typeof FMS.bindPanelGraphInteraction>[0],
  );
  panelDisclosureState = FMS.bindPanelDisclosureState(
    st as unknown as Parameters<typeof FMS.bindPanelDisclosureState>[0],
  );
  panelAssistantState = FMS.bindPanelAssistantState(
    st as unknown as Parameters<typeof FMS.bindPanelAssistantState>[0],
  );
  stores = [
    FMS.bindPanelNavigation(
      st as unknown as Parameters<typeof FMS.bindPanelNavigation>[0],
    ),
    featureFilters,
    panelViewState,
    panelGraphInteraction,
    panelDisclosureState,
  ];

  seenKey = STORE_KEY + "-seen";
  seenPrevActive = 0;
  seenMarkRevision = 0;
  newsMemoVersion = 0;
  const loadedSeen = store<SeenState>(seenKey);
  seenHadLocal = !!(loadedSeen && typeof loadedSeen.active === "number");
  if (seenHadLocal && loadedSeen) seenPrevActive = loadedSeen.active;
  seen =
    loadedSeen && typeof loadedSeen.active === "number"
      ? loadedSeen
      : {
          base: new Date().toISOString(),
          entryBase: NEWEST,
          shown: NEWEST,
          active: Date.now(),
        };
  visit();
}
