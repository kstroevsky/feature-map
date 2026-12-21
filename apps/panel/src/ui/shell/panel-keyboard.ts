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
  isCommandPaletteOpen?: () => boolean;
  toggleCommandPalette?: (show?: boolean) => void;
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

  if (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    (event.key.toLowerCase() === "k" || event.code === "KeyK") &&
    keyboard.toggleCommandPalette
  ) {
    event.preventDefault();
    keyboard.toggleCommandPalette();
    return;
  }

  if (keyboard.isCommandPaletteOpen?.()) {
    if (event.key === "Escape") {
      event.preventDefault();
      keyboard.toggleCommandPalette?.(false);
    }
    return;
  }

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
