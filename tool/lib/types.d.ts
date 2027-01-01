export type CanvasKind = "dc" | "html" | "images";

export type RuleStatus = "broken" | "shifted" | "ok";

export interface FeatureToken {
  id: string;
  step: number | null;
  variant?: string;
}

export interface HtmlNode {
  tag: string;
  start: number;
  openEnd: number;
  closeStart?: number;
  end?: number;
  attrsSrc: string;
  children: HtmlNode[];
  parent: HtmlNode | null;
}

export type HtmlAttributes = Record<string, string>;

export interface FindLocator {
  tag: string;
  nth?: number;
  of?: number;
  text?: string;
  textStarts?: string;
  attr?: string;
}

export interface HtmlBindingRule {
  canvas?: string;
  file?: string;
  find: FindLocator;
  feature: string;
  label?: string;
  note?: string;
  do?: string;
  view?: string;
}

export interface ScriptBindingRule {
  canvas?: string;
  file?: string;
  after: string;
  insert: string;
}

export interface StoredHtmlBindingRule extends HtmlBindingRule {
  canvas: string;
  file: string;
}

export interface StoredScriptBindingRule extends ScriptBindingRule {
  canvas: string;
  file: string;
}

/** A rule that finds its element by the text it shows once the board has rendered: for controls a script draws. */
export interface LiveBindingRule {
  canvas: string;
  file: string;
  live: { text: string; tag?: string };
  feature: string;
  label?: string;
  note?: string;
  do?: string;
  view?: string;
}

export type BindingRule =
  | StoredHtmlBindingRule
  | StoredScriptBindingRule
  | LiveBindingRule;
export type ExtractedBindingRule = HtmlBindingRule | ScriptBindingRule;

export interface RuleApplyReport<
  TRule extends ExtractedBindingRule = ExtractedBindingRule,
> {
  rule: TRule;
  status: RuleStatus;
  found: number;
}

export interface HtmlRuleApplyResult {
  out: string;
  report: RuleApplyReport<HtmlBindingRule>[];
}

export interface ScriptRuleApplyResult {
  out: string;
  report: RuleApplyReport<ScriptBindingRule>[];
}

export interface DriftEntry {
  canvas: string;
  file: string;
  status: RuleStatus;
  found: number;
  orphan?: boolean;
  feature: string;
  label?: string;
}

export interface FeatureSourceConfig {
  file: string;
  global?: string;
  columns?: Record<string, number>;
}

export interface WorkspacePathConfig {
  __dir: string;
}

export interface ProjectFileConfig extends WorkspacePathConfig {
  project?: string;
}

export interface FeatureWorkspaceConfig extends WorkspacePathConfig {
  features: FeatureSourceConfig;
}

export interface ProjectPhase {
  k: string;
  short?: string;
  t?: string;
}

export interface ProjectStatus {
  k: string;
  t?: string;
}

export interface ProjectPlatform {
  k: string;
  t?: string;
  match?: string;
}

export interface ProjectSettings {
  name?: string;
  url?: string;
  logo?: string;
  boardsIntro?: string;
  language?: string;
  phases?: ProjectPhase[];
  statuses?: ProjectStatus[];
  platforms?: ProjectPlatform[];
  pmFeatures?: Record<string, { phase?: string | number }>;
  pmSuggestions?: Record<string, { status?: string }>;
}

export interface PlanSuggestion {
  id: string;
  kind: string;
  title: string;
  area?: string;
  phase?: string | number;
  features?: string[];
  problem?: string;
  proposal?: string;
}

export interface PlanDecision {
  default?: string;
  id: string;
  question: string;
  features?: string[];
}

export interface PlanConflict {
  resolution?: string;
  id: string;
  title: string;
  features?: string[];
}

export interface PlanFlowStep {
  title?: string;
  screen?: string;
  features?: string[];
  play?: string[];
}

export interface PlanFlow {
  id: string;
  steps?: PlanFlowStep[];
}

export interface PlanBoard {
  id: string;
  screens?: string[];
}

export interface PlanData {
  [key: string]: unknown;
  screens?: Record<string, unknown>;
  suggestions?: PlanSuggestion[];
  decisions?: PlanDecision[];
  conflicts?: PlanConflict[];
  flows?: PlanFlow[];
  boards?: PlanBoard[];
}

export interface BoardViewConfig {
  id: string;
  title?: string;
  click: string;
}

export interface BoardConfig {
  file: string;
  title?: string;
  w?: number;
  h?: number;
  live?: boolean;
  open?: { click?: string };
  views?: BoardViewConfig[];
}

export interface CanvasConfig {
  id: string;
  dir: string;
  title?: string;
  url?: string;
  kind?: CanvasKind;
  canvas?: string;
  artifact?: { root?: string };
  boards?: Array<string | BoardConfig>;
  clearStorage?: string[];
  runtime?: string;
  runtimeFrom?: string;
  images?: string;
  regions?: string;
  marks?: CanvasMarksConfig;
}

export interface WorkspaceConfig extends FeatureWorkspaceConfig {
  __file: string;
  /** For the page of a map that is about to move: where a file, or a folder, will be. */
  __moved?: (file: string) => string;
  layout?: number;
  canvases?: CanvasConfig[];
  rules?: string;
  historyDir?: string;
  project?: string;
  reference?: string;
  plan?: string;
  pmData?: string;
  heal?: string;
  snapshot?: string;
  changelog?: string;
  syncFile?: string;
  cache?: string;
  checks?: string;
  issues?: string;
  runtimeDir?: string;
  page?: string;
  out?: string;
  views?: boolean;
  /** Other designs of the product that do not belong on the map, and why. */
  skipDesigns?: Array<{ url: string; why: string }>;
  import?: {
    checklist?: string;
    runs?: string;
    tests?: Array<{ path: string; platform: string }>;
    issues?: boolean;
    parity?: string;
    evidence?: false | { root?: string };
    app?: {
      code: string[];
      ui?: string[];
      phase?: string;
      exclude?: string[];
      ref?: string;
      branches?: string[];
      skipRefs?: string[];
    };
    areas?: AreaOptions;
  };
}

/** How a checklist's headings become areas, and the limits the areas check advises by. */
export interface AreaOptions {
  /** 2: the `##` section; leave out for the nearest heading (`##` to `####`). */
  level?: 2;
  /** A heading (a section or a sub-section) → the area its items go to. */
  map?: Record<string, string>;
  /** Sections of changes to other parts (a changelog): their items go to the area most of their code family is in. */
  deltas?: string[];
  /** One item to an area, by its code. */
  move?: Record<string, string>;
  /** The areas check advises past this many areas (default 15) and below this many features in one (default 4). */
  max?: number;
  min?: number;
}

export interface FeatureSourceRecord {
  [key: string]: unknown;
}

export type FeatureSourceRow = FeatureSourceRecord | unknown[];

export interface FeatureRecord {
  i: number;
  id: string;
  name: string;
  area: string;
  phase: string;
  desc: string;
  inferred: boolean;
  status: string;
  note: string;
  src: string;
  quality: boolean;
  retired?: string;
}

export interface ImageRegion {
  id: string;
  label?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImageRegionSpec {
  title?: string;
  w?: number;
  h?: number;
  regions?: ImageRegion[];
}

/** Where a board stands: built, partly built, agreed and not built, under discussion, put off, or refused. */
export type StandingKey =
  | "done"
  | "partial"
  | "agreed"
  | "discuss"
  | "later"
  | "refused";

/** A board's mark: its standing, the team's own words for it, what the mark adds, and where it was read. */
export interface BoardStanding {
  k: StandingKey;
  t: string;
  why?: string;
  /** The id of the canvas area that marks it, or "config". */
  from: string;
}

/** What the marks of a canvas mean, where its legend does not say (`canvases[].marks`). */
export interface CanvasMarksConfig {
  /** An area's colour as the canvas names it → the standing it marks. */
  colors?: Record<string, StandingKey>;
  /** One board's standing, over anything the canvas shows. */
  boards?: Record<string, StandingKey | { k: StandingKey; why?: string }>;
}

/** A note written on the canvas around its boards. */
export interface CanvasNote {
  id: string;
  title: string;
  text: string;
  heading: boolean;
  /** The board it is written beside. */
  near?: string;
  sha: string;
}

/** How the app's code is read (`import.app` in the config, or the command line). */
export interface AppOptions {
  code: string[];
  ui: string[];
  /** `ui` was typed on the command line: those files are read as given, not on the branch. */
  uiTyped?: boolean;
  phase: string;
  exclude: string[];
  /** The branch or commit to read the project from; the checked-out files without it. */
  ref?: string;
  /** The other branches the product is being built on, beside `ref`: a feature counts when one of them has it. */
  branches?: string[];
  /** Branches whose newer code does not count ("codex/*"). */
  skipRefs?: string[];
}

export interface SourceWarning {
  kind: "app" | "boards" | "sync" | "designs";
  text: string;
  fix: string;
}

/** Why a board, a canvas note or an app screen leads to nothing on the map, or what it led to (plan/coverage.json). */
export interface CoverageReasons {
  /** By "canvas/board file"; a `*` covers a family of boards. */
  boards?: Record<string, string>;
  /** By "canvas/note id", with a print of the text that was read. */
  notes?: Record<string, { why: string; sha: string }>;
  /** By the app screen's key. */
  app?: Record<string, string>;
  /** By the feature code a document uses. */
  docs?: Record<string, string>;
  /** Disagreements between the sources someone has looked into, by the feature, suggestion, question or conflict. */
  map?: Record<string, { why: string; sha: string }>;
}

export interface CoverageReport {
  boards: Array<{
    key: string;
    canvas: string;
    file: string;
    title: string;
    standing?: StandingKey;
    /** The things on the map that name it. */
    by: string[];
    /** The board it shows in another state. */
    of?: string;
    why?: string;
    how: "bound" | "named" | "explained" | "refused" | "state" | "open";
  }>;
  notes: Array<{
    key: string;
    title: string;
    text: string;
    sha: string;
    near?: string;
    why?: string;
    how: "read" | "changed" | "open";
  }>;
  /** Null when the config names no app to read. */
  app: Array<{
    key: string;
    title: string;
    path: string;
    features: string[];
    why?: string;
    how: "explained" | "open";
  }> | null;
  /** How many screens, sheets and panels of the app were recognised: with none, nothing was compared with the list. */
  screensRead: number;
  /** Feature codes the project's documents use and the list does not have. */
  docs: Array<{
    key: string;
    path: string;
    line: number;
    text: string;
    why?: string;
    how: "explained" | "open";
  }>;
  disagree: Array<{ id: string; text: string }>;
  stale: string[];
  unknownMarks: Array<{
    canvas: string;
    color: string;
    name: string;
    boards: string[];
  }>;
  open: { boards: number; notes: number; app: number; docs: number };
}

export interface CanvasManifestNote {
  kind?: string;
  text?: string;
  name?: string;
  color?: string;
  fill?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  maxW?: number;
}

export interface CanvasManifest {
  order?: string[];
  boards?: Record<
    string,
    { title?: string; x?: number; y?: number; w?: number; h?: number }
  >;
  notes?: Record<string, CanvasManifestNote>;
}

export interface LoadedBoardDraft {
  file: string;
  title: string;
  w: number;
  h: number;
  image?: boolean;
  regions?: ImageRegion[];
  live?: boolean;
  views?: BoardViewConfig[];
  /** Where the canvas's marks say the board stands. */
  standing?: BoardStanding;
  path?: string;
  missing?: boolean;
}

export interface LoadedBoard extends LoadedBoardDraft {
  path: string;
  missing: boolean;
}

export interface LoadedCanvas {
  id: string;
  title: string;
  url: string;
  kind: CanvasKind;
  dir: string;
  clearStorage: string[];
  runtime: string | null;
  boards: LoadedBoard[];
  /** The notes written on the canvas, its legend left out. */
  notes: CanvasNote[];
  /** Colours the canvas marks boards with and neither its legend nor the config explains. */
  unknownMarks: Array<{ color: string; name: string; boards: string[] }>;
}

export interface FeatureBinding {
  canvas: string;
  board: string;
  step: number | null;
  variant?: string;
  label: string;
  note: string;
  do?: string;
  view?: string;
  tag: string;
  order: number;
  sig: string;
}

export type BindingIndex = Record<string, FeatureBinding[]>;

export interface BindingContext {
  rules: BindingRule[] | null;
  report?: DriftEntry[];
}

export interface ScanResult {
  canvases: LoadedCanvas[];
  bindings: BindingIndex;
  drift: DriftEntry[];
  rules: BindingRule[] | null;
}

export interface CheckProblem {
  kind: "variant-gone" | RuleStatus | "unknown" | "step-gap" | "missing-board";
  id: string;
  detail?: string;
  where?: string[];
  hint?: string[];
}

export interface CheckResult extends ScanResult {
  features: FeatureRecord[];
  problems: CheckProblem[];
  bound: FeatureRecord[];
  variantsGone: Array<{ id: string; variant: string }>;
}

export interface BuildChange {
  canvas: string;
  board: string;
  title: string;
  at: string;
  added: ElementChange[];
  removed: ElementChange[];
}

export interface CanvasDependency {
  canvas: LoadedCanvas;
  root: string;
  files: Array<{
    abs: string;
    rel: string;
    sha: string | null;
  }>;
}

export interface LiveCanvasState {
  version?: string;
  files: Record<string, string>;
}

export type LiveState = Record<string, LiveCanvasState>;

export interface SyncCanvasRecord {
  id: string;
  title?: string;
  url?: string;
  version?: string | null;
  files?: Record<string, string | null>;
  runtime?: { path: string; sha: string } | null;
  changedInLastSync?: string[];
  gone?: string[];
}

export interface SyncState {
  syncedAt?: string;
  checkedAt?: string;
  canvases?: SyncCanvasRecord[];
}

export interface CanvasSyncStatus {
  id: string;
  title: string;
  url: string;
  version: string | null | undefined;
  lastVersion: string | null | undefined;
  files: Record<string, string | null>;
  pull: string[];
  gone: string[];
  newBoards: string[];
  changedSinceLast: string[];
  runtime: { path: string; sha: string } | null;
  runtimeChanged: boolean;
}

export interface HealProposal {
  key: string;
  proposalHash: string;
  canvas: string;
  file: string;
  feature: string;
  label: string;
  old: FindLocator;
  find: FindLocator;
  to: string;
  tag: string;
  score: number;
  margin: number;
  auto: boolean;
}

export interface BuildNews {
  at: string;
  changed?: string[];
  bound?: string[];
  unbound?: string[];
  added?: string[];
  removed?: Array<{ id: string; name: string }>;
  moved?: Array<{ id: string; from: string; to: string }>;
  edited?: string[];
  boards?: Array<{
    canvas: string;
    board: string;
    title: string;
    new?: true;
    added?: number;
    removed?: number;
  }>;
  /** Boards whose mark on the canvas changed (agreed → built). */
  marks?: Array<{
    canvas: string;
    board: string;
    title: string;
    from: string;
    to: string;
  }>;
  /** Notes written, reworded or taken off the canvas. The page does not carry them. */
  notes?: Array<{
    canvas: string;
    id: string;
    title: string;
    change: "new" | "changed" | "gone";
  }>;
}

export type BuildNewsChanges = Omit<BuildNews, "at">;

export interface BuildNewsLog {
  prints?: Record<string, string>;
  rows?: Record<string, [string, string, string]>;
  boards?: Record<string, string>;
  marks?: Record<string, string>;
  notes?: Record<string, [string, string]>;
  entries?: BuildNews[];
}

export interface BuildResult extends CheckResult {
  out: string;
  files: Record<string, string>;
  changes: BuildChange[];
  unbound: Array<{
    canvas: string;
    board: string;
    title: string;
    items: Array<{ tag: string; label: string }>;
  }>;
  heal: HealProposal[];
  variants: unknown;
  screens: unknown[];
  news: BuildNews | null;
  buildId: string;
  /** Like buildId, without the record of the last sync with the designs: equal ids show viewers the same map. */
  contentId: string;
  summary: string[];
  page: string;
  /** The map as one self-contained HTML file, to send outside Claude. */
  standalone: string;
  /** What the project's docs say: features they describe, unbound features they place, codes the list lacks. */
  evidence: {
    features: number;
    proposed: string[];
    unknownCodes: string[];
    /** What to say about documents the config names that the branch being read does not have. */
    missing: string[];
  } | null;
  /** The app check: features found in the app, checked by reading the code, and placed by it. */
  app: {
    inApp: number;
    features: number;
    checked: number;
    words: number;
    placed: number;
    phase: string;
    /** How many are on the main line and how many only on other branches, in words; "" with one branch. */
    where: string;
    /** What to say about folders and saved screens that the branch being read does not have. */
    missing: string[];
  } | null;
  /** The grouping into areas: its score now, and before when this build changed it (null on older layouts). */
  areas?: {
    areas: number;
    modularity: number | null;
    changed: boolean;
    /** Whether the previous score used the same feature relationship graph. */
    comparable: boolean;
    was: number | null;
    wasAreas: number | null;
    warnings: number;
  } | null;
  areasError?: string | null;
}

export interface PullResult {
  dest: string;
  relPath: string;
  changed: boolean;
  kept: boolean;
}

export interface BoundElement {
  el: HtmlNode;
  tokens: FeatureToken[];
  label: string;
  note: string;
  do: string;
  view: string;
  tag: string;
}

export interface ScriptAttributeBinding {
  pos: number;
  kind: "attr";
  tokens: FeatureToken[];
  tag: string;
  label: string;
  note: string;
  do: string;
}

export interface ScriptSetterBinding {
  pos: number;
  kind: "set";
  target: string;
  tokens: FeatureToken[];
  tag: string;
  label: string;
  note: string;
  do: string;
}

export type ScriptBinding = ScriptAttributeBinding | ScriptSetterBinding;

export type LocalAsset =
  | { el: HtmlNode; kind: "css"; path: string }
  | { el: HtmlNode; kind: "js"; path: string };

export interface BoardRecord {
  tokens: FeatureToken[];
  label: string;
  note: string;
  do?: string;
  view?: string;
  tag: string;
  sig: string;
}

export interface ScriptAsset {
  path: string;
  js: string;
  list: ScriptBinding[];
  first: number;
}

export interface CollectBoardOptions {
  build?: boolean;
  ctx?: BindingContext | null;
  src?: string | null;
}

export interface CollectBoardResult {
  records: BoardRecord[];
  html?: string;
}

export interface FindTargetOptions {
  nth?: number | string;
  attr?: string;
  text?: string;
  up?: number | string;
}

export interface TagOptions extends FindTargetOptions {
  label?: string;
  note?: string;
  do?: string;
}

export interface ElementInventory {
  el: HtmlNode;
  tag: string;
  label: string;
  kind: "heading" | "control";
  sig: string;
}

export interface ElementChange {
  tag: string;
  label: string;
  kind: "heading" | "control";
}

export interface BindingVariantChoice {
  chosen?: string;
  rejected?: string[];
  why?: string;
  at?: string;
}

export interface BindingFile {
  rules: BindingRule[];
  variants: {
    names: Record<string, string>;
    chosen: Record<string, BindingVariantChoice>;
  };
}

export interface ExtractedFile {
  path: string;
  stripped: string;
  rules: number;
}

export interface ExtractResult {
  rules: BindingRule[];
  files: ExtractedFile[];
}

/** The project's files, in the checkout or as a commit has them. */
export interface CodeView {
  /** The project's folder in the checkout; answers and evidence give paths from here. */
  root: string;
  /**
   * Where this view has the project's folder: `root`, or the same folder of the unpacked commit. It is `root` too when
   * the commit's repository is only a part of the project: `projectFiles` walks the project right in every case.
   */
  dir: string;
  /** In full; "" outside git. */
  commit: string;
  /** The name people use for it, as in the config; "" when there is none. */
  branch: string;
  /** What Git calls the copy read, for whoever opens it there: "feat/next", or "origin/feat/next"; "" for the checkout. */
  ref: string;
  /** An absolute path in the checkout -> the same file in this view. */
  at(path: string): string;
  /** The reverse of `at`. */
  real(path: string): string;
  /** By its path from `root`. */
  read(file: string): string | null;
  /** The same file in another commit, a plain hash; throws when Git cannot read it. */
  readAt(commit: string, file: string): string | null;
  /** Uncommitted changes; always false for a commit. */
  changed(files: string[]): boolean;
  /** In this code's history; takes a plain hash. */
  has(commit: string): boolean;
  /** Held by some branch, local or fetched. */
  onABranch(commit: string): boolean;
  /** The branches that hold a commit, as people name them; a plain hash. */
  branchesWith(commit: string): string[];
  /** Whether a file of a commit is, or lies behind, a link there: links are not followed. */
  linked(file: string): boolean;
  /** Whether a commit's history holds another; both plain hashes. */
  contains(commit: string, older: string): boolean;
  /** What `for` of an answer calls this code; "" when the map reads one branch. */
  name: string;
  /**
   * In this code's history and not in that of the main line it was made from; on the main line, all of its history.
   * Always false when the map reads one branch.
   */
  own(commit: string): boolean;
}

/** Where a project's map is (`where`). */
export interface MapStatus {
  /** own: on a branch of its own; code: a folder in the code. */
  kind: "code" | "own" | "none";
  /** The project: the checkout's top folder, or the one a map in the code has its marker in. */
  root: string;
  /** The map's folder. For a map of its own that is not open here, where it will be. */
  dir: string;
  /** What to pass to a command; "" while there is no map to read here. */
  config: string;
  /** This call opened the folder. */
  made: boolean;
  /** This call moved the folder forward to its branch. */
  moved: boolean;
  /** And the tool in it is another one now. */
  toolChanged: boolean;
  /** Why Git could not be asked, though there is a repository: a map in the code can then be an old copy. "" when it was. */
  unsure: string;
  /** For people: what is in the way, and what to do. */
  notes: string[];
  /** `where --json`, of a map of its own that is open here: whether the last build is of the newest map and code. */
  build?: "none" | "current" | "old";
  /** And why the map must not be published from here, for people; "" when it may. */
  hold?: string;
  /** What in its folder is not saved, for people; "" when all of it is. */
  edits?: string;
}

/** What someone decided about a feature after reading the code (plan/app.json). */
export interface AppVerdict {
  state: "in" | "partial" | "missing" | "removed";
  note?: string;
  files?: string[];
  by?: string;
  at?: string;
  /** The code commit it was checked at, 40 hex; "+" added when the cited files had uncommitted changes. */
  commit?: string;
  /** Cited place, as written in `files` -> its fingerprint. */
  code?: Record<string, string>;
  /** What the automatic check found then. */
  match?: "none" | "mention" | "code" | "ui";
  /**
   * The branches that use this answer, where the history of the code would choose another; for the others it counts
   * only when they have none. Written only when the map reads several branches.
   */
  for?: string[];
  /** Answers of other branches, newest first; they have no `also` of their own. */
  also?: AppVerdict[];
}

/** Why an answer has to be checked again. */
export type Why =
  | "around"
  | "gone"
  | "file"
  | "unprinted"
  | "stronger"
  | "uncited"
  | "disagree";

/** Whether an answer holds on the code in front of the reader. */
export interface Standing {
  state: "here" | "carried" | "again";
  why?: Why;
  /** The cited places, with today's line numbers. */
  files: string[];
  /** The answer it disagrees with. */
  other?: AppVerdict;
}
