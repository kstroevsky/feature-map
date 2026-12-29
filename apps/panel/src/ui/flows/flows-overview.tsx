import { useState } from "preact/hooks";
import { SvgIcon } from "../shared/feature-badges";
import { DisclosureNoteSlot } from "../shared/review-controls";
import type { FlowStepState } from "../../../../../packages/core/src/flows/flow-resolution";
import type {
  FlowReviewStatus,
  FlowStepStateCounts,
} from "../../../../../packages/core/src/flows/flow-summary";

export interface FlowStepFeatureView {
  id: string;
  name: string;
  status: string;
  statusTitle: string;
  phaseLabel: string;
}

export interface FlowStepView {
  n: number;
  state: FlowStepState;
  title: string;
  does: string;
  screenLabel: string;
  boardTitle: string;
  boardUrl: string;
  stateLabel: string;
  gap: string;
  features: readonly FlowStepFeatureView[];
}

export interface FlowListItemView {
  id: string;
  title: string;
  persona: string;
  /** How many of its features the app has, on a map whose app was checked. */
  builtText?: string;
  phaseClass: string;
  phaseShort: string;
  playCount: number;
  stepCount: number;
  reviewStatus: FlowReviewStatus;
  reviewLabel: string;
  hasNote: boolean;
  steps: readonly { title: string; state: FlowStepState }[];
}

export interface FlowRelatedItemView {
  id: string;
  title: string;
  kindLabel: string;
  done: boolean;
  onActivate: () => void;
}

export interface FlowDetailView {
  id: string;
  title: string;
  persona: string;
  goal: string;
  phaseClass: string;
  phaseLabel: string;
  becauseLabel: string;
  unphasedMessage: string;
  reviewStatus: FlowReviewStatus;
  reviewLabel: string;
  canWrite: boolean;
  note: string;
  noteOpen: boolean;
  reviewByline: string;
  readOnlyMessage: string;
  playable: boolean;
  playCount: number;
  stepCount: number;
  partCount: number;
  steps: readonly FlowStepView[];
  relatedItems: readonly FlowRelatedItemView[];
}

export interface FlowListProps {
  flows: readonly FlowListItemView[];
  selectedId: string;
  onSelectFlow: (flowId: string) => void;
  t: (text: string) => string;
}

export interface FlowDetailActions {
  onPlayFlow: (flowId: string) => void;
  onCopyMarkdown: (flowId: string) => void;
  onCopyLink: (flowId: string) => void;
  onSetReviewStatus: (flowId: string, status: FlowReviewStatus) => void;
  onSetReviewNote: (flowId: string, note: string) => boolean | void;
  onOpenNote: (flowId: string) => void;
  onSelectStep: (flowId: string, stepNumber: number) => void;
  onOpenFeature: (featureId: string) => void;
  /** Back from the flow to the list above it, on a narrow screen. */
  onShowList: () => void;
}

export interface FlowDetailProps extends FlowDetailActions {
  flow: FlowDetailView | null;
  t: (text: string) => string;
}

function Icon({ name }: { name: string }) {
  return <SvgIcon name={"i-" + name} />;
}

function reviewClass(status: FlowReviewStatus): string {
  return (
    "sts" +
    (status === "agreed" ? " done" : status === "proposed" ? " off" : "")
  );
}

const STATE_TEXT: Record<FlowStepState, string> = {
  play: "Plays on the design",
  drawn: "Drawn, not bound yet",
  none: "Not drawn",
};

const REVIEW_OPTIONS: readonly {
  status: FlowReviewStatus;
  label: string;
}[] = [
  { status: "proposed", label: "Proposed" },
  { status: "agreed", label: "Agreed" },
  { status: "changes", label: "Needs changes" },
];

function FlowReview({
  flow,
  onSetReviewStatus,
  onSetReviewNote,
  onOpenNote,
  t,
}: Pick<
  FlowDetailProps,
  "flow" | "onSetReviewStatus" | "onSetReviewNote" | "onOpenNote" | "t"
> & { flow: FlowDetailView }) {
  const [noteOpen, setNoteOpen] = useState(false);

  return (
    <section className="card fl-pm" aria-label={t("Your review of this flow")}>
      <div className="pmrow-top">
        <span className="eyebrow">{t("Your review")}</span>
        <div
          className="seg"
          role="group"
          aria-label={t("Review of " + flow.title)}
        >
          {REVIEW_OPTIONS.map((option) => (
            <button
              key={option.status}
              type="button"
              aria-pressed={flow.reviewStatus === option.status}
              disabled={!flow.canWrite}
              data-fkey={"fs:" + flow.id + ":" + option.status}
              onClick={() => {
                if (option.status === "changes") {
                  setNoteOpen(true);
                  onOpenNote(flow.id);
                }
                onSetReviewStatus(flow.id, option.status);
              }}
            >
              {t(option.label)}
            </button>
          ))}
        </div>
        {flow.reviewByline ? (
          <span className="who">{t(flow.reviewByline)}</span>
        ) : null}
      </div>
      <DisclosureNoteSlot
        key={flow.id}
        noteKey={"flow:" + flow.id}
        value={flow.note}
        open={noteOpen || flow.noteOpen}
        canWrite={flow.canWrite}
        placeholder={t("What is missing or wrong in this flow")}
        label={t("Your note on " + flow.title)}
        cta={t("Add a note on this flow")}
        onOpen={() => {
          setNoteOpen(true);
          onOpenNote(flow.id);
        }}
        onSave={(value) => onSetReviewNote(flow.id, value)}
      />
      {flow.readOnlyMessage ? (
        <p className="ro-note">{t(flow.readOnlyMessage)}</p>
      ) : null}
    </section>
  );
}

export function FlowLegend({
  counts,
  t,
}: {
  counts: FlowStepStateCounts;
  t: (text: string) => string;
}) {
  return (
    <>
      {(["play", "drawn", "none"] as const).map((state) => (
        <span key={state}>
          <i className={state} />
          {t(STATE_TEXT[state] + " · " + counts[state])}
        </span>
      ))}
    </>
  );
}

export function FlowList({
  flows,
  selectedId,
  onSelectFlow,
  t,
}: FlowListProps) {
  return (
    <>
      {flows.map((flow) => (
        <button
          key={flow.id}
          type="button"
          className="fl-item"
          aria-current={selectedId === flow.id ? "true" : undefined}
          data-fkey={"fl:" + flow.id}
          onClick={() => onSelectFlow(flow.id)}
        >
          <span className="fl-top">
            <b data-i18n-skip="">{flow.title}</b>
            <span className={flow.phaseClass} data-i18n-skip="">
              {flow.phaseShort}
            </span>
          </span>
          <span className="meta">
            {flow.persona && <span data-i18n-skip="">{flow.persona}</span>}
            <span data-i18n-skip="">
              {t(flow.playCount + " of " + flow.stepCount + " steps play")}
            </span>
            {flow.builtText ? (
              <span data-i18n-skip="">{t(flow.builtText)}</span>
            ) : null}
            <span className={reviewClass(flow.reviewStatus)} data-i18n-skip="">
              {t(flow.reviewLabel)}
            </span>
            {flow.hasNote ? (
              <span className="flag" title={t("Has a note")}>
                <Icon name="note" />
              </span>
            ) : null}
          </span>
          <span className="cbar" aria-hidden="true">
            {flow.steps.map((step, index) => (
              <i
                key={flow.id + ":" + index}
                className={step.state}
                title={t(
                  "Step " +
                    (index + 1) +
                    " · " +
                    step.title +
                    ": " +
                    STATE_TEXT[step.state],
                )}
              />
            ))}
          </span>
        </button>
      ))}
    </>
  );
}

export function FlowDetailTop({
  flow,
  onPlayFlow,
  onCopyMarkdown,
  onCopyLink,
  onSetReviewStatus,
  onSetReviewNote,
  onOpenNote,
  onShowList,
  t,
}: FlowDetailProps) {
  if (!flow) return null;

  return (
    <>
      <button
        type="button"
        className="linkbtn fl-all"
        data-fkey="fl-all"
        onClick={onShowList}
      >
        <Icon name="up" />
        {t("All flows")}
      </button>
      <div className="fl-head">
        <span className="eyebrow" data-i18n-skip="">
          {t("User flow")}
          {flow.persona && " · " + flow.persona}
        </span>
        <h2 data-i18n-skip="">{flow.title}</h2>
        <p className="goal" data-i18n-skip="">
          {flow.goal}
        </p>
        <div className="dr-pills">
          <span className={flow.phaseClass} data-i18n-skip="">
            {flow.phaseLabel}
          </span>
          {flow.becauseLabel ? (
            <span className="who" data-i18n-skip="">
              {flow.becauseLabel}
            </span>
          ) : null}
          <span className={reviewClass(flow.reviewStatus)} data-i18n-skip="">
            {t(flow.reviewLabel)}
          </span>
        </div>
        {flow.unphasedMessage ? (
          <div className="note-box">
            <Icon name="gap" />
            <span data-i18n-skip="">{flow.unphasedMessage}</span>
          </div>
        ) : null}
      </div>
      <div className="fl-actions">
        <button
          type="button"
          className="btn primary"
          disabled={!flow.playable}
          data-fkey="fl-play"
          onClick={() => onPlayFlow(flow.id)}
        >
          <Icon name="play" />
          {t(
            flow.playable
              ? "Play the flow on the design"
              : "Nothing to play yet",
          )}
        </button>
        <span className="who" data-i18n-skip="">
          {t(
            flow.playCount +
              " of " +
              flow.stepCount +
              " steps play · " +
              flow.partCount +
              (flow.partCount === 1 ? " part" : " parts"),
          )}
        </span>
        <button
          type="button"
          className="btn"
          onClick={() => onCopyMarkdown(flow.id)}
        >
          <Icon name="copy" />
          {t("Copy as Markdown")}
        </button>
        <button
          type="button"
          className="ib"
          aria-label={t("Copy a link to this flow")}
          title={t("Copy link")}
          onClick={() => onCopyLink(flow.id)}
        >
          <Icon name="link" />
        </button>
      </div>
      <FlowReview
        key={flow.id}
        flow={flow}
        onSetReviewStatus={onSetReviewStatus}
        onSetReviewNote={onSetReviewNote}
        onOpenNote={onOpenNote}
        t={t}
      />
    </>
  );
}

export function FlowDetailBottom({
  flow,
  onSelectStep,
  onOpenFeature,
  t,
}: FlowDetailProps) {
  if (!flow) return null;

  return (
    <>
      <ol className="stepper" aria-label={t("Steps")}>
        {flow.steps.map((step) => (
          <li key={flow.id + ":" + step.n}>
            <button
              type="button"
              title={t(STATE_TEXT[step.state])}
              onClick={() => onSelectStep(flow.id, step.n)}
            >
              <span className={"sn " + step.state}>{step.n}</span>
              <span data-i18n-skip="">{step.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <ol className="fsteps">
        {flow.steps.map((step) => (
          <li
            key={flow.id + ":" + step.n}
            className="card fstep"
            id={"fs-" + flow.id + "-" + step.n}
          >
            <span className={"sn " + step.state}>{step.n}</span>
            <div className="fstep-b">
              <h3 data-i18n-skip="">{step.title}</h3>
              <p className="does" data-i18n-skip="">
                {step.does}
              </p>
              <div className="where">
                {step.screenLabel && (
                  <span data-i18n-skip="">
                    <b>{step.screenLabel}</b>
                    {step.boardTitle ? " · " + step.boardTitle : ""}
                  </span>
                )}
                <span
                  className={"dstate" + (step.state === "play" ? " play" : "")}
                >
                  {step.state === "play" ? <Icon name="play" /> : null}
                  {t(step.stateLabel)}
                </span>
                {step.boardUrl ? (
                  <a
                    className="ext"
                    href={step.boardUrl}
                    target="_blank"
                    rel="noopener"
                  >
                    {t("Open in Claude")}
                    <Icon name="ext" />
                  </a>
                ) : null}
              </div>
              {step.gap ? (
                <div className="note-box">
                  <Icon name="gap" />
                  <span data-i18n-skip="">{step.gap}</span>
                </div>
              ) : null}
              {step.features.length ? (
                <div className="fchips">
                  {step.features.map((feature, index) => (
                    <button
                      key={feature.id + ":" + index}
                      type="button"
                      className="fchip"
                      title={t(feature.statusTitle)}
                      onClick={() => onOpenFeature(feature.id)}
                    >
                      <span className={"st " + feature.status} />
                      <span data-i18n-skip="">{feature.name}</span>
                      <i>{feature.phaseLabel}</i>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {flow.relatedItems.length ? (
        <section className="dr-sec">
          <h3 className="eyebrow">{t("Decisions that shape this flow")}</h3>
          <ul className="qlist">
            {flow.relatedItems.map((item, index) => (
              <li key={item.id + ":" + index}>
                <button type="button" onClick={item.onActivate}>
                  <span data-i18n-skip="">
                    {item.title}
                    <small>{t(item.kindLabel)}</small>
                  </span>
                  <span className={"sts" + (item.done ? " done" : "")}>
                    {t(item.done ? "Settled" : "Open")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
