// Topbar, news, KPIs, facets, active filters, Table, Roadmap, Overview, Decisions, Boards, Flows, and routing controller.
import {
  acceptDesignMatch,
  historyStore,
  saveDecisionNote,
  setDecisionStatus,
  setSuggestionCall,
  workspaceCommandController,
  wsFeatureCommand,
  wsRedo,
  wsUndo,
} from "./commands";
import { codeNote, codeTitle } from "./app-code";
import {
  byId,
  clearSearch,
  copyText,
  dict,
  el,
  fmtDate,
  fmtWhen,
  focusKey,
  hideTip,
  ownProp,
  plural,
  replaceHash,
  restoreFocus,
  T,
  toast,
} from "./dom";
import {
  closeDrawer,
  markSelection,
  openDrawer,
  openFeature,
  renderDrawer,
  rowFocus,
  scrollToSel,
  unmountDecisionVariantIslands,
  variantBlock,
} from "./drawer-controller";
import {
  fmCore,
  fmState,
  type AppFeatureRow,
  type PanelFilterState,
  type PlanDecision,
  type ResolvedFlow,
} from "./globals";
import {
  graphKey,
  renderGraph,
  togglePop,
  unmountGraphIslands,
} from "./graph-controller";
import { isSlotMounted, mountSlot, unmountSlot } from "./islands";
import { getSyncStatus } from "./pm-sync";
import {
  ALL,
  AREAS,
  APPD,
  appFacts,
  BMAP,
  BOARDS,
  BYID,
  CONF,
  CURRENT,
  DEC,
  DRIFT,
  FB,
  FBD,
  feats,
  FLOW_ST,
  FLOWBY,
  FLOWS,
  hasFB,
  HMODE,
  LINKS,
  MODEH,
  openDesign,
  PH,
  PHASES,
  phaseTitle,
  phCls,
  phShort,
  PLATS,
  PRIO,
  progressOf,
  pageCode,
  progressShown,
  PROJECT,
  READY,
  READY_TEXT,
  SELF_URL,
  seqBound,
  STAT,
  STATE_TEXT,
  STATUS,
  SUG,
  TIERS,
  VIEWS,
  WORDS,
  WSTK,
} from "./project-data";
import {
  activity,
  approvalOutdated,
  blockersOf,
  checkBucket,
  choiceOf,
  decState,
  decisionReviewState,
  effPhase,
  excluded,
  FACETS,
  featureChips,
  featureTableGroup,
  featureTableRow,
  filtersOn,
  flowPhase,
  flowRelatedItems,
  flowState,
  grouped,
  match,
  moved,
  myLists,
  needCall,
  NEWS,
  newsWhat,
  pmF,
  PRANK,
  presetEq,
  prio,
  priorityLabel,
  projectHeals,
  queue,
  readyBucket,
  roNoteText,
  sorted,
  suggStatus,
  variantsOf,
  visible,
  vState,
  vTitle,
  settledLine,
  whoLineText,
  type HealProposalInput,
} from "./selectors";
import {
  featureFilters,
  getSeen,
  markSeen,
  panelDisclosureState,
  panelViewState,
  persist,
  PM,
  st,
} from "./ui-state";
import {
  renderWsView,
  unmountWsChromeIslands,
  wsKey,
} from "./workspace/chrome";
import { WS, wsSave, WSV } from "./workspace/scene";

interface OverviewEncoding {
  t: string;
  of: (r: AppFeatureRow) => string;
  cats: () => Array<{ k: string; t: string; s?: string; sw: string }>;
}

interface SyncData {
  syncedAt?: string;
  checkedAt?: string;
  canvases?: Array<{
    id?: string;
    title: string;
    url?: string;
    files?: Record<string, unknown>;
    version?: string;
    changedInLastSync?: string[];
  }>;
}

interface BoardChangeRecord {
  canvas: string;
  board: string;
  added?: string[];
  removed?: string[];
  at?: string;
}

interface BoardUnboundRecord {
  canvas: string;
  board: string;
  items: unknown[];
}

let raf = 0;
let OVC: Record<string, OverviewEncoding> = {};
let cmdOpen = false;
let cmdPrevFocus: HTMLElement | null = null;

export function hasTopbarIsland(): boolean {
  return isSlotMounted("mountPanelTopbar");
}

export function scheduleRender(): void {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    renderAll();
  });
}

export function viewHash(): string {
  return st.view === "features" ? HMODE[st.mode] || "features" : st.view;
}

function statusSw(k: string, i: number) {
  const known: Record<string, string> = {
    live: "good",
    clickable: "accent",
    drawn: "gray",
    none: "hollow",
  };
  return (
    known[k] ||
    (i === STATUS.length - 1
      ? "hollow"
      : ["good", "accent", "gray"][Math.min(i, 2)]!)
  );
}

function ovEnc() {
  return OVC[st.ovColor] ? st.ovColor : OVC.app ? "app" : "design";
}

function renderKeyboardHelp() {
  const pop = byId("keysPop");
  if (!pop) return;
  pop.setAttribute("aria-label", T("Keyboard shortcuts"));
  mountSlot("mountKeyboardHelpDialog", pop, { t: T });
}

export function toggleKeys(show?: boolean): void {
  const pop = byId("keysPop")!;
  renderKeyboardHelp();
  pop.hidden = show === undefined ? !pop.hidden : !show;
  if (!pop.hidden) pop.focus();
}

function buildCommandPaletteItems() {
  type CmdItem = {
    id: string;
    group: string;
    label: string;
    rawLabel?: boolean;
    detail?: string;
    rawDetail?: boolean;
    keywords?: string;
    shortcut?: string;
    onSelect: () => void;
  };
  const items: CmdItem[] = [];
  const push = (
    id: string,
    group: string,
    label: string,
    onSelect: () => void,
    extra?: Partial<CmdItem>,
  ) => items.push({ id, group, label, onSelect, ...extra });

  for (const [routeId, label, detail, keywords, shortcut] of [
    ["workspace", "Workspace", "Features", "ws canvas graph"],
    ["graph", "Graph", "Features"],
    ["overview", "Overview", "Features", "map matrix"],
    ["table", "Table", "Features", "", "1"],
    ["roadmap", "Roadmap", "", "", "2"],
    ["flows", "Flows", "", "", "3"],
    ["decisions", "Decisions", "", "", "4"],
    ["boards", "Boards", "", "", "5"],
    ["reference", "Reference", "", "", "6"],
  ] as const) {
    push(`view:${routeId}`, "Views", label, () => go(routeId), {
      detail: detail || "",
      keywords: keywords || "",
      shortcut: shortcut || "",
    });
  }
  push(
    "action:search",
    "Actions",
    "Focus search",
    () => {
      const input = byId<HTMLInputElement>("q");
      if (input) {
        input.focus();
        input.select();
      }
    },
    { shortcut: "/" },
  );
  push("action:keys", "Actions", "Keyboard shortcuts", () => toggleKeys(true), {
    shortcut: "?",
  });
  if (filtersOn()) {
    push("action:clear-filters", "Actions", "Clear all filters", clearAll);
  }
  const hist = historyStore?.getState();
  const undoTop = hist?.undo[hist.undo.length - 1];
  const redoTop = hist?.redo[hist.redo.length - 1];
  if (PM.canWrite && undoTop) {
    push("action:undo", "Actions", `Undo: ${undoTop.label}`, wsUndo, {
      shortcut: "⌘Z",
    });
  }
  if (PM.canWrite && redoTop) {
    push("action:redo", "Actions", `Redo: ${redoTop.label}`, wsRedo, {
      shortcut: "⇧⌘Z",
    });
  }
  for (const r of feats) {
    push(`feature:${r.id}`, "Features", r.name, () => openFeature(r.id), {
      rawLabel: true,
      detail: r.area,
      rawDetail: true,
      keywords: [
        r.id,
        r.area,
        effPhase(r),
        r.desc,
        approvalOutdated(r) ? "outdated" : "",
      ]
        .filter(Boolean)
        .join(" "),
    });
  }
  for (const fl of FLOWS) {
    push(`flow:${fl.id}`, "User flows", fl.title, () => showFlow(fl.id), {
      rawLabel: true,
      detail: fl.persona || "",
      rawDetail: true,
      keywords: fl.id,
    });
  }
  const addOpen = (
    list: readonly PlanDecision[],
    kind: "question" | "conflict",
    prefix: string,
    detail: string,
  ) => {
    for (const d of list) {
      if (decisionReviewState(d.id, kind).status === "open") {
        push(
          `${prefix}:${d.id}`,
          "Open decisions",
          d.question || d.title || d.id,
          () => showDecision(d.id),
          { rawLabel: true, detail, keywords: d.id },
        );
      }
    }
  };
  addOpen(DEC, "question", "decision", "Question");
  addOpen(CONF, "conflict", "conflict", "Conflict");
  for (const list of myLists()) {
    items.push({
      id: `list:${list.id}`,
      group: "Saved lists",
      label: list.title,
      rawLabel: true,
      detail: plural(list.ids.length, "feature"),
      keywords: list.id,
      onSelect: () => {
        WS.list = list.id;
        go("workspace");
      },
    });
  }
  return items;
}

function closeCommandPalette(shouldRestoreFocus: boolean): void {
  const pop = byId("cmdPop");
  cmdOpen = false;
  if (pop) {
    pop.hidden = true;
    unmountSlot("mountCommandPalette", pop);
  }
  const prev = cmdPrevFocus;
  cmdPrevFocus = null;
  if (shouldRestoreFocus && prev && prev.isConnected) {
    prev.focus({ preventScroll: true });
  }
}

export function toggleCommandPalette(show?: boolean): void {
  const pop = byId("cmdPop");
  if (!pop) return;
  const next = show === undefined ? !cmdOpen : !!show;
  if (!next) {
    if (cmdOpen) closeCommandPalette(true);
    return;
  }
  if (!cmdOpen) {
    cmdPrevFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }
  cmdOpen = true;
  pop.hidden = false;
  mountSlot("mountCommandPalette", pop, {
    open: true,
    items: buildCommandPaletteItems(),
    onSelectItem: (item: { onSelect: () => void }) => {
      closeCommandPalette(false);
      item.onSelect();
    },
    onClose: () => closeCommandPalette(true),
    t: T,
  });
}

export function renderTopbar(): void {
  const host = document.querySelector<HTMLElement>("header.top");
  if (!host) return;
  const news = NEWS();
  const readiness = needCall();
  const designStatus = (hasFB ? FBD?.sync : undefined) as SyncData | undefined;
  const driftCount = Object.keys(DRIFT || {}).length;
  const designSync = {
    visible: !!designStatus,
    warning: !!driftCount,
    text: !designStatus
      ? ""
      : driftCount
        ? `${plural(driftCount, "feature")} lost design bindings`
        : `Designs synced ${fmtWhen(designStatus.syncedAt)}`,
    title: designStatus
      ? `Mirrors the designs in Claude as last checked ${fmtWhen(designStatus.checkedAt || designStatus.syncedAt)}.`
      : "",
  };
  const logo = host.querySelector(".logo");
  const search = host.querySelector<HTMLInputElement>("#q");
  const props = {
    logoHtml: logo ? logo.innerHTML : "",
    labels: {
      brand: "Feature map",
      views: "Views",
      features: "Features",
      roadmap: "Roadmap",
      flows: "Flows",
      decisions: "Decisions",
      boards: "Boards",
      reference: "Reference",
      search: "Search features",
      searchPlaceholder: "Search features, boards, notes",
    },
    currentView: st.view,
    searchValue: search ? search.value : "",
    onSearchInput: (value: string) => {
      st.q = value.trim().toLowerCase();
      if (st.view !== "features" && st.view !== "roadmap") {
        go("table");
        return;
      }
      renderWork();
    },
    onSearchKeyDown: (
      e: KeyboardEvent & { currentTarget: HTMLInputElement },
    ) => {
      if (e.key === "Escape") {
        if (e.currentTarget.value) {
          e.currentTarget.value = "";
          st.q = "";
          renderWork();
        } else {
          e.currentTarget.blur();
        }
        e.stopPropagation();
      }
      if (e.key === "Enter" && st.nav.length) {
        e.preventDefault();
        openDrawer(st.nav[0]!, true);
      }
    },
    onRoute: route,
    keyboard: {
      views: VIEWS,
      getView: () => st.view,
      getNavigation: () => st.nav,
      getSelectedFeatureId: () => st.sel,
      isDrawerOpen: () => !!st.drawer,
      isFloatingBoardOpen: () => !!(hasFB && FB?.isOpen && FB.isOpen()),
      isCopyMenuOpen: () => !!byId<HTMLDetailsElement>("copyMenu")?.open,
      closeCopyMenu: () => {
        const m = byId<HTMLDetailsElement>("copyMenu");
        if (m) m.open = false;
      },
      isKeysOpen: () => !byId("keysPop")?.hidden,
      toggleKeys,
      isCommandPaletteOpen: () => cmdOpen,
      toggleCommandPalette,
      onWorkspaceKey: wsKey,
      onGraphKey: graphKey,
      navigate: go,
      focusSearch: () => {
        const input = byId<HTMLInputElement>("q");
        if (input) {
          input.focus();
          input.select();
        }
      },
      selectFeature: (id: string) => {
        st.sel = id;
        markSelection();
        const button = rowFocus(id);
        if (button) button.focus({ preventScroll: true });
      },
      scrollToSelection: scrollToSel,
      openFeature: openDrawer,
      isFeatureBound: (id: string) => !!(hasFB && BYID[id] && BYID[id]!.bound),
      openDesign,
      closeDrawer,
    },
    featureNewsCount: news.order.length,
    decisionCount: readiness.all,
    designSync,
    sync: getSyncStatus(),
    t: T,
  };
  if (mountSlot("mountPanelTopbar", host, props)) {
    renderKeyboardHelp();
  }
}

function applyPreset(p: Partial<Record<keyof PanelFilterState, string[]>>) {
  featureFilters.setFacets(p as Record<string, string[]>);
  st.source = "";
  st.q = "";
  featureFilters.clearOnlyFilter();
  clearSearch();
  if (st.view !== "features" && st.view !== "roadmap") go("table");
  renderWork();
  persist();
}

function renderNews(): void {
  const box = byId("news")!;
  const n = NEWS();
  renderTopbar();
  const parts: string[] = [];
  if (n.order.length)
    parts.push(`${plural(n.order.length, "feature")} changed`);
  if (n.removed.length) parts.push(`${n.removed.length} removed`);
  if (n.boards.length)
    parts.push(`${plural(n.boards.length, "board")} updated`);
  if (n.calls.length) parts.push(`${plural(n.calls.length, "call")} by others`);
  const showOn = presetEq({ flags: ["new"] });
  box.hidden = !n.any;
  mountSlot("mountFeatureNews", box, {
    title: "New since your last visit",
    t: T,
    seenAt: fmtWhen(getSeen().base),
    summary: parts.join(" · "),
    featureCount: n.order.length,
    features: n.order.map((id) => ({
      id,
      name: BYID[id]!.name,
      what: newsWhat(n, id),
      when: fmtWhen(n.ids[id]!.at),
    })),
    calls: n.calls
      .filter((a) => !a.fid)
      .slice(0, 8)
      .map((a, index) => ({
        id: [a.at, a.by || "", a.t || "", a.s || "", index].join("|"),
        title: a.t,
        summary: a.s,
        byline:
          (a.by && PM.names[a.by] ? PM.names[a.by] + " · " : "") +
          fmtWhen(a.at),
        onActivate: a.go,
      })),
    boardsSummary: n.boards.length
      ? "Boards updated: " +
        n.boards
          .map(
            (b) =>
              b.title +
              (b.new
                ? " (new)"
                : b.added != null
                  ? ` (+${b.added} / −${b.removed})`
                  : ""),
          )
          .join(", ") +
        "."
      : null,
    removedSummary: n.removed.length
      ? `Removed from the list: ${n.removed.join(", ")}.`
      : null,
    showFeatures: showOn,
    showFeaturesLabel: showOn ? "Show all features" : "Show these features",
    markSeenLabel: "Mark as seen",
    whatChangedLabel: "What changed",
    moreFeaturesLabel: `and ${n.order.length - 12} more: Show these features lists them all.`,
    onOpenFeature: openFeature,
    onShowFeatures: () => applyPreset(showOn ? {} : { flags: ["new"] }),
    onMarkSeen: () => markSeen(scheduleRender),
  });
}

function renderKpis(): void {
  const box = byId("kpis")!;
  const k = PH[st.rphase] && st.rphase !== "-" ? st.rphase : CURRENT;
  const scope = feats.filter((r) => effPhase(r) === k);
  const readiness = fmCore().summarizeReadiness(scope.map(blockersOf));
  const preset = (keys: string[]) => ({ phase: [k], ready: keys });
  const progress = APPD
    ? fmCore().summarizeAppProgress(scope.map(appFacts))
    : null;
  const appPreset = (keys: string[]) => ({ phase: [k], app: keys });
  const appP = appPreset(["built"]);
  const mainP = preset(["ready"]);
  const mainOn = presetEq(mainP);
  const phaseMeta = PH[k]!;
  const phaseTitleText = phaseMeta.t + (phaseMeta.s ? " · " + phaseMeta.s : "");
  const phaseOptions = PHASES.filter((p) => p.k !== "-").map((p) => ({
    id: p.k,
    label: phShort(p.k),
    title: p.t + (p.s ? " · " + p.s : ""),
  }));
  const blockerDefs: Array<[string, string]> = [
    ["noprio", "without a priority"],
    ["undesigned", "not designed"],
    ["variant", "with a way to choose"],
    ["open", "with an open question"],
    ["untriaged", "with a suggestion to triage"],
    ...(PLATS.length
      ? ([["unverified", "not working everywhere yet"]] as Array<
          [string, string]
        >)
      : []),
  ];
  const blockers = blockerDefs
    .filter(
      (x) =>
        readiness.blockerCounts[x[0] as keyof typeof readiness.blockerCounts] ||
        (x[0] !== "variant" && !progress),
    )
    .map((x) => {
      const count =
        readiness.blockerCounts[x[0] as keyof typeof readiness.blockerCounts] ||
        0;
      const p = preset([x[0]]);
      return {
        key: x[0],
        label: x[1],
        count,
        active: presetEq(p),
        disabled: !count && !presetEq(p),
      };
    });
  const flows = FLOWS.filter((x) => flowPhase(x).phase === k);
  const agreed = flows.filter((x) => flowState(x.id) === "agreed").length;
  const appParts: Array<
    ["found" | "branch" | "partial" | "missing" | "unknown", string]
  > = [
    ["found", "found in the code, not confirmed"],
    ["branch", "only on a branch"],
    ["partial", "partly built"],
    ["missing", "not built"],
    ["unknown", "not found yet"],
  ];
  mountSlot("mountFeatureKpis", box, {
    app: progress && {
      inApp: progress.inApp,
      confirmed: progress.counts.built,
      total: progress.total,
      active: presetEq(appP),
      parts: appParts
        .filter((x) => progress.counts[x[0]])
        .map((x) => ({
          key: "app:" + x[0],
          label: x[1],
          count: progress.counts[x[0]],
          active: presetEq(appPreset([x[0]])),
          disabled: false,
        })),
    },
    onToggleApp: () => applyPreset(presetEq(appP) ? {} : appP),
    phaseOptions,
    selectedPhase: k,
    phaseTitle: phaseTitleText,
    ready: readiness.ready,
    total: readiness.total,
    readyText: READY_TEXT,
    readyActive: mainOn,
    blockers,
    flowSummary: flows.length ? { agreed, total: flows.length } : null,
    onSelectPhase: (phase: string) => {
      st.rphase = phase;
      persist();
      const f = focusKey();
      renderKpis();
      restoreFocus(f);
    },
    onToggleReady: () => applyPreset(mainOn ? {} : mainP),
    onToggleBlocker: (key: string) => {
      const p = key.startsWith("app:")
        ? appPreset([key.slice(4)])
        : preset([key]);
      applyPreset(presetEq(p) ? {} : p);
    },
    onOpenFlows: () => go("flows"),
    t: T,
  });
  renderNews();
}

function buildFacetProps(onToggleGroup: (groupId: string) => void) {
  const core = fmCore();
  const filters = {
    includeSuggestions: st.sugg,
    selected: st.f,
    source: st.source,
    onlyIds: st.only ? st.only.ids : null,
    query: st.q,
    note: "",
  };
  const groups = FACETS.map((fc) => {
    const folded = !!st.fold[fc.k];
    const selected = st.f[fc.k] || [];
    const nOn = selected.length;
    const options: Array<{
      id: string;
      label: string;
      count: number;
      selected: boolean;
      title: string | null;
      dot: boolean;
    }> = [];
    if (!folded) {
      const counts = core.countFacetValues(
        ALL as unknown as Parameters<typeof core.countFacetValues>[0],
        FACETS as unknown as Parameters<typeof core.countFacetValues>[1],
        fc as unknown as Parameters<typeof core.countFacetValues>[2],
        filters,
        (r) => pmF((r as unknown as AppFeatureRow).id).note || "",
      );
      for (const v of fc.vals) {
        const n = counts[v.k] || 0;
        const on = selected.includes(v.k);
        if (
          fc.k === "area" &&
          !n &&
          !on &&
          !ALL.some((r) => r.area === v.k && (r.kind === "feature" || st.sugg))
        ) {
          continue;
        }
        options.push({
          id: v.k,
          label: v.t,
          count: n,
          selected: on,
          title: v.s || null,
          dot: !!fc.dot,
        });
      }
    }
    return {
      id: fc.k,
      label: fc.t,
      selectedCount: nOn,
      collapsed: folded,
      options,
    };
  });
  return {
    groups,
    onToggleGroup,
    onToggleOption: (groupId: string, optionId: string, checked: boolean) => {
      const a = st.f[groupId] || [];
      const i = a.indexOf(optionId);
      let next = a;
      if (checked && i < 0) next = a.concat(optionId);
      else if (!checked && i >= 0) next = a.filter((v) => v !== optionId);
      if (next !== a) {
        featureFilters.setFacet(
          groupId as Parameters<typeof featureFilters.setFacet>[0],
          next,
        );
      }
      persist();
      renderWork();
    },
    t: T,
  };
}

export function buildFilterPopover(onClose: () => void) {
  return {
    kind: "filters",
    hasFilters: filtersOn(),
    facets: buildFacetProps((groupId) => {
      const k = focusKey();
      panelViewState.toggleFacetSection(groupId);
      persist();
      renderWork();
      restoreFocus(k);
    }),
    onClearAll: clearAll,
    onClose,
    t: T,
  };
}

function renderFacets(into?: HTMLElement) {
  const box = into || byId("facets")!;
  const fs =
    Object.keys(st.f).reduce((n, k) => n + (st.f[k]?.length || 0), 0) +
    (st.source ? 1 : 0);
  byId("clearAll")!.hidden = !fs && !st.q;
  byId("fsum")!.textContent = fs ? T(`${fs} on`) : "";
  const props = buildFacetProps((groupId) => {
    const k = focusKey();
    panelViewState.toggleFacetSection(groupId);
    persist();
    renderFacets(box);
    restoreFocus(k);
  });
  mountSlot("mountFeatureFacets", box, props);
}

function renderActive() {
  const box = byId("active")!;
  box.setAttribute("aria-label", T("Active filters"));
  const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  for (const fc of FACETS) {
    for (const v of st.f[fc.k] || []) {
      const val = fc.vals.find((x) => x.k === v);
      const label =
        fc.k === "phase" || fc.k === "area"
          ? T(val ? val.t : v)
          : `${T(fc.t)}: ${T(val ? val.t : v)}`;
      chips.push({
        key: `f:${fc.k}:${v}`,
        label,
        onRemove: () => {
          featureFilters.setFacet(
            fc.k as Parameters<typeof featureFilters.setFacet>[0],
            (st.f[fc.k] || []).filter((x) => x !== v),
          );
          persist();
          renderWork();
        },
      });
    }
  }
  if (st.only) {
    chips.push({
      key: "only",
      label: `${T("Picked on the overview: ")}${T(st.only.t)} (${st.only.ids.length})`,
      onRemove: () => {
        featureFilters.clearOnlyFilter();
        renderWork();
      },
    });
  }
  if (st.source) {
    chips.push({
      key: "source",
      label: `${T("Drawn on ")}${BMAP[st.source] ? BMAP[st.source]!.title : st.source}`,
      onRemove: () => {
        st.source = "";
        renderWork();
      },
    });
  }
  if (st.q) {
    chips.push({
      key: "q",
      label: `“${st.q}”`,
      onRemove: () => {
        st.q = "";
        clearSearch();
        renderWork();
      },
    });
  }
  mountSlot("mountActiveFilterBar", box, { chips, t: T });
}

export function clearAll(): void {
  featureFilters.clearFacets();
  st.source = "";
  st.q = "";
  featureFilters.clearOnlyFilter();
  clearSearch();
  persist();
  renderWork();
}

function copyList(format: string) {
  const list =
    st.view === "roadmap"
      ? st.nav.map((id) => BYID[id]).filter((r): r is AppFeatureRow => !!r)
      : grouped(visible()).reduce<AppFeatureRow[]>(
          (a, g) => a.concat(g.rows),
          [],
        );
  const text = fmCore().formatFeatureListExport(
    list.map((r) => ({
      name: r.name,
      isSuggested: r.kind === "add",
      area: r.area,
      phase: effPhase(r),
      statusLabel: r.kind === "add" ? "Suggested" : STAT[r.status]!.t,
      walkthroughSteps: r.steps || 0,
      boundCount: r.bound || 0,
      priorityLabel: prio(r) ? priorityLabel(prio(r)) : "",
      note: pmF(r.id).note || "",
      url: `${SELF_URL}#f-${r.id}`,
    })),
    format as Parameters<
      ReturnType<typeof fmCore>["formatFeatureListExport"]
    >[1],
  );
  copyText(text, `${plural(list.length, "row")} copied`);
  const menu = byId<HTMLDetailsElement>("copyMenu");
  if (menu) menu.open = false;
}

function renderList() {
  const table = byId<HTMLTableElement>("ft")!;
  table.classList.toggle("by-area", st.group === "area");
  table.querySelectorAll("thead th").forEach((th) => {
    const b = th.querySelector<HTMLButtonElement>("button[data-s]");
    if (!b) return;
    if (st.sort === b.dataset.s) {
      th.setAttribute("aria-sort", st.dir === 1 ? "ascending" : "descending");
    } else {
      th.removeAttribute("aria-sort");
    }
  });
  const list = visible();
  const groups = grouped(list);
  const nav: string[] = [];
  const copyMenuHost = byId("copyMenu")?.querySelector(
    "[data-react-copy-menu-host]",
  );
  if (copyMenuHost) {
    mountSlot("mountFeatureTableCopyMenu", copyMenuHost, {
      t: T,
      onCopy: copyList,
    });
  }
  const tableGroups = groups.map(featureTableGroup);
  for (const g of tableGroups) {
    if (!g.collapsed) {
      for (const r of g.rows as Array<{ id: string }>) nav.push(r.id);
    }
  }
  let body = table.querySelector<HTMLTableSectionElement>(
    "tbody[data-react-feature-table]",
  );
  if (!body) {
    body = document.createElement("tbody");
    body.setAttribute("data-react-feature-table", "");
    table.appendChild(body);
  }
  for (const b of Array.from(table.tBodies)) {
    if (b !== body) b.remove();
  }
  mountSlot("mountFeatureTable", body, {
    groups: tableGroups,
    groupBy: st.group,
    selectedFeatureId: st.sel || null,
    t: T,
    onOpenFeature: openFeature,
    onOpenDesign: openDesign,
    onSetPriority: (featureId: string, priority: string) => {
      const feature = BYID[featureId];
      if (!feature) return;
      wsFeatureCommand(`Set priority for “${feature.name}”`, {
        type: "feature.setPriority",
        featureIds: [featureId],
        priority,
      });
    },
    onToggleGroup: (groupKey: string) => {
      panelViewState.toggleFeatureGroup(`${st.group}:${groupKey}`);
      persist();
      renderList();
    },
  });
  st.nav = nav;
  const nf = list.filter((r) => r.kind === "feature").length;
  const na = list.length - nf;
  byId("count")!.textContent = T(
    `${nf} of ${feats.length} features${na ? ` · ${na} suggested` : ""}`,
  );
  byId("empty")!.hidden = list.length > 0;
  seqBound(nav);
}

function renderRoad() {
  const core = fmCore();
  const box = byId("rm")!;
  const list = core.sorted(
    sorted(visible()),
    (r) => [PRANK[prio(r)] ?? 99, AREAS.indexOf(r.area), r.i],
    1,
  );
  const nav = list.map((r) => r.id);
  const columns = core.groupRowsByOrder(
    list,
    PHASES.map((p) => p.k),
    effPhase,
    true,
  );

  mountSlot("mountFeatureRoadmap", box, {
    columns: PHASES.map((p, index) => {
      const rows = columns[index]!.rows;
      const statusCounts: Record<string, number> = {
        live: 0,
        clickable: 0,
        drawn: 0,
      };
      const projectedRows = rows.map((r) => {
        const row = featureTableRow(r);
        const priorityValue = prio(r);
        if (Object.prototype.hasOwnProperty.call(statusCounts, r.status)) {
          statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
        }
        return {
          id: row.id,
          kind: row.kind,
          name: row.name,
          area: row.area,
          inferredTitle: row.phase.inferredTitle,
          movedTitle: moved(r)
            ? `Moved by you from ${PH[r.phase] ? PH[r.phase]!.t : r.phase}`
            : undefined,
          status: row.status,
          // A card is narrow: the icon and the count, without the words.
          design:
            row.design.kind === "bound"
              ? { ...row.design, text: String(r.steps || r.bound) }
              : row.design,
          priority: priorityValue
            ? {
                className: "prio-t " + priorityValue,
                text: priorityLabel(priorityValue),
              }
            : undefined,
          flags: row.flags,
        };
      });
      return {
        id: p.k,
        title: p.t,
        summary: p.s,
        ariaLabel: `${p.t}, ${plural(rows.length, "feature")}`,
        emptyText: "Nothing here with these filters.",
        rows: projectedRows,
        statusCounts,
      };
    }),
    selectedFeatureId: st.sel || null,
    canWrite: !!PM.canWrite,
    onOpenFeature: openFeature,
    onOpenDesign: openDesign,
    onMoveFeature: (featureId: string, phaseId: string) => {
      const feature = BYID[featureId];
      const phase = PH[phaseId];
      if (!PM.canWrite || !feature || !phase || effPhase(feature) === phaseId) {
        return;
      }
      wsFeatureCommand(`Move “${feature.name}” to ${phase.t}`, {
        type: "feature.moveToPhase",
        featureIds: [featureId],
        phaseId,
      });
      toast(`${feature.name} → ${phase.t}`);
    },
    t: T,
  });
  st.nav = nav;
  const nf = list.filter((r) => r.kind === "feature").length;
  byId("count")!.textContent = T(`${nf} of ${feats.length} features`);
  byId("rmHint")!.textContent = T(
    PM.canWrite
      ? "Drag a card to another phase to move it. Moves are saved for everyone with edit access and shown with a dashed phase."
      : PM.mode === "local"
        ? "Open this page in Claude to move features between phases."
        : "Moving features between phases needs edit access to this page.",
  );
  seqBound(nav);
}

function renderOvCtl() {
  const box = byId("ovCtl")!;
  const filterCount =
    Object.keys(st.f).reduce((n, k) => n + (st.f[k]?.length || 0), 0) +
    (st.source ? 1 : 0) +
    (st.q ? 1 : 0) +
    (st.only ? 1 : 0);
  let props: Record<string, unknown>;
  if (st.mode === "table") {
    props = { mode: "table", t: T };
  } else if (st.mode === "ws") {
    const u = WS.undo[WS.undo.length - 1] as { label?: string } | undefined;
    const rd = WS.redo[WS.redo.length - 1] as { label?: string } | undefined;
    props = {
      mode: "ws",
      menu: WS.menu,
      railOpen: !!WSV.rail,
      filterCount,
      undoLabel: u ? u.label || "" : null,
      redoLabel: rd ? rd.label || "" : null,
      onToggleLists: () => {
        WS.menu = WS.menu === "lists" ? "" : "lists";
        WS.listQuery = "";
        WS.confirmDeleteList = "";
        renderWork();
        const q = document.querySelector<HTMLElement>('[data-fkey="wl-query"]');
        if (q) q.focus({ preventScroll: true });
      },
      onToggleRail: () => {
        WSV.rail = !WSV.rail;
        wsSave();
        renderWork();
      },
      onToggleFilters: () => {
        WS.menu = WS.menu === "filters" ? "" : "filters";
        renderWork();
      },
      onUndo: wsUndo,
      onRedo: wsRedo,
      t: T,
    };
  } else if (st.mode === "graph") {
    props = {
      mode: "graph",
      popup: st.gpop,
      filterCount,
      listCount: myLists().length,
      queueCount: queue().length,
      queueOpen: !!st.qOpen,
      onToggleFilters: () => togglePop("filters"),
      onToggleLists: () => togglePop("lists"),
      onToggleQueue: () => {
        panelViewState.toggleQueue();
        persist();
        renderWork();
      },
      t: T,
    };
  } else {
    props = {
      mode: "map",
      colorOptions: Object.keys(OVC).map((k) => ({ key: k, label: OVC[k]!.t })),
      selectedColor: ovEnc(),
      showNames: !!st.ovNames,
      onSelectColor: (k: string) => {
        panelViewState.setOverviewColor(k);
        featureFilters.setOverviewPick(null);
        persist();
        renderWork();
      },
      onToggleNames: (checked: boolean) => {
        panelViewState.setOverviewNames(checked);
        persist();
        renderWork();
      },
      t: T,
    };
  }
  mountSlot("mountViewModeControls", box, props);
}

function renderOverview() {
  const core = fmCore();
  const box = byId("ovView")!;
  box.classList.toggle("names", !!st.ovNames);
  const ek = ovEnc();
  const enc = OVC[ek]!;
  const cats = enc.cats();
  const CAT = dict<(typeof cats)[number]>();
  for (const c of cats) CAT[c.k] = c;
  const on = filtersOn();
  const picked = st.ovPick != null;
  const news = NEWS();
  const overview = core.projectFeatureOverview({
    rows: feats as unknown as Parameters<
      typeof core.projectFeatureOverview
    >[0]["rows"],
    areaOrder: AREAS,
    phases: PHASES,
    currentPhase: CURRENT,
    categories: cats,
    selectedCategory: st.ovPick,
    filtersActive: on,
    matchesFilters: (r) => match(r as unknown as AppFeatureRow),
    categoryOf: (r) => enc.of(r as unknown as AppFeatureRow),
    phaseOf: (r) => effPhase(r as unknown as AppFeatureRow),
    isExcluded: (r) => excluded(r as unknown as AppFeatureRow),
    blockersOf: (r) => blockersOf(r as unknown as AppFeatureRow),
    isNew: (r) => !!news.ids[(r as unknown as AppFeatureRow).id],
  });
  const nav: string[] = [];
  for (const area of overview.areas) {
    for (const cell of area.cells) {
      for (const feature of cell.features) nav.push(feature.row.id);
    }
  }
  const currentPhase = PH[CURRENT];
  mountSlot("mountFeatureOverview", box, {
    projection: overview,
    currentPhase: CURRENT,
    currentPhaseTitle: currentPhase ? currentPhase.t : "",
    currentPhaseSummary: currentPhase ? currentPhase.s || "" : "",
    codeNote: codeNote(pageCode(), fmtDate),
    codeTitle: codeTitle(pageCode(), fmtDate),
    selectedCategory: st.ovPick == null ? null : st.ovPick,
    selectedFeatureId: st.sel || null,
    showNames: !!st.ovNames,
    filtersActive: on,
    readyText: READY_TEXT,
    inAppCount: APPD
      ? fmCore().summarizeAppProgress(
          feats.filter((r) => effPhase(r) === CURRENT).map(appFacts),
        ).counts.built
      : null,
    waitingCallsCount: needCall().all,
    t: T,
    plural,
    tooltipFor: (feature: { row: AppFeatureRow; categoryKey: string }) => {
      const r = feature.row;
      const p = effPhase(r);
      const priority = prio(r);
      const newsForFeature = news.ids[r.id];
      return fmCore().projectFeatureOverviewTooltip({
        row: r as unknown as Parameters<
          typeof core.projectFeatureOverviewTooltip
        >[0]["row"],
        encodingKey: ek,
        categoryKey: feature.categoryKey,
        categories: cats,
        designCategoryKey: OVC.design!.of(r),
        designCategories: OVC.design!.cats(),
        phaseLabel: PH[p] ? PH[p]!.t : p,
        priorityLabel: priority ? priorityLabel(priority) : "",
        blockers: (blockersOf(r) || []).filter((key) => !core.isBuiltKey(key)),
        blockerLabels: READY.map((item) => ({ k: item.k, t: T(item.t) })),
        newReasons: newsForFeature ? newsForFeature.what : [],
      });
    },
    onReadyClick: () => {
      panelViewState.setOverviewColor(APPD ? "app" : "ready");
      featureFilters.setOverviewPick(APPD ? null : "ready");
      persist();
      renderWork();
    },
    onCallsClick: () => go("decisions"),
    onToggleCategory: (categoryKey: string) => {
      featureFilters.setOverviewPick(
        st.ovPick === categoryKey ? null : categoryKey,
      );
      renderWork();
    },
    onShowHighlighted: () => {
      if (picked && st.ovPick != null) {
        featureFilters.setOnlyFilter({
          t: CAT[st.ovPick] ? CAT[st.ovPick]!.t : st.ovPick,
          ids: overview.highlightedRows.map((r) => r.id),
        });
      }
      featureFilters.setOverviewPick(null);
      go("table");
    },
    onClear: () => {
      featureFilters.setOverviewPick(null);
      clearAll();
    },
    onSelectPhase: (phaseKey: string) => {
      applyPreset({ phase: [phaseKey] });
      go("table");
    },
    onSelectArea: (area: string) => {
      applyPreset({ area: [area] });
      go("table");
    },
    onOpenFeature: openFeature,
    onSelectFeature: (featureId: string) => {
      st.sel = featureId;
    },
  });
  st.nav = nav;
  byId("count")!.textContent = T(
    `${on || picked ? overview.highlightedCount : feats.length} of ${feats.length} features`,
  );
  seqBound(nav);
}

export function renderWork(): void {
  const f = focusKey();
  const mode = st.view === "features" ? st.mode : "";
  const map = mode === "map";
  const graph = mode === "graph";
  const wsm = mode === "ws";
  if (wsm) renderNews();
  else renderKpis();
  byId("fhead")!.hidden = st.view !== "features";
  document.querySelectorAll<HTMLElement>("#fhead [data-mode]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  });
  byId("kpis")!.hidden = map || graph || wsm;
  byId("workGrid")!.hidden = map || graph || wsm;
  byId("ovView")!.hidden = !map;
  if (!map) unmountSlot("mountFeatureOverview", byId("ovView")!);
  byId("gView")!.hidden = !graph;
  if (!graph) unmountGraphIslands();
  byId("wsView")!.hidden = !wsm;
  if (!wsm) unmountWsChromeIslands();
  document.body.classList.toggle("ws-on", wsm);
  renderOvCtl();
  byId("work-h")!.textContent = T(
    st.view === "roadmap" ? "Roadmap" : "Features",
  );
  if (map) {
    renderOverview();
    restoreFocus(f);
    return;
  }
  if (graph) {
    renderGraph();
    restoreFocus(f);
    return;
  }
  if (wsm) {
    renderWsView();
    restoreFocus(f);
    return;
  }
  hideTip();
  renderFacets();
  renderActive();
  byId("listView")!.hidden = st.view !== "features";
  byId("roadView")!.hidden = st.view !== "roadmap";
  byId("groupWrap")!.hidden = st.view !== "features";
  if (st.view === "roadmap") renderRoad();
  else renderList();
  restoreFocus(f);
}

function jumpToSuggestionRow(id: string) {
  featureFilters.setSuggestionFilter("all");
  renderDecisions();
  const n = byId("s-" + id);
  if (n) n.scrollIntoView({ block: "center" });
}

function projectDecisionCard(x: PlanDecision, kind: "dec" | "conf") {
  const review = decisionReviewState(
    x.id,
    kind === "dec" ? "question" : "conflict",
  );
  const stt = decState(x.id);
  const dq = x.decision ? DEC.find((d) => d.id === x.decision) || null : null;
  const sq = x.suggestion
    ? SUG.find((s) => s.id === x.suggestion) || null
    : null;
  return {
    id: x.id,
    kind,
    heading: kind === "dec" ? x.question : x.title,
    isOpen: review.status === "open",
    status: stt,
    statusBadge:
      review.status === "open"
        ? "Open"
        : kind === "dec"
          ? "Decided"
          : "Resolved",
    assumption: x.assumption,
    why: x.why,
    quote: x.quote,
    where: x.where,
    resolution: x.resolution,
    dependsOn: dq ? { id: dq.id, question: dq.question } : null,
    suggestion: sq ? { id: sq.id, title: sq.title } : null,
    features: featureChips(x.features),
    whoLine: settledLine(
      x,
      PM.dec[x.id],
      review.status === "open"
        ? "Changed"
        : kind === "dec"
          ? "Decided"
          : "Resolved",
    ),
    noteText: PM.dec[x.id]?.text ?? x.answer ?? "",
    noteOpen: !!st.openTA["dec:" + x.id],
  };
}

function renderDecisions() {
  const f = focusKey();
  const nc = needCall();
  const tiles = byId("dtiles")!;
  const vfeats = feats.filter((r) => variantsOf(r.id).length > 1);
  const tile = (id: string, title: string, count: number, total: number) => ({
    id,
    title,
    count,
    summary: `${total} in all`,
    targetId: id,
  });
  const tileItems = [
    ...(vfeats.length
      ? [tile("sec-variants", "Ways to choose", nc.variants, vfeats.length)]
      : []),
    tile(
      "sec-suggestions",
      "Suggestions to triage",
      nc.suggestions,
      SUG.length,
    ),
    tile("sec-decisions", "Open questions", nc.decisions, DEC.length),
    tile("sec-conflicts", "Open conflicts", nc.conflicts, CONF.length),
  ];
  const act = byId("activity")!;
  mountSlot("mountDecisionsOverview", [tiles, act], {
    tiles: tileItems,
    activity: activity(),
    names: PM.names,
    uid: PM.uid,
    seenBase: getSeen().base,
    formatDate: fmtDate,
    localMode: PM.mode === "local",
    expanded: !!st.actAll,
    onToggleActivityExpanded: () => {
      panelDisclosureState.toggleActivityExpanded();
      renderDecisions();
    },
    t: T,
  });
  const vl = byId("varList")!;
  unmountDecisionVariantIslands();
  vl.textContent = "";
  byId("sec-variants")!.hidden = !vfeats.length;
  for (const r of vfeats) {
    const c = choiceOf(r.id);
    const ph = effPhase(r);
    vl.appendChild(
      el("article", { class: "card dcard", id: "v-" + r.id }, [
        el("div", { class: "dcard-h" }, [
          el("h3", null, [
            el("button", {
              type: "button",
              class: "linkbtn tt",
              text: r.name,
              onclick: () => openFeature(r.id),
            }),
          ]),
          el("span", {
            class: "sts" + (c.chosen ? " done" : ""),
            text: c.chosen
              ? `${T("Chosen")}: ${vTitle(r.id, c.chosen)}`
              : T("Open"),
          }),
        ]),
        el("p", {
          class: "who",
          text: `${r.area} · ${PH[ph] ? T(PH[ph]!.t) : ph}`,
        }),
        variantBlock(r, "dv"),
      ]),
    );
  }
  const cardSource = dict<PlanDecision>();
  mountSlot("mountDecisionsCards", [byId("decList")!, byId("confList")!], {
    questions: DEC.map((d) => {
      cardSource["dec:" + d.id] = d;
      return projectDecisionCard(d, "dec");
    }),
    conflicts: CONF.map((c) => {
      cardSource["conf:" + c.id] = c;
      return projectDecisionCard(c, "conf");
    }),
    designsAssumeLabel: WORDS.designsAssume,
    canWrite: !!PM.canWrite,
    readOnlyMessage: roNoteText(),
    onOpenFeature: openFeature,
    onShowDecision: showDecision,
    onShowSuggestion: jumpToSuggestionRow,
    onSetStatus: (id: string, kind: "dec" | "conf", status: string) => {
      const item = cardSource[`${kind}:${id}`];
      if (item) setDecisionStatus(item, kind, status);
    },
    onOpenNote: (id: string) =>
      panelDisclosureState.markTextAreaOpen("dec:" + id),
    onSaveNote: (id: string, kind: "dec" | "conf", text: string) => {
      const item = cardSource[`${kind}:${id}`];
      return item ? saveDecisionNote(item, text) : false;
    },
    t: T,
  });

  const sugCounts = dict<number>();
  for (const s of SUG) {
    const k = suggStatus(s.id) || "untriaged";
    sugCounts[k] = (sugCounts[k] || 0) + 1;
  }
  const filterOptions = (
    [
      ["untriaged", "Waiting for you"],
      ["accepted", "Accepted"],
      ["later", "Later"],
      ["rejected", "Rejected"],
      ["all", "All"],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    count: key === "all" ? SUG.length : sugCounts[key] || 0,
  }));
  const list = SUG.filter(
    (s) =>
      st.sugFilter === "all" ||
      (suggStatus(s.id) || "untriaged") === st.sugFilter,
  );
  const SUG_KIND: Record<string, string> = {
    improve: "Improves",
    "feature-change": "Feature change",
    relationship: "Relationship",
    decision: "Decision proposal",
  };
  const sugById = dict<(typeof SUG)[number]>();
  const suggestionRows = list.map((s) => {
    sugById[s.id] = s;
    const by = s.proposedBy ? " · " + s.proposedBy : "";
    return {
      id: s.id,
      kind: s.kind,
      title: s.title,
      subtext:
        s.kind === "add"
          ? `New feature${s.area ? " · " + s.area : ""}${by}`
          : `${ownProp(SUG_KIND, s.kind) || s.kind || "Proposal"}${by}`,
      features: featureChips(s.features),
      problem: s.problem,
      proposal: s.proposal,
      phaseBadge:
        s.phase != null && s.phase !== ""
          ? {
              className: phCls(String(s.phase)),
              text:
                String(s.phase) === "-" ? "Later" : phShort(String(s.phase)),
            }
          : null,
      status: suggStatus(s.id),
      whoLine: settledLine(s, PM.sugg[s.id], "Set"),
    };
  });
  mountSlot(
    "mountDecisionsSuggestions",
    [byId("sugFilter")!, document.querySelector("#sugTable tbody")!],
    {
      options: filterOptions,
      activeFilter: st.sugFilter,
      onSelectFilter: (k: string) => {
        featureFilters.setSuggestionFilter(k);
        persist();
        renderDecisions();
      },
      rows: suggestionRows,
      canWrite: !!PM.canWrite,
      onSelectAddFeature: (id: string) => {
        if (!st.sugg) {
          featureFilters.setSuggestionsIncluded(true);
          const sw = byId<HTMLInputElement>("showSugg");
          if (sw) sw.checked = true;
          persist();
        }
        openDrawer(id, true);
      },
      onOpenFeature: (id: string) => openDrawer(id, true),
      onSetStatus: (id: string, status: string) => {
        const s = sugById[id];
        if (s) setSuggestionCall(s, status);
      },
      t: T,
    },
  );
  restoreFocus(f);
}

function flashRow(id: string, focus: boolean) {
  requestAnimationFrame(() => {
    const n = byId(id);
    if (!n) return;
    n.scrollIntoView({ block: "center" });
    n.classList.remove("flash");
    void n.offsetWidth;
    n.classList.add("flash");
    if (focus) {
      const t = n.querySelector<HTMLTextAreaElement>("textarea");
      if (t && !t.disabled) t.focus({ preventScroll: true });
    }
  });
}

function goDecisionsAndFlash(id: string, focus: boolean) {
  const same = location.hash.slice(1) === "decisions";
  go("decisions");
  closeDrawer(false);
  if (same) flashRow(id, focus);
  else {
    window.addEventListener("hashchange", () => flashRow(id, focus), {
      once: true,
    });
  }
}

export function showDecision(id: string): void {
  goDecisionsAndFlash("d-" + id, true);
}

export function showSuggestion(id: string): void {
  featureFilters.setSuggestionFilter("all");
  persist();
  goDecisionsAndFlash("s-" + id, false);
}

function showBoardFeatures(id: string) {
  featureFilters.clearFacets();
  st.source = id;
  st.q = "";
  featureFilters.clearOnlyFilter();
  clearSearch();
  go("table");
}

function renderMirror() {
  const box = byId("mirror")!;
  const dl = byId("driftList")!;
  const sy = (hasFB ? FBD?.sync : undefined) as SyncData | undefined;
  const canvases = sy
    ? (sy.canvases || []).map((c, idx) => ({
        id: c.id || c.title || String(idx),
        title: c.title,
        url: c.url,
        fileCount: Object.keys(c.files || {}).length,
        version: c.version || "unknown",
        changedFiles: c.changedInLastSync || [],
      }))
    : [];
  const unboundList =
    (hasFB && (FBD?.unbound as BoardUnboundRecord[] | undefined)) || [];
  const unboundControlCount = sy
    ? unboundList.reduce((n, u) => n + u.items.length, 0)
    : 0;
  const variantsGoneRaw =
    (hasFB &&
      (FBD?.variantsGone as
        | Array<{ id: string; variant: string }>
        | undefined)) ||
    [];
  const variantsGone = sy
    ? variantsGoneRaw
        .filter((x) => !!BYID[x.id])
        .map((x) => ({
          featureId: x.id,
          featureName: BYID[x.id]!.name,
          variantTitle: vTitle(x.id, x.variant),
          rejected: vState(x.id, x.variant) === "rejected",
        }))
    : [];
  const problemsRaw =
    (hasFB &&
      (FBD?.problems as
        | Array<{ id: string; kind: string; detail: string }>
        | undefined)) ||
    [];
  const probs = sy
    ? problemsRaw
        .filter((x) => x.kind === "broken" || x.kind === "shifted")
        .map((x) => {
          const ids = fmCore()
            .featureIdsFromReference(x.id)
            .filter((id) => !!BYID[id]);
          return {
            id: x.id,
            firstFeatureId: ids[0] || null,
            label: ids.map((id) => BYID[id]!.name).join(", ") || x.id,
            detail: x.detail,
            kind: x.kind,
          };
        })
    : [];
  const rawHeals = sy
    ? (hasFB && (FBD?.heal as HealProposalInput[] | undefined)) || []
    : [];
  const heals = projectHeals(rawHeals);
  mountSlot("mountBoardsSync", [box, dl], {
    synced: !!sy,
    canvases,
    unboundControlCount,
    variantsGone,
    problems: probs,
    ruleCount: (hasFB && (FBD?.rules as number)) || 0,
    syncedWhen: sy ? fmtWhen(sy.syncedAt) : "",
    heals,
    onOpenFeatureDrawer: openFeature,
    onAcceptHeal: acceptDesignMatch,
    t: T,
  });
}

function renderBoards() {
  renderMirror();
  const cov = document.querySelector("#covTable tbody")!;
  const covRows: Array<Record<string, unknown>> = [];
  if (hasFB && FBD) {
    const unboundList = (FBD.unbound || []) as BoardUnboundRecord[];
    const changesList = (FBD.changes || []) as BoardChangeRecord[];
    for (const c of FBD.canvases || []) {
      for (const b of c.boards) {
        const here: AppFeatureRow[] = [];
        const seen = dict<number>();
        let els = 0;
        for (const r of feats) {
          const recs = (
            (FBD.bindings?.[r.id] || []) as Array<{
              canvas: string;
              board: string;
              order: number;
            }>
          ).filter((x) => x.canvas === c.id && x.board === b.file);
          if (recs.length) here.push(r);
          for (const x of recs) {
            if (!seen[x.order]) {
              seen[x.order] = 1;
              els += 1;
            }
          }
        }
        const ub = (
          unboundList.find((u) => u.canvas === c.id && u.board === b.file) || {
            items: [],
          }
        ).items;
        const chg = changesList.find(
          (u) => u.canvas === c.id && u.board === b.file,
        );
        covRows.push({
          key: `${c.id}\n${b.file}`,
          boardTitle: b.title,
          canvasTitle: c.title,
          standing: b.standing || null,
          features: here.map((r) => ({
            id: r.id,
            name: r.name,
            steps: r.steps || 0,
          })),
          elementCount: els,
          unbound: ub,
          changed: chg
            ? {
                added: chg.added || [],
                removed: chg.removed || [],
                when: chg.at ? fmtWhen(chg.at) : "",
              }
            : null,
        });
      }
    }
  }
  mountSlot("mountBoardsCoverage", cov, {
    rows: covRows,
    onOpenDesign: openDesign,
    t: T,
  });
  const bt = document.querySelector("#boardTable tbody")!;
  const core = fmCore();
  const boardRows = core.projectBoardSummaries({
    boards: BOARDS as unknown as Parameters<
      typeof core.projectBoardSummaries
    >[0]["boards"],
    features: feats as unknown as Parameters<
      typeof core.projectBoardSummaries
    >[0]["features"],
    bindings: ((hasFB && FBD?.bindings) || {}) as unknown as Parameters<
      typeof core.projectBoardSummaries
    >[0]["bindings"],
    links: LINKS,
    primaryTier: TIERS[0],
  } as Parameters<typeof core.projectBoardSummaries>[0]);
  mountSlot("mountBoardTable", bt, {
    rows: boardRows,
    onSelectBoard: showBoardFeatures,
    t: T,
  });
}

function names(ids: readonly string[], n: number) {
  const a = ids.slice(0, n).map((id) => BYID[id]!.name);
  return (
    a.join(", ") + (ids.length > n ? T(` and ${ids.length - n} more`) : "")
  );
}

function flowMarkdown(fl: ResolvedFlow) {
  const ph = flowPhase(fl);
  const note = PM.flow[fl.id]?.note;
  const core = fmCore();
  return core.formatFlowMarkdown(
    fl as unknown as Parameters<typeof core.formatFlowMarkdown>[0],
    {
      phaseLabel:
        ph.phase === "-" ? "not phased" : `possible from ${PH[ph.phase]!.t}`,
      reviewLabel: FLOW_ST.find((x) => x.k === flowState(fl.id))?.t || "",
      note,
      featureName: (id) => BYID[id]!.name,
      stateNames: STATE_TEXT,
      pageUrl: SELF_URL,
    } as Parameters<typeof fmCore> extends never
      ? never
      : Parameters<ReturnType<typeof fmCore>["formatFlowMarkdown"]>[1],
  );
}

function flowListItemView(fl: ResolvedFlow) {
  const phase = flowPhase(fl);
  const counts = fmCore().countFlowStepStates(fl.steps);
  const status = flowState(fl.id);
  const review = FLOW_ST.find((item) => item.k === status)!;
  return {
    id: fl.id,
    title: fl.title,
    persona: fl.persona,
    phaseClass: phCls(phase.phase),
    phaseShort: phShort(phase.phase),
    playCount: counts.play,
    stepCount: fl.steps.length,
    reviewStatus: status,
    reviewLabel: review.t,
    hasNote: !!PM.flow[fl.id]?.note,
    steps: fl.steps.map((step) => ({ title: step.title, state: step.state })),
  };
}

function flowRelatedItemsView(fl: ResolvedFlow) {
  return flowRelatedItems(fl).map((raw) => {
    const item = raw as {
      id: string;
      kind: string;
      title: string;
      where?: string;
      done: boolean;
    };
    if (item.kind === "suggestion") {
      return {
        id: item.id,
        title: item.title,
        kindLabel: "Suggestion",
        done: item.done,
        onActivate: () => {
          featureFilters.setSuggestionFilter("all");
          go("decisions");
          requestAnimationFrame(() => {
            const node = byId("s-" + item.id);
            if (node) node.scrollIntoView({ block: "center" });
          });
        },
      };
    }
    return {
      id: item.id,
      title: item.title,
      kindLabel:
        item.kind === "decision"
          ? "Open question"
          : `Conflict · ${item.where || ""}`,
      done: item.done,
      onActivate: () => showDecision(item.id),
    };
  });
}

function flowDetailView(fl: ResolvedFlow | undefined) {
  if (!fl) return null;
  const phase = flowPhase(fl);
  const status = flowState(fl.id);
  const review = FLOW_ST.find((item) => item.k === status)!;
  const counts = fmCore().countFlowStepStates(fl.steps);
  const record = PM.flow[fl.id] || {};
  return {
    id: fl.id,
    title: fl.title,
    persona: fl.persona,
    goal: fl.goal,
    phaseClass: phCls(phase.phase),
    phaseLabel:
      phase.phase === "-"
        ? T("Not phased")
        : `${T("Possible from")} ${PH[phase.phase]!.t}`,
    becauseLabel:
      phase.by.length &&
      phase.by.length < fl.featureIds.length - phase.unphased.length
        ? `${T("because of")} ${names(phase.by, 2)}`
        : "",
    unphasedMessage: phase.unphased.length
      ? `${T(`Also needs ${plural(phase.unphased.length, "feature")} with no phase yet`)}: ${names(phase.unphased, 3)}.`
      : "",
    reviewStatus: status,
    reviewLabel: review.t,
    canWrite: !!PM.canWrite,
    note: record.note || "",
    noteOpen: !!st.openTA["flow:" + fl.id],
    reviewByline: whoLineText(record),
    readOnlyMessage: roNoteText(),
    playable: !!fl.playable,
    playCount: counts.play,
    stepCount: fl.steps.length,
    partCount: fl.parts,
    steps: fl.steps.map((step) => {
      const board = BMAP[step.board];
      return {
        n: step.n,
        state: step.state,
        title: step.title,
        does: step.does,
        screenLabel: fmCore().dotted(step.screen, step.screenName),
        boardTitle: board ? board.title : "",
        boardUrl:
          board && board.url && LINKS[board.url] ? LINKS[board.url] : "",
        stateLabel:
          step.state === "play"
            ? `${STATE_TEXT.play} · ${plural(step.refs.length, "part")}`
            : step.state === "drawn" && board
              ? `Drawn on ${board.title}, not bound yet`
              : STATE_TEXT[step.state],
        gap: step.gap,
        features: step.features.map((id) => {
          const feature = BYID[id]!;
          const featurePhase = effPhase(feature);
          return {
            id,
            name: feature.name,
            status: feature.status,
            statusTitle: `${STAT[feature.status]!.t} · ${phaseTitle(featurePhase)}`,
            phaseLabel: featurePhase === "-" ? "—" : "P" + featurePhase,
          };
        }),
      };
    }),
    relatedItems: flowRelatedItemsView(fl),
  };
}

function selectFlow(id: string) {
  st.flow = id;
  replaceHash(id);
  renderFlows();
  const d = byId("flowDetail");
  if (d && d.getBoundingClientRect().top < 0)
    d.scrollIntoView({ block: "start" });
}

export function showFlow(id: string, step?: number): void {
  st.flow = id;
  st.flowStep = step ? `${id}-${step}` : 0;
  closeDrawer(false);
  if (location.hash.slice(1) === id) {
    showView("flows");
    return;
  }
  location.hash = id;
}

function renderFlows() {
  const f = focusKey();
  if (!FLOWBY[st.flow]) st.flow = FLOWS.length ? FLOWS[0]!.id : "";
  const allSteps = FLOWS.flatMap((fl) => fl.steps);
  const totals = fmCore().countFlowStepStates(allSteps);
  mountSlot(
    "mountFlowOverview",
    [byId("flowLegend")!, byId("flowList")!, byId("flowDetail")!],
    {
      counts: totals,
      flows: FLOWS.map(flowListItemView),
      selectedId: st.flow,
      flow: flowDetailView(FLOWBY[st.flow]),
      onSelectFlow: selectFlow,
      onPlayFlow: (id: string) => {
        if (FLOWBY[id]) FB?.open(id);
      },
      onCopyMarkdown: (id: string) => {
        const flow = FLOWBY[id];
        if (flow) copyText(flowMarkdown(flow), "Flow copied as Markdown");
      },
      onCopyLink: (id: string) => copyText(`${SELF_URL}#${id}`, "Link copied"),
      onSetReviewStatus: (id: string, status: string) => {
        const flow = FLOWBY[id];
        if (!flow) return;
        const normalized: "proposed" | "agreed" | "changes" =
          status === "agreed" || status === "changes" ? status : "proposed";
        workspaceCommandController.applyReviewCommand(
          `Review flow “${flow.title}”`,
          { type: "review.setFlowStatus", id, status: normalized },
        );
      },
      onSetReviewNote: (id: string, note: string) => {
        const flow = FLOWBY[id];
        if (!flow || !PM.canWrite) return false;
        workspaceCommandController.applyReviewCommand(
          `Note on flow “${flow.title}”`,
          { type: "review.setFlowNote", id, note },
        );
        return true;
      },
      onOpenNote: (id: string) =>
        panelDisclosureState.markTextAreaOpen("flow:" + id),
      onSelectStep: (id: string, stepNumber: number) => {
        const node = byId(`fs-${id}-${stepNumber}`);
        if (node) node.scrollIntoView({ block: "center" });
      },
      onOpenFeature: openFeature,
      t: T,
    },
  );
  if (hasFB && FB) {
    FB.sequence(FLOWS.filter((fl) => fl.playable).map((fl) => fl.id));
  }
  restoreFocus(f);
  if (st.flowStep) {
    const n = byId("fs-" + st.flowStep);
    st.flowStep = 0;
    if (n) {
      n.scrollIntoView({ block: "center" });
      n.classList.remove("flash");
      void n.offsetWidth;
      n.classList.add("flash");
    }
  }
}

export function renderAll(): void {
  if (st.view === "features" || st.view === "roadmap") renderWork();
  else renderKpis();
  if (st.view === "decisions") renderDecisions();
  if (st.view === "boards") renderBoards();
  if (st.view === "flows") renderFlows();
  if (st.drawer) renderDrawer();
}

export function showView(v: string): void {
  st.view = v;
  if (v !== "features") {
    unmountSlot("mountFeatureOverview", byId("ovView")!);
    unmountGraphIslands();
    unmountWsChromeIslands();
  }
  byId("v-work")!.hidden = !(v === "features" || v === "roadmap");
  for (const k of ["flows", "decisions", "boards"]) {
    byId("v-" + k)!.hidden = v !== k;
  }
  for (const k of ["v-product", "v-about"]) {
    const n = byId(k);
    if (n) n.hidden = v !== "reference";
  }
  renderTopbar();
  document.title =
    (v === "features" ? "" : T(v[0]!.toUpperCase() + v.slice(1)) + " · ") +
    (PROJECT.name ? PROJECT.name + " " : "") +
    "Feature Map";
  renderAll();
}

export function go(v: string): void {
  if (location.hash.slice(1) === v) {
    route();
    return;
  }
  location.hash = v;
}

export function route(): void {
  const resolved = fmState().resolvePanelRoute(location.hash.slice(1), {
    views: [...VIEWS],
    modes: MODEH,
    flows: Object.keys(FLOWBY),
  });
  if (resolved.type === "design") return;
  if (resolved.type === "feature") {
    if (!st.rendered) showView(st.view);
    if (BYID[resolved.featureId]) openDrawer(resolved.featureId, false);
    return;
  }
  if (resolved.type === "flow") {
    st.flow = resolved.flowId;
    if (st.drawer) closeDrawer(false);
    showView("flows");
    if (!st.flowStep) window.scrollTo(0, 0);
    return;
  }
  const v = resolved.view;
  if (resolved.mode && st.mode !== resolved.mode) {
    st.mode = resolved.mode;
    persist();
  }
  if (st.drawer) closeDrawer(false);
  showView(v);
  window.scrollTo(0, 0);
}

export function initViewsController(): void {
  const appColors: Record<string, OverviewEncoding> = APPD
    ? {
        app: {
          t: "Built",
          of: progressOf,
          cats: () => progressShown().map((c) => ({ ...c })),
        },
      }
    : {};
  OVC = {
    ...appColors,
    design: {
      t: "Design",
      of: (r) => (r.quality && r.status === "none" ? "quality" : r.status),
      cats: () => {
        const c: Array<{ k: string; t: string; s?: string; sw: string }> =
          STATUS.map((s, i) => ({
            k: s.k,
            t: s.t,
            s: s.s || "",
            sw: statusSw(s.k, i),
          }));
        if (feats.some((r) => r.quality && r.status === "none")) {
          c.push({
            k: "quality",
            t: "A quality, not a screen",
            s: "Checked in the build, not on the design",
            sw: "quality",
          });
        }
        return c;
      },
    },
    ready: {
      t: READY[0]!.t,
      of: readyBucket,
      cats: () => [
        {
          k: "ready",
          t: READY[0]!.t,
          s: READY[0]!.s || "",
          sw: "good",
        },
        ...(PLATS.length
          ? [
              {
                k: "verify",
                t: "Not working everywhere yet",
                s: "Planned, designed and decided; not yet working on every platform",
                sw: "warn",
              },
            ]
          : []),
        {
          k: "plan",
          t: "Needs a phase or a priority",
          s: "Decided and designed; not placed in a phase, or no priority yet",
          sw: "gray",
        },
        {
          k: "call",
          t: "Waiting for a call",
          s: "An open question, a way to choose or a suggestion to triage",
          sw: "accent",
        },
        {
          k: "design",
          t: "Not designed",
          s: "Nothing drawn for it yet",
          sw: "hollow",
        },
        ...(APPD
          ? [
              {
                k: "built",
                t: "Already in the app",
                s: "Nothing left to get ready",
                sw: "ink3",
              },
              ...progressShown().filter(
                (x) => x.k === "found" || x.k === "branch",
              ),
            ]
          : []),
        {
          k: "out",
          t: "Left out",
          s: WSTK.out!.s,
          sw: "faint",
        },
      ],
    },
    prio: {
      t: "Priority",
      of: (r) => prio(r),
      cats: () => {
        let n = 0;
        return PRIO.map((p) => ({
          k: p.k,
          t: p.t,
          sw: !p.k
            ? "hollow"
            : p.exclude
              ? "faint"
              : ["ink", "ink3", "gray"][Math.min(n++, 2)]!,
        }));
      },
    },
  };
  if (PLATS.length) {
    OVC.checks = {
      t: "Test runs",
      of: checkBucket,
      cats: () => [
        { k: "works", t: "Works everywhere", sw: "good" },
        { k: "partly", t: "Checked on some platforms", sw: "gray" },
        { k: "differs", t: "Differs somewhere", sw: "warn" },
        { k: "fails", t: "Does not work somewhere", sw: "bad" },
        { k: "unchecked", t: "Not checked yet", sw: "hollow" },
      ],
    };
  }
}
