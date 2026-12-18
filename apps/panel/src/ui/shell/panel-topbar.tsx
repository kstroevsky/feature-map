import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

export interface PanelTopbarKeyboard {
  views: readonly string[];
  getView: () => string;
  getNavigation: () => readonly string[];
  getSelectedFeatureId: () => string;
  isDrawerOpen: () => boolean;
  isFloatingBoardOpen: () => boolean;
  isCopyMenuOpen: () => boolean;
  closeCopyMenu: () => void;
  isKeysOpen: () => boolean;
  toggleKeys: (show?: boolean) => void;
  onWorkspaceKey: (event: globalThis.KeyboardEvent) => boolean;
  onGraphKey: (event: globalThis.KeyboardEvent) => boolean;
  navigate: (view: string) => void;
  focusSearch: () => void;
  selectFeature: (featureId: string) => void;
  scrollToSelection: () => void;
  openFeature: (featureId: string, focus: boolean) => void;
  isFeatureBound: (featureId: string) => boolean;
  openDesign: (featureId: string) => void;
  closeDrawer: () => void;
}

/** Dispatch the existing C8 keyboard map through host-owned product commands. */
export function handlePanelKeyDown(
  event: globalThis.KeyboardEvent,
  keyboard: PanelTopbarKeyboard,
) {
  if (keyboard.isFloatingBoardOpen()) return;

  const target = event.target as HTMLElement | null;
  const typing =
    !!target &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable);

  if (
    !typing &&
    (event.metaKey || event.ctrlKey || event.altKey) &&
    (keyboard.onWorkspaceKey(event) || keyboard.onGraphKey(event))
  ) {
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  if (event.key === "Escape") {
    if (typing && target && target.tagName !== "SELECT") {
      target.blur();
      return;
    }
    if (keyboard.isCopyMenuOpen()) {
      keyboard.closeCopyMenu();
      return;
    }
    if (keyboard.isKeysOpen()) {
      keyboard.toggleKeys(false);
      return;
    }
    if (keyboard.isDrawerOpen()) {
      event.preventDefault();
      keyboard.closeDrawer();
      return;
    }
    if (!keyboard.onWorkspaceKey(event)) keyboard.onGraphKey(event);
    return;
  }

  if (typing) return;

  const view = keyboard.getView();
  const work = view === "features" || view === "roadmap";
  if (event.key === "/") {
    event.preventDefault();
    keyboard.focusSearch();
    return;
  }
  if (event.key === "?") {
    event.preventDefault();
    keyboard.toggleKeys();
    return;
  }
  if (keyboard.onWorkspaceKey(event) || keyboard.onGraphKey(event)) return;

  if (/^[1-6]$/.test(event.key)) {
    event.preventDefault();
    const view = keyboard.views[Number(event.key) - 1];
    if (view) keyboard.navigate(view);
    return;
  }

  if (
    (event.key === "j" || event.key === "k") &&
    work &&
    keyboard.getNavigation().length
  ) {
    event.preventDefault();
    const navigation = keyboard.getNavigation();
    const selectedFeatureId = keyboard.getSelectedFeatureId();
    const currentIndex = navigation.indexOf(selectedFeatureId);
    const nextIndex =
      currentIndex < 0
        ? 0
        : Math.max(
            0,
            Math.min(
              navigation.length - 1,
              currentIndex + (event.key === "j" ? 1 : -1),
            ),
          );
    const nextFeature = navigation[nextIndex];
    if (!nextFeature) return;
    if (keyboard.isDrawerOpen()) keyboard.openFeature(nextFeature, false);
    else keyboard.selectFeature(nextFeature);
    keyboard.scrollToSelection();
    return;
  }

  if (
    (event.key === "Enter" || event.key === "o") &&
    work &&
    keyboard.getSelectedFeatureId() &&
    !keyboard.isDrawerOpen() &&
    !(target && target.tagName === "BUTTON")
  ) {
    event.preventDefault();
    keyboard.openFeature(keyboard.getSelectedFeatureId(), true);
    return;
  }

  if (
    event.key === "s" &&
    keyboard.getSelectedFeatureId() &&
    keyboard.isFeatureBound(keyboard.getSelectedFeatureId())
  ) {
    event.preventDefault();
    keyboard.openDesign(keyboard.getSelectedFeatureId());
  }
}

export interface PanelTopbarLabels {
  brand: string;
  views: string;
  features: string;
  roadmap: string;
  flows: string;
  decisions: string;
  boards: string;
  reference: string;
  search: string;
  searchPlaceholder: string;
}

export interface PanelTopbarProps {
  logoHtml: string;
  labels: PanelTopbarLabels;
  currentView: string;
  searchValue: string;
  onSearchInput: (value: string) => void;
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onRoute: () => void;
  keyboard: PanelTopbarKeyboard;
  featureNewsCount: number;
  decisionCount: number;
  designSync: {
    visible: boolean;
    warning: boolean;
    text: string;
    title: string;
  };
  sync: { status: string; text: string; title: string };
}

/** Owns the page-level navigation, search and synchronization status UI. */
export function PanelTopbar({
  logoHtml,
  labels,
  currentView,
  searchValue,
  onSearchInput,
  onSearchKeyDown,
  onRoute,
  keyboard,
  featureNewsCount,
  decisionCount,
  designSync,
  sync,
}: PanelTopbarProps) {
  const keyboardRef = useRef(keyboard);
  keyboardRef.current = keyboard;

  useLayoutEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      handlePanelKeyDown(event, keyboardRef.current);
    };
    window.addEventListener("hashchange", onRoute);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("hashchange", onRoute);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onRoute]);

  const navItems = [
    ["features", labels.features],
    ["roadmap", labels.roadmap],
    ["flows", labels.flows],
    ["decisions", labels.decisions],
    ["boards", labels.boards],
    ["reference", labels.reference],
  ] as const;

  return (
    <div className="top-in" data-react-panel-topbar>
      <a className="brand" href="#features">
        <span className="logo" dangerouslySetInnerHTML={{ __html: logoHtml }} />
        <span>{labels.brand}</span>
      </a>
      <nav className="nav" id="nav" aria-label={labels.views}>
        {navItems.map(([view, label]) => (
          <a
            key={view}
            href={`#${view}`}
            data-view={view}
            aria-current={currentView === view ? "page" : undefined}
          >
            {label}
            {view === "features" ? (
              <span
                className="n hot"
                id="nb-features"
                hidden={!featureNewsCount}
              >
                {featureNewsCount || ""}
              </span>
            ) : null}
            {view === "decisions" ? (
              <span className="n hot" id="nb-decisions" hidden={!decisionCount}>
                {decisionCount || ""}
              </span>
            ) : null}
          </a>
        ))}
      </nav>
      <label className="search">
        <svg className="icon" aria-hidden="true">
          <use href="#i-search" />
        </svg>
        <span className="sr">{labels.search}</span>
        <input
          id="q"
          type="search"
          placeholder={labels.searchPlaceholder}
          autoComplete="off"
          spellCheck={false}
          defaultValue={searchValue}
          onInput={(event) => {
            event.stopPropagation();
            onSearchInput(event.currentTarget.value);
          }}
          onKeyDown={onSearchKeyDown}
        />
        <kbd>/</kbd>
      </label>
      <a
        className={`dsync${designSync.warning ? " warn" : ""}`}
        id="dsync"
        href="#boards"
        hidden={!designSync.visible}
        title={designSync.title}
      >
        <i />
        {designSync.text}
      </a>
      <div
        className="sync"
        id="sync"
        role="status"
        aria-live="polite"
        data-s={sync.status}
        title={sync.title}
      >
        <i />
        <span>{sync.text}</span>
      </div>
    </div>
  );
}
