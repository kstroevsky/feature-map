/** Keep the existing sidebar breakpoint and header offset synchronized with the page. */
export function measurePanelTopbar(doc: Document): void {
  const top = doc.querySelector<HTMLElement>(".top");
  if (top?.offsetHeight) {
    doc.documentElement.style.setProperty("--top-h", `${top.offsetHeight}px`);
  }
}

/** Registers shell layout listeners for the lifetime of the React top bar. */
export function installPanelShellLayout(
  win: Window,
  doc: Document,
): () => void {
  const sidebar = doc.getElementById("side") as HTMLDetailsElement | null;
  const media = win.matchMedia("(max-width: 880px)");
  const updateSidebar = () => {
    if (sidebar) sidebar.open = !media.matches;
  };
  const updateHeight = () => measurePanelTopbar(doc);

  updateSidebar();
  updateHeight();
  win.addEventListener("resize", updateHeight);
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", updateSidebar);
  } else {
    media.addListener(updateSidebar);
  }

  return () => {
    win.removeEventListener("resize", updateHeight);
    if (typeof media.removeEventListener === "function") {
      media.removeEventListener("change", updateSidebar);
    } else {
      media.removeListener(updateSidebar);
    }
  };
}
