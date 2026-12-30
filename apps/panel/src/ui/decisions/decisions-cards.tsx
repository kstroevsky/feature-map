import { useState } from "preact/hooks";
import { FoldButton } from "../shared/feature-badges";
import {
  DisclosureNoteSlot,
  FeatureChipList,
  type FeatureChipItem,
} from "../shared/review-controls";

export interface DecisionsCardItem {
  id: string;
  kind: "dec" | "conf";
  heading: string;
  isOpen: boolean;
  status: string;
  statusBadge: string;
  assumption?: string;
  why?: string;
  quote?: string;
  where?: string;
  /** The answer the plan recommends. */
  recommendation?: string;
  dependsOn?: { id: string; question: string } | null;
  suggestion?: { id: string; title: string } | null;
  features: readonly FeatureChipItem[];
  whoLine: string | null;
  noteText: string;
  noteOpen: boolean;
}

export interface DecisionsCardListProps {
  cards: readonly DecisionsCardItem[];
  designsAssumeLabel: string;
  canWrite: boolean;
  onOpenFeature: (featureId: string) => void;
  onShowDecision: (decisionId: string) => void;
  onShowSuggestion: (suggestionId: string) => void;
  onSetStatus: (id: string, kind: "dec" | "conf", status: string) => void;
  onAccept: (card: DecisionsCardItem) => void;
  onOpenNote: (id: string) => void;
  onSaveNote: (
    id: string,
    kind: "dec" | "conf",
    text: string,
  ) => boolean | void;
  t: (text: string) => string;
}

/** Open-question and conflict decision cards for the Decisions view. */
export function DecisionsCardList({
  cards,
  designsAssumeLabel,
  canWrite,
  onOpenFeature,
  onShowDecision,
  onShowSuggestion,
  onSetStatus,
  onAccept,
  onOpenNote,
  onSaveNote,
  t,
}: DecisionsCardListProps) {
  const [unfolded, setUnfolded] = useState(false);
  // One that is settled or opened here stays where it is; the rest are out of the way.
  const settled = cards.filter((card) => !card.isOpen && !card.noteOpen);
  const shown = cards.filter((card) => !settled.includes(card));
  return (
    <>
      {[...shown, null, ...(unfolded ? settled : [])].map((card) => {
        if (!card)
          return settled.length ? (
            <FoldButton
              key="settled"
              open={unfolded}
              fkey={`dd:${settled[0]!.kind}`}
              onToggle={() => setUnfolded(!unfolded)}
            >
              {t(`${settled.length} settled`)}
            </FoldButton>
          ) : null;
        const isDec = card.kind === "dec";
        const statusOptions = [
          { key: "open", label: "Open" },
          {
            key: isDec ? "decided" : "resolved",
            label: isDec ? "Decided" : "Resolved",
          },
        ] as const;

        return (
          <article
            key={card.id}
            className="card dcard"
            id={`d-${card.id}`}
            data-decisions-cards-island=""
            data-i18n-skip=""
          >
            <div className="dcard-h">
              <h3>{card.heading}</h3>
              <span className={`sts${card.isOpen ? "" : " done"}`}>
                {t(card.statusBadge)}
              </span>
            </div>
            <dl>
              {isDec ? (
                <>
                  <dt>{t(designsAssumeLabel)}</dt>
                  <dd>{card.assumption}</dd>
                  <dt>{t("Why it matters")}</dt>
                  <dd>{card.why}</dd>
                </>
              ) : (
                <>
                  <dt>{t("On the board")}</dt>
                  <dd className="q">{card.quote}</dd>
                  <dt>{t("Where")}</dt>
                  <dd>{card.where}</dd>
                </>
              )}
              {card.recommendation ? (
                <>
                  <dt>{t("Recommendation")}</dt>
                  <dd>
                    {card.recommendation}{" "}
                    {canWrite && !card.noteText && !card.noteOpen && (
                      <button
                        type="button"
                        className="btn"
                        data-fkey={`ar:${card.id}`}
                        onClick={() => onAccept(card)}
                      >
                        {t("Accept")}
                      </button>
                    )}
                  </dd>
                </>
              ) : null}
              {card.dependsOn ? (
                <>
                  <dt>{t("Depends on")}</dt>
                  <dd>
                    <button
                      type="button"
                      className="linkbtn"
                      onClick={() => onShowDecision(card.dependsOn!.id)}
                    >
                      {card.dependsOn.question}
                    </button>
                  </dd>
                </>
              ) : null}
              {card.suggestion ? (
                <>
                  <dt>{t("Suggestion")}</dt>
                  <dd>
                    <button
                      type="button"
                      className="linkbtn"
                      onClick={() => onShowSuggestion(card.suggestion!.id)}
                    >
                      {card.suggestion.title}
                    </button>
                  </dd>
                </>
              ) : null}
            </dl>
            <FeatureChipList
              features={card.features}
              onOpenFeature={onOpenFeature}
            />
            <div className="pmrow">
              <div className="pmrow-top">
                <div
                  className="seg"
                  role="group"
                  aria-label={t(`Status of ${card.heading}`)}
                >
                  {statusOptions.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      aria-pressed={card.status === option.key}
                      disabled={!canWrite}
                      data-fkey={`ds:${card.id}:${option.key}`}
                      onClick={() =>
                        onSetStatus(card.id, card.kind, option.key)
                      }
                    >
                      {t(option.label)}
                    </button>
                  ))}
                </div>
                {card.whoLine ? (
                  <span className="who">{t(card.whoLine)}</span>
                ) : null}
              </div>
              <DisclosureNoteSlot
                key={card.id}
                noteKey={`dec:${card.id}`}
                value={card.noteText}
                open={card.noteOpen}
                canWrite={canWrite}
                placeholder={t(
                  isDec ? "What was decided, and why" : "How it was resolved",
                )}
                label={t(`Decision on ${card.heading}`)}
                cta={t(
                  isDec ? "Write the decision" : "Write how it was resolved",
                )}
                onOpen={() => onOpenNote(card.id)}
                onSave={(value) => onSaveNote(card.id, card.kind, value)}
              />
            </div>
          </article>
        );
      })}
    </>
  );
}
