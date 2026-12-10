import { describe, expect, it } from "vitest";
import {
  formatFeatureContext,
  type FeatureContextInput,
} from "./feature-context";

const completeContext: FeatureContextInput = {
  productName: "Shop",
  rules: ["Prefer existing components", "Keep keyboard access"],
  feature: {
    name: "Checkout",
    area: "Commerce",
    description: "Complete a purchase",
    roadmap: {
      phase: "now",
      phaseTitle: "Now",
      phaseSummary: "First release",
      inferred: true,
      inferredFromApp: true,
      moved: true,
      movedFrom: "Later",
    },
    priority: "Must",
    design: "Outlined",
    designNote: "Needs review",
  },
  app: {
    status: "Seen in the built app",
    screens: ["Cart", "Payment"],
    examples: ["Cart:submit", "Payment:confirm"],
    checkedCount: 3,
  },
  variants: [
    { title: "Compact", boards: ["Cart", "Payment"], choice: "chosen" },
    { title: "Expanded", boards: ["Cart"], choice: "not chosen" },
  ],
  variantWhy: "The compact path is clearer",
  boundDesignElements: ["Cart card", "Pay button", "Cart card"],
  flows: [
    {
      title: "Purchase",
      steps: [
        { number: 1, title: "Review" },
        { number: 2, title: "Pay" },
      ],
    },
  ],
  decisions: [
    {
      question: "Allow guest checkout?",
      status: "open",
      decision: "Keep guest checkout",
    },
  ],
  conflicts: [{ title: "Button label differs", resolution: "Use Pay" }],
  suggestions: [
    { status: "", title: "Save card", proposal: "Offer an optional save" },
  ],
  pmNote: "Review the payment copy",
  ideas: [{ kindLabel: "Idea", text: "Move total above button" }],
};

describe("feature prompt context formatter", () => {
  it("preserves the legacy section order and wording", () => {
    expect(formatFeatureContext(completeContext)).toBe(
      [
        "Product: Shop",
        "Rules every feature follows:",
        "- Prefer existing components",
        "- Keep keyboard access",
        "",
        "Feature: Checkout (area: Commerce)",
        "What it is: Complete a purchase",
        "Roadmap: Now, First release (phase from the app check: the app already has it) (moved by the PM from Later)",
        "Priority: Must",
        "Design: Outlined (Needs review)",
        "In the app: Seen in the built app (screens: Cart, Payment); e.g. Cart:submit, Payment:confirm; checked: 3",
        "Drawn more than one way: Compact (Cart, Payment; chosen); Expanded (Cart; not chosen). Why: The compact path is clearer",
        "Bound design elements: Cart card; Pay button",
        'User flow "Purchase", steps 1 Review, 2 Pay',
        "Open product question: Allow guest checkout? (open; decision: Keep guest checkout)",
        "Conflict between boards: Button label differs. Use Pay",
        "Suggestion (not decided): Save card. Offer an optional save",
        "PM note: Review the payment copy",
        "Ideas and notes so far:",
        "- Idea: Move total above button",
      ].join("\n"),
    );
  });

  it("omits unavailable sections and preserves unplaced and empty-section wording", () => {
    expect(
      formatFeatureContext({
        productName: "this product",
        rules: [],
        feature: {
          name: "Search",
          area: "Core",
          description: "",
          roadmap: {
            phase: "-",
            inferred: false,
            inferredFromApp: false,
            moved: false,
          },
          priority: "not set",
          design: "Not designed",
        },
        app: null,
        variants: [],
        boundDesignElements: [],
        flows: [],
        decisions: [],
        conflicts: [],
        suggestions: [],
        ideas: [],
      }),
    ).toBe(
      [
        "Product: this product",
        "Rules every feature follows:",
        "",
        "Feature: Search (area: Core)",
        "What it is: ",
        "Roadmap: not placed in a phase",
        "Priority: not set",
        "Design: Not designed",
        "Bound design elements: ",
      ].join("\n"),
    );
  });

  it("omits absent optional sections and defaults an unset suggestion status", () => {
    expect(
      formatFeatureContext({
        productName: "Shop",
        rules: [],
        feature: {
          name: "Search",
          area: "Core",
          description: "Find a product",
          roadmap: {
            phase: "now",
            phaseTitle: "Now",
            phaseSummary: "First release",
            inferred: false,
            inferredFromApp: false,
            moved: false,
          },
          priority: "not set",
          design: "Not designed",
        },
        flows: [],
        decisions: [],
        conflicts: [],
        suggestions: [
          { title: "Search history", proposal: "Keep recent searches" },
        ],
        ideas: [],
      }),
    ).toBe(
      [
        "Product: Shop",
        "Rules every feature follows:",
        "",
        "Feature: Search (area: Core)",
        "What it is: Find a product",
        "Roadmap: Now, First release",
        "Priority: not set",
        "Design: Not designed",
        "Suggestion (not decided): Search history. Keep recent searches",
      ].join("\n"),
    );
  });

  it("retains the first twelve unique bindings and the latest fifteen ideas", () => {
    const boundDesignElements = [
      "A",
      "B",
      "A",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M",
    ];
    const ideas = Array.from({ length: 16 }, (_, index) => ({
      kindLabel: "Kind " + (index + 1),
      text: "Text " + (index + 1),
    }));

    const output = formatFeatureContext({
      ...completeContext,
      app: null,
      variants: [],
      variantWhy: "",
      boundDesignElements,
      flows: [],
      decisions: [],
      conflicts: [],
      suggestions: [],
      pmNote: "",
      ideas,
    });

    expect(output).toContain(
      "Bound design elements: A; B; C; D; E; F; G; H; I; J; K; L",
    );
    expect(output).not.toContain(
      "Bound design elements: A; B; C; D; E; F; G; H; I; J; K; L; M",
    );
    expect(output).not.toContain("- Kind 1: Text 1");
    expect(output).toContain("- Kind 2: Text 2");
    expect(output).toContain("- Kind 16: Text 16");
  });
});
