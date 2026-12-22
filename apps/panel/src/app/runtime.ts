// Late-bound cross-module callbacks wired once at boot (keeps module DAG acyclic and manglable).

export let rtWrite!: (
  kind: string,
  id: string,
  patch: Record<string, unknown>,
  remove?: boolean,
) => void;
export let rtOperationSequence!: () => number;
export let rtRenderWork!: () => void;
export let rtScheduleRender!: () => void;
export let rtRenderTopbar!: () => void;
export let rtOpenDrawer!: (id: string, focus?: boolean) => void;
export let rtShowDecision!: (id: string) => void;
export let rtShowSuggestion!: (id: string) => void;
export let rtShowFlow!: (id: string, step?: number) => void;
export let rtGo!: (view: string) => void;
export let rtViewHash!: () => string;
export let rtBuildFilterPopover!: (
  onClose: () => void,
) => Record<string, unknown>;
export let rtWsChrome!: () => void;
export let rtWsKeyRefresh!: () => void;
export let rtGetWsActiveListId!: () => string;
export let rtSetWsActiveListId!: (id: string) => void;

export function bindRuntime(
  write: typeof rtWrite,
  operationSequence: typeof rtOperationSequence,
  wsChrome: typeof rtWsChrome,
  wsKeyRefresh: typeof rtWsKeyRefresh,
  getActiveListId: typeof rtGetWsActiveListId,
  setActiveListId: typeof rtSetWsActiveListId,
  openDrawer: typeof rtOpenDrawer,
  renderWork: typeof rtRenderWork,
  scheduleRender: typeof rtScheduleRender,
  renderTopbar: typeof rtRenderTopbar,
  showDecision: typeof rtShowDecision,
  showSuggestion: typeof rtShowSuggestion,
  showFlow: typeof rtShowFlow,
  go: typeof rtGo,
  viewHash: typeof rtViewHash,
  buildFilterPopover: typeof rtBuildFilterPopover,
): void {
  rtWrite = write;
  rtOperationSequence = operationSequence;
  rtWsChrome = wsChrome;
  rtWsKeyRefresh = wsKeyRefresh;
  rtGetWsActiveListId = getActiveListId;
  rtSetWsActiveListId = setActiveListId;
  rtOpenDrawer = openDrawer;
  rtRenderWork = renderWork;
  rtScheduleRender = scheduleRender;
  rtRenderTopbar = renderTopbar;
  rtShowDecision = showDecision;
  rtShowSuggestion = showSuggestion;
  rtShowFlow = showFlow;
  rtGo = go;
  rtViewHash = viewHash;
  rtBuildFilterPopover = buildFilterPopover;
}
