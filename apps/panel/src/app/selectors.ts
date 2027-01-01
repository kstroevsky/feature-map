// Derived selectors, facet definitions, filtering, grouping, table projection, and baseline export.
import { statusText } from "./app-code";
import { dict, fmtDate, ownProp, plural, T } from "./dom";
import {
  fmCore,
  type AppFeatureRow,
  type PanelFilterState,
  type PmFeatureDoc,
  type ResolvedFlow,
} from "./globals";
import {
  ALL,
  APPD,
  appRec,
  appFacts,
  appState,
  appShown,
  AREAS,
  BOARDS,
  boardTitleOf,
  BYID,
  CHECK_T,
  checkLine,
  checkOf,
  CHECKS,
  CONF,
  CONDK,
  CURRENT,
  DEC,
  DESIGN,
  DRIFT,
  EVID,
  FB,
  FBD,
  feats,
  FLAGS,
  FLOW_ST,
  FLOWBY,
  FLOWS,
  flowsOf,
  hasFB,
  IK,
  ISSUES,
  NEWS_LOG,
  PARITY,
  PH,
  PHASES,
  phaseTitle,
  phCls,
  PHORD,
  phShort,
  PLATS,
  PRI,
  PRIO,
  PROGRESS,
  progressOf,
  pageCode,
  progressShown,
  PROJECT,
  READY,
  RULES_TEXT,
  STAT,
  STATUS,
  SUG,
  VAR,
  WORDS,
  WSGROUPS,
  WSTAT,
  type VariantInfo,
} from "./project-data";
import {
  rtGo,
  rtOpenDrawer,
  rtOperationSequence,
  rtShowDecision,
  rtShowFlow,
  rtShowSuggestion,
} from "./runtime";
import {
  featureFilters,
  getNewsMemoVersion,
  getSeen,
  PM,
  st,
} from "./ui-state";

export interface FacetDefinition {
  k: keyof PanelFilterState;
  t: string;
  readonly vals: ReadonlyArray<{ k: string; t: string; s?: string }>;
  get: (r: AppFeatureRow) => string[];
  dot?: boolean;
}

export interface ActivityEntry {
  at: string;
  by?: string | null;
  t?: string;
  s: string;
  fid?: string;
  action: { type: string; featureId?: string; id?: string };
  go: () => void;
}

export interface WorkspaceListView {
  id: string;
  kind: "mine" | "queue" | "smart" | "flow";
  t: string;
  ids: string[];
}

export function pmF(id: string): PmFeatureDoc {
  return PM.feat[id] || {};
}

export function isFeat(id: string): boolean {
  return !!BYID[id] && BYID[id]!.kind === "feature";
}

export function variantsOf(id: string): VariantInfo[] {
  const v = ownProp(VAR, id);
  return v ? v.variants : [];
}

export function choiceOf(id: string) {
  const v = ownProp(VAR, id);
  return fmCore().resolveVariantChoice(
    ownProp(PM.vari, id),
    v?.chosen as Parameters<
      ReturnType<typeof fmCore>["resolveVariantChoice"]
    >[1],
  );
}

export function vState(id: string, name: string): string {
  return fmCore().variantState(choiceOf(id), name);
}

export function vTitle(id: string, name: string): string {
  return fmCore().variantTitle(variantsOf(id), name);
}

export function needsVariant(r: AppFeatureRow): boolean {
  return fmCore().needsVariant(r.kind, variantsOf(r.id), choiceOf(r.id));
}

function playVariant(id: string): string {
  return fmCore().playVariant(variantsOf(id), choiceOf(id));
}

export function registerFlows(): void {
  if (!hasFB || !FB?.register) return;
  for (const fl of FLOWS) {
    const recs = fmCore().buildFlowPlaybackRecords(
      fl.steps as unknown as Parameters<
        ReturnType<typeof fmCore>["buildFlowPlaybackRecords"]
      >[0],
      playVariant,
    );
    fl.playable = FB.register(
      fl.id,
      {
        name: fl.title,
        area: fmCore().dotted("User flow", fl.persona),
        phase: "",
      },
      recs as Parameters<typeof FB.register>[2],
    );
  }
}

const asCoreRow = (r: AppFeatureRow) =>
  r as unknown as Parameters<ReturnType<typeof fmCore>["effectivePhase"]>[0];

export function effPhase(r: AppFeatureRow): string {
  return fmCore().effectivePhase(asCoreRow(r), pmF(r.id));
}

export function moved(r: AppFeatureRow): boolean {
  return fmCore().hasMoved(asCoreRow(r), pmF(r.id));
}

export function prio(r: AppFeatureRow): string {
  return fmCore().priority(asCoreRow(r), pmF(r.id));
}

export function priorityLabel(value: string, emptyLabel?: string): string {
  if (!value) return emptyLabel || "—";
  return PRI[value] ? PRI[value]!.t : value;
}

export function excluded(r: AppFeatureRow): boolean {
  return fmCore().isExcluded(asCoreRow(r), pmF(r.id), PRI);
}

export function suggStatus(id: string): string {
  return fmCore().settledStatus(
    PM.sugg[id]?.status,
    SUG.find((s) => s.id === id)?.outcome,
  );
}

export function decState(id: string): string {
  const item = DEC.concat(CONF).find((d) => d.id === id);
  return fmCore().settledStatus(PM.dec[id]?.status, item?.outcome) || "open";
}

export function decisionReviewState(id: string, kind: "question" | "conflict") {
  return fmCore().resolveDecisionReviewState(kind, decState(id));
}

export function openCount(r: AppFeatureRow): number {
  return fmCore().countOpenAssessmentItems(r.decs.concat(r.confs), PM.dec);
}

export function pendingSugg(r: AppFeatureRow): number {
  return fmCore().countPendingAssessmentSuggestions(r.sugg, PM.sugg);
}

function assessmentFacts(r: AppFeatureRow) {
  const core = fmCore();
  const state = appState(r);
  return {
    excluded: core.isAssessmentExcluded(excluded(r), state),
    phase: effPhase(r),
    openCount: openCount(r),
    needsVariant: needsVariant(r),
    pendingSuggestions: pendingSugg(r),
    inApp: core.isAppFeaturePresent(state),
    standing: standingOf(r.id),
  };
}

/** Where the canvas's marks say a feature's drawing stands; null when they do not say. */
function standingOf(id: string) {
  return hasFB && FBD
    ? fmCore().designStanding(FBD.bindings?.[id] || [], FBD.canvases)
    : null;
}

function readinessOf(r: AppFeatureRow, built: boolean) {
  const core = fmCore();
  return core.blockersOf(r, {
    ...assessmentFacts(r),
    built,
    onBranch: appFacts(r).onBranch,
    unconfirmed: progressOf(r) === "found",
    priority: prio(r),
    hasPlatforms: !!PLATS.length,
    fullyChecked: core.allPlatformsWork(PLATS, CHECKS[r.id] || {}),
  });
}

/**
 * What keeps a feature from being built; ["built"] when the app already has it, ["branch"] when only a branch does,
 * ["found"] when only its words are in the code.
 */
export function blockersOf(r: AppFeatureRow) {
  return readinessOf(r, fmCore().isBuilt(appState(r)));
}

/** What is still open about a feature, built or not. */
export function openWorkOf(r: AppFeatureRow) {
  return readinessOf(r, false);
}

function readyKeys(r: AppFeatureRow): string[] {
  return fmCore().readyKeys(blockersOf(r));
}

export function condAuto(r: AppFeatureRow): string {
  return fmCore().automaticCondition(r, assessmentFacts(r));
}

export function condOf(r: AppFeatureRow): string {
  return fmCore().conditionOf(r, assessmentFacts(r), pmF(r.id).cond, CONDK);
}

export function doneDesign(r: AppFeatureRow): boolean {
  return fmCore().isDesignDone(condOf(r));
}

export function designChangedAt(id: string): string | null {
  return fmCore().latestFeatureDesignChangeAt(id, NEWS_LOG);
}

export function approvalOutdated(r: AppFeatureRow): boolean {
  if (r.kind !== "feature") return false;
  const rec = pmF(r.id);
  const sync = (hasFB ? FBD?.sync : undefined) as
    | { syncedAt?: string }
    | undefined;
  return fmCore().isApprovalOutdated({
    savedCondition: rec.cond,
    approvedAt: rec.approvedAt,
    recordAt: rec.at,
    latestDesignChangeAt: designChangedAt(r.id),
    hasDrift: !!DRIFT[r.id],
    syncedAt: sync?.syncedAt || null,
  });
}

function wsStatusWithCondition(
  r: AppFeatureRow,
  condition: string | undefined,
): "approved" | "decision" | "refine" | "experimental" | "out" {
  return fmCore().workspaceStatus(
    r,
    {
      excluded: excluded(r),
      openCount: openCount(r),
      needsVariant: needsVariant(r),
      pendingSuggestions: pendingSugg(r),
      drifted: !!DRIFT[r.id],
      phase: effPhase(r),
      standing: standingOf(r.id),
    },
    condition,
  ) as "approved" | "decision" | "refine" | "experimental" | "out";
}

export function wsStatus(r: AppFeatureRow) {
  return wsStatusWithCondition(r, pmF(r.id).cond);
}

export function wsStatusAuto(r: AppFeatureRow) {
  return wsStatusWithCondition(r, "");
}

export function wsSetBy(r: AppFeatureRow): boolean {
  return !!pmF(r.id).cond;
}

/** What a tile says: "needs decision" split into a call that blocks the feature and a mere suggestion about it. */
export function tileStatusOf(r: AppFeatureRow) {
  return fmCore().tileStatus({
    status: wsStatus(r),
    setBy: wsSetBy(r),
    openCalls: openCount(r) + Number(needsVariant(r)),
    suggestionKinds: r.sugg.filter((s) => !suggStatus(s.id)).map((s) => s.kind),
  });
}

/** The workspace status that lists and the filter use; it agrees with the tiles. */
export function wsGroup(r: AppFeatureRow): string {
  const status = tileStatusOf(r);
  if (status === "ready") return "approved";
  return status === "idea" || status === "update" ? "ideas" : status;
}

export function wsShown(): AppFeatureRow[] {
  const f = st.f.cond || [];
  return feats.filter((r) => wsStatus(r) !== "out" || f.includes("out"));
}

export function rankOf(id: string): number | null {
  return fmCore().rankOf(pmF(id));
}

export function queue(): AppFeatureRow[] {
  return fmCore().queue(feats, PM.feat) as unknown as AppFeatureRow[];
}

export function queuePos(id: string): number {
  return fmCore().queuePos(id, queue());
}

export function myLists() {
  return fmCore().projectSavedLists(
    PM.list as unknown as Parameters<
      ReturnType<typeof fmCore>["projectSavedLists"]
    >[0],
  ) as Array<{
    id: string;
    title: string;
    ids: string[];
  }>;
}

export function activity(): ActivityEntry[] {
  const entries = fmCore().projectActivityFeed({
    ideas: PM.idea as unknown as Parameters<
      ReturnType<typeof fmCore>["projectActivityFeed"]
    >[0]["ideas"],
    features: PM.feat,
    suggestions: PM.sugg,
    decisions: PM.dec,
    variants: PM.vari,
    flows: PM.flow,
    tasks: PM.task as unknown as NonNullable<
      Parameters<ReturnType<typeof fmCore>["projectActivityFeed"]>[0]["tasks"]
    >,
    featureSources: BYID,
    suggestionSources: SUG,
    decisionSources: DEC.concat(CONF),
    flowSources: FLOWBY,
    ideaKinds: IK,
    priorities: PRI,
    phases: PH,
    suggestionStatuses: {
      accepted: "accepted",
      later: "later",
      rejected: "rejected",
    },
    flowStatuses: FLOW_ST,
    variantTitle: vTitle,
  });
  return entries.map((item) => {
    const action = item.action as {
      type: string;
      featureId?: string;
      id?: string;
    };
    let goFn: () => void;
    if (action.type === "idea" || action.type === "task") {
      goFn = () => {
        st.drTab = "work";
        rtOpenDrawer(action.featureId!, true);
      };
    } else if (action.type === "feature" || action.type === "variant") {
      goFn = () => rtOpenDrawer(action.featureId!, true);
    } else if (action.type === "suggestion") {
      goFn = () => rtShowSuggestion(action.id!);
    } else if (action.type === "decision") {
      goFn = () => rtShowDecision(action.id!);
    } else {
      goFn = () => rtShowFlow(action.id!);
    }
    return { ...item, action, go: goFn } as ActivityEntry;
  });
}

let newsMemo: {
  key: string | null;
  val: {
    any: boolean;
    ids: Record<string, { at: string; what: string[] }>;
    order: string[];
    boards: Array<{
      title: string;
      new?: boolean;
      added?: number;
      removed?: number;
    }>;
    removed: string[];
    calls: ActivityEntry[];
  } | null;
} = { key: null, val: null };

export function NEWS() {
  const seen = getSeen();
  const key = `${seen.base}|${seen.entryBase}|${PM.ver}|${PM.uid}|${getNewsMemoVersion()}`;
  if (newsMemo.key === key && newsMemo.val) return newsMemo.val;
  newsMemo = {
    key,
    val: fmCore().newsSince(
      NEWS_LOG as unknown as Parameters<
        ReturnType<typeof fmCore>["newsSince"]
      >[0],
      seen,
      (id) => !!BYID[id] && BYID[id]!.kind === "feature",
      (PM.mode === "local" ? [] : activity()) as unknown as Parameters<
        ReturnType<typeof fmCore>["newsSince"]
      >[3],
      PM.uid,
      PM.names,
      phaseTitle,
    ) as unknown as NonNullable<typeof newsMemo.val>,
  };
  return newsMemo.val!;
}

export function newsWhat(n: ReturnType<typeof NEWS>, id: string): string {
  return n.ids[id]?.what.join("; ") || "";
}

function flagsOf(r: AppFeatureRow): string[] {
  const core = fmCore();
  const hasMoved = moved(r);
  return core.projectFeatureFlags({
    isNew: !!NEWS().ids[r.id],
    isDraft: r.kind === "feature" && !pmF(r.id).confirmed,
    hasPlatformFailure: !!(
      PLATS.length &&
      r.kind === "feature" &&
      core.hasPlatformFailure(PLATS, CHECKS[r.id] || {})
    ),
    isRetired: !!r.retired,
    hasOpenIssues: core.countOpenFeatureIssues(ISSUES[r.id]) > 0,
    isDifferent: !!(PARITY[r.id] && PARITY[r.id]!.state === "different"),
    isInferred: !!(r.inf && !hasMoved),
    hasGap: !!r.gap,
    hasNote: !!pmF(r.id).note,
    isMoved: hasMoved,
    hasDrift: !!DRIFT[r.id],
    hasOutdatedApproval: approvalOutdated(r),
    hasMultipleVariants: variantsOf(r.id).length > 1,
  });
}

export function projectListsFor(opts: {
  savedLists: Array<{ id: string; title: string; ids: string[] }>;
  statusDefinitions: ReadonlyArray<{ k: string; t: string }>;
  features: AppFeatureRow[];
  statusOf: (r: AppFeatureRow) => string;
  allPhases?: boolean;
  savedOrders: Record<string, unknown>;
  includeOut?: boolean;
}): WorkspaceListView[] {
  const phase = PH[CURRENT];
  const news = NEWS().ids;
  return fmCore().projectWorkspaceLists({
    savedLists: opts.savedLists,
    queueIds: queue().map((r) => r.id),
    statusDefinitions: opts.statusDefinitions,
    currentPhase: phase
      ? {
          id: CURRENT,
          title: phase.t,
          subtitle: phase.s || "",
        }
      : null,
    features: opts.features.map((r) => ({
      id: r.id,
      status: opts.statusOf(r),
      phase: opts.allPhases || phase ? effPhase(r) : "",
      isNew: !!news[r.id],
      hasNote: !!pmF(r.id).note,
      unbound: !r.bound && !r.quality,
    })),
    flows: FLOWS as unknown as Parameters<
      ReturnType<typeof fmCore>["projectWorkspaceLists"]
    >[0]["flows"],
    savedOrders: opts.savedOrders as Parameters<
      ReturnType<typeof fmCore>["projectWorkspaceLists"]
    >[0]["savedOrders"],
    isFeature: isFeat,
    includeOut: !!opts.includeOut,
  }) as unknown as WorkspaceListView[];
}

function wsListsRaw(): WorkspaceListView[] {
  const features = wsShown();
  const ideas = features.some((r) => wsGroup(r) === "ideas");
  return projectListsFor({
    savedLists: myLists(),
    statusDefinitions: ideas ? WSGROUPS : WSTAT,
    features,
    statusOf: wsGroup,
    savedOrders: PM.list,
  });
}

let listMemo: {
  k: string;
  v: WorkspaceListView[] | null;
  m: Record<string, string[]> | null;
} = { k: "", v: null, m: null };

export function wsLists(): WorkspaceListView[] {
  const key = `${PM.ver}|${rtOperationSequence()}|${(st.f.cond || []).join(",")}|${getSeen().entryBase}`;
  if (listMemo.k === key && listMemo.v) return listMemo.v;
  const v = wsListsRaw();
  listMemo = {
    k: key,
    v,
    m: fmCore().membersByFeature(v) as Record<string, string[]>,
  };
  return v;
}

function wsMember(id: string): string[] {
  wsLists();
  return listMemo.m?.[id] || [];
}

export function wsList(id: string): WorkspaceListView | null {
  return wsLists().find((l) => l.id === id) || null;
}

export function splitWsLists<T>(mapItem: (list: WorkspaceListView) => T) {
  const lists = wsLists();
  const pick = (fn: (l: WorkspaceListView) => boolean) =>
    lists.filter(fn).map(mapItem);
  return {
    ownLists: pick((l) => l.kind === "mine" || l.kind === "queue"),
    smartLists: pick((l) => l.kind === "smart"),
    flowLists: pick((l) => l.kind === "flow"),
  };
}

export let FACETS: FacetDefinition[] = [];
let FAC: Record<string, FacetDefinition> = {};
export let PRANK: Record<string, number> = {};
let SORDER: Record<string, number> = {};
let SORTS: Record<string, (r: AppFeatureRow) => (string | number)[]> = {};
let GROUPS: Record<
  string,
  {
    of: (r: AppFeatureRow) => string;
    order: () => string[];
    name: (k: string) => string;
    sub: (k: string) => string;
  }
> = {};

export function filtersOn(): boolean {
  return (
    (Object.keys(st.f) as Array<keyof PanelFilterState>).some(
      (k) => (st.f[k]?.length || 0) > 0,
    ) ||
    !!st.source ||
    !!st.q ||
    !!st.only
  );
}

export function match(r: AppFeatureRow, skip?: string): boolean {
  return fmCore().matchesRow(
    r as unknown as Parameters<ReturnType<typeof fmCore>["matchesRow"]>[0],
    FACETS as unknown as Parameters<ReturnType<typeof fmCore>["matchesRow"]>[1],
    {
      includeSuggestions: st.sugg,
      selected: st.f,
      source: st.source,
      onlyIds: st.only ? st.only.ids : null,
      query: st.q,
      note: pmF(r.id).note || "",
    },
    skip,
  );
}

export function visible(): AppFeatureRow[] {
  return ALL.filter((r) => match(r));
}

export function sorted(list: AppFeatureRow[]): AppFeatureRow[] {
  const key = (st.sort && SORTS[st.sort]) || ((r: AppFeatureRow) => [r.i]);
  const dir = st.sort ? st.dir : 1;
  return fmCore().sorted(list, key, dir);
}

export function grouped(
  list: AppFeatureRow[],
): Array<{ key: string; rows: AppFeatureRow[] }> {
  const s = sorted(list);
  if (st.group === "none" || !GROUPS[st.group]) return [{ key: "", rows: s }];
  const g = GROUPS[st.group]!;
  return fmCore().groupRowsByOrder(s, g.order(), g.of);
}

export function presetEq(
  p: Partial<Record<keyof PanelFilterState, string[]>>,
): boolean {
  for (const k of Object.keys(st.f) as Array<keyof PanelFilterState>) {
    const a = (st.f[k] || []).slice().sort().join("|");
    const b = (p[k] || []).slice().sort().join("|");
    if (a !== b) return false;
  }
  return !st.source && !st.q && !st.only;
}

export function needCall() {
  return fmCore().summarizePendingAssessmentWork({
    suggestions: SUG,
    suggestionRecords: PM.sugg,
    decisions: DEC,
    conflicts: CONF,
    reviewRecords: PM.dec,
    variantFeatures: feats.map((r) => ({
      kind: r.kind,
      variants: variantsOf(r.id),
      choice: choiceOf(r.id),
    })),
  });
}

export function phaseDisplay(r: AppFeatureRow) {
  const phaseKey = effPhase(r);
  const hasMoved = moved(r);
  const phaseMeta = PH[phaseKey];
  const origPhase = PH[r.phase];
  const inferred = !!(r.inf && !hasMoved);
  return {
    className: phCls(phaseKey) + (hasMoved ? " moved" : ""),
    title: hasMoved
      ? "Moved by you from " + (origPhase ? origPhase.t : r.phase)
      : phaseMeta
        ? phaseMeta.t + (phaseMeta.s ? " · " + phaseMeta.s : "")
        : phaseKey,
    label: phShort(phaseKey),
    inferred,
    inferredTitle:
      r.phaseFrom === "app"
        ? "Placed here because the app already has it; the roadmap does not name it"
        : "Phase inferred by Claude; the roadmap does not name it",
  };
}

export function statusTitle(r: AppFeatureRow): string {
  if (r.quality && r.status === "none") {
    return "A quality of the product, not a screen: it is checked in the build, not on the design";
  }
  const statMeta = STAT[r.status];
  return (statMeta?.s || "") + (r.statusFrom ? " · from " + r.statusFrom : "");
}

export function featureTableRow(r: AppFeatureRow) {
  const pd = phaseDisplay(r);
  const phase: {
    className: string;
    title: string;
    text: string;
    inferredTitle?: string;
  } = {
    className: pd.className,
    title: pd.title,
    text: pd.label,
    ...(pd.inferred ? { inferredTitle: pd.inferredTitle } : {}),
  };

  let status: Record<string, unknown>;
  if (r.kind === "add") {
    status = { kind: "suggested", className: "st sugg", text: "Suggested" };
  } else if (!APPD && r.quality && r.status === "none") {
    status = {
      kind: "quality",
      className: "st quality",
      title: statusTitle(r),
      text: "Quality",
    };
  } else {
    const statMeta = STAT[r.status];
    // With an app to look at, a row says how much of the feature it has; the design has its own column.
    const inApp = APPD && PROGRESS.find((x) => x.k === progressOf(r));
    status = {
      kind: "status",
      className: "st " + (inApp ? "in-" + inApp.k : r.status),
      title: inApp
        ? [appRec(r)?.o, T(inApp.s), T(statusTitle(r))]
            .filter(Boolean)
            .join(" · ")
        : statusTitle(r),
      text: inApp ? inApp.t : statMeta?.t || r.status,
      platforms: PLATS.map((p) => {
        const check = checkOf(r.id, p.k);
        const description = checkLine(p, check);
        return {
          id: p.k,
          className: "plat " + (check ? check.v : "none"),
          title: description,
          ariaLabel: description,
          text: p.t + " " + (check ? CHECK_T[check.v]?.m || "—" : "—"),
        };
      }),
      ...(r.gap
        ? {
            gap: {
              title: (WORDS.liveNote || "") + r.pnote,
              ariaLabel: "Gap: " + r.pnote,
            },
          }
        : {}),
    };
  }

  let design: Record<string, unknown>;
  if (r.quality && !r.bound) {
    design = {
      kind: "not-screen",
      text: "Not a screen",
      title: "A quality: nothing on the design to outline",
    };
  } else if (!r.bound || !hasFB) {
    design = { kind: "unbound", text: "—", ariaLabel: "Not on the design" };
  } else {
    design = {
      kind: "bound",
      className: "dbtn" + (r.steps ? "" : " outl"),
      dataFkey: "d:" + r.id,
      ariaLabel:
        "Show " +
        r.name +
        " on the design: " +
        plural(r.bound, "element") +
        (r.steps ? ", " + r.steps + "-step walkthrough" : ""),
      icon: r.steps ? "i-play" : "i-frame",
      text: r.steps ? plural(r.steps, "step") : r.bound + " outlined",
    };
  }

  const priorityValue = prio(r);
  const priority =
    r.kind !== "feature"
      ? { kind: "muted", value: "", text: "—" }
      : !PM.canWrite
        ? {
            kind: "text",
            value: priorityValue,
            className: "prio-t " + priorityValue,
            text: priorityLabel(priorityValue),
            title: priorityValue ? "" : "No priority set",
          }
        : {
            kind: "select",
            value: priorityValue,
            text: "",
            ariaLabel: "Priority for " + r.name,
            dataFkey: "p:" + r.id,
            options: PRIO.map((p) => ({
              value: p.k,
              label: p.k ? p.t : "—",
            })),
          };

  const flags: Array<Record<string, unknown>> = [];
  const news = NEWS().ids[r.id];
  if (news) {
    const joined = news.what.join("; ");
    flags.push({
      id: "new",
      className: "flag new",
      title: "Since your last visit: " + joined,
      ariaLabel: "New since your last visit: " + joined,
      text: "New",
    });
  }
  if (readyKeys(r)[0] === "ready") {
    flags.push({
      id: "ready",
      className: "flag ok",
      title: "Ready to build",
      icon: "i-check",
    });
  }
  if (approvalOutdated(r)) {
    flags.push({
      id: "outdated",
      className: "flag hot",
      title: "Design changed since you approved this feature; needs re-review",
      ariaLabel: "Approval outdated: design changed since approval",
      text: "Outdated",
    });
  }
  const suggestionCount = r.kind === "feature" ? r.sugg.length : 0;
  const pendingSuggestions = suggestionCount ? pendingSugg(r) : 0;
  if (suggestionCount) {
    flags.push({
      id: "suggestions",
      className: "flag" + (pendingSuggestions ? " hot" : ""),
      title:
        plural(suggestionCount, "suggestion") +
        (pendingSuggestions
          ? ", " + pendingSuggestions + " waiting for your call"
          : ""),
      icon: "i-bulb",
      text: String(suggestionCount),
    });
  }
  const issueCount =
    r.kind === "feature" ? fmCore().countOpenFeatureIssues(ISSUES[r.id]) : 0;
  if (issueCount) {
    const issueLabel = plural(issueCount, "open issue");
    flags.push({
      id: "issues",
      className: "flag hot",
      title: issueLabel,
      ariaLabel: issueLabel,
      icon: "i-link",
      text: String(issueCount),
    });
  }
  const questionCount = openCount(r);
  if (questionCount) {
    flags.push({
      id: "questions",
      className: "flag hot",
      title: plural(questionCount, "open question"),
      icon: "i-help",
      text: String(questionCount),
    });
  }
  const noteText = pmF(r.id).note;
  if (noteText) {
    flags.push({
      id: "note",
      className: "flag",
      title: "Your note: " + noteText,
      icon: "i-note",
    });
  }
  if (r.kind === "add") {
    const s = suggStatus(r.id);
    flags.push({
      id: "suggestion-status",
      className: "sts" + (s === "accepted" ? " done" : s ? " off" : ""),
      text: s ? s[0]!.toUpperCase() + s.slice(1) : "Untriaged",
    });
  }

  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    desc: r.desc,
    area: r.area,
    suggestedLabel: "Suggested",
    retiredTitle: r.retired
      ? `Removed from the checklist on ${r.retired}; kept with what was decided about it`
      : undefined,
    phase,
    status,
    design,
    priority,
    flags,
  };
}

export function featureTableGroup(g: { key: string; rows: AppFeatureRow[] }) {
  const statusCounts: Record<"live" | "clickable" | "drawn", number> = {
    live: 0,
    clickable: 0,
    drawn: 0,
  };
  const rows = g.rows.map((r) => {
    if (
      r.status === "live" ||
      r.status === "clickable" ||
      r.status === "drawn"
    ) {
      statusCounts[r.status] += 1;
    }
    return featureTableRow(r);
  });
  const def = GROUPS[st.group];
  return {
    key: g.key,
    label: g.key && def ? def.name(g.key) : "",
    subtitle: g.key && def ? def.sub(g.key) || "" : "",
    collapsed: !!(g.key && st.collapsed[st.group + ":" + g.key]),
    rows,
    statusCounts,
  };
}

export function flowState(id: string): string {
  return fmCore().resolveFlowReviewStatus(PM.flow[id]?.status);
}

export function flowPhase(fl: ResolvedFlow) {
  return fmCore().resolveFlowPhase(fl.featureIds, PHASES, PHORD, (id) =>
    effPhase(BYID[id]!),
  );
}

export function flowRelatedItems(fl: ResolvedFlow) {
  const core = fmCore();
  return core.projectFlowRelatedItems(
    fl.related,
    DEC as unknown as Parameters<typeof core.projectFlowRelatedItems>[1],
    CONF as unknown as Parameters<typeof core.projectFlowRelatedItems>[2],
    SUG as unknown as Parameters<typeof core.projectFlowRelatedItems>[3],
    (id) => !core.isDecisionReviewOpen(decState(id)),
    (id) => !!suggStatus(id),
  ) as unknown as Array<Record<string, unknown>>;
}

export function whoLineText(
  rec: { at?: string; by?: string | null } | null | undefined,
  verb?: string,
): string | null {
  if (!rec || !rec.at) return null;
  const name = rec.by ? PM.names[rec.by] || "" : "";
  return `${verb || "Changed"}${name ? " by " + name : ""} · ${fmtDate(rec.at)}`;
}

/** Who settled an item: the person who recorded it, else the source that already states it. */
export function settledLine(
  item: { outcome?: string; outcomeFrom?: string },
  rec: { at?: string; by?: string | null; status?: string } | undefined,
  verb: string,
): string | null {
  if (rec?.status != null || !item.outcome) return whoLineText(rec, verb);
  return item.outcomeFrom
    ? `${T("Settled by")} ${item.outcomeFrom}`
    : T("Settled by the source");
}

export function roNoteText(always?: boolean): string {
  if (!always && PM.canWrite) return "";
  return PM.mode === "local"
    ? "Open this page in Claude to record priorities, notes and decisions."
    : PM.mode === "connecting"
      ? "Connecting to saved decisions…"
      : "Recording decisions needs edit access to this page.";
}

export function ideasOf(id: string) {
  return fmCore().projectFeatureIdeas(
    PM.idea as unknown as Parameters<
      ReturnType<typeof fmCore>["projectFeatureIdeas"]
    >[0],
    id,
  ) as Array<{
    id: string;
    kind: string;
    text: string;
    done?: boolean;
    at?: string;
    created?: string;
    by?: string | null;
  }>;
}

function appEvidenceOf(r: AppFeatureRow, limit: number) {
  if (!APPD) return null;
  const ap = appRec(r);
  return {
    status: statusText(
      appShown(r).t,
      ap,
      pageCode()?.branch || "the main line",
    ),
    screens: ap && Array.isArray(ap.w) ? ap.w : [],
    examples:
      ap && Array.isArray(ap.h)
        ? ap.h.slice(0, limit).map((h) => h[1] + (h[2] ? ":" + h[2] : ""))
        : [],
    verdictNote: ap?.v?.n ? ap.v.n : null,
  };
}

export function featureContext(r: AppFeatureRow): string {
  const core = fmCore();
  const phase = effPhase(r);
  const priority = prio(r);
  const hasMoved = moved(r);
  const variants = variantsOf(r.id);
  const choice = choiceOf(r.id);
  const app0 = appEvidenceOf(r, 2);
  const app = app0
    ? {
        status: app0.status,
        screens: app0.screens,
        examples: app0.examples,
        checkedCount: app0.verdictNote,
      }
    : null;
  return core.formatFeatureContext({
    productName: PROJECT.summary || PROJECT.name || "this product",
    rules: RULES_TEXT,
    feature: {
      name: r.name,
      area: r.area,
      description: r.desc,
      roadmap: {
        phase,
        phaseTitle: phase === "-" ? undefined : PH[phase]?.t,
        phaseSummary: phase === "-" ? undefined : PH[phase]?.s,
        inferred: !!r.inf,
        inferredFromApp: r.phaseFrom === "app",
        moved: hasMoved,
        movedFrom: hasMoved ? PH[r.phase]?.t : undefined,
      },
      priority: priorityLabel(priority, "not set"),
      design: STAT[r.status]?.s || "",
      designNote: r.pnote,
    },
    app,
    variants:
      variants.length > 1
        ? variants.map((v) => {
            const state = core.variantState(choice, v.name);
            return {
              title: v.title,
              boards: v.boards.map(boardTitleOf),
              choice: state
                ? state === "chosen"
                  ? "chosen"
                  : "not chosen"
                : undefined,
            };
          })
        : [],
    variantWhy: choice.why,
    boundDesignElements:
      r.bound && hasFB
        ? ((FBD?.bindings?.[r.id] || []) as Array<{ label: string }>).map(
            (b) => b.label,
          )
        : null,
    flows: flowsOf(r.id).map((fl) => ({
      title: fl.title,
      steps: fl.steps
        .filter((s) => s.features.includes(r.id))
        .map((s) => ({ number: s.n, title: s.title })),
    })),
    decisions: r.decs.map((d) => ({
      question: d.question || "",
      status: decState(d.id),
      decision: PM.dec[d.id]?.text ?? d.answer,
    })),
    conflicts: r.confs.map((c) => ({
      title: c.title || "",
      resolution: c.resolution,
    })),
    suggestions: r.sugg.map((sg) => ({
      status: suggStatus(sg.id),
      title: sg.title,
      proposal: sg.proposal || "",
    })),
    pmNote: pmF(r.id).note,
    ideas: ideasOf(r.id).map((idea) => ({
      kindLabel: (IK[idea.kind] || IK.idea!).t,
      text: idea.text,
    })),
  } as Parameters<typeof core.formatFeatureContext>[0]);
}

export function panelQuerySource() {
  return {
    project: PROJECT,
    rules: RULES_TEXT,
    currentPhase: CURRENT,
    phases: PHASES,
    priorities: PRIO,
    statuses: STATUS,
    features: ALL,
    canvases: (hasFB && FBD?.canvases) || [],
    boards: BOARDS,
    bindings: (hasFB && FBD?.bindings) || {},
    evidence: EVID,
    flows: FLOWS,
    decisions: DEC,
    conflicts: CONF,
    suggestions: SUG,
    pm: PM,
    helpers: {
      effectivePhase: effPhase,
      priority: prio,
      condition: condOf,
      approvalOutdated,
      blockers: blockersOf,
      ideas: ideasOf,
      variants: (id: string) => {
        const choice = choiceOf(id);
        return variantsOf(id).map((v) => ({
          name: v.name,
          title: v.title,
          boards: v.boards,
          state: fmCore().variantState(choice, v.name) || "open",
        }));
      },
      variantChoice: choiceOf,
      appEvidence: (r: AppFeatureRow) => appEvidenceOf(r, 4),
      boardTitle: (canvasId: string, boardFile: string) =>
        hasFB ? boardTitleOf(canvasId + "/" + boardFile) : boardFile,
    },
  };
}

export function flowEdges() {
  return fmCore().flowEdges(
    FLOWS as unknown as Parameters<ReturnType<typeof fmCore>["flowEdges"]>[0],
    isFeat,
  );
}

function decisionGroups() {
  const core = fmCore();
  return core.decisionGroups(
    DEC as Parameters<typeof core.decisionGroups>[0],
    CONF as Parameters<typeof core.decisionGroups>[1],
    SUG as Parameters<typeof core.decisionGroups>[2],
    isFeat,
  );
}

export function screenGroups() {
  return hasFB && FBD
    ? fmCore().screenGroups(
        feats,
        FBD.bindings as Parameters<
          ReturnType<typeof fmCore>["screenGroups"]
        >[1],
        FBD.canvases,
      )
    : [];
}

export function linkEdges() {
  return fmCore().linkEdges(feats, PM.feat, isFeat);
}

export function groupState(g: { kind: string; id: string }): string {
  if (g.kind === "q") {
    return decisionReviewState(g.id, "question").status === "open"
      ? "Open question"
      : "Decided question";
  }
  if (g.kind === "c") {
    return decisionReviewState(g.id, "conflict").status === "open"
      ? "Conflict between boards"
      : "Resolved conflict";
  }
  const s = suggStatus(g.id);
  return s ? "Suggestion · " + s : "Suggestion to triage";
}

function groupGo(g: { kind: string; id: string }): () => void {
  return g.kind === "s" ? () => rtGo("decisions") : () => rtShowDecision(g.id);
}

let layoutCache: ReturnType<
  ReturnType<typeof fmCore>["computeForceLayout"]
> | null = null;

export function gLayout() {
  if (!layoutCache) {
    layoutCache = fmCore().computeForceLayout(
      AREAS,
      feats,
      flowEdges(),
      decisionGroups(),
      screenGroups(),
    );
  }
  return layoutCache;
}

export function connectionsOf(id: string) {
  const L = gLayout();
  const core = fmCore();
  return core
    .featureConnections({
      featureId: id,
      flows: FLOWS as unknown as Parameters<
        typeof core.featureConnections
      >[0]["flows"],
      decisionGroups: L.dgroups as unknown as Parameters<
        typeof core.featureConnections
      >[0]["decisionGroups"],
      screenGroups: L.sgroups as unknown as Parameters<
        typeof core.featureConnections
      >[0]["screenGroups"],
      features: feats,
      linksByFeature: PM.feat,
      isFeature: isFeat,
    })
    .map((connection) => {
      if (connection.layer === "flows") {
        return {
          layer: "flows",
          t: connection.title,
          s:
            (connection.stepNumbers.length > 1 ? "Steps " : "Step ") +
            connection.stepNumbers.join(", ") +
            " of " +
            connection.totalSteps,
          ids: connection.relatedFeatureIds,
          go: () => rtShowFlow(connection.flowId, connection.firstStepNumber),
        };
      }
      if (connection.layer === "decisions") {
        return {
          layer: "decisions",
          t: connection.group.t,
          s: groupState(connection.group),
          ids: connection.relatedFeatureIds,
          go: groupGo(connection.group),
        };
      }
      if (connection.layer === "screens") {
        return {
          layer: "screens",
          t: connection.group.t,
          s: "Bound on the same board",
          ids: connection.relatedFeatureIds,
        };
      }
      const other = connection.otherFeatureId;
      const name =
        connection.direction === "incoming"
          ? connection.otherFeatureName
          : BYID[other]?.name || other;
      const relation =
        connection.kind === "needs"
          ? connection.direction === "incoming"
            ? "Needed by "
            : "Needs "
          : "Related to ";
      return {
        layer: "links",
        t: relation + name,
        s: "Your link",
        ids: [other],
        other,
      };
    });
}

export function formatWaitingOn(blockers: readonly string[]): string {
  return blockers
    .filter((k) => !fmCore().isBuiltKey(k))
    .map((k) => {
      const found = READY.find((y) => y.k === k);
      return found ? T(found.t) : k;
    })
    .join(", ");
}

export function mapPeekConnections(conns: ReturnType<typeof connectionsOf>) {
  return conns.map((x, idx) => ({
    key: `${x.layer}:${x.other || x.t}:${idx}`,
    layer: x.layer,
    title: x.t,
    subtitle: x.s,
    peers:
      x.ids.length && x.layer !== "links"
        ? x.ids.slice(0, 3).map((id) => ({
            id,
            name: BYID[id]?.name || id,
          }))
        : [],
    morePeers: x.ids.length > 3 && x.layer !== "links" ? x.ids.length - 3 : 0,
    otherId: x.other || null,
    onNavigate: x.go || null,
  }));
}

export function readyBucket(r: AppFeatureRow): string {
  return fmCore().readyBucket(blockersOf(r));
}

export function checkBucket(r: AppFeatureRow): string {
  return fmCore().checkBucket(PLATS.map((p) => checkOf(r.id, p.k)));
}

export function exportBaseline(wsv: {
  layout: string;
  layers: Record<string, boolean>;
  apos: unknown;
  mpos: unknown;
}) {
  return {
    features: feats.map((r) => ({
      id: r.id,
      name: r.name,
      area: r.area,
      phase: effPhase(r),
      status: r.status,
      design: r.design,
      condition: condOf(r),
      priority: prio(r),
      ready: readyKeys(r),
      lists: wsMember(r.id).filter((id) => id !== "smart:new"),
    })),
    lists: wsListsRaw()
      .filter((l) => l.id !== "smart:new")
      .map((l) => ({ id: l.id, kind: l.kind, ids: l.ids })),
    relations: {
      flows: flowEdges(),
      decisions: decisionGroups().map((g) => ({
        id: g.id,
        kind: g.kind,
        ids: g.ids,
      })),
      screens: screenGroups().map((g) => ({ id: g.id, ids: g.ids })),
      links: linkEdges(),
    },
    flows: FLOWS.map((f) => ({
      id: f.id,
      featureIds: f.featureIds,
      steps: f.steps.map((s) => ({
        n: s.n,
        title: s.title,
        features: s.features,
        state: s.state,
      })),
    })),
    variants: Object.keys(VAR)
      .sort()
      .map((id) => {
        const choice = choiceOf(id);
        return {
          id,
          names: variantsOf(id).map((v) => v.name),
          choice: {
            chosen: choice.chosen,
            rejected: choice.rejected,
            why: choice.why,
          },
        };
      }),
    filtered: visible().map((r) => r.id),
    workspace: {
      layout: wsv.layout,
      layers: wsv.layers,
      apos: wsv.apos,
      mpos: wsv.mpos,
    },
  };
}

export interface HealProposalInput {
  key: string;
  feature: string;
  proposalHash?: string;
  label: string;
  file: string;
  tag: string;
  to: string;
  score: number;
}

export function featureChips(ids?: readonly string[]) {
  const out: Array<{ id: string; name: string }> = [];
  for (const id of ids || []) {
    const r = BYID[id];
    if (r) out.push({ id, name: r.name });
  }
  return out;
}

export function projectHeals(raw: readonly HealProposalInput[]) {
  return raw.map((x) => {
    const accepted = PM.heal[x.key];
    const done = !!(
      accepted &&
      accepted.accepted &&
      accepted.feature === x.feature &&
      accepted.proposalHash === x.proposalHash
    );
    return {
      key: x.key,
      feature: x.feature,
      proposalHash: x.proposalHash || "",
      label: x.label,
      file: x.file,
      tag: x.tag,
      to: x.to,
      scorePercent: Math.round(x.score * 100),
      accepted: done,
      canAccept: PM.canWrite && /^[a-f0-9]{64}$/.test(x.proposalHash || ""),
    };
  });
}

export function initSelectors(): void {
  newsMemo = { key: null, val: null };
  listMemo = { k: "", v: null, m: null };
  layoutCache = null;

  registerFlows();
  if (hasFB) {
    FB!.configure({
      // The design data has the list's phase only, not the app check's or the one chosen in the map.
      phaseName: (listed, id) => {
        const k = BYID[id] ? effPhase(BYID[id]!) : listed;
        const title = PH[k]?.t || k;
        return k === "-" ? T(title) : title;
      },
      variantOf: choiceOf,
    });
  }

  FACETS = (
    [
      {
        k: "cond",
        t: "Workspace status",
        vals: WSGROUPS,
        get: (r: AppFeatureRow) => [wsGroup(r)],
      },
      {
        k: "phase",
        t: "Phase",
        vals: PHASES,
        get: (r: AppFeatureRow) => [effPhase(r)],
      },
      { k: "ready", t: "Ready to build", vals: READY, get: readyKeys },
      {
        k: "prio",
        t: "Priority",
        vals: PRIO,
        get: (r: AppFeatureRow) => [prio(r)],
      },
      {
        k: "status",
        t: "Status",
        vals: STATUS,
        get: (r: AppFeatureRow) => [r.status],
        dot: true,
      },
      {
        k: "design",
        t: "On the design",
        vals: DESIGN,
        get: (r: AppFeatureRow) => [r.design],
      },
      APPD
        ? {
            k: "app",
            t: "In the app",
            vals: progressShown(),
            get: (r: AppFeatureRow) => [progressOf(r)],
          }
        : null,
      { k: "flags", t: "Flags", vals: FLAGS, get: flagsOf },
      {
        k: "flow",
        t: "User flow",
        vals: FLOWS.map((fl) => ({ k: fl.id, t: fl.title })),
        get: (r: AppFeatureRow) => flowsOf(r.id).map((fl) => fl.id),
      },
      {
        k: "area",
        t: "Area",
        vals: AREAS.map((a) => ({ k: a, t: a })),
        get: (r: AppFeatureRow) => [r.area],
      },
      {
        k: "list",
        t: "In a list",
        get vals() {
          return wsLists().map((l) => ({ k: l.id, t: l.t }));
        },
        get: (r: AppFeatureRow) => wsMember(r.id),
      },
    ] as Array<FacetDefinition | null>
  ).filter((x): x is FacetDefinition => x !== null);

  FAC = dict();
  for (const f of FACETS) FAC[f.k] = f;

  const validatedFacets: Record<string, string[]> = {};
  for (const k of Object.keys(st.f) as Array<keyof PanelFilterState>) {
    const list = st.f[k] || [];
    validatedFacets[k] =
      k === "cond" || k === "list"
        ? list
        : list.filter((v) => !!FAC[k]?.vals.some((x) => x.k === v));
  }
  featureFilters.setFacets(validatedFacets);

  PRANK = dict();
  PRIO.forEach((p, i) => {
    PRANK[p.k] = p.k ? i : 99;
  });
  SORDER = dict();
  STATUS.forEach((s, i) => {
    SORDER[s.k] = i;
  });

  SORTS = {
    name: (r) => [r.name.toLowerCase()],
    area: (r) => [AREAS.indexOf(r.area), r.i],
    phase: (r) => [PHORD[effPhase(r)] ?? 998, r.i],
    status: (r) => [SORDER[r.status] ?? 99, r.i],
    design: (r) => [r.steps ? 0 : r.bound ? 1 : 2, -r.steps, -r.bound, r.i],
    prio: (r) => [PRANK[prio(r)] ?? 99, r.i],
  };

  GROUPS = {
    area: {
      of: (r) => r.area,
      order: () => AREAS,
      name: (k) => k,
      sub: () => "",
    },
    phase: {
      of: effPhase,
      order: () => PHASES.map((p) => p.k),
      name: (k) => PH[k]?.t || k,
      sub: (k) => PH[k]?.s || "",
    },
    status: {
      of: (r) => r.status,
      order: () => STATUS.map((s) => s.k),
      name: (k) => STAT[k]?.t || k,
      sub: (k) => STAT[k]?.s || "",
    },
    prio: {
      of: prio,
      order: () => PRIO.map((p) => p.k),
      name: (k) => priorityLabel(k, "Not set"),
      sub: () => "",
    },
  };
}
