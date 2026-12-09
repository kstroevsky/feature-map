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
});
