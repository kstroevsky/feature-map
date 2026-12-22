import { SvgIcon } from "../shared/feature-badges";

export interface TriageOption {
  key: string;
  label: string;
}

const TRIAGE_OPTIONS: readonly TriageOption[] = [
  { key: "accepted", label: "Accept" },
  { key: "later", label: "Later" },
  { key: "rejected", label: "Reject" },
];

export interface AddFeatureDrawerProps {
  name: string;
  phaseClass: string;
  phaseText: string;
  phaseTitle?: string;
  statusKey: string;
  statusLabel: string;
  statusTitle: string | null;
  problem: string;
  proposal: string;
  suggestionId: string;
  suggestionTitle: string;
  status: string;
  canWrite: boolean;
  whoLine: string | null;
  readOnlyMessage: string | null;
  proposedSummary: string;
  onSetStatus: (status: string) => void;
  t: (text: string) => string;
}

export function AddFeatureDrawer({
  name,
  phaseClass,
  phaseText,
  phaseTitle,
  statusKey,
  statusLabel,
  statusTitle,
  problem,
  proposal,
  suggestionId,
  suggestionTitle,
  status,
  canWrite,
  whoLine,
  readOnlyMessage,
  proposedSummary,
  onSetStatus,
  t,
}: AddFeatureDrawerProps) {
  return (
    <>
      <div className="dr-head">
        <h2 className="dr-title" tabIndex={-1}>
          {name}
        </h2>
        <div className="dr-pills">
          <span className="cellrow">
            <span
              className={phaseClass}
              title={phaseTitle ? t(phaseTitle) : undefined}
            >
              {t(phaseText)}
            </span>
          </span>
          <span className={"st " + statusKey} title={statusTitle || undefined}>
            {t(statusLabel)}
          </span>
          <span className="tag">{t("Suggested addition")}</span>
        </div>
      </div>
      <section className="dr-sec">
        <h3 className="eyebrow">{t("Why it is needed")}</h3>
        <p className="dr-desc">{problem}</p>
      </section>
      <section className="dr-sec">
        <h3 className="eyebrow">{t("What it does")}</h3>
        <p className="dr-desc">{proposal}</p>
      </section>
      <section className="dr-sec">
        <h3 className="eyebrow">{t("Your call")}</h3>
        <div
          className="seg"
          role="group"
          aria-label={t("Your call on " + suggestionTitle)}
        >
          {TRIAGE_OPTIONS.map((opt) => {
            const pressed = status === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={pressed}
                disabled={!canWrite}
                data-fkey={"dra:" + suggestionId + ":" + opt.key}
                onClick={() => onSetStatus(pressed ? "" : opt.key)}
              >
                {t(opt.label)}
              </button>
            );
          })}
        </div>
        {whoLine ? <p className="who">{t(whoLine)}</p> : null}
        {readOnlyMessage ? (
          <p className="ro-note">{t(readOnlyMessage)}</p>
        ) : null}
        <p className="who">{t(proposedSummary)}</p>
      </section>
    </>
  );
}

export interface DrawerTabsProps {
  activeTab: string;
  ideaCount: number;
  onSelectTab: (tab: "overview" | "work") => void;
  t: (text: string) => string;
}

export function DrawerTabs({
  activeTab,
  ideaCount,
  onSelectTab,
  t,
}: DrawerTabsProps) {
  return (
    <div className="dr-tabs" role="tablist" aria-label={t("Feature views")}>
      <button
        type="button"
        role="tab"
        className="dr-tab"
        aria-selected={activeTab === "overview"}
        data-fkey="dt:overview"
        onClick={() => onSelectTab("overview")}
      >
        {t("Overview")}
      </button>
      <button
        type="button"
        role="tab"
        className="dr-tab"
        aria-selected={activeTab === "work"}
        data-fkey="dt:work"
        onClick={() => onSelectTab("work")}
      >
        {t("Workspace")}
        {ideaCount ? <span className="n">{ideaCount}</span> : null}
      </button>
    </div>
  );
}

export interface DrawerHealBanner {
  key: string;
  label: string;
  file: string;
  tag: string;
  to: string;
  scorePercent: number;
  accepted: boolean;
  canAccept: boolean;
}

export interface DrawerOutdatedApprovalBanner {
  changedAt: string | null;
  canWrite: boolean;
  onReapprove: () => void;
}

export interface DrawerOverviewBannersProps {
  heals: readonly DrawerHealBanner[];
  outdatedApproval?: DrawerOutdatedApprovalBanner | null;
  driftDetails: string | null;
  newsWhat: string | null;
  projectNote: { isGap: boolean; prefix: string; text: string } | null;
  onAcceptHeal: (key: string) => void;
  t: (text: string) => string;
}

export function DrawerOverviewBanners({
  heals,
  outdatedApproval,
  driftDetails,
  newsWhat,
  projectNote,
  onAcceptHeal,
  t,
}: DrawerOverviewBannersProps) {
  return (
    <>
      {outdatedApproval ? (
        <div className="heal" data-outdated-approval="">
          <span>
            <b>{t("Approval outdated. ")}</b>
            {t(
              outdatedApproval.changedAt
                ? "The design changed on " +
                    outdatedApproval.changedAt +
                    " after you approved this feature. Re-review and re-approve when ready."
                : "The design changed after you approved this feature. Re-review and re-approve when ready.",
            )}
          </span>
          <button
            type="button"
            className="btn"
            disabled={!outdatedApproval.canWrite}
            data-fkey="dr-reapprove"
            onClick={outdatedApproval.onReapprove}
          >
            {t("Re-approve")}
          </button>
        </div>
      ) : null}
      {heals.map((item) => (
        <div key={item.key} className="heal">
          <span>
            <b>{t("Fix offered: ")}</b>
            {t(
              "“" +
                item.label +
                "” is gone from " +
                item.file +
                "; the closest element now is " +
                item.tag +
                " “" +
                item.to +
                "” (" +
                item.scorePercent +
                "% alike).",
            )}
          </span>
          {item.accepted ? (
            <span className="sts done">
              {t("Accepted · queued for the next design check")}
            </span>
          ) : (
            <button
              type="button"
              className="btn"
              disabled={!item.canAccept}
              data-fkey={"heal:" + item.key}
              onClick={() => onAcceptHeal(item.key)}
            >
              {t("Use this match")}
            </button>
          )}
        </div>
      ))}
      {driftDetails ? (
        <div className="note-box">
          <SvgIcon name="i-gap" />
          <span>
            <b>{t("The design changed under this feature. ")}</b>
            {t(
              driftDetails +
                ". Its walkthrough may miss steps until the binding rule is fixed.",
            )}
          </span>
        </div>
      ) : null}
      {newsWhat ? (
        <div className="note-box news-box">
          <SvgIcon name="i-bookmark" />
          <span>
            <b>{t("Since your last visit: ")}</b>
            {t(newsWhat + ".")}
          </span>
        </div>
      ) : null}
      {projectNote ? (
        <div className="note-box">
          <SvgIcon name={projectNote.isGap ? "i-gap" : "i-frame"} />
          <span>
            <b>{t(projectNote.prefix)}</b>
            {projectNote.text}
          </span>
        </div>
      ) : null}
    </>
  );
}

export interface DrawerBoundElement {
  key: string;
  step: number | null;
  label: string;
  detail: string;
}

export interface DrawerDesignSectionProps {
  bound: boolean;
  steps: number;
  boundCountLabel: string;
  elements: readonly DrawerBoundElement[];
  totalElements: number;
  expanded: boolean;
  unboundText: string | null;
  onOpenDesign: () => void;
  onToggleExpand: () => void;
  t: (text: string) => string;
}

export function DrawerDesignSection({
  bound,
  steps,
  boundCountLabel,
  elements,
  totalElements,
  expanded,
  unboundText,
  onOpenDesign,
  onToggleExpand,
  t,
}: DrawerDesignSectionProps) {
  return (
    <section className="dr-sec" aria-labelledby="dr-design">
      <h3 className="eyebrow" id="dr-design">
        {t("On the design")}
      </h3>
      {bound ? (
        <>
          <div className="cellrow">
            <button
              type="button"
              className="btn primary"
              data-fkey="dr-show"
              onClick={onOpenDesign}
            >
              <SvgIcon name={steps ? "i-play" : "i-frame"} />
              {steps
                ? t("Play the " + steps + "-step walkthrough")
                : t("Show the outlined elements")}
            </button>
            <span className="who">{t(boundCountLabel)}</span>
          </div>
          <div className="dr-prev-slot" aria-hidden="true" />
          <ol className="elist">
            {elements.map((item) => (
              <li key={item.key}>
                <span className={"stepn" + (item.step == null ? " plain" : "")}>
                  {item.step == null ? "·" : String(item.step)}
                </span>
                <span>
                  {item.label}
                  <small>{item.detail}</small>
                </span>
              </li>
            ))}
          </ol>
          {totalElements > 5 ? (
            <button
              type="button"
              className="linkbtn"
              data-fkey="dr-els"
              onClick={onToggleExpand}
            >
              {expanded
                ? t("Show fewer")
                : t("Show all " + totalElements + " elements")}
            </button>
          ) : null}
        </>
      ) : (
        <p className="who">{t(unboundText || "")}</p>
      )}
    </section>
  );
}

export interface DrawerSourceItem {
  key: string;
  title: string | null;
  detail: string | null;
  monoDetail: boolean;
  raw: string | null;
  url: string | null;
}

export interface DrawerSuggestionItem {
  id: string;
  title: string;
  problem: string;
  proposal: string;
  status: string;
  phaseClass: string | null;
  phaseText: string | null;
  whoLine: string | null;
}

export interface DrawerDecisionItem {
  id: string;
  title: string;
  kindLabel: string;
  done: boolean;
  statusLabel: string;
}

export interface DrawerFlowItem {
  id: string;
  firstStep: number;
  title: string;
  meta: string;
  stateClass: string;
  stateLabel: string;
}

export interface DrawerReferenceSectionsProps {
  sources: readonly DrawerSourceItem[];
  suggestions: readonly DrawerSuggestionItem[];
  canWrite: boolean;
  decisions: readonly DrawerDecisionItem[];
  flows: readonly DrawerFlowItem[];
  onSetSuggestionStatus: (id: string, status: string) => void;
  onShowDecision: (id: string) => void;
  onShowFlow: (id: string, step: number) => void;
  t: (text: string) => string;
}

export function DrawerReferenceSections({
  sources,
  suggestions,
  canWrite,
  decisions,
  flows,
  onSetSuggestionStatus,
  onShowDecision,
  onShowFlow,
  t,
}: DrawerReferenceSectionsProps) {
  return (
    <>
      {sources.length ? (
        <section className="dr-sec">
          <h3 className="eyebrow">{t("Where it is specified")}</h3>
          <ul className="srcl">
            {sources.map((src) => (
              <li key={src.key}>
                {src.raw !== null ? (
                  <span>{src.raw}</span>
                ) : (
                  <>
                    <span>
                      <b>{src.title}</b>
                      {src.detail ? (
                        <small className={src.monoDetail ? "mono" : undefined}>
                          {src.detail}
                        </small>
                      ) : null}
                    </span>
                    {src.url ? (
                      <a
                        className="ext"
                        data-fkey={"dr-src:" + src.key}
                        href={src.url}
                        target="_blank"
                        rel="noopener"
                      >
                        {t("Open")}
                        <SvgIcon name="i-ext" />
                      </a>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {suggestions.length ? (
        <section className="dr-sec">
          <h3 className="eyebrow">
            {t("Claude's suggestions ")}
            <span className="n">{suggestions.length}</span>
          </h3>
          {suggestions.map((s) => (
            <article key={s.id} className="sg">
              <h4>{s.title}</h4>
              <dl>
                <dt>{t("What is weak now")}</dt>
                <dd>{s.problem}</dd>
                <dt>{t("Proposal")}</dt>
                <dd>{s.proposal}</dd>
              </dl>
              <div className="sg-foot">
                <div
                  className="seg"
                  role="group"
                  aria-label={t("Your call on " + s.title)}
                >
                  {TRIAGE_OPTIONS.map((opt) => {
                    const pressed = s.status === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={pressed}
                        disabled={!canWrite}
                        data-fkey={"dr:" + s.id + ":" + opt.key}
                        onClick={() =>
                          onSetSuggestionStatus(s.id, pressed ? "" : opt.key)
                        }
                      >
                        {t(opt.label)}
                      </button>
                    );
                  })}
                </div>
                {s.phaseClass && s.phaseText ? (
                  <span className={s.phaseClass}>{t(s.phaseText)}</span>
                ) : null}
                {s.whoLine ? <p className="who">{t(s.whoLine)}</p> : null}
              </div>
            </article>
          ))}
        </section>
      ) : null}
      {decisions.length ? (
        <section className="dr-sec">
          <h3 className="eyebrow">{t("Decisions that touch it")}</h3>
          <ul className="qlist">
            {decisions.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  data-fkey={"dr-dec:" + q.id}
                  onClick={() => onShowDecision(q.id)}
                >
                  <span>
                    {q.title}
                    <small>{t(q.kindLabel)}</small>
                  </span>
                  <span className={"sts" + (q.done ? " done" : "")}>
                    {t(q.statusLabel)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {flows.length ? (
        <section className="dr-sec">
          <h3 className="eyebrow">{t("In user flows")}</h3>
          <ul className="qlist">
            {flows.map((fl) => (
              <li key={fl.id}>
                <button
                  type="button"
                  data-fkey={"dr-flow:" + fl.id}
                  onClick={() => onShowFlow(fl.id, fl.firstStep)}
                >
                  <span>
                    {fl.title}
                    <small>{t(fl.meta)}</small>
                  </span>
                  <span className={fl.stateClass}>{t(fl.stateLabel)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

export interface DrawerFooterNavProps {
  positionText: string;
  t: (text: string) => string;
}

export function DrawerFooterNav({ positionText, t }: DrawerFooterNavProps) {
  return (
    <p className="dr-nav">
      <span>{t(positionText)}</span>
      <span>
        <kbd>j</kbd> <kbd>k</kbd>
        {t(" move · ")}
        <kbd>s</kbd>
        {t(" show")}
      </span>
    </p>
  );
}
