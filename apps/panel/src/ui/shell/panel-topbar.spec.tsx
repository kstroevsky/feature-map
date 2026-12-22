import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  handlePanelKeyDown,
  PanelTopbar,
  type PanelTopbarKeyboard,
  type PanelTopbarProps,
} from "./panel-topbar";

function makeKeyboard(
  overrides: Partial<PanelTopbarKeyboard> = {},
): PanelTopbarKeyboard {
  return {
    views: ["features", "roadmap", "flows", "decisions", "boards", "reference"],
    getView: () => "features",
    getNavigation: () => ["export", "breadcrumbs", "share-link"],
    getSelectedFeatureId: () => "export",
    isDrawerOpen: () => false,
    isFloatingBoardOpen: () => false,
    isCopyMenuOpen: () => false,
    closeCopyMenu: () => {},
    isKeysOpen: () => false,
    toggleKeys: () => {},
    onWorkspaceKey: () => false,
    onGraphKey: () => false,
    navigate: () => {},
    focusSearch: () => {},
    selectFeature: () => {},
    scrollToSelection: () => {},
    openFeature: () => {},
    isFeatureBound: () => false,
    openDesign: () => {},
    closeDrawer: () => {},
    ...overrides,
  };
}

function keyEvent(
  key: string,
  overrides: Record<string, unknown> = {},
): globalThis.KeyboardEvent {
  return {
    key,
    target: null,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    preventDefault: vi.fn(),
    ...overrides,
  } as unknown as globalThis.KeyboardEvent;
}

const props: PanelTopbarProps = {
  logoHtml: '<svg aria-hidden="true"><circle r="4" /></svg>',
  labels: {
    brand: "Project map",
    views: "Sections",
    features: "Capabilities",
    roadmap: "Plan",
    flows: "Journeys",
    decisions: "Choices",
    boards: "Boards",
    reference: "Sources",
    search: "Search capabilities",
    searchPlaceholder: "Search capabilities, boards, notes",
  },
  currentView: "decisions",
  searchValue: "export",
  keyboard: makeKeyboard(),
  onSearchInput: () => {},
  onSearchKeyDown: () => {},
  onRoute: () => {},
  featureNewsCount: 3,
  decisionCount: 2,
  designSync: {
    visible: true,
    warning: true,
    text: "2 features lost design bindings",
    title: "Designs were last checked recently.",
  },
  sync: {
    status: "live",
    text: "Decisions saved",
    title: "Saved for everyone.",
  },
};

describe("panel topbar", () => {
  it("renders navigation, current view, search, badges and status", () => {
    const html = renderToStaticMarkup(<PanelTopbar {...props} />);

    expect(html).toContain('href="#features"');
    expect(html).toContain("data-react-panel-topbar");
    expect(html).toContain("Capabilities");
    expect(html).toContain('aria-label="Sections"');
    expect(html).toContain('data-view="decisions" aria-current="page"');
    expect(html).toContain('id="q" type="search"');
    expect(html).toContain('placeholder="Search capabilities, boards, notes"');
    expect(html).toContain('value="export"');
    expect(html).toContain('id="nb-features"');
    expect(html).toContain('id="nb-decisions"');
    expect(html).toContain("2 features lost design bindings");
    expect(html).toContain('data-s="live"');
    expect(html).toContain("Decisions saved");
  });

  it("hides optional badges and the design-sync link when empty", () => {
    const html = renderToStaticMarkup(
      <PanelTopbar
        {...props}
        featureNewsCount={0}
        decisionCount={0}
        designSync={{ visible: false, warning: false, text: "", title: "" }}
      />,
    );

    expect(html).toContain('id="nb-features" hidden=""');
    expect(html).toContain('id="nb-decisions" hidden=""');
    expect(html).toContain('id="dsync"');
    expect(html).toContain('id="dsync" href="#boards" hidden=""');
  });

  it("dispatches the existing view and shell shortcuts", () => {
    const navigate = vi.fn();
    const focusSearch = vi.fn();
    const toggleKeys = vi.fn();
    const shortcuts = makeKeyboard({ navigate, focusSearch, toggleKeys });

    shortcuts.views.forEach((view, index) => {
      const event = keyEvent(String(index + 1));
      handlePanelKeyDown(event, shortcuts);
      expect(navigate).toHaveBeenLastCalledWith(view);
      expect(event.preventDefault).toHaveBeenCalledOnce();
    });

    const searchEvent = keyEvent("/");
    handlePanelKeyDown(searchEvent, shortcuts);
    expect(focusSearch).toHaveBeenCalledOnce();
    expect(searchEvent.preventDefault).toHaveBeenCalledOnce();

    const helpEvent = keyEvent("?");
    handlePanelKeyDown(helpEvent, shortcuts);
    expect(toggleKeys).toHaveBeenCalledOnce();
    expect(helpEvent.preventDefault).toHaveBeenCalledOnce();
  });

  it("moves through features and opens the selected feature or its design", () => {
    const selectFeature = vi.fn();
    const scrollToSelection = vi.fn();
    const openFeature = vi.fn();
    const openDesign = vi.fn();
    const shortcuts = makeKeyboard({
      selectFeature,
      scrollToSelection,
      openFeature,
      isFeatureBound: () => true,
      openDesign,
    });

    handlePanelKeyDown(keyEvent("j"), shortcuts);
    expect(selectFeature).toHaveBeenCalledWith("breadcrumbs");
    expect(scrollToSelection).toHaveBeenCalledOnce();

    handlePanelKeyDown(
      keyEvent("k"),
      makeKeyboard({
        getNavigation: () => ["export", "breadcrumbs", "share-link"],
        getSelectedFeatureId: () => "breadcrumbs",
        selectFeature,
        scrollToSelection,
      }),
    );
    expect(selectFeature).toHaveBeenLastCalledWith("export");

    handlePanelKeyDown(keyEvent("Enter"), shortcuts);
    expect(openFeature).toHaveBeenCalledWith("export", true);

    handlePanelKeyDown(keyEvent("s"), shortcuts);
    expect(openDesign).toHaveBeenCalledWith("export");
  });

  it("preserves Escape priority and delegates view-specific keys", () => {
    const closeCopyMenu = vi.fn();
    const closeDrawer = vi.fn();
    const menuEvent = keyEvent("Escape");
    handlePanelKeyDown(
      menuEvent,
      makeKeyboard({
        isDrawerOpen: () => true,
        isCopyMenuOpen: () => true,
        closeCopyMenu,
        closeDrawer,
      }),
    );
    expect(closeCopyMenu).toHaveBeenCalledOnce();
    expect(closeDrawer).not.toHaveBeenCalled();

    const drawerEvent = keyEvent("Escape");
    handlePanelKeyDown(
      drawerEvent,
      makeKeyboard({ isDrawerOpen: () => true, closeDrawer }),
    );
    expect(closeDrawer).toHaveBeenCalledOnce();
    expect(drawerEvent.preventDefault).toHaveBeenCalledOnce();

    const graphKey = vi.fn(() => true);
    const navigate = vi.fn();
    handlePanelKeyDown(
      keyEvent("t"),
      makeKeyboard({ onGraphKey: graphKey, navigate }),
    );
    expect(graphKey).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("leaves typing shortcuts to inputs and blurs an input on Escape", () => {
    const focusSearch = vi.fn();
    const navigate = vi.fn();
    const blur = vi.fn();
    const target = { tagName: "INPUT", isContentEditable: false, blur };
    const keyboard = makeKeyboard({ focusSearch, navigate });

    handlePanelKeyDown(keyEvent("/", { target }), keyboard);
    handlePanelKeyDown(keyEvent("1", { target }), keyboard);
    expect(focusSearch).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    handlePanelKeyDown(keyEvent("Escape", { target }), keyboard);
    expect(blur).toHaveBeenCalledOnce();
  });

  it("gives modified workspace shortcuts priority without routing keys", () => {
    const navigate = vi.fn();
    const onWorkspaceKey = vi.fn(() => true);
    const onGraphKey = vi.fn(() => true);
    const keyboard = makeKeyboard({ navigate, onWorkspaceKey, onGraphKey });

    handlePanelKeyDown(keyEvent("1", { altKey: true }), keyboard);
    expect(onWorkspaceKey).toHaveBeenCalledOnce();
    expect(onGraphKey).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    const input = { tagName: "TEXTAREA", isContentEditable: false };
    handlePanelKeyDown(
      keyEvent("1", { ctrlKey: true, target: input }),
      keyboard,
    );
    expect(onWorkspaceKey).toHaveBeenCalledOnce();
  });

  it("does not process page keys while a floating board is open", () => {
    const navigate = vi.fn();
    const onWorkspaceKey = vi.fn(() => false);
    const toggleCommandPalette = vi.fn();
    handlePanelKeyDown(
      keyEvent("1"),
      makeKeyboard({
        isFloatingBoardOpen: () => true,
        navigate,
        onWorkspaceKey,
        toggleCommandPalette,
      }),
    );
    handlePanelKeyDown(
      keyEvent("k", { metaKey: true }),
      makeKeyboard({
        isFloatingBoardOpen: () => true,
        toggleCommandPalette,
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(onWorkspaceKey).not.toHaveBeenCalled();
    expect(toggleCommandPalette).not.toHaveBeenCalled();
  });

  it("opens and closes the additive Cmd/Ctrl+K command palette without colliding with C8 shortcuts", () => {
    const toggleCommandPalette = vi.fn();
    const closeDrawer = vi.fn();
    const navigate = vi.fn();
    const input = { tagName: "INPUT", isContentEditable: false };

    // Cmd+K and Ctrl+K toggle the palette even while focused inside an input.
    const metaK = keyEvent("k", { metaKey: true, target: input });
    handlePanelKeyDown(metaK, makeKeyboard({ toggleCommandPalette }));
    expect(toggleCommandPalette).toHaveBeenCalledTimes(1);
    expect(metaK.preventDefault).toHaveBeenCalledOnce();

    const ctrlK = keyEvent("K", { ctrlKey: true });
    handlePanelKeyDown(ctrlK, makeKeyboard({ toggleCommandPalette }));
    expect(toggleCommandPalette).toHaveBeenCalledTimes(2);
    expect(ctrlK.preventDefault).toHaveBeenCalledOnce();

    // Works on non-Latin keyboard layouts (e.g. Cyrillic л on KeyK).
    const cyrillicK = keyEvent("л", { metaKey: true, code: "KeyK" });
    handlePanelKeyDown(cyrillicK, makeKeyboard({ toggleCommandPalette }));
    expect(toggleCommandPalette).toHaveBeenCalledTimes(3);
    expect(cyrillicK.preventDefault).toHaveBeenCalledOnce();

    // Cmd+Shift+K and Alt+Cmd+K are left alone.
    handlePanelKeyDown(
      keyEvent("k", { metaKey: true, shiftKey: true }),
      makeKeyboard({ toggleCommandPalette }),
    );
    handlePanelKeyDown(
      keyEvent("k", { metaKey: true, altKey: true }),
      makeKeyboard({ toggleCommandPalette }),
    );
    expect(toggleCommandPalette).toHaveBeenCalledTimes(3);

    // While open, Escape closes the palette before touching the drawer, and background keys do not leak.
    const esc = keyEvent("Escape");
    handlePanelKeyDown(
      esc,
      makeKeyboard({
        isCommandPaletteOpen: () => true,
        isDrawerOpen: () => true,
        toggleCommandPalette,
        closeDrawer,
        navigate,
      }),
    );
    expect(toggleCommandPalette).toHaveBeenLastCalledWith(false);
    expect(esc.preventDefault).toHaveBeenCalledOnce();
    expect(closeDrawer).not.toHaveBeenCalled();

    handlePanelKeyDown(
      keyEvent("2"),
      makeKeyboard({
        isCommandPaletteOpen: () => true,
        navigate,
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });
});
