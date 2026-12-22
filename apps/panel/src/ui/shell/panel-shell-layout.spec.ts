import { describe, expect, it, vi } from "vitest";
import {
  installPanelShellLayout,
  measurePanelTopbar,
} from "./panel-shell-layout";

function makeLayout({ modern = true, height = 68 } = {}) {
  const sidebar = { open: false };
  const styles = { setProperty: vi.fn() };
  const top = { offsetHeight: height };
  const doc = {
    getElementById: vi.fn(() => sidebar),
    querySelector: vi.fn(() => top),
    documentElement: { style: styles },
  } as unknown as Document;
  const media = {
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: modern ? vi.fn() : undefined,
    removeEventListener: modern ? vi.fn() : undefined,
  };
  const win = {
    matchMedia: vi.fn(() => media),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as Window;
  return { sidebar, styles, top, doc, media, win };
}

describe("React shell layout", () => {
  it("keeps wide and narrow sidebar states aligned with the viewport", () => {
    const layout = makeLayout();
    const cleanup = installPanelShellLayout(layout.win, layout.doc);
    expect(layout.sidebar.open).toBe(true);
    expect(layout.win.matchMedia).toHaveBeenCalledWith("(max-width: 880px)");
    expect(layout.styles.setProperty).toHaveBeenCalledWith("--top-h", "68px");

    layout.media.matches = true;
    const onChange = layout.media.addEventListener?.mock
      .calls[0]?.[1] as () => void;
    onChange();
    expect(layout.sidebar.open).toBe(false);

    const onResize = (layout.win.addEventListener as ReturnType<typeof vi.fn>)
      .mock.calls[0]?.[1] as () => void;
    layout.top.offsetHeight = 91;
    onResize();
    expect(layout.styles.setProperty).toHaveBeenLastCalledWith(
      "--top-h",
      "91px",
    );

    cleanup();
    expect(layout.media.removeEventListener).toHaveBeenCalledWith(
      "change",
      onChange,
    );
    expect(layout.win.removeEventListener).toHaveBeenCalledWith(
      "resize",
      onResize,
    );
  });

  it("supports the older MediaQueryList listener interface", () => {
    const layout = makeLayout({ modern: false });
    const cleanup = installPanelShellLayout(layout.win, layout.doc);
    const onChange = layout.media.addListener.mock.calls[0]?.[0] as () => void;
    layout.media.matches = true;
    onChange();
    expect(layout.sidebar.open).toBe(false);
    cleanup();
    expect(layout.media.removeListener).toHaveBeenCalledWith(onChange);
  });

  it("does not replace the header offset with an invisible measurement", () => {
    const layout = makeLayout({ height: 0 });
    measurePanelTopbar(layout.doc);
    expect(layout.styles.setProperty).not.toHaveBeenCalled();
  });
});
