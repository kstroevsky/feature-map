import { describe, expect, it } from "vitest";
import {
  planWorkspaceIdeaCommand,
  type WorkspaceIdeaCommand,
} from "./workspace-idea-commands";

const ideas: Record<string, Record<string, unknown>> = {
  existing: { f: "export", kind: "risk", text: "Review limits", done: false },
};

const context = {
  isFeature: (id: string) => ["export", "settings"].includes(id),
  getIdea: (id: string) => ideas[id],
};

describe("workspace idea commands", () => {
  it("creates ideas with host-supplied identity and timestamps and bounded text", () => {
    const text = "A".repeat(4001);
    const command: WorkspaceIdeaCommand = {
      type: "idea.create",
      entries: [
        {
          id: "idea-1",
          featureId: "export",
          kind: "question",
          text,
          createdAt: "2026-12-13T10:00:00.000Z",
        },
        {
          id: "idea-2",
          featureId: "settings",
          kind: "sent",
          text: "Sent to Claude",
          createdAt: "2026-12-13T10:00:01.000Z",
        },
      ],
    };

    expect(planWorkspaceIdeaCommand(command, context)).toEqual([
      {
        kind: "idea",
        id: "idea-1",
        patch: {
          f: "export",
          kind: "question",
          text: "A".repeat(4000),
          done: false,
          created: "2026-12-13T10:00:00.000Z",
        },
      },
      {
        kind: "idea",
        id: "idea-2",
        patch: {
          f: "settings",
          kind: "sent",
          text: "Sent to Claude",
          done: false,
          created: "2026-12-13T10:00:01.000Z",
        },
      },
    ]);
    expect(text).toHaveLength(4001);
  });

  it("rejects duplicate IDs, missing features and malformed creation metadata", () => {
    const entry = {
      id: "idea-1",
      featureId: "export",
      kind: "question",
      text: "What if?",
      createdAt: "2026-12-13T10:00:00.000Z",
    };
    const create = (entries: (typeof entry)[]) =>
      planWorkspaceIdeaCommand({ type: "idea.create", entries }, context);

    expect(() => create([entry, entry])).toThrow("duplicate workspace idea ID");
    expect(() => create([{ ...entry, featureId: "missing" }])).toThrow(
      "Unknown workspace feature",
    );
    expect(() => create([{ ...entry, kind: "" }])).toThrow(
      "Workspace idea kind",
    );
    expect(() => create([{ ...entry, text: 42 as unknown as string }])).toThrow(
      "Workspace idea text",
    );
    expect(() => create([{ ...entry, createdAt: "" }])).toThrow(
      "Workspace idea timestamp",
    );
  });

  it("plans completion changes for existing ideas without mutating them", () => {
    const before = { ...ideas.existing };

    expect(
      planWorkspaceIdeaCommand(
        { type: "idea.setDone", id: "existing", done: true },
        context,
      ),
    ).toEqual([{ kind: "idea", id: "existing", patch: { done: true } }]);
    expect(ideas.existing).toEqual(before);
  });

  it("plans reversible document removal for existing ideas", () => {
    expect(
      planWorkspaceIdeaCommand(
        { type: "idea.delete", id: "existing" },
        context,
      ),
    ).toEqual([
      {
        kind: "idea",
        id: "existing",
        patch: { deleted: true },
        remove: true,
      },
    ]);
  });

  it("rejects missing idea records and malformed update commands", () => {
    expect(() =>
      planWorkspaceIdeaCommand(
        { type: "idea.setDone", id: "missing", done: true },
        context,
      ),
    ).toThrow("Unknown workspace idea");
    expect(() =>
      planWorkspaceIdeaCommand(
        { type: "idea.setDone", id: "existing", done: "yes" as never },
        context,
      ),
    ).toThrow("Workspace idea completion");
    expect(() =>
      planWorkspaceIdeaCommand({ type: "idea.delete", id: "" }, context),
    ).toThrow("Workspace idea ID");
    expect(() =>
      planWorkspaceIdeaCommand(
        { type: "idea.unknown" } as unknown as WorkspaceIdeaCommand,
        context,
      ),
    ).toThrow("Unsupported workspace idea command");
  });
});
