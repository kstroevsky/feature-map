import { useLayoutEffect, useRef } from "preact/hooks";
import type { KeyboardEvent as ReactKeyboardEvent } from "../shared/preact-runtime";
import { handlePanelKeyDown, type PanelTopbarKeyboard } from "./panel-keyboard";
import { SvgIcon } from "../shared/feature-badges";
import {
  installPanelShellLayout,
  measurePanelTopbar,
} from "./panel-shell-layout";

export { handlePanelKeyDown, type PanelTopbarKeyboard } from "./panel-keyboard";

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
  t?: (text: string) => string;
}

const id = (text: string) => text;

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
  t = id,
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

  useLayoutEffect(() => installPanelShellLayout(window, document), []);
  useLayoutEffect(() => measurePanelTopbar(document));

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
        <span>{t(labels.brand)}</span>
      </a>
      <nav className="nav" id="nav" aria-label={t(labels.views)}>
        {navItems.map(([view, label]) => (
          <a
            key={view}
            href={`#${view}`}
            data-view={view}
            aria-current={currentView === view ? "page" : undefined}
          >
            {t(label)}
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
        <SvgIcon name="i-search" />
        <span className="sr">{t(labels.search)}</span>
        <input
          id="q"
          type="search"
          placeholder={t(labels.searchPlaceholder)}
          autoComplete="off"
          spellcheck={false}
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
        title={t(designSync.title)}
      >
        <i />
        {t(designSync.text)}
      </a>
      <div
        className="sync"
        id="sync"
        role="status"
        aria-live="polite"
        data-s={sync.status}
        title={t(sync.title)}
      >
        <i />
        <span>{t(sync.text)}</span>
      </div>
    </div>
  );
}
