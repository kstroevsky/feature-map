import { describe, expect, it, vi } from "vitest";
import { createWorkspaceGraphLibrary } from "./workspace-graph-library";
import { createWorkspaceGraphLibraryController } from "./workspace-graph-library-controller";

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("workspace graph library controller", () => {
  it("starts one load and publishes ready before calling onLoaded", async () => {
    const library = createWorkspaceGraphLibrary();
    const request = deferred<{ Graph: string }>();
    const loaded = vi.fn(() => {
      expect(library.getState().status).toBe("ready");
    });
    const failed = vi.fn();
    const controller = createWorkspaceGraphLibraryController({
      library,
      load: () => request.promise,
    });

    const first = controller.load({ onLoaded: loaded, onFailed: failed });
    const duplicate = controller.load({
      onLoaded: vi.fn(),
      onFailed: vi.fn(),
    });

    expect(first).not.toBeNull();
    expect(duplicate).toBeNull();
    expect(library.getState().status).toBe("loading");
    request.resolve({ Graph: "G6" });
    await first;

    expect(loaded).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
    expect(library.getState().status).toBe("ready");
  });

  it("marks failures and permits a retry after resetting to idle", async () => {
    const library = createWorkspaceGraphLibrary();
    let attempts = 0;
    const loaded = vi.fn();
    const failed = vi.fn(() => {
      expect(library.getState().status).toBe("failed");
    });
    const controller = createWorkspaceGraphLibraryController({
      library,
      load: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error("offline"))
          : Promise.resolve({ Graph: "G6" });
      },
    });

    await controller.load({ onLoaded: loaded, onFailed: failed });
    expect(library.getState().status).toBe("failed");
    expect(failed).toHaveBeenCalledOnce();

    controller.retry();
    expect(library.getState().status).toBe("idle");
    await controller.load({ onLoaded: loaded, onFailed: failed });

    expect(attempts).toBe(2);
    expect(loaded).toHaveBeenCalledOnce();
    expect(library.getState().status).toBe("ready");
  });
});
