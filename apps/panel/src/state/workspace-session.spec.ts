import { describe, expect, it } from "vitest";
import {
  bindWorkspaceSession,
  type WorkspaceSessionFields,
} from "./workspace-session";

const initial: WorkspaceSessionFields = {
  peek: "",
  focus: "",
  list: "",
  menu: "",
  confirmDeleteList: "",
  listQuery: "",
  menuFocus: false,
  afocus: "",
};

describe("workspace session", () => {
  it("publishes legacy and store updates without redundant notifications", () => {
    const legacyState = { ...initial };
    const session = bindWorkspaceSession(legacyState);
    const observations: string[] = [];
    const unsubscribe = session.subscribe((state) => {
      observations.push(`${state.peek}/${state.menu}/${state.listQuery}`);
    });

    legacyState.peek = "export";
    legacyState.peek = "export";
    session.setState({ menu: "lists", listQuery: "onboarding" });
    unsubscribe();
    legacyState.menuFocus = true;

    expect(observations).toEqual(["export//", "export/lists/onboarding"]);
    expect(session.getState()).toMatchObject({
      peek: "export",
      menu: "lists",
      listQuery: "onboarding",
      menuFocus: true,
    });
    expect(legacyState.menuFocus).toBe(true);
    expect(Object.keys(legacyState)).toContain("peek");
  });

  it("isolates independent workspace sessions", () => {
    const first = bindWorkspaceSession({ ...initial });
    const second = bindWorkspaceSession({ ...initial });

    first.setState({ list: "priority", focus: "export" });

    expect(first.getState()).toMatchObject({
      list: "priority",
      focus: "export",
    });
    expect(second.getState()).toMatchObject({ list: "", focus: "" });
  });

  it("keeps semantic zoom level linked to the legacy workspace field", () => {
    const legacyState = { ...initial };
    const session = bindWorkspaceSession(legacyState);

    expect(session.getState().level).toBeUndefined();
    legacyState.level = "macro";
    expect(session.getState().level).toBe("macro");

    session.setState({ level: "micro" });

    expect(legacyState.level).toBe("micro");
    expect(Object.keys(legacyState)).toContain("level");
  });

  it("keeps key-section visibility linked through immutable updates", () => {
    const legacyState = { ...initial };
    const session = bindWorkspaceSession(legacyState);

    legacyState.keyFlip = { areas: true };
    expect(session.getState().keyFlip).toEqual({ areas: true });

    session.setState({
      keyFlip: { ...session.getState().keyFlip, features: true },
    });

    expect(legacyState.keyFlip).toEqual({ areas: true, features: true });
  });
});
