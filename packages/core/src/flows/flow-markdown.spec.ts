import { describe, expect, it } from "vitest";
import { formatFlowMarkdown, type FlowMarkdownOptions } from "./flow-markdown";

const options: FlowMarkdownOptions = {
  phaseLabel: "possible from Later",
  reviewLabel: "Needs changes",
  note: "Check  the\nmissing   confirmation",
  featureName: (id) => ({ a: "Export", b: "Settings" })[id as "a" | "b"],
  stateNames: {
    play: "Plays on the design",
    drawn: "Drawn, not bound yet",
    none: "Not drawn",
  },
  pageUrl: "https://example.test/map",
};

describe("flow Markdown export", () => {
  it("keeps the original step, gap, review, feature-name and note formatting", () => {
    const text = formatFlowMarkdown(
      {
        id: "checkout",
        title: "Checkout",
        persona: "Customer",
        goal: "Pay quickly",
        steps: [
          {
            n: 1,
            title: "Choose",
            screen: "shop",
            screenName: "Shopping",
            does: "Select product.",
            features: ["a", "b"],
            state: "play",
            gap: "",
          },
          {
            n: 2,
            title: "Finish",
            screen: "summary",
            screenName: "Summary",
            does: "Confirm purchase.",
            features: [],
            state: "none",
            gap: "Missing screen",
          },
        ],
      },
      options,
    );

    expect(text).toBe(
      [
        "## Checkout",
        "",
        "Customer · possible from Later · Needs changes",
        "",
        "Pay quickly",
        "",
        "1. **Choose** (shop · Shopping). Select product. Features: Export, Settings. Design: plays on the design.",
        "2. **Finish** (summary · Summary). Confirm purchase. Features: . Design: not drawn (Missing screen).",
        "",
        "Note: Check the missing confirmation",
        "",
        "https://example.test/map#checkout",
      ].join("\n"),
    );
  });

  it("leaves out a missing persona, screen and description", () => {
    const text = formatFlowMarkdown(
      {
        id: "bare",
        title: "Bare",
        persona: "",
        goal: "Go",
        steps: [
          {
            n: 1,
            title: "Step",
            screen: "",
            screenName: "",
            does: "",
            features: ["a"],
            state: "none",
            gap: "",
          },
        ],
      },
      options,
    );
    expect(text).toContain("\n\npossible from Later · Needs changes\n\n");
    expect(text).toContain(
      "\n1. **Step**. Features: Export. Design: not drawn.\n",
    );
  });

  it("prints unphased and empty flows without inventing steps or notes", () => {
    expect(
      formatFlowMarkdown(
        {
          id: "empty",
          title: "Empty",
          persona: "Guest",
          goal: "Browse",
          steps: [],
        },
        {
          ...options,
          phaseLabel: "not phased",
          reviewLabel: "Proposed",
          note: "",
        },
      ),
    ).toBe(
      "## Empty\n\nGuest · not phased · Proposed\n\nBrowse\n\n\nhttps://example.test/map#empty",
    );
  });
});
