import { describe, expect, it } from "vitest";
import {
  bindPanelDisclosureState,
  type PanelDisclosureStateFields,
} from "./panel-disclosure-state";

const initial: PanelDisclosureStateFields = {
  openTA: {},
  allEls: {},
  actAll: false,
};

describe("panel disclosure state", () => {
  it("opens text areas with immutable keyed updates", () => {
    const legacyState = { ...initial };
    const previous = legacyState.openTA;
    const disclosure = bindPanelDisclosureState(legacyState);

    disclosure.markTextAreaOpen("dec:question-a");
    disclosure.markTextAreaOpen("dec:question-a");

    expect(disclosure.getState().openTA).toEqual({ "dec:question-a": 1 });
    expect(legacyState.openTA).toEqual({ "dec:question-a": 1 });
    expect(previous).toEqual({});
  });

  it("toggles keyed detail expansion and activity expansion immutably", () => {
    const legacyState = { ...initial };
    const previous = legacyState.allEls;
    const disclosure = bindPanelDisclosureState(legacyState);

    disclosure.toggleExpanded("ev:feature-a");
    disclosure.toggleExpanded("app:feature-a");
    disclosure.toggleActivityExpanded();

    expect(disclosure.getState()).toMatchObject({
      allEls: { "ev:feature-a": true, "app:feature-a": true },
      actAll: true,
    });
    expect(legacyState).toMatchObject({
      allEls: { "ev:feature-a": true, "app:feature-a": true },
      actAll: true,
    });
    expect(previous).toEqual({});

    disclosure.toggleExpanded("ev:feature-a");
    disclosure.toggleActivityExpanded();
    expect(disclosure.getState()).toMatchObject({
      allEls: { "ev:feature-a": false, "app:feature-a": true },
      actAll: false,
    });
  });

  it("keeps independent panel instances isolated", () => {
    const first = bindPanelDisclosureState({ ...initial });
    const second = bindPanelDisclosureState({ ...initial });

    first.markTextAreaOpen("flow:flow-a");
    first.toggleExpanded("feature-a");

    expect(first.getState()).toMatchObject({
      openTA: { "flow:flow-a": 1 },
      allEls: { "feature-a": true },
    });
    expect(second.getState()).toMatchObject({ openTA: {}, allEls: {} });
  });
});
