export interface BoardViewDef {
  id: string;
  title?: string;
  click?: string;
}

export interface BoardDef {
  file: string;
  title: string;
  w: number;
  h: number;
  views?: BoardViewDef[];
  /** Where the canvas's own marks say the board stands. */
  standing?: {
    k: "done" | "partial" | "agreed" | "discuss" | "later" | "refused";
    t: string;
    why?: string;
  };
}

export interface CanvasDef {
  id: string;
  title: string;
  src: string;
  kind?: string;
  url?: string;
  runtimeRef?: string;
  clearStorage?: string[];
  boards: BoardDef[];
}

export interface FeatureMeta {
  name: string;
  area?: string;
  phase?: string;
}

export interface BindingRecord {
  canvas: string;
  board: string;
  order: number;
  label: string;
  step?: number | null;
  variant?: string;
  prefix?: string;
  note?: string;
  tag?: string;
  do?: "click" | "select" | "none" | string;
  view?: string;
}

export interface VariantDef {
  name: string;
  title: string;
}

export interface VariantChoice {
  chosen?: string;
  rejected?: string[];
  why?: string;
}

export interface FeatureVariantData {
  variants?: VariantDef[];
  chosen?: VariantChoice;
}

export interface FeatureBindData {
  canvases: CanvasDef[];
  bindings: Record<string, BindingRecord[]>;
  features: Record<string, FeatureMeta>;
  variants?: Record<string, FeatureVariantData>;
  runtime?: string;
}

export interface FeatureBindOptions {
  /** The phase as the page shows it. `id` is the feature: the page may know a later phase than the design data. */
  phaseName?: (phase: string, id: string) => string;
  variantOf?: (id: string) => VariantChoice | null | undefined;
}

export interface BoardRef {
  canvas: string;
  board: string;
}

export interface ViewerItem {
  i: number;
  step: number | null;
  canvas: string;
  board: string;
  variant: string;
  recs: BindingRecord[];
  prefix: string;
  label: string;
  note: string;
}

export interface RectInstance {
  x: number;
  y: number;
  w: number;
  h: number;
  inst: number;
  hit: boolean;
  clickable: boolean;
  isLink: boolean;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasBoardPayload {
  file: string;
  html: string;
  prev?: string;
  prevAt?: string;
  /** Boards drawn inside this one: the address the design runtime asks for each at, and its `file` here. */
  inside?: Record<string, string>;
}

export interface CanvasPayload {
  boards: CanvasBoardPayload[];
}

export interface ViewerFrame {
  key: string;
  cid: string;
  file: string;
  b: BoardDef;
  wrap: HTMLDivElement;
  ifr: HTMLIFrameElement;
  svg: SVGSVGElement;
  nonce: string;
  loaded: boolean;
  rects: Record<string, RectInstance[]>;
  failed: boolean;
  timers: ReturnType<typeof setTimeout>[];
  ready: Promise<boolean>;
  dispose?: () => void;
  requestMeasure?: () => Promise<void>;
  clickView?: (selector: string) => Promise<boolean>;
  variant?: string;
  fitEl?: HTMLElement;
  pan?: { x: number; y: number } | null;
  userPanned?: boolean;
  scale?: number;
  panLayer?: HTMLDivElement;
  prevWrap?: HTMLDivElement;
  view?: string;
}

export interface CompareState {
  a: string;
  b: string;
  frames: ViewerFrame[];
  t: number;
}

export interface ViewerSession {
  token: number;
  fid: string;
  variant: string;
  cmp: CompareState | null;
  items: ViewerItem[];
  steps: ViewerItem[];
  frames: Record<string, ViewerFrame>;
  active: ViewerFrame | null;
  focus: number[] | null;
  hover: number | null;
  stepIdx: number | null;
  playing: boolean;
  scale: number;
  zoomed?: boolean;
  zoomTo?: { fr: ViewerFrame; it: ViewerItem } | null;
  before?: boolean;
  press?: { fr: ViewerFrame; x: number; y: number } | null;
  compareUnmount?: () => void;
  lastFocus: Element | null;
  scrollY: number;
  prevHash: string;
}

export interface ViewerChrome {
  root: HTMLDivElement;
  close: HTMLButtonElement;
  eyebrow: HTMLDivElement;
  title: HTMLHeadingElement;
  meta: HTMLDivElement;
  open: HTMLAnchorElement;
  seq: HTMLDivElement;
  seqPrev: HTMLButtonElement;
  seqNext: HTMLButtonElement;
  seqPos: HTMLSpanElement;
  vbar: HTMLDivElement;
  tabs: HTMLDivElement;
  fit: HTMLDivElement;
  split: HTMLDivElement;
  stage: HTMLDivElement;
  loading: HTMLDivElement;
  failed: HTMLDivElement;
  play: HTMLButtonElement;
  prev: HTMLButtonElement;
  next: HTMLButtonElement;
  reset: HTMLButtonElement;
  before: HTMLButtonElement;
  zoom: HTMLDivElement;
  zoomWhole: HTMLButtonElement;
  zoomOut: HTMLButtonElement;
  zoomIn: HTMLButtonElement;
  zoomFeat: HTMLButtonElement;
  cap: HTMLParagraphElement;
  capMeta: HTMLDivElement;
  list: HTMLOListElement;
}

export interface OpenOptions {
  variant?: string;
  compare?: boolean | [string, string] | string[];
}

export interface PreviewOptions {
  height?: number;
}

export interface PreviewHandle {
  board: string;
  destroy: () => void;
}

export interface ViewerStateSnapshot {
  id: string;
  playing: boolean;
  step: number | null;
  steps: number;
  board: string | null;
  ready: boolean;
  scale: number | null;
  zoomed: boolean;
  compare: boolean;
}

export interface ComparisonPaneSpec {
  name: string;
  title: string;
  state: "" | "chosen" | "rejected";
}

export interface ComparisonPaneHost {
  name: string;
  fitHost: HTMLElement;
  errorHost: HTMLElement;
}

export interface ComparisonMountResult {
  panes: ComparisonPaneHost[];
  unmount: () => void;
}

export interface FeatureMapIslandsBridge {
  mountFeatureComparison?: (
    host: HTMLElement,
    props: {
      panes: ComparisonPaneSpec[];
      onPlay: (name: string) => void;
      t?: (text: string) => string;
    },
  ) => ComparisonMountResult | null | undefined;
}

export interface ViewerContext {
  data: FeatureBindData | null;
  ui: ViewerChrome | null;
  cur: ViewerSession | null;
  seq: string[] | null;
  opts: FeatureBindOptions;
  rm: boolean;
  loader: {
    getCanvas: (cid: string) => Promise<CanvasPayload>;
    getRuntime: () => Promise<string>;
    loadBoardHtml: (
      canvas: CanvasDef,
      file: string,
      before?: boolean,
    ) => Promise<string>;
    prevOf: (
      cid: string,
      file: string,
    ) => Promise<{ html: string; at: string } | null>;
    reset: () => void;
  };
  open: (id: string, options?: OpenOptions | null) => boolean;
  showBoard: (cid: string, file: string) => Promise<void>;
  setZoom: (t: number) => void;
  renderZoom: () => void;
}

export interface FeatureBindApi {
  init: (data: FeatureBindData | null | undefined) => void;
  open: (id: string, options?: OpenOptions | null) => boolean;
  register: (
    id: string,
    meta: FeatureMeta | null | undefined,
    records: BindingRecord[] | null | undefined,
  ) => boolean;
  configure: (options?: FeatureBindOptions) => void;
  variants: (id: string) => VariantDef[];
  close: () => void;
  isOpen: () => boolean;
  withRuntime: (
    html: string,
    runtime: string,
    ref?: string,
    boards?: CanvasBoardPayload[],
    inside?: Record<string, string>,
  ) => string;
  preview: (
    id: string,
    host: Element | null | undefined,
    options?: PreviewOptions,
  ) => PreviewHandle | null;
  state: () => ViewerStateSnapshot | null;
  sequence: (ids: string[] | null | undefined) => void;
  count: (id: string) => number;
  steps: (id: string) => number;
  boardsFor: (id: string, variant?: string) => BoardRef[];
  slug: (name: string) => string;
}
