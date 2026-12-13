import { describe, expect, it } from "vitest";
import { createWorkspaceGraphLibrary } from "./workspace-graph-library";

describe("workspace graph library", () => {
  it("tracks loading, ready, and failed states without redundant notifications", () => {
    const library = createWorkspaceGraphLibrary();
    const observations: string[] = [];
    const unsubscribe = library.subscribe((state) => {
      observations.push(state.status);
    });

    library.getState().setStatus("loading");
    library.getState().setStatus("loading");
    library.getState().setStatus("ready");
    library.getState().setStatus("failed");
    unsubscribe();
    library.getState().setStatus("idle");

    expect(observations).toEqual(["loading", "ready", "failed"]);
    expect(library.getState().status).toBe("idle");
  });

  it("isolates independent graph-library lifecycles", () => {
    const first = createWorkspaceGraphLibrary();
    const second = createWorkspaceGraphLibrary();

    first.getState().setStatus("loading");
    first.getState().setStatus("ready");

    expect(first.getState().status).toBe("ready");
    expect(second.getState().status).toBe("idle");
  });
});
