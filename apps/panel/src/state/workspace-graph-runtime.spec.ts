import { describe, expect, it } from "vitest";
import { createWorkspaceGraphRuntime } from "./workspace-graph-runtime";

describe("workspace graph runtime", () => {
  it("publishes transient interaction changes without redundant notifications", () => {
    const runtime = createWorkspaceGraphRuntime();
    const observations: Array<{
      hover: string;
      edge: unknown;
      lasso: unknown;
    }> = [];
    const unsubscribe = runtime.subscribe((state) => {
      observations.push({
        hover: state.hover,
        edge: state.edge,
        lasso: state.lasso,
      });
    });
    const edge = { source: "f:one", target: "f:two" };
    runtime.getState().setHover("f:one");
    runtime.getState().setHover("f:one");
    runtime.getState().setEdge(edge);
    runtime.getState().setEdge(edge);
    runtime.getState().setLasso(true);
    runtime.getState().setLasso(true);
    runtime.getState().setEdge(null);
    runtime.getState().setLasso(false);
    unsubscribe();
    runtime.getState().setHover("");

    expect(observations).toEqual([
      { hover: "f:one", edge: null, lasso: false },
      { hover: "f:one", edge, lasso: false },
      { hover: "f:one", edge, lasso: true },
      { hover: "f:one", edge: null, lasso: true },
      { hover: "f:one", edge: null, lasso: false },
    ]);
    expect(runtime.getState().hover).toBe("");
  });

  it("isolates independent graph runtimes", () => {
    const first = createWorkspaceGraphRuntime();
    const second = createWorkspaceGraphRuntime();

    first.getState().setHover("f:one");
    first.getState().setLasso(true);

    expect(first.getState()).toMatchObject({ hover: "f:one", lasso: true });
    expect(second.getState()).toMatchObject({
      hover: "",
      edge: null,
      lasso: false,
    });
  });
});
