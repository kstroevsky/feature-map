// Panel application shell composition root (replaces apps/panel/legacy/panel.js).
// Preserves C1–C12 contracts and publishes window.FeatureMapPanel (C6).
import { historyStore, initCommands } from "./commands";
import { byId, hideTip } from "./dom";
import { initDrawerController, openDrawer } from "./drawer-controller";
import { fmState } from "./globals";
import { initGraphController } from "./graph-controller";
import {
  connect,
  connectWith,
  currentOperationSequence,
  initPmSync,
  write,
  writeFailureStore,
} from "./pm-sync";
import {
  FB,
  feats,
  FLOWBY,
  HMODE,
  initProjectData,
  MODEH,
  VIEWS,
} from "./project-data";
import { bindRuntime } from "./runtime";
import { exportBaseline, initSelectors } from "./selectors";
import {
  featureFilters,
  initUiState,
  persist,
  PM,
  pmDatabase,
  saveSeen,
  st,
  stores,
  visit,
} from "./ui-state";
import {
  buildFilterPopover,
  clearAll,
  go,
  hasTopbarIsland,
  initViewsController,
  renderAll,
  renderTopbar,
  renderWork,
  route,
  scheduleRender,
  showDecision,
  showFlow,
  showSuggestion,
  showView,
  toggleKeys,
  viewHash,
} from "./views-controller";
import { wsChrome, wsKeyRefresh } from "./workspace/chrome";
import {
  initWorkspaceScene,
  workspaceGraphLibrary,
  workspaceGraphRuntime,
  workspacePositions,
  WS,
  wsFlyArea,
  wsSelection,
  WSV,
  wsViewer,
} from "./workspace/scene";

function bootPanel(): void {
  bindRuntime(
    write,
    currentOperationSequence,
    wsChrome,
    wsKeyRefresh,
    () => WS.list,
    (id) => {
      WS.list = id;
    },
    openDrawer,
    renderWork,
    scheduleRender,
    renderTopbar,
    showDecision,
    showSuggestion,
    showFlow,
    go,
    viewHash,
    buildFilterPopover,
  );
  initProjectData();
  initUiState();
  initSelectors();
  initCommands();
  initPmSync();
  initWorkspaceScene();
  initGraphController();
  initDrawerController();
  initViewsController();

  // Open a direct design-flow hash immediately if present on load.
  const dh = location.hash.slice(1);
  if (dh.startsWith("design-flow-") && FLOWBY[dh.slice(7)]) {
    FB?.open(dh.slice(7));
  }

  // Keep visit tracking alive across tabs and idle windows.
  const stillHere = () => {
    if (document.visibilityState === "visible" && visit()) {
      saveSeen();
      scheduleRender();
    } else if (document.visibilityState === "hidden") {
      saveSeen();
    }
  };
  setInterval(stillHere, 60000);
  document.addEventListener("visibilitychange", stillHere);
  window.addEventListener("scroll", hideTip, { passive: true });

  renderTopbar();

  // Wire static shell DOM controls.
  byId("clearAll")!.addEventListener("click", clearAll);
  byId("keysBtn")!.addEventListener("click", () => toggleKeys());
  byId("emptyClear")!.addEventListener("click", clearAll);
  document.querySelectorAll<HTMLElement>("#fhead [data-mode]").forEach((b) => {
    b.addEventListener("click", () => {
      const target = b.dataset.mode ? HMODE[b.dataset.mode] : "";
      if (target) go(target);
    });
  });

  const groupSel = byId<HTMLSelectElement>("group")!;
  groupSel.value = st.group;
  groupSel.addEventListener("change", () => {
    st.group = groupSel.value;
    persist();
    renderWork();
  });

  const sugSw = byId<HTMLInputElement>("showSugg")!;
  sugSw.checked = st.sugg;
  sugSw.addEventListener("change", () => {
    featureFilters.setSuggestionsIncluded(sugSw.checked);
    persist();
    renderWork();
  });

  document
    .querySelectorAll<HTMLButtonElement>("#ft thead button[data-s]")
    .forEach((b) => {
      b.addEventListener("click", () => {
        const k = b.dataset.s || "";
        if (st.sort === k) {
          if (st.dir === 1) st.dir = -1;
          else {
            st.sort = "";
            st.dir = 1;
          }
        } else {
          st.sort = k;
          st.dir = 1;
        }
        persist();
        renderWork();
      });
    });

  document.addEventListener("click", (e) => {
    const m = byId<HTMLDetailsElement>("copyMenu");
    if (m && m.open && !m.contains(e.target as Node | null)) m.open = false;
  });

  // In Vite development previews, the ES module island entry resolves after this classic script.
  if (!hasTopbarIsland()) {
    window.addEventListener(
      "feature-map:islands-ready",
      () => {
        renderTopbar();
        renderAll();
      },
      { once: true },
    );
  }

  // Numbers in the About view.
  const nb: Record<string, number> = {
    bound: feats.filter((r) => r.bound).length,
    walk: feats.filter((r) => r.steps).length,
  };
  document.querySelectorAll<HTMLElement>("[data-k]").forEach((n) => {
    const k = n.dataset.k;
    if (k && nb[k] != null) n.textContent = String(nb[k]);
  });

  // Start initial route and database connection.
  const h0 = location.hash.slice(1);
  const initialRoute = fmState().resolvePanelRoute(h0, {
    views: [...VIEWS],
    modes: MODEH,
    flows: Object.keys(FLOWBY),
  });
  st.view =
    initialRoute.type === "view"
      ? initialRoute.view
      : initialRoute.type === "flow"
        ? "flows"
        : "features";
  if (initialRoute.type === "view" && initialRoute.mode) {
    st.mode = initialRoute.mode;
  }
  if (initialRoute.type === "flow") st.flow = initialRoute.flowId;
  showView(st.view);
  st.rendered = true;
  if (initialRoute.type === "feature") route();
  void connect();

  // Test & integration facade (C6 contract).
  window.FeatureMapPanel = {
    state: st,
    pm: PM,
    databaseStore: pmDatabase.store,
    documentWriteFailures: writeFailureStore,
    stores,
    ws: WS,
    wsView: WSV,
    workspacePositions,
    workspaceSelection: wsSelection,
    workspaceViewer: wsViewer,
    workspaceGraphRuntime,
    workspaceGraphLibrary,
    workspaceHistory: historyStore,
    writeForTest: (
      kind: string,
      id: string,
      patch: Record<string, unknown>,
      remove?: boolean,
    ) => {
      write(kind, id, patch, remove);
    },
    wsGraph: () => WS.graph,
    wsFly: (area: string) => wsFlyArea(area),
    exportBaseline: () =>
      exportBaseline({
        layout: WSV.layout,
        layers: WSV.layers,
        apos: WSV.apos,
        mpos: WSV.mpos,
      }),
    connectWith: (
      db: unknown,
      user: unknown,
      services?: Record<string, unknown>,
    ) => connectWith(db, user, services),
  };
}

bootPanel();
