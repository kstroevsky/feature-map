import { useCallback, useRef, useState } from "preact/hooks";
import { useSyncExternalStore } from "../shared/preact-runtime";
import type { StoreApi } from "zustand/vanilla";
import { SvgIcon } from "../shared/feature-badges";
import type { AgentTaskRecord } from "../../ports/page-host";
import { canCancelAgentTask } from "../../state/agent-task-controller";
import type {
  PanelAssistantFeatureState,
  PanelAssistantStateFields,
} from "../../state/panel-assistant-state";

export interface FeatureWorkspaceIdea {
  id: string;
  kind: string;
  text: string;
  by?: string | null;
  created?: string | null;
  at?: string | null;
  done?: boolean;
}

export interface FeatureWorkspaceKind {
  k: string;
  t: string;
}

export interface FeatureWorkspacePreset {
  t: string;
  kind: string;
  q: string;
}

export interface FeatureWorkspaceDrafts {
  idea: string;
  ask: string;
  handoff: string;
}

export interface FeatureWorkspaceTaskDestination {
  label: string;
  description: string;
}

export interface FeatureWorkspaceProposal {
  id: string;
  kind: string;
  title: string;
  status: string;
  proposedBy?: string;
  taskId?: string;
}

const PROPOSAL_KIND_LABELS: Readonly<Record<string, string>> = {
  improve: "Improve",
  add: "New feature",
  "feature-change": "Feature change",
  relationship: "Relationship",
  decision: "Decision",
};

function own<T>(
  record: Readonly<Record<string, T>> | undefined | null,
  key: string,
): T | undefined {
  return record && Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

type FeatureWorkspaceAssistantStore = Pick<
  StoreApi<PanelAssistantStateFields>,
  "getState" | "subscribe"
>;

export interface FeatureWorkspaceProps {
  featureId: string;
  featureName: string;
  ideas: readonly FeatureWorkspaceIdea[];
  tasks: readonly AgentTaskRecord[];
  confirmDeleteIdeaId: string;
  canWrite: boolean;
  readOnlyMessage: string;
  mode: string;
  canAskClaude: boolean;
  kindOptions: readonly FeatureWorkspaceKind[];
  kindLabels: Readonly<Record<string, string>>;
  presets: readonly FeatureWorkspacePreset[];
  names: Readonly<Record<string, string>>;
  drafts: FeatureWorkspaceDrafts;
  assistantStore: FeatureWorkspaceAssistantStore;
  taskDestination: FeatureWorkspaceTaskDestination | null;
  proposalsById?: Readonly<
    Record<string, FeatureWorkspaceProposal | undefined>
  >;
  t: (text: string) => string;
  formatDate: (date: string) => string;
  onDraftChange: (field: keyof FeatureWorkspaceDrafts, value: string) => void;
  onChangeKind: (kind: string) => void;
  onAddIdea: (kind: string, text: string) => void;
  onSetIdeaDone: (id: string, done: boolean) => void;
  onArmDeleteIdea: (id: string) => void;
  onDeleteIdea: (id: string) => void;
  onAsk: (question: string, preset: FeatureWorkspacePreset | null) => void;
  onSaveAnswer: () => void;
  onClearAnswer: () => void;
  onSendTask: (text: string) => void;
  onCancelTask: (id: string) => void;
  onTriageProposal?: (id: string, status: "accepted" | "rejected" | "") => void;
  onOpenProposal?: (id: string) => void;
}

const emptyAssistantState: PanelAssistantFeatureState = {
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
};

interface FeatureWorkspaceIdeaRowProps {
  idea: FeatureWorkspaceIdea;
  deleteArmed: boolean;
  canWrite: boolean;
  kindLabels: Readonly<Record<string, string>>;
  names: Readonly<Record<string, string>>;
  formatDate: (date: string) => string;
  t: (text: string) => string;
  onSetIdeaDone: (id: string, done: boolean) => void;
  onArmDeleteIdea: (id: string) => void;
  onDeleteIdea: (id: string) => void;
}

function FeatureWorkspaceIdeaRow({
  idea,
  deleteArmed,
  canWrite,
  kindLabels,
  names,
  formatDate,
  t,
  onSetIdeaDone,
  onArmDeleteIdea,
  onDeleteIdea,
}: FeatureWorkspaceIdeaRowProps) {
  const author = idea.by && names[idea.by] ? names[idea.by] + " · " : "";
  const createdAt = idea.created || idea.at || "";

  return (
    <li className={"idea" + (idea.done ? " done" : "")}>
      <span className={"ik ik-" + idea.kind}>
        {t(kindLabels[idea.kind] || kindLabels.idea || "Idea")}
      </span>
      <p className="itext">{idea.text}</p>
      <span className="who">{author + formatDate(createdAt)}</span>
      {canWrite ? (
        <span className="iact">
          {idea.kind === "sent" ? null : (
            <button
              type="button"
              className="linkbtn"
              data-fkey={"id:" + idea.id}
              onClick={() => onSetIdeaDone(idea.id, !idea.done)}
            >
              {t(idea.done ? "Reopen" : "Mark done")}
            </button>
          )}
          <button
            type="button"
            className="linkbtn danger"
            data-fkey={"idx:" + idea.id}
            onClick={() => {
              if (deleteArmed) onDeleteIdea(idea.id);
              else onArmDeleteIdea(idea.id);
            }}
          >
            {t(deleteArmed ? "Delete for good?" : "Delete")}
          </button>
        </span>
      ) : null}
    </li>
  );
}

/** Render the feature Workspace while the legacy panel owns persistence and host actions. */
export function FeatureWorkspace({
  featureId,
  featureName,
  ideas,
  tasks,
  confirmDeleteIdeaId,
  canWrite,
  readOnlyMessage,
  mode,
  canAskClaude,
  kindOptions,
  kindLabels,
  presets,
  names,
  drafts,
  assistantStore,
  taskDestination,
  proposalsById,
  t,
  formatDate,
  onDraftChange,
  onChangeKind,
  onAddIdea,
  onSetIdeaDone,
  onArmDeleteIdea,
  onDeleteIdea,
  onAsk,
  onSaveAnswer,
  onClearAnswer,
  onSendTask,
  onCancelTask,
  onTriageProposal,
  onOpenProposal,
}: FeatureWorkspaceProps) {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      assistantStore.subscribe(() => onStoreChange()),
    [assistantStore],
  );
  const getSnapshot = useCallback(
    () => assistantStore.getState().ws[featureId] || emptyAssistantState,
    [assistantStore, featureId],
  );
  const assistant = useSyncExternalStore(subscribe, getSnapshot);
  const [armedDeleteIdeaId, setArmedDeleteIdeaId] =
    useState(confirmDeleteIdeaId);
  const ideaInput = useRef<HTMLTextAreaElement>(null);
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const handoffInput = useRef<HTMLTextAreaElement>(null);

  const addIdea = () => {
    const text = ideaInput.current?.value.trim() || "";
    if (!text) return;
    onDraftChange("idea", "");
    onAddIdea(assistant.kind, text);
    if (ideaInput.current) ideaInput.current.value = "";
  };

  const ask = () => {
    const question = questionInput.current?.value.trim() || "";
    if (question) onAsk(question, null);
  };

  const sendTask = () => {
    const text = handoffInput.current?.value.trim() || "";
    if (text) onSendTask(text);
  };

  const armDeleteIdea = (id: string) => {
    setArmedDeleteIdeaId(id);
    onArmDeleteIdea(id);
  };

  const deleteIdea = (id: string) => {
    setArmedDeleteIdeaId("");
    onDeleteIdea(id);
  };

  const ideaList = ideas.slice().reverse();
  const answerKind =
    kindLabels[assistant.saveKind] || kindLabels.idea || "Idea";
  const handoffStatus =
    (assistant.taskNotice && t(assistant.taskNotice)) ||
    (assistant.sent
      ? t("Sent to " + (taskDestination?.label || "the destination") + ".")
      : assistant.can && assistant.can !== "available"
        ? t(assistant.can)
        : "");

  return (
    <>
      <section className="dr-sec" aria-labelledby="ws-ideas">
        <h3 className="eyebrow" id="ws-ideas">
          {t("Ideas and notes")} <span className="n">{ideas.length}</span>
        </h3>
        {canWrite ? (
          <div className="ws-row">
            <textarea
              ref={ideaInput}
              placeholder={t(
                "An idea, a question, a risk or an acceptance criterion",
              )}
              aria-label={t("New note on " + featureName)}
              data-fkey={"ws:new:" + featureId}
              rows={2}
              defaultValue={drafts.idea}
              onInput={(event) =>
                onDraftChange("idea", event.currentTarget.value)
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  addIdea();
                }
              }}
            />
            <div className="stack" style={{ display: "grid", gap: ".4rem" }}>
              <select
                className="ctl"
                aria-label={t("Kind of note")}
                data-fkey="ws-kind"
                value={assistant.kind}
                onChange={(event) => onChangeKind(event.currentTarget.value)}
              >
                {kindOptions.map((option) => (
                  <option key={option.k} value={option.k}>
                    {t(option.t)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn primary"
                data-fkey="ws-add"
                onClick={addIdea}
              >
                {t("Add")}
              </button>
            </div>
          </div>
        ) : (
          <p className="ro-note">{t(readOnlyMessage)}</p>
        )}
        {ideaList.length ? (
          <ul className="ideas">
            {ideaList.map((idea) => (
              <FeatureWorkspaceIdeaRow
                key={idea.id}
                idea={idea}
                deleteArmed={armedDeleteIdeaId === idea.id}
                canWrite={canWrite}
                kindLabels={kindLabels}
                names={names}
                formatDate={formatDate}
                t={t}
                onSetIdeaDone={onSetIdeaDone}
                onArmDeleteIdea={armDeleteIdea}
                onDeleteIdea={deleteIdea}
              />
            ))}
          </ul>
        ) : (
          <p className="who">
            {t(
              "Nothing yet. Collect ideas, questions, risks and acceptance criteria here as they come; everyone with edit access sees them.",
            )}
          </p>
        )}
      </section>

      <section className="dr-sec" aria-labelledby="ws-think">
        <h3 className="eyebrow" id="ws-think">
          {t("Think it through with Claude")}
        </h3>
        {!canAskClaude ? (
          <p className="who">
            {t(
              mode === "local"
                ? "Open this page in Claude to ask Claude about this feature here."
                : "Asking Claude is not available in this view.",
            )}
          </p>
        ) : (
          <>
            <div className="fchips">
              {presets.map((preset) => (
                <button
                  key={preset.t}
                  type="button"
                  className="fchip"
                  disabled={assistant.busy}
                  data-fkey={"ws-p:" + preset.t}
                  onClick={() => onAsk(preset.q, preset)}
                >
                  {t(preset.t)}
                </button>
              ))}
            </div>
            <div className="ws-row">
              <textarea
                ref={questionInput}
                placeholder={t("Ask anything about this feature")}
                aria-label={t("Question for Claude about " + featureName)}
                data-fkey={"ws:ask:" + featureId}
                rows={2}
                defaultValue={drafts.ask}
                onInput={(event) =>
                  onDraftChange("ask", event.currentTarget.value)
                }
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (event.metaKey || event.ctrlKey)
                  ) {
                    event.preventDefault();
                    ask();
                  }
                }}
              />
              <button
                type="button"
                className="btn"
                disabled={assistant.busy}
                data-fkey="ws-ask"
                onClick={ask}
              >
                {t(assistant.busy ? "Thinking…" : "Ask")}
              </button>
            </div>
            {assistant.title && (assistant.answer || assistant.busy) ? (
              <span className="eyebrow">{assistant.title}</span>
            ) : null}
            <div className="answer" id="ws-answer" aria-live="polite">
              {assistant.answer}
            </div>
            {assistant.err ? (
              <p className="ro-note">{t(assistant.err)}</p>
            ) : null}
            {assistant.answer && !assistant.busy && canWrite ? (
              <div className="cellrow">
                <button
                  type="button"
                  className="btn"
                  data-fkey="ws-save"
                  onClick={onSaveAnswer}
                >
                  {t("Save as " + answerKind.toLowerCase())}
                </button>
                <button
                  type="button"
                  className="linkbtn"
                  data-fkey="ws-clear"
                  onClick={onClearAnswer}
                >
                  {t("Clear")}
                </button>
              </div>
            ) : null}
            <p className="who">
              {t(
                "Claude sees this feature's details, design elements, flows, decisions, your note and ideas. It cannot see the code or change the design.",
              )}
            </p>
          </>
        )}
      </section>

      <section className="dr-sec" aria-labelledby="ws-hand">
        <h3 className="eyebrow" id="ws-hand">
          {t(
            taskDestination
              ? "Hand it to " + taskDestination.label
              : "Agent task handoff",
          )}
        </h3>
        {!taskDestination ? (
          <p className="who">
            {t(
              mode === "local"
                ? "Open this page in a supported host to send a task."
                : "Task handoff is unavailable here.",
            )}
          </p>
        ) : (
          <>
            <textarea
              ref={handoffInput}
              placeholder={t(
                "What should " +
                  taskDestination.label +
                  " change, check or design for this feature?",
              )}
              aria-label={t("Request for " + featureName)}
              data-fkey={"ws:hand:" + featureId}
              rows={3}
              defaultValue={drafts.handoff}
              onInput={(event) =>
                onDraftChange("handoff", event.currentTarget.value)
              }
            />
            <div className="cellrow">
              <button
                type="button"
                className="btn primary"
                disabled={assistant.can !== "available" || assistant.sending}
                data-fkey="ws-send"
                onClick={sendTask}
              >
                <SvgIcon name="i-send" />
                {t(
                  assistant.sending
                    ? "Sending…"
                    : "Send to " + taskDestination.label,
                )}
              </button>
            </div>
            {handoffStatus ? <p className="who">{handoffStatus}</p> : null}
            {assistant.err2 ? (
              <p className="ro-note">{t(assistant.err2)}</p>
            ) : null}
            <p className="who">{t(taskDestination.description)}</p>
          </>
        )}
        {tasks.length ? (
          <ul className="ideas" aria-label={t("Agent task history")}>
            {tasks.map((task) => {
              const summary = task.result?.summary;
              const details = task.result?.details;
              const linkedIds = Array.from(
                new Set([
                  ...(task.result?.proposalIds || []),
                  ...Object.values(proposalsById || {})
                    .filter(
                      (proposal): proposal is FeatureWorkspaceProposal =>
                        !!proposal && proposal.taskId === task.id,
                    )
                    .map((proposal) => proposal.id),
                ]),
              );
              return (
                <li className="idea" key={task.id}>
                  <span className="ik ik-task">{t(task.status)}</span>
                  <p className="itext">{task.instruction}</p>
                  <span className="who">
                    #{task.id}
                    {task.assignee ? " · " + task.assignee : ""}
                    {" · " + formatDate(task.updatedAt || task.createdAt)}
                  </span>
                  {summary ? <p className="who">{summary}</p> : null}
                  {details && summary ? (
                    <details className="who">
                      <summary data-fkey={"ws-det:" + task.id}>
                        {t("Details")}
                      </summary>
                      <p>{details}</p>
                    </details>
                  ) : details ? (
                    <p className="who">{details}</p>
                  ) : null}
                  {linkedIds.length ? (
                    <ul
                      className="ideas"
                      aria-label={t("Linked proposals")}
                      data-fkey={"ws-props:" + task.id}
                    >
                      {linkedIds.map((proposalId) => {
                        const proposal = own(proposalsById, proposalId);
                        if (!proposal) {
                          return (
                            <li className="who" key={proposalId}>
                              #{proposalId}
                            </li>
                          );
                        }
                        const statusLabel = proposal.status || "pending";
                        const kindLabel =
                          own(PROPOSAL_KIND_LABELS, proposal.kind) ||
                          proposal.kind;
                        return (
                          <li className="idea" key={proposal.id}>
                            <span className="ik">{t(kindLabel)}</span>
                            <p className="itext">{proposal.title}</p>
                            <span className="who">
                              {t(statusLabel)}
                              {proposal.proposedBy
                                ? " · " + proposal.proposedBy
                                : ""}
                            </span>
                            <span className="iact">
                              {canWrite && onTriageProposal ? (
                                <>
                                  <button
                                    type="button"
                                    className="linkbtn"
                                    data-fkey={"ws-prop-acc:" + proposal.id}
                                    onClick={() =>
                                      onTriageProposal(
                                        proposal.id,
                                        proposal.status === "accepted"
                                          ? ""
                                          : "accepted",
                                      )
                                    }
                                  >
                                    {t(
                                      proposal.status === "accepted"
                                        ? "Accepted"
                                        : "Accept",
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    className="linkbtn danger"
                                    data-fkey={"ws-prop-rej:" + proposal.id}
                                    onClick={() =>
                                      onTriageProposal(
                                        proposal.id,
                                        proposal.status === "rejected"
                                          ? ""
                                          : "rejected",
                                      )
                                    }
                                  >
                                    {t(
                                      proposal.status === "rejected"
                                        ? "Rejected"
                                        : "Reject",
                                    )}
                                  </button>
                                </>
                              ) : null}
                              {onOpenProposal ? (
                                <button
                                  type="button"
                                  className="linkbtn"
                                  data-fkey={"ws-prop-open:" + proposal.id}
                                  onClick={() => onOpenProposal(proposal.id)}
                                >
                                  {t("Decisions")}
                                </button>
                              ) : null}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                  {task.error ? <p className="ro-note">{task.error}</p> : null}
                  {canWrite && canCancelAgentTask(task.status) ? (
                    <span className="iact">
                      <button
                        type="button"
                        className="linkbtn danger"
                        data-fkey={"ws-cancel:" + task.id}
                        onClick={() => onCancelTask(task.id)}
                      >
                        {t("Mark cancelled")}
                      </button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </>
  );
}
