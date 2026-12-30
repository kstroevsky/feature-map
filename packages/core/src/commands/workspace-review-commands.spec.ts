import { describe, expect, it, vi } from "vitest";
import {
  planWorkspaceReviewCommand,
  type WorkspaceReviewCommandContext,
} from "./workspace-review-commands";

function createContext(): WorkspaceReviewCommandContext {
  return {
    isSuggestion: vi.fn((id) => id === "suggestion-1"),
    isDecision: vi.fn((id) => id === "decision-1" || id === "conflict-1"),
    isFlow: vi.fn((id) => id === "flow-1"),
    isFeature: vi.fn((id) => id === "feature-1" || id === "feature-2"),
  };
}

describe("workspace review commands", () => {
  it("plans the suggestion triage states including clearing back to waiting", () => {
    const context = createContext();
    for (const status of ["", "accepted", "later", "rejected"] as const) {
      expect(
        planWorkspaceReviewCommand(
          { type: "review.setSuggestionStatus", id: "suggestion-1", status },
          context,
        ),
      ).toEqual([{ kind: "sugg", id: "suggestion-1", patch: { status } }]);
    }
  });

  it("plans question and conflict status values in the shared decision collection", () => {
    const context = createContext();
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.setQuestionStatus",
          id: "decision-1",
          status: "decided",
        },
        context,
      ),
    ).toEqual([
      { kind: "dec", id: "decision-1", patch: { status: "decided" } },
    ]);
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.setConflictStatus",
          id: "conflict-1",
          status: "resolved",
        },
        context,
      ),
    ).toEqual([
      { kind: "dec", id: "conflict-1", patch: { status: "resolved" } },
    ]);
  });

  it("writes an answer and its status in one write, so one undo takes back both", () => {
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.setDecisionText",
          id: "decision-1",
          text: "Only this bar",
          status: "decided",
        },
        createContext(),
      ),
    ).toEqual([
      {
        kind: "dec",
        id: "decision-1",
        patch: { text: "Only this bar", status: "decided" },
      },
    ]);
  });

  it("preserves decision text and flow review notes", () => {
    const context = createContext();
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.setDecisionText",
          id: "decision-1",
          text: "Use the simpler design",
        },
        context,
      ),
    ).toEqual([
      {
        kind: "dec",
        id: "decision-1",
        patch: { text: "Use the simpler design" },
      },
    ]);
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.setFlowNote",
          id: "flow-1",
          note: "Clarify the final step",
        },
        context,
      ),
    ).toEqual([
      {
        kind: "flow",
        id: "flow-1",
        patch: { note: "Clarify the final step" },
      },
    ]);
  });

  it("stores proposed flows as the legacy empty status", () => {
    const context = createContext();
    for (const [status, saved] of [
      ["proposed", ""],
      ["agreed", "agreed"],
      ["changes", "changes"],
    ] as const) {
      expect(
        planWorkspaceReviewCommand(
          { type: "review.setFlowStatus", id: "flow-1", status },
          context,
        ),
      ).toEqual([{ kind: "flow", id: "flow-1", patch: { status: saved } }]);
    }
  });

  it("accepts a design match only for a known feature", () => {
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.acceptDesignMatch",
          key: "binding-1",
          feature: "feature-1",
          proposalHash: "a".repeat(64),
        },
        createContext(),
      ),
    ).toEqual([
      {
        kind: "heal",
        id: "binding-1",
        patch: {
          accepted: true,
          feature: "feature-1",
          proposalHash: "a".repeat(64),
        },
      },
    ]);
  });

  it("rejects unknown records, invalid statuses, and malformed note values", () => {
    const context = createContext();
    expect(() =>
      planWorkspaceReviewCommand(
        { type: "review.setSuggestionStatus", id: "missing", status: "later" },
        context,
      ),
    ).toThrow("Unknown workspace suggestion: missing");
    expect(() =>
      planWorkspaceReviewCommand(
        {
          type: "review.setSuggestionStatus",
          id: "suggestion-1",
          status: "custom" as "later",
        },
        context,
      ),
    ).toThrow("Unsupported suggestion status: custom");
    expect(() =>
      planWorkspaceReviewCommand(
        {
          type: "review.setFlowNote",
          id: "flow-1",
          note: 42 as unknown as string,
        },
        context,
      ),
    ).toThrow("Flow review note must be a string");
    expect(() =>
      planWorkspaceReviewCommand(
        {
          type: "review.acceptDesignMatch",
          key: "binding-1",
          feature: "missing",
          proposalHash: "a".repeat(64),
        },
        context,
      ),
    ).toThrow("Unknown workspace feature: missing");
    expect(() =>
      planWorkspaceReviewCommand(
        {
          type: "review.acceptDesignMatch",
          key: "binding-1",
          feature: "feature-1",
          proposalHash: "stale",
        },
        context,
      ),
    ).toThrow("Design match proposal hash must be a SHA-256 digest");
  });

  it("validates every feature in a multi-feature design binding", () => {
    const context = createContext();
    expect(
      planWorkspaceReviewCommand(
        {
          type: "review.acceptDesignMatch",
          key: "binding-1",
          feature: "feature-1:2 feature-2~compact",
          proposalHash: "a".repeat(64),
        },
        context,
      ),
    ).toEqual([
      {
        kind: "heal",
        id: "binding-1",
        patch: {
          accepted: true,
          feature: "feature-1:2 feature-2~compact",
          proposalHash: "a".repeat(64),
        },
      },
    ]);
    expect(() =>
      planWorkspaceReviewCommand(
        {
          type: "review.acceptDesignMatch",
          key: "binding-1",
          feature: "feature-1:2 missing~compact",
          proposalHash: "a".repeat(64),
        },
        context,
      ),
    ).toThrow("Unknown workspace feature: missing");
    expect(() =>
      planWorkspaceReviewCommand(
        {
          type: "review.acceptDesignMatch",
          key: "binding-1",
          feature: "  ",
          proposalHash: "a".repeat(64),
        },
        context,
      ),
    ).toThrow(
      "Design match feature reference must contain at least one feature ID",
    );
  });
});
