import { describe, expect, it, vi } from "vitest";
import { createWorkspaceGraphLibraryLoader } from "./workspace-graph-library-loader";

function createHarness(search = "") {
  const scripts: HTMLScriptElement[] = [];
  const createElement = vi.fn(
    () =>
      ({
        src: "",
        integrity: "",
        crossOrigin: "",
        async: false,
        onload: null,
        onerror: null,
      }) as unknown as HTMLScriptElement,
  );
  const appendChild = vi.fn((script: Node) => {
    scripts.push(script as HTMLScriptElement);
    return script;
  });
  const document = {
    createElement,
    head: { appendChild },
  } as unknown as Document;
  let library: { Graph: string } | null = null;

  return {
    scripts,
    createElement,
    appendChild,
    setLibrary(value: { Graph: string } | null) {
      library = value;
    },
    load: createWorkspaceGraphLibraryLoader({
      document,
      search: () => search,
      getLibrary: () => library,
    }),
  };
}

function scriptAt(
  scripts: HTMLScriptElement[],
  index: number,
): HTMLScriptElement {
  const script = scripts[index];
  if (!script) throw new Error(`Expected script at index ${index}`);
  return script;
}

function dispatchLoad(script: HTMLScriptElement) {
  script.onload?.call(script, new Event("load"));
}

function dispatchError(script: HTMLScriptElement) {
  script.onerror?.call(script, new Event("error"));
}

describe("workspace graph library loader", () => {
  it("returns an already loaded library without adding a script", async () => {
    const harness = createHarness();
    const library = { Graph: "G6" };
    harness.setLibrary(library);

    await expect(harness.load()).resolves.toBe(library);
    expect(harness.createElement).not.toHaveBeenCalled();
  });

  it("loads the pinned CDN build once and shares an in-flight request", async () => {
    const harness = createHarness("?project=demo");
    const first = harness.load();
    const second = harness.load();
    const script = scriptAt(harness.scripts, 0);

    expect(second).toBe(first);
    expect(harness.scripts).toHaveLength(1);
    expect(script.src).toBe(
      "https://cdn.jsdelivr.net/npm/@antv/g6@5.1.1/dist/g6.min.js",
    );
    expect(script.integrity).toBe(
      "sha384-UD8c5szelcdeclSWhUiFuz1tiZeIweaJygrWmWcSllSAfocHUyRyQZ5iiQ0J1MGm",
    );
    expect(script.crossOrigin).toBe("anonymous");
    expect(script.async).toBe(true);

    const library = { Graph: "G6" };
    harness.setLibrary(library);
    dispatchLoad(script);

    await expect(first).resolves.toBe(library);
  });

  it("uses the local pinned file for offline browser tests", async () => {
    const harness = createHarness("?g6=local");
    const request = harness.load();
    const script = scriptAt(harness.scripts, 0);

    expect(script.src).toBe("g6.min.js");
    harness.setLibrary({ Graph: "G6" });
    dispatchLoad(script);
    await expect(request).resolves.toEqual({ Graph: "G6" });
  });

  it("rejects a failed request and permits a retry", async () => {
    const harness = createHarness();
    const first = harness.load();
    dispatchError(scriptAt(harness.scripts, 0));

    await expect(first).rejects.toThrow("G6 did not load");

    const second = harness.load();
    expect(harness.scripts).toHaveLength(2);
    harness.setLibrary({ Graph: "G6" });
    dispatchLoad(scriptAt(harness.scripts, 1));
    await expect(second).resolves.toEqual({ Graph: "G6" });
  });

  it("rejects a script that loads without exposing G6 and permits retry", async () => {
    const harness = createHarness();
    const first = harness.load();
    dispatchLoad(scriptAt(harness.scripts, 0));

    await expect(first).rejects.toThrow("G6 missing");
    expect(harness.load()).not.toBe(first);
    expect(harness.scripts).toHaveLength(2);
  });

  it("permits retry when the document rejects script insertion", async () => {
    const harness = createHarness();
    const insertionError = new Error("head unavailable");
    harness.appendChild.mockImplementationOnce(() => {
      throw insertionError;
    });

    await expect(harness.load()).rejects.toBe(insertionError);

    const second = harness.load();
    expect(harness.createElement).toHaveBeenCalledTimes(2);
    expect(harness.appendChild).toHaveBeenCalledTimes(2);
    expect(harness.scripts).toHaveLength(1);
    harness.setLibrary({ Graph: "G6" });
    dispatchLoad(scriptAt(harness.scripts, 0));
    await expect(second).resolves.toEqual({ Graph: "G6" });
  });
});
