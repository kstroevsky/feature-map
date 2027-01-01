// Project vocabularies, design catalogue, feature rows, flows, drift, evidence, and constants.
import type {
  FeatureBindApi,
  FeatureBindData,
} from "../../../../packages/design-preview/src/types";
import { progressKinds, type PageCode } from "./app-code";
import {
  additionId,
  byId,
  dict,
  localizeStaticShell,
  ownProp,
  slug,
  uniq,
} from "./dom";
import {
  fmCore,
  panelWindow,
  type AppFeatureRow,
  type PlanDecision,
  type PlanSuggestion,
  type PmDataInput,
  type ProjectConfig,
  type ProjectFeatureInput,
  type ResolvedFlow,
} from "./globals";

export interface AppCheckEntry {
  s?: string;
  h?: Array<[string, string, number, string, number]>;
  v?: {
    s?: string;
    f?: string[];
    n?: string;
    at?: string;
    by?: string;
    st?: "here" | "carried";
    c?: string;
  };
  e?: { s?: string; n?: string; by?: string; at?: string; w?: string };
  r?: string[];
  scr?: string[];
  w?: string[];
  /** The only branch that has it, when the main line does not. */
  o?: string;
  /** Then the main line's own state, unless it found nothing. */
  m?: string;
  /** The branches whose state differs from the main line's. */
  on?: Array<[branch: string, state: string]>;
}

export interface AppCheckData {
  by: Record<string, AppCheckEntry>;
  note?: { at?: string; placed?: number; root?: string };
}

export interface PlatformCheck {
  v: "works" | "differs" | "fails";
  build?: string;
  date?: string;
  note?: string;
  run?: string;
}

export interface FeatureEvidence {
  d: Array<[string, string | number, string]>;
  c: Array<[string, string | number, boolean?]>;
  b: Array<[string, string]>;
  r: string[];
}

export interface DriftProblem {
  id: string;
  kind: string;
  detail: string;
}

export interface VariantInfo {
  name: string;
  title: string;
  boards: string[];
  count: number;
  steps: number;
}

export interface VariantBundle {
  variants: VariantInfo[];
  chosen?: { chosen?: string; rejected?: string[]; why?: string };
}

export const VIEWS = [
  "features",
  "roadmap",
  "flows",
  "decisions",
  "boards",
  "reference",
] as const;

export const MODEH: Record<string, string> = {
  workspace: "ws",
  graph: "graph",
  overview: "map",
  table: "table",
};

export const HMODE: Record<string, string> = {
  ws: "workspace",
  graph: "graph",
  map: "overview",
  table: "table",
};

export const APPV = [
  { k: "ui", t: "Seen in the built app" },
  { k: "code", t: "In the app's code" },
  { k: "found", t: "Found in the app's code" },
  { k: "partial", t: "Partly in the app" },
  { k: "mention", t: "Possibly in the code" },
  { k: "missing", t: "Not in the app" },
  { k: "removed", t: "Removed from the app" },
  { k: "none", t: "Not found in the app" },
] as const;

/** How much of a feature the app has (see appProgressOf): the filter, the Overview and the strip share these words. */
export const PROGRESS = [
  {
    k: "built",
    t: "Built",
    s: "Seen in the running app, or confirmed by reading its code",
    sw: "good",
  },
  {
    k: "found",
    t: "Found in the code",
    s: "Its words are in the app's code; nobody has read that code yet",
    sw: "found",
  },
  {
    k: "branch",
    t: "Only on a branch",
    s: "Another branch of the code has it, the main one does not",
    sw: "branch",
  },
  {
    k: "partial",
    t: "Partly built",
    s: "The app has some of it",
    sw: "warn",
  },
  {
    k: "missing",
    t: "Not built",
    s: "Someone read the code: it is not there",
    sw: "bad",
  },
  {
    k: "unknown",
    t: "Not found yet",
    s: "The check did not find it and nobody has read the code: it may still be there",
    sw: "hollow",
  },
  {
    k: "removed",
    t: "Removed from the app",
    s: "The team took it out on purpose",
    sw: "faint",
  },
] as const;

export const CHECK_T: Record<string, { t: string; m: string }> = {
  works: { t: "works", m: "✓" },
  differs: { t: "differs", m: "≈" },
  fails: { t: "does not work", m: "✗" },
};

// Keyed by the core type, so a renamed or missing state does not compile.
const DESIGN_T: Record<AppFeatureRow["design"], string> = {
  walk: "Walkthrough",
  outlined: "Outlined only",
  unbound: "Not on the design",
  quality: "A quality, not a screen",
};
export const DESIGN = Object.entries(DESIGN_T).map(([k, t]) => ({ k, t }));

const LEFT_OUT_DESC =
  "Won't do, removed from the app, or no longer in the checklist";
const FLOW_DESC = "Consecutive steps of a user flow";

export const COND = [
  {
    k: "approved",
    t: "Approved",
    s: "You approved it: designed, decided and ready to hand over",
  },
  {
    k: "review",
    t: "Ready for approval",
    s: "Designed and decided, with nothing open: waiting for your approval",
  },
  {
    k: "decision",
    t: "Needs a decision",
    s: "An open question, a way to choose, a conflict or a suggestion waits for a call",
  },
  {
    k: "develop",
    t: "Needs more work",
    s: "Not designed yet: only described",
  },
  {
    k: "experimental",
    t: "Experimental",
    s: "Not in the plan yet: no phase and not found in the app, or marked experimental",
  },
  {
    k: "out",
    t: "Left out",
    s: LEFT_OUT_DESC,
  },
] as const;

export const CONDK: Record<string, (typeof COND)[number]> = Object.fromEntries(
  COND.map((c) => [c.k, c]),
);

export const LAYERS = [
  {
    k: "flows",
    t: "User flows",
    key: "f",
    s: FLOW_DESC,
  },
  {
    k: "decisions",
    t: "Shared decisions",
    key: "d",
    s: "Features one open question, conflict or suggestion touches",
  },
  {
    k: "screens",
    t: "Same screen",
    key: "w",
    s: "Features bound on the same board",
  },
  {
    k: "links",
    t: "Your links",
    key: "y",
    s: "Links you drew: one needs the other, or they are related",
  },
] as const;

export const BUNDLE_T: Record<string, string> = {
  flows: "in user flows",
  decisions: "through shared decisions",
  screens: "on the same screen",
  links: "your links",
};

export const WSTAT = [
  {
    k: "approved",
    t: "Approved",
    s: "Implementation-ready: designed, decided and in a phase",
  },
  {
    k: "decision",
    t: "Needs decision",
    s: "An open question, a conflict, a way to choose or a suggestion waits for a call",
  },
  {
    k: "refine",
    t: "Needs refinement",
    s: "Not designed yet, or its design changed under it",
  },
  {
    k: "experimental",
    t: "Experimental",
    s: "Not in a phase yet, or marked experimental",
  },
  {
    k: "out",
    t: "Left out",
    s: LEFT_OUT_DESC,
  },
] as const;

/** The same, with features that wait only for a suggestion told apart from those a question blocks. */
export const WSGROUPS = WSTAT.flatMap(
  (x): { k: string; t: string; s: string }[] =>
    x.k === "decision"
      ? [
          {
            ...x,
            s: "An open question, a conflict or a way to choose waits for a call",
          },
          {
            k: "ideas",
            t: "Ideas & updates",
            s: "Nothing blocks it; a suggestion about it waits for a call",
          },
        ]
      : [x.k === "approved" ? { ...x, t: "Ready or approved" } : x],
);

export const WSTK: Record<string, (typeof WSTAT)[number]> = Object.fromEntries(
  WSTAT.map((x) => [x.k, x]),
);

export const WREL = [
  { k: "flow", t: "Flow", s: FLOW_DESC, key: "1" },
  {
    k: "decision",
    t: "Decision",
    s: "Touched by the same open question, conflict or suggestion",
    key: "2",
  },
  { k: "screen", t: "Screen", s: "Bound on the same board", key: "3" },
  { k: "needs", t: "Needs", s: "Your link: one needs the other", key: "4" },
  { k: "related", t: "Related", s: "Your link: related", key: "5" },
] as const;

export const FLOW_ST = [
  { k: "proposed", t: "Proposed", clear: false },
  { k: "agreed", t: "Agreed", clear: false },
  { k: "changes", t: "Needs changes", clear: false },
] as const;

export const STATE_TEXT: Readonly<Record<"play" | "drawn" | "none", string>> = {
  play: "Plays on the design",
  drawn: "Drawn, not bound yet",
  none: "Not drawn",
};

export const IDEA_KINDS = [
  { k: "idea", t: "Idea" },
  { k: "question", t: "Question" },
  { k: "risk", t: "Risk" },
  { k: "criterion", t: "Acceptance criterion" },
] as const;

const DEFAULT_PRESETS = [
  {
    t: "Acceptance criteria",
    kind: "criterion",
    q: "Draft acceptance criteria for this feature: short, testable statements a developer and a tester can check.",
  },
  {
    t: "What could go wrong",
    kind: "risk",
    q: "List what could go wrong with this feature for the people who use it, including privacy and trust risks, and how the design could prevent each.",
  },
  {
    t: "Questions before build",
    kind: "question",
    q: "List the open questions a product manager should answer before this feature goes to build.",
  },
  {
    t: "Smallest version",
    kind: "idea",
    q: "Describe the smallest version of this feature worth shipping in its phase, and what to leave for later.",
  },
] as const;

export const VARIANT_PRESET = {
  t: "Compare the ways it is drawn",
  kind: "idea",
  q: "This feature is drawn more than one way (listed above). Compare them against the product rules and the people who use it: which would you build, and what would you take from the others?",
} as const;

export let PROJECT!: ProjectConfig;
export let D!: ProjectFeatureInput[];
export let P!: PmDataInput;
export let FB: FeatureBindApi | undefined;
export let FBD: (FeatureBindData & Record<string, unknown>) | undefined;
export let hasFB!: boolean;
export let APPD!: AppCheckData | null;
export let SELF_URL!: string;
export let LINKS!: Record<string, string>;
export let STORE_KEY!: string;
export let PHASES!: Array<{ k: string; t: string; s?: string; short?: string }>;
export let PH!: Record<
  string,
  { k: string; t: string; s?: string; short?: string }
>;
export let CURRENT!: string;
export let PHORD!: Record<string, number>;
export let WORDS!: Record<string, string>;
export let STATUS!: Array<{ k: string; t: string; s?: string }>;
export let STAT!: Record<string, { k: string; t: string; s?: string }>;
export let PRIO!: Array<{ k: string; t: string; exclude?: boolean }>;
export let PRI!: Record<string, { k: string; t: string; exclude?: boolean }>;
export let PLATS!: Array<{ k: string; t: string }>;
export let CHECKS!: Record<string, Record<string, PlatformCheck>>;
export let ISSUES!: Record<
  string,
  Array<{
    id?: string;
    number?: number | string;
    title: string;
    state: string;
    url?: string;
  }>
>;
export let PARITY!: Record<
  string,
  { state?: string; note?: string; orig?: string; ref?: string }
>;
export let READY_TEXT!: string;
export let TIERS!: string[];
export let FLAGS!: Array<{ k: string; t: string }>;
export let READY!: Array<{ k: string; t: string; s?: string }>;
export let SUG!: PlanSuggestion[];
export let DEC!: PlanDecision[];
export let CONF!: PlanDecision[];
export let BOARDS!: Array<{
  id: string;
  title: string;
  tier?: string;
  use?: string;
  url?: string;
  screens?: string[];
  canvas?: string;
  files?: string[];
}>;
/** The ids of the boards that a drawn file of a canvas stands on. */
export let boardsOf!: (canvasId: string, file: string) => readonly string[];
export let BMAP!: Record<
  string,
  {
    id: string;
    title: string;
    tier?: string;
    use?: string;
    url?: string;
    screens?: string[];
    canvas?: string;
    files?: string[];
  }
>;
let SCREENS!: Record<string, { board?: string; label?: string }>;
export let AREAS!: string[];
export let feats!: AppFeatureRow[];
let adds!: AppFeatureRow[];
export let ALL!: AppFeatureRow[];
export let BYID!: Record<string, AppFeatureRow>;
export let DRIFT!: Record<string, DriftProblem[]>;
export let GONE!: Record<string, string[]>;
export let VAR!: Record<string, VariantBundle>;
export let EVID!: Record<string, FeatureEvidence>;
export let FLOWS!: ResolvedFlow[];
export let FLOWBY!: Record<string, ResolvedFlow>;
export let NEWS_LOG!: Array<{
  at: string;
  kind?: string;
  [k: string]: unknown;
}>;
export let NEWEST!: string;
export let IK!: Record<string, { k: string; t: string }>;
export let RULES_TEXT!: string[];
export let PRESETS!: ReadonlyArray<{ t: string; kind: string; q: string }>;

export function seqBound(ids: readonly string[]): void {
  if (hasFB && FB) FB.sequence(ids.filter((id) => !!BYID[id]?.bound));
}

export function openDesign(id: string): void {
  FB?.open(id);
}

export function appRec(r: { id: string }): AppCheckEntry | null {
  return APPD ? ownProp(APPD.by, r.id) || null : null;
}

export function appState(r: { id: string }): string | null | undefined {
  return fmCore().resolveAppFeatureState(appRec(r), !!APPD);
}

export function appFacts(r: { id: string }) {
  const rec = appRec(r);
  return { state: appState(r), checked: !!rec?.v, onBranch: !!rec?.o };
}

/** What the app check says about one feature, in words: a match by words alone does not read as code it has. */
export function appShown(r: { id: string }): (typeof APPV)[number] {
  const { state, checked } = appFacts(r);
  const k = state === "code" && !checked ? "found" : state;
  return APPV.find((x) => x.k === k) || APPV[APPV.length - 1]!;
}

/** The code the page was read from; null when the map cannot say. */
export function pageCode(): PageCode | null {
  return ((hasFB && FBD?.code) || null) as PageCode | null;
}

/** The kinds of progress this page has. */
export function progressShown() {
  return progressKinds(PROGRESS, APPD?.by || {});
}

export function progressOf(r: { id: string }): string {
  return fmCore().appProgressOf(appFacts(r));
}

export function checkOf(id: string, key: string): PlatformCheck | null {
  return CHECKS[id]?.[key] || null;
}

export function checkLine(p: { t: string }, c: PlatformCheck | null): string {
  return (
    p.t +
    ": " +
    (c
      ? (CHECK_T[c.v]?.t || c.v) +
        (c.build ? " · build " + c.build : "") +
        (c.date ? " · " + c.date : "") +
        (c.note ? " · " + c.note : "")
      : "not checked yet")
  );
}

export function phShort(k: string): string {
  const p = PH[k];
  if (k === "-") return "—";
  if (!p) return k;
  return p.short || (/^\d+$/.test(k) ? "P" + k : p.t);
}

export function phCls(k: string): string {
  return "ph" + (String(k) === String(CURRENT) ? " p1" : "");
}

export function phaseTitle(k: string): string {
  return k === "-" ? "not phased" : PH[k] ? PH[k]!.t : "phase " + k;
}

export function boardName(id: string): string {
  return BMAP[id] ? BMAP[id]!.title : id;
}

export function boardTitleOf(key: string): string {
  const p = key.split("/");
  const canvas =
    hasFB && FBD ? FBD.canvases.find((x) => x.id === p[0]) : undefined;
  const file = p.slice(1).join("/");
  const b = canvas?.boards.find((x) => x.file === file);
  return b ? b.title : key;
}

export function evBoardName(canvasId: string, file: string): string {
  const canvas =
    hasFB && FBD ? FBD.canvases.find((x) => x.id === canvasId) : undefined;
  const b = canvas?.boards.find((x) => x.file === file);
  return b ? b.title.split(" (")[0]! : file.replace(/(\.dc)?\.html?$/i, "");
}

export function flowsOf(id: string): ResolvedFlow[] {
  return fmCore().flowsOf(
    FLOWS as unknown as Parameters<ReturnType<typeof fmCore>["flowsOf"]>[0],
    id,
  ) as unknown as ResolvedFlow[];
}

export function initProjectData(): void {
  const core = fmCore();
  PROJECT = panelWindow.PROJECT || {};
  D = panelWindow.FEATURE_ROWS || [];
  P = panelWindow.PM_DATA || {};
  FB = panelWindow.FeatureBind;
  FBD = panelWindow.FEATURE_BIND;

  const sugNoteEl = byId("sugNote");
  if (sugNoteEl && PROJECT.suggestionsNote) {
    sugNoteEl.textContent = " " + PROJECT.suggestionsNote;
  }

  hasFB = !!(FB && FBD);
  if (hasFB && FB && FBD) FB.init(FBD);

  const rawApp = FBD?.app as AppCheckData | undefined;
  APPD = rawApp && rawApp.by ? rawApp : null;

  SELF_URL = PROJECT.url || "";
  LINKS = P.links || {};
  STORE_KEY =
    PROJECT.storeKey || "fmap-ui-" + slug(PROJECT.name || "project") + "-v2";

  const VOCAB = core.resolveProjectVocabularies(
    PROJECT as Parameters<typeof core.resolveProjectVocabularies>[0],
  );
  PHASES = VOCAB.phases;
  PH = VOCAB.phaseByKey;
  CURRENT = VOCAB.currentPhase;
  PHORD = VOCAB.phaseOrder;
  WORDS = VOCAB.words as Record<string, string>;

  document.querySelectorAll<HTMLElement>("[data-word]").forEach((node) => {
    const key = node.dataset.word;
    if (key && WORDS[key]) node.textContent = WORDS[key];
  });
  localizeStaticShell();

  STATUS = VOCAB.statuses;
  STAT = VOCAB.statusByKey;
  PRIO = VOCAB.priorities;
  PRI = VOCAB.priorityByKey;
  PLATS = VOCAB.platforms;
  const checksRaw = FBD?.checks as
    | { status?: Record<string, Record<string, PlatformCheck>> }
    | undefined;
  CHECKS = (hasFB && checksRaw?.status) || {};
  READY_TEXT = VOCAB.readyText;
  ISSUES = (hasFB && (FBD?.issues as typeof ISSUES)) || {};
  PARITY = (hasFB && (FBD?.parity as typeof PARITY)) || {};
  TIERS = VOCAB.tiers;

  FLAGS = [
    { k: "new", t: "New since your last visit" },
    { k: "draft", t: "Drafted by Claude, not confirmed" },
    { k: "fails", t: "Does not work on a platform" },
    { k: "issues", t: "Has open issues" },
    { k: "different", t: "Intentionally different from the original" },
    { k: "retired", t: "No longer in the checklist" },
    { k: "inferred", t: "Inferred phase" },
    { k: "gap", t: WORDS.gap || "Gap" },
    { k: "note", t: "Your note" },
    { k: "moved", t: "Moved by you" },
    { k: "drift", t: "Design changed" },
    { k: "outdated", t: "Approval outdated" },
    { k: "variants", t: "Drawn more than one way" },
  ];

  READY = [
    {
      k: "ready",
      t: READY_TEXT.charAt(0).toUpperCase() + READY_TEXT.slice(1),
      s:
        "Has a phase and a priority, is designed" +
        (PLATS.length ? ", works on every platform" : "") +
        ", and nothing waits for a call",
    },
    { k: "noprio", t: "No priority" },
    { k: "undesigned", t: "Not designed" },
    { k: "open", t: "Open question" },
    { k: "variant", t: "Way to choose" },
    { k: "untriaged", t: "Suggestion to triage" },
    { k: "unplaced", t: "No phase" },
    ...(PLATS.length
      ? [{ k: "unverified", t: "Not working everywhere yet" }]
      : []),
    ...(APPD
      ? [
          { k: "built", t: "Already in the app" },
          ...progressShown().filter((x) => x.k === "found" || x.k === "branch"),
        ]
      : []),
  ];

  SUG = core.withFeatureLists(
    P.suggestions as Parameters<typeof core.withFeatureLists>[0],
  ) as unknown as PlanSuggestion[];
  DEC = core.withFeatureLists(
    P.decisions as Parameters<typeof core.withFeatureLists>[0],
  ) as unknown as PlanDecision[];
  CONF = core.withFeatureLists(
    P.conflicts as Parameters<typeof core.withFeatureLists>[0],
  ) as unknown as PlanDecision[];

  const canvases = (hasFB && FBD ? FBD.canvases : []) as Parameters<
    typeof core.buildDesignCatalogue
  >[0]["canvases"];
  const DESIGN_CATALOGUE = core.buildDesignCatalogue({
    projectBoards: (P.boards || []) as NonNullable<
      Parameters<typeof core.buildDesignCatalogue>[0]["projectBoards"]
    >,
    canvases,
    designScreens: ((hasFB && FBD?.screens) || []) as NonNullable<
      Parameters<typeof core.buildDesignCatalogue>[0]["designScreens"]
    >,
    projectScreens: (P.screens || {}) as NonNullable<
      Parameters<typeof core.buildDesignCatalogue>[0]["projectScreens"]
    >,
    slug,
  });
  BOARDS = DESIGN_CATALOGUE.boards as typeof BOARDS;
  BMAP = DESIGN_CATALOGUE.boardById as typeof BMAP;
  SCREENS = DESIGN_CATALOGUE.screens as typeof SCREENS;
  boardsOf = DESIGN_CATALOGUE.boardsOf;

  const resolveSources = core.createFeatureSourceResolver({
    boards: DESIGN_CATALOGUE.boards,
    screens: DESIGN_CATALOGUE.screens,
    sourceAliases: PROJECT.sourceAliases,
    sourcePatterns: PROJECT.sourcePatterns,
    docs: P.docs,
  } as unknown as Parameters<typeof core.createFeatureSourceResolver>[0]);

  AREAS = uniq(D.map((r) => r.area));
  const CLICKABLE = PROJECT.clickablePattern
    ? new RegExp(PROJECT.clickablePattern, "i")
    : null;
  const DERIVE_DESIGN_FROM_BINDINGS =
    VOCAB.designStatus === "bindings" && hasFB;

  const statusSource = (id: string, st: string) => {
    const where = core.bindingStatusSource(
      (FBD?.bindings?.[id] || []) as Parameters<
        typeof core.bindingStatusSource
      >[0],
      canvases,
      st,
    );
    return st === "live"
      ? (WORDS.liveSource || "Live") + " (" + where + ")"
      : st === "clickable"
        ? "a walkthrough on " + where
        : "elements outlined on " + where;
  };
  const liveBound = (id: string) =>
    core.hasLiveBinding(
      (FBD?.bindings?.[id] || []) as Parameters<typeof core.hasLiveBinding>[0],
      canvases,
    );

  const bindingsByFeature = dict<{
    bound: number;
    steps: number;
    bindings: unknown[];
  }>();
  for (const r of D) {
    const id = r.id || slug(r.name);
    bindingsByFeature[id] = {
      bound: hasFB && FB ? FB.count(id) : 0,
      steps: hasFB && FB ? FB.steps(id) : 0,
      bindings: (hasFB && FBD?.bindings?.[id]) || [],
    };
  }

  feats = core.buildFeatureRows({
    rows: D as Parameters<typeof core.buildFeatureRows>[0]["rows"],
    slug,
    resolveSources,
    boards: DESIGN_CATALOGUE.boards as unknown as Parameters<
      typeof core.buildFeatureRows
    >[0]["boards"],
    boardsOf,
    bindingsByFeature: bindingsByFeature as Parameters<
      typeof core.buildFeatureRows
    >[0]["bindingsByFeature"],
    suggestions: SUG as unknown as Parameters<
      typeof core.buildFeatureRows
    >[0]["suggestions"],
    decisions: DEC as unknown as Parameters<
      typeof core.buildFeatureRows
    >[0]["decisions"],
    conflicts: CONF as unknown as Parameters<
      typeof core.buildFeatureRows
    >[0]["conflicts"],
  }) as unknown as AppFeatureRow[];

  for (const f of feats) {
    const resolvedStatus = core.resolveFeatureDesignStatus({
      listedStatus: f.status,
      clickableNote: !!(
        f.status === "drawn" &&
        CLICKABLE &&
        CLICKABLE.test(f.pnote)
      ),
      deriveFromBindings: DERIVE_DESIGN_FROM_BINDINGS,
      bindingFacts: {
        steps: f.steps,
        bound: f.bound,
        liveBound: !!(
          DERIVE_DESIGN_FROM_BINDINGS &&
          f.steps &&
          STAT.live &&
          liveBound(f.id)
        ),
      },
      statusOrder: VOCAB.statusOrder,
      gapFromNotes: !!PROJECT.gapFromNotes,
      hasNote: !!f.pnote,
    });
    f.status = resolvedStatus.status;
    f.gap = resolvedStatus.gap;
    if (resolvedStatus.provenance) {
      const source = statusSource(f.id, resolvedStatus.provenance.status);
      f.statusFrom =
        resolvedStatus.provenance.kind === "derived"
          ? source
          : "the feature list, and the designs agree (" + source + ")";
    }
  }

  const listed = dict<number>();
  for (const f of feats) listed[f.id] = listed[f.name] = 1;

  // An addition is in the list under the id the fold gives it, or, from an earlier fold, under its name.
  adds = SUG.filter(
    (s) => s.kind === "add" && !listed[additionId(s)] && !listed[s.title],
  ).map((s, k) => {
    if (s.area && !AREAS.includes(s.area)) AREAS.push(s.area);
    return {
      kind: "add",
      i: 1000 + k,
      id: s.id,
      area: s.area || "",
      name: s.title,
      desc: s.proposal || "",
      phase: s.phase != null && s.phase !== "" ? String(s.phase) : "-",
      inf: false,
      proto: "none",
      pnote: "",
      src: "",
      status: "none",
      gap: false,
      srcs: [],
      boardIds: [],
      bound: 0,
      steps: 0,
      design: "unbound",
      sugg: [s],
      decs: [],
      confs: [],
      s,
    };
  });

  ALL = feats.concat(adds);
  BYID = dict();
  for (const r of ALL) BYID[r.id] = r;

  DRIFT = dict();
  const problems = (hasFB && (FBD?.problems as DriftProblem[])) || [];
  for (const pr of problems) {
    if (pr.kind !== "broken" && pr.kind !== "shifted") continue;
    for (const id of core.featureIdsFromReference(String(pr.id))) {
      if (id) (DRIFT[id] ||= []).push(pr);
    }
  }

  GONE = dict();
  const variantsGone =
    (hasFB && (FBD?.variantsGone as Array<{ id: string; variant: string }>)) ||
    [];
  for (const x of variantsGone) {
    (GONE[x.id] ||= []).push(x.variant);
  }

  VAR = (hasFB && (FBD?.variants as Record<string, VariantBundle>)) || {};
  EVID = (hasFB && (FBD?.evidence as Record<string, FeatureEvidence>)) || {};

  FLOWS = core.resolveFlows(
    core.withStepFeatureLists(
      P.flows as Parameters<typeof core.withStepFeatureLists>[0],
    ) as unknown as Parameters<typeof core.resolveFlows>[0],
    SCREENS as Parameters<typeof core.resolveFlows>[1],
    (id) => !!BYID[id],
    hasFB && FBD ? FBD.bindings : null,
    (board) => !!BMAP[board],
  ) as unknown as ResolvedFlow[];

  FLOWBY = dict();
  for (const fl of FLOWS) FLOWBY[fl.id] = fl;

  NEWS_LOG =
    (hasFB && (FBD?.news as Array<{ at: string; [k: string]: unknown }>)) || [];
  NEWEST = NEWS_LOG.length ? NEWS_LOG[NEWS_LOG.length - 1]!.at : "";

  IK = { sent: { k: "sent", t: "Sent request" } };
  for (const item of IDEA_KINDS) IK[item.k] = item;

  RULES_TEXT = PROJECT.rules || [];
  PRESETS = PROJECT.presets || DEFAULT_PRESETS;
}
