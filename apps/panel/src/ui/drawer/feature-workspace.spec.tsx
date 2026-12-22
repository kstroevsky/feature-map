import { createStore } from "zustand/vanilla";
import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import type { PanelAssistantStateFields } from "../../state/panel-assistant-state";
import {
  FeatureWorkspace,
  type FeatureWorkspaceProps,
} from "./feature-workspace";

const assistantStore = createStore<PanelAssistantStateFields>(() => ({
  ws: {
    "report-export": {
      kind: "risk",
      answer: "Keep the exported report easy to scan.",
      title: "Export readability",
      saveKind: "idea",
      busy: false,
      err: "",
      can: "available",
      sending: false,
      sent: "2026-12-15T12:00:00.000Z",
      err2: "",
      taskNotice: "",
    },
  },
}));

const baseProps: FeatureWorkspaceProps = {
  featureId: "report-export",
  featureName: "Report export",
  confirmDeleteIdeaId: "",
  ideas: [
    {
      id: "idea-1",
      kind: "risk",
      text: "Preserve readable filenames.",
      by: "user-1",
      created: "2026-12-15T10:00:00.000Z",
      done: true,
    },
    {
      id: "idea-2",
      kind: "sent",
      text: "Add a progress indicator.",
      at: "2026-12-15T11:00:00.000Z",
    },
  ],
  tasks: [
    {
      id: "task-1",
      featureIds: ["report-export"],
      instruction: "Implement export progress.",
      context: {},
      status: "running",
      createdAt: "2026-12-15T11:30:00.000Z",
      updatedAt: "2026-12-15T11:45:00.000Z",
      by: "user-1",
      at: "2026-12-15T11:30:00.000Z",
    },
  ],
  canWrite: true,
  readOnlyMessage: "Editing requires access.",
  mode: "hosted",
  canAskClaude: true,
  kindOptions: [
    { k: "idea", t: "Idea" },
    { k: "risk", t: "Risk" },
  ],
  kindLabels: { idea: "Idea", risk: "Risk", sent: "Sent" },
  presets: [
    {
      t: "Explore edge cases",
      kind: "risk",
      q: "Which edge cases should we cover?",
    },
  ],
  names: { "user-1": "Anna" },
  drafts: {
    idea: "A draft note",
    ask: "A draft question",
    handoff: "A draft task",
  },
  assistantStore,
  taskDestination: {
    label: "Local task log",
    description: "Requests are recorded in the local task log.",
  },
  t: (text) => text,
  formatDate: () => "15 Dec 2026",
  onDraftChange: vi.fn(),
  onChangeKind: vi.fn(),
  onAddIdea: vi.fn(),
  onSetIdeaDone: vi.fn(),
  onArmDeleteIdea: vi.fn(),
  onDeleteIdea: vi.fn(),
  onAsk: vi.fn(),
  onSaveAnswer: vi.fn(),
  onClearAnswer: vi.fn(),
  onSendTask: vi.fn(),
  onCancelTask: vi.fn(),
};

describe("FeatureWorkspace", () => {
  it("renders ideas, assistant responses and task handoff controls", () => {
    const markup = renderToStaticMarkup(<FeatureWorkspace {...baseProps} />);

    expect(markup).toContain('data-fkey="ws:new:report-export"');
    expect(markup).toContain('data-fkey="ws-add"');
    expect(markup).toContain("Preserve readable filenames.");
    expect(markup).toContain("Add a progress indicator.");
    expect(markup).toContain("Implement export progress.");
    expect(markup).toContain("running");
    expect(markup).toContain("Mark cancelled");
    expect(markup).toContain("Anna · 15 Dec 2026");
    expect(markup).toContain('data-fkey="ws-p:Explore edge cases"');
    expect(markup).toContain('data-fkey="ws:ask:report-export"');
    expect(markup).toContain("Keep the exported report easy to scan.");
    expect(markup).toContain('data-fkey="ws-save"');
    expect(markup).toContain('data-fkey="ws:hand:report-export"');
    expect(markup).toContain('data-fkey="ws-send"');
    expect(markup).toContain("Sent to Local task log.");
  });

  it("preserves read-only messaging and hides write actions", () => {
    const markup = renderToStaticMarkup(
      <FeatureWorkspace
        {...baseProps}
        canWrite={false}
        canAskClaude={false}
        taskDestination={null}
      />,
    );

    expect(markup).toContain("Editing requires access.");
    expect(markup).toContain("Asking Claude is not available in this view.");
    expect(markup).toContain("Task handoff is unavailable here.");
    expect(markup).not.toContain('data-fkey="ws-add"');
    expect(markup).not.toContain('data-fkey="ws-save"');
    expect(markup).not.toContain('data-fkey="ws-send"');
  });

  it("restores the pending delete confirmation from workspace state", () => {
    const markup = renderToStaticMarkup(
      <FeatureWorkspace {...baseProps} confirmDeleteIdeaId="idea-1" />,
    );

    expect(markup).toContain("Delete for good?");
  });

  it("translates visible and accessible labels at render time", () => {
    const markup = renderToStaticMarkup(
      <FeatureWorkspace {...baseProps} t={(text) => `translated:${text}`} />,
    );

    expect(markup).toContain("translated:Ideas and notes");
    expect(markup).toContain("translated:Risk");
    expect(markup).toContain(
      'aria-label="translated:New note on Report export"',
    );
    expect(markup).toContain("translated:Send to Local task log");
  });

  it("renders full task results, linked proposals, inline triage actions, and hides triage when read-only", () => {
    const taskWithResult = {
      id: "task-2",
      featureIds: ["report-export"],
      instruction: "Audit report export edge cases.",
      context: {},
      status: "completed" as const,
      assignee: "Claude Code",
      result: {
        summary: "Found empty-page bug and proposed fix.",
        details: "Checked src/export.ts and staged proposal prop-empty.",
        proposalIds: ["prop-empty", "prop-unlinked"],
      },
      createdAt: "2026-12-15T11:30:00.000Z",
      updatedAt: "2026-12-15T12:00:00.000Z",
      by: "user-1",
      at: "2026-12-15T11:30:00.000Z",
    };
    const proposalsById = {
      "prop-empty": {
        id: "prop-empty",
        kind: "feature-change",
        title: "Guard empty export pages",
        status: "pending",
        proposedBy: "claude-code",
        taskId: "task-2",
      },
      "prop-by-task": {
        id: "prop-by-task",
        kind: "relationship",
        title: "Export depends on auth",
        status: "accepted",
        taskId: "task-2",
      },
    };

    const editable = renderToStaticMarkup(
      <FeatureWorkspace
        {...baseProps}
        tasks={[taskWithResult]}
        proposalsById={proposalsById}
        onTriageProposal={vi.fn()}
        onOpenProposal={vi.fn()}
      />,
    );
    expect(editable).toContain("Found empty-page bug and proposed fix.");
    expect(editable).toContain(
      "Checked src/export.ts and staged proposal prop-empty.",
    );
    expect(editable).toContain("Guard empty export pages");
    expect(editable).toContain("Feature change");
    expect(editable).toContain("pending · claude-code");
    expect(editable).toContain("Export depends on auth");
    expect(editable).toContain("Relationship");
    expect(editable).toContain("#prop-unlinked");
    expect(editable).toContain('data-fkey="ws-prop-acc:prop-empty"');
    expect(editable).toContain('data-fkey="ws-prop-rej:prop-empty"');
    expect(editable).toContain('data-fkey="ws-prop-open:prop-empty"');

    const readOnly = renderToStaticMarkup(
      <FeatureWorkspace
        {...baseProps}
        canWrite={false}
        tasks={[taskWithResult]}
        proposalsById={proposalsById}
        onTriageProposal={vi.fn()}
        onOpenProposal={vi.fn()}
      />,
    );
    expect(readOnly).toContain("Guard empty export pages");
    expect(readOnly).not.toContain('data-fkey="ws-prop-acc:prop-empty"');
    expect(readOnly).not.toContain('data-fkey="ws-prop-rej:prop-empty"');
    expect(readOnly).toContain('data-fkey="ws-prop-open:prop-empty"');
  });
});
