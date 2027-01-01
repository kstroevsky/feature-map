// Strictly typed browser-global runtime contracts and shared application state types.
import type * as CoreExports from "../../../../packages/core/src/index";
import type {
  FeatureBindApi,
  FeatureBindData,
} from "../../../../packages/design-preview/src/types";
import type {
  AgentTaskPort,
  CommentsPort,
  DatabasePort,
  IdentityPort,
  InferencePort,
  PageHost,
} from "../ports/page-host";
import type * as ArtifactIslands from "../entries/artifact";
import type { FMStateApi } from "../state/entry";

type FeatureDesign = CoreExports.FeatureDesign;

export type FMCoreApi = typeof CoreExports;
export type FeatureMapIslandsApi = typeof ArtifactIslands;

export interface FMHostApi {
  detect: () => PageHost | null;
  fromServices: (services: Record<string, unknown>) => PageHost;
}

export interface ProjectConfig {
  name?: string;
  summary?: string;
  url?: string;
  logo?: string;
  storeKey?: string;
  language?: string;
  suggestionsNote?: string;
  clickablePattern?: string;
  gapFromNotes?: boolean;
  designStatus?: string;
  currentPhase?: string;
  readyText?: string;
  tiers?: string[];
  phases?: Array<{ k: string; t: string; s?: string; short?: string }>;
  statuses?: Array<{ k: string; t: string; s?: string }>;
  priorities?: Array<{ k: string; t: string; exclude?: boolean }>;
  platforms?: Array<{ k: string; t: string }>;
  words?: Record<string, string>;
  sourceAliases?: Record<string, string>;
  sourcePatterns?: Array<{ pattern: string; label?: string; board?: string }>;
  rules?: string[];
  askRules?: string;
  presets?: Array<{ t: string; kind: string; q: string }>;
}

export interface ProjectFeatureInput {
  id?: string;
  area: string;
  name: string;
  desc?: string;
  phase?: string | number;
  inf?: boolean;
  proto?: string;
  pnote?: string;
  src?: string;
  status?: string;
  quality?: boolean;
  retired?: boolean | string;
  codes?: string[];
}

export interface PlanSuggestion {
  id: string;
  kind: string;
  title: string;
  area?: string;
  phase?: string | number;
  problem?: string;
  proposal?: string;
  proposedBy?: string;
  taskId?: string;
  features: string[];
  /** What the source already settles, until the product manager says otherwise, and where that is written. */
  outcome?: string;
  outcomeFrom?: string;
}

export interface PlanDecision {
  id: string;
  outcome?: string;
  outcomeFrom?: string;
  /** The answer a settled question already has. */
  answer?: string;
  question?: string;
  title?: string;
  assumption?: string;
  /** The answer the plan recommends. */
  default?: string;
  why?: string;
  quote?: string;
  where?: string;
  resolution?: string;
  recommendation?: string;
  decision?: string;
  suggestion?: string;
  features: string[];
}

export interface PlanFlowStep {
  n: number;
  title: string;
  does?: string;
  screen: string;
  screenName: string;
  board: string;
  features: string[];
  refs: Array<{ id: string; recs: unknown[] }>;
  state: "play" | "drawn" | "none";
  gap: string;
}

export interface ResolvedFlow {
  id: string;
  title: string;
  persona: string;
  goal: string;
  related: string[];
  steps: PlanFlowStep[];
  parts: number;
  featureIds: string[];
  playable?: boolean;
}

export interface PmDataInput {
  links?: Record<string, string>;
  boards?: unknown[];
  screens?: Record<string, unknown>;
  docs?: Record<string, { title: string; path?: string; url?: string }>;
  suggestions?: unknown[];
  decisions?: unknown[];
  conflicts?: unknown[];
  flows?: unknown[];
}

export interface FeatureSourceRef {
  board?: string;
  doc?: string;
  code?: string;
  label?: string;
  raw?: string;
}

export interface AppFeatureRow {
  kind: "feature" | "add";
  i: number;
  id: string;
  area: string;
  name: string;
  desc: string;
  phase: string;
  phaseFrom?: string;
  inf: boolean;
  proto: string;
  pnote: string;
  src: string;
  status: string;
  statusFrom?: string;
  gap: boolean;
  quality?: boolean;
  retired?: boolean | string;
  codes?: string[];
  srcs: FeatureSourceRef[];
  boardIds: string[];
  bound: number;
  steps: number;
  design: FeatureDesign;
  sugg: PlanSuggestion[];
  decs: PlanDecision[];
  confs: PlanDecision[];
  s?: PlanSuggestion;
}

export interface PmFeatureDoc {
  priority?: string;
  phase?: string;
  note?: string;
  cond?: string;
  approvedAt?: string | null;
  rank?: number | null;
  links?: Array<{ to: string; kind: string }>;
  confirmed?: boolean;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmSuggestionDoc {
  status?: string;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmDecisionDoc {
  status?: string;
  text?: string;
  note?: string;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmFlowDoc {
  status?: string;
  note?: string;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmIdeaDoc {
  f: string;
  kind: string;
  text: string;
  done?: boolean;
  created?: string;
  deleted?: boolean;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmHealDoc {
  accepted?: boolean;
  feature?: string;
  proposalHash?: string;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmVariantDoc {
  chosen?: string;
  rejected?: string[];
  why?: string;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmListDoc {
  title?: string;
  ids?: string[];
  deleted?: boolean;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmTaskDoc {
  id?: string;
  featureIds?: string[];
  instruction?: string;
  context?: Record<string, unknown>;
  status?: string;
  assignee?: string;
  result?: {
    summary?: string;
    details?: string;
    proposalIds?: string[];
  };
  error?: string;
  createdAt?: string;
  updatedAt?: string;
  dispatchedAt?: string;
  by?: string | null;
  at?: string;
  operationId?: string;
}

export interface PmState {
  mode: string;
  canWrite: boolean;
  uid: string | null;
  db: DatabasePort | null;
  user: IdentityPort | null;
  feat: Record<string, PmFeatureDoc>;
  sugg: Record<string, PmSuggestionDoc>;
  dec: Record<string, PmDecisionDoc>;
  flow: Record<string, PmFlowDoc>;
  task: Record<string, PmTaskDoc>;
  idea: Record<string, PmIdeaDoc>;
  heal: Record<string, PmHealDoc>;
  vari: Record<string, PmVariantDoc>;
  list: Record<string, PmListDoc>;
  sample: InferencePort | null;
  comments: CommentsPort | null;
  agentTasks: AgentTaskPort | null;
  names: Record<string, string>;
  loaded: Record<string, boolean>;
  pending: number;
  ver: number;
}

export interface PanelFilterState {
  [key: string]: string[];
  cond: string[];
  phase: string[];
  ready: string[];
  area: string[];
  status: string[];
  design: string[];
  app: string[];
  prio: string[];
  flags: string[];
  flow: string[];
  list: string[];
}

export interface PanelState {
  view: string;
  mode: string;
  ovColor: string;
  ovNames: boolean;
  ovPick: string | null;
  only: { t: string; ids: string[] } | null;
  layers: Record<string, boolean>;
  flowsOff: Record<string, boolean>;
  qOpen: boolean;
  gsel: string[];
  peek: string;
  gpop: string;
  listNew: boolean;
  popFocus: string;
  listDel: string;
  qDrag: string;
  linkKind: string;
  f: PanelFilterState;
  source: string;
  q: string;
  sugg: boolean;
  group: string;
  sort: string;
  dir: number;
  collapsed: Record<string, boolean>;
  sel: string;
  drawer: string;
  drTab: string;
  flow: string;
  flowStep: string | number;
  nav: string[];
  sugFilter: string;
  rphase: string;
  fold: Record<string, number>;
  openTA: Record<string, boolean>;
  allEls: Record<string, boolean>;
  actAll: boolean;
  ws: Record<string, unknown>;
  rendered?: boolean;
}

export interface SeenState {
  base: string;
  entryBase: string;
  shown: string;
  active: number;
}

export interface PanelWindow extends Window {
  PROJECT?: ProjectConfig;
  FEATURE_ROWS?: ProjectFeatureInput[];
  PM_DATA?: PmDataInput;
  FEATURE_BIND?: FeatureBindData & Record<string, unknown>;
  FeatureBind?: FeatureBindApi;
  FMCore: FMCoreApi;
  FMHost: FMHostApi;
  FMState: FMStateApi;
  FeatureMapIslands?: FeatureMapIslandsApi;
  FeatureMapI18n?: { tr?: (value: string) => string };
  FeatureMapPanel?: Record<string, unknown>;
}

declare global {
  interface Window {
    FeatureMapPanel?: Record<string, unknown>;
  }
}

export const panelWindow = window as unknown as PanelWindow;

// Dynamic global lookups preserve runtime monkey-patching used by delegation tests (C6).
export const fmCore = (): FMCoreApi => panelWindow.FMCore;
export const fmState = (): FMStateApi => panelWindow.FMState;
