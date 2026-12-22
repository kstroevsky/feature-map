import { describe, expect, it, vi } from "vitest";
import { createWorkspaceGraphLayers } from "./workspace-graph-layers";

function createElement(tagName: string) {
  const attributes: Record<string, string> = {};
  const children: unknown[] = [];
  return {
    tagName,
    attributes,
    children,
    className: "",
    id: "",
    setAttribute: vi.fn((name: string, value: string) => {
      attributes[name] = value;
    }),
    appendChild: vi.fn((child: unknown) => {
      children.push(child);
      return child;
    }),
  };
}

describe("workspace graph layers", () => {
  it("creates the underlay, canvas, overlay and minimap in render order", () => {
    const document = {
      createElement: vi.fn((tagName: string) => createElement(tagName)),
      createElementNS: vi.fn((_namespace: string, tagName: string) =>
        createElement(tagName),
      ),
    };
    const stage = {
      ownerDocument: document,
      appendChild: vi.fn((child: unknown) => child),
    } as unknown as HTMLElement;

    const layers = createWorkspaceGraphLayers(stage);
    const underlay = layers.underlay as unknown as ReturnType<
      typeof createElement
    >;
    const overlay = layers.overlay as unknown as ReturnType<
      typeof createElement
    >;

    expect(underlay.attributes).toMatchObject({
      class: "ws-terr",
      id: "wsTerr",
      "aria-hidden": "true",
    });
    expect(layers.canvas).toMatchObject({
      className: "ws-canvas",
      id: "wsCanvas",
    });
    expect(overlay.className).toBe("ws-overlay");
    expect(overlay.children).toHaveLength(1);
    expect(layers.minimapHost.className).toBe("ws-mini");
    expect(layers.minimap.id).toBe("wsMini");
    expect(stage.appendChild).toHaveBeenNthCalledWith(1, layers.underlay);
    expect(stage.appendChild).toHaveBeenNthCalledWith(2, layers.canvas);
    expect(stage.appendChild).toHaveBeenNthCalledWith(3, layers.overlay);
    expect(stage.appendChild).toHaveBeenNthCalledWith(4, layers.minimapHost);
  });
});
