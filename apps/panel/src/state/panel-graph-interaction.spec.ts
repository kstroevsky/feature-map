import { describe, expect, it } from "vitest";
import {
  bindPanelGraphInteraction,
  type PanelGraphInteractionFields,
} from "./panel-graph-interaction";

const initial: PanelGraphInteractionFields = {
  gsel: [],
  peek: "",
  gpop: "",
  listNew: false,
  popFocus: "",
  listDel: "",
  qDrag: "",
  linkKind: "needs",
};

describe("panel graph interaction", () => {
  it("owns graph selection and preview with defensive selection copies", () => {
    const legacyState = { ...initial };
    const interaction = bindPanelGraphInteraction(legacyState);
    const ids = ["feature-a", "feature-b"];

    interaction.setGraphSelection(ids);
    interaction.setPeek("feature-c");
    ids.push("feature-c");

    expect(interaction.getState()).toMatchObject({
      gsel: ["feature-a", "feature-b"],
      peek: "feature-c",
    });
    expect(legacyState.gsel).toEqual(["feature-a", "feature-b"]);
  });

  it("preserves popup, list-creation, and focus transition behavior", () => {
    const legacyState = { ...initial };
    const interaction = bindPanelGraphInteraction(legacyState);

    interaction.openListCreation();
    expect(interaction.getState()).toMatchObject({
      gpop: "lists",
      listNew: true,
      popFocus: "lists",
    });

    interaction.toggleGraphPopup("lists");
    expect(interaction.getState()).toMatchObject({
      gpop: "",
      listNew: false,
      popFocus: "",
    });

    interaction.openListCreation();
    interaction.toggleGraphPopup("filters");
    expect(interaction.getState()).toMatchObject({
      gpop: "filters",
      listNew: false,
      popFocus: "filters",
    });
  });

  it("synchronizes queue, link, and list-confirmation state through legacy fields", () => {
    const legacyState = { ...initial, other: "preserved" };
    const interaction = bindPanelGraphInteraction(legacyState);

    interaction.setQueueDrag("feature-a");
    interaction.setLinkKind("related");
    interaction.setListDeleteConfirmation("list-a");
    interaction.setPopupFocus("lists");

    expect(legacyState).toMatchObject({
      qDrag: "feature-a",
      linkKind: "related",
      listDel: "list-a",
      popFocus: "lists",
      other: "preserved",
    });

    legacyState.qDrag = "";
    legacyState.linkKind = "needs";
    expect(interaction.getState()).toMatchObject({
      qDrag: "",
      linkKind: "needs",
    });
  });

  it("isolates independent panel instances", () => {
    const first = bindPanelGraphInteraction({ ...initial });
    const second = bindPanelGraphInteraction({ ...initial });

    first.setGraphSelection(["feature-a"]);
    first.setGraphPopup("lists");

    expect(first.getState()).toMatchObject({
      gsel: ["feature-a"],
      gpop: "lists",
    });
    expect(second.getState()).toMatchObject({ gsel: [], gpop: "" });
  });
});
