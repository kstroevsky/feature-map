import { describe, expect, it } from "vitest";
import {
  bindPanelAssistantState,
  type PanelAssistantFeatureState,
  type PanelAssistantStateFields,
} from "./panel-assistant-state";

const initial: PanelAssistantStateFields = { ws: {} };

const featureState: PanelAssistantFeatureState = {
  kind: "risk",
  answer: "legacy answer",
  title: "Legacy title",
  saveKind: "risk",
  busy: true,
  err: "legacy error",
  can: "available",
  sending: false,
  sent: "",
  err2: "",
  taskNotice: "",
};

describe("panel assistant state", () => {
  it("creates isolated defaults for features on demand", () => {
    const legacyState = { ...initial };
    const assistant = bindPanelAssistantState(legacyState);

    expect(assistant.getFeature("feature-a")).toEqual({
      kind: "idea",
      answer: "",
      title: "",
      saveKind: "idea",
      busy: false,
      err: "",
      can: "",
      sending: false,
      sent: "",
      err2: "",
      taskNotice: "",
    });
    assistant.setKind("feature-a", "question");

    expect(assistant.getFeature("feature-a").kind).toBe("question");
    expect(assistant.getFeature("feature-b").kind).toBe("idea");
  });

  it("keeps request and handoff transitions immutable", () => {
    const legacyState = { ...initial };
    const assistant = bindPanelAssistantState(legacyState);
    assistant.getFeature("feature-a");
    const previousMap = legacyState.ws;
    const previousFeature = legacyState.ws["feature-a"];

    assistant.beginAnswer("feature-a", "Acceptance criteria", "criterion");
    assistant.setAnswer("feature-a", "First streamed answer");
    assistant.completeAnswer("feature-a", "Final answer");
    assistant.beginSend("feature-a");
    assistant.completeSend("feature-a", "2026-12-13T18:00:00.000Z");
    assistant.setPermissionStatus("feature-a", "available");

    expect(assistant.getState().ws["feature-a"]).toEqual({
      kind: "idea",
      answer: "Final answer",
      title: "Acceptance criteria",
      saveKind: "criterion",
      busy: false,
      err: "",
      can: "available",
      sending: false,
      sent: "2026-12-13T18:00:00.000Z",
      err2: "",
      taskNotice: "",
    });
    expect(legacyState.ws).toBe(assistant.getState().ws);
    expect(legacyState.ws).not.toBe(previousMap);
    expect(legacyState.ws["feature-a"]).not.toBe(previousFeature);
    expect(previousFeature).toMatchObject({
      answer: "",
      title: "",
      busy: false,
      sending: false,
    });
  });

  it("preserves streamed answers and records failures", () => {
    const assistant = bindPanelAssistantState({ ...initial });
    assistant.beginAnswer("feature-a", "Question", "idea");
    assistant.setAnswer("feature-a", "Partial answer");
    assistant.failAnswer("feature-a", "Claude did not answer. Try again.");

    expect(assistant.getFeature("feature-a")).toMatchObject({
      answer: "Partial answer",
      busy: false,
      err: "Claude did not answer. Try again.",
    });

    assistant.beginSend("feature-a");
    assistant.failSend("feature-a", "Not sent. Your text is kept; try again.");
    expect(assistant.getFeature("feature-a")).toMatchObject({
      sending: false,
      err2: "Not sent. Your text is kept; try again.",
    });
  });

  it("keeps the enumerable legacy field synchronized in both directions", () => {
    const legacyState = { ...initial };
    const assistant = bindPanelAssistantState(legacyState);
    legacyState.ws = { "feature-a": { ...featureState } };

    expect(assistant.getState().ws["feature-a"]).toEqual(featureState);
    expect(Object.keys(legacyState)).toContain("ws");

    assistant.clearAnswer("feature-a");
    expect(legacyState.ws["feature-a"]).toMatchObject({
      answer: "",
      title: "",
    });
  });

  it("keeps independent panel instances isolated", () => {
    const first = bindPanelAssistantState({ ...initial });
    const second = bindPanelAssistantState({ ...initial });

    first.beginAnswer("feature-a", "Question", "idea");
    first.setAnswer("feature-a", "First panel answer");

    expect(first.getFeature("feature-a").answer).toBe("First panel answer");
    expect(second.getFeature("feature-a").answer).toBe("");
  });
});
