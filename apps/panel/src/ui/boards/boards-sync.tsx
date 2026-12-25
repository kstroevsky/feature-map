import { SvgIcon } from "../shared/feature-badges";

export interface MirrorCanvasCardView {
  id: string;
  title: string;
  url?: string;
  fileCount: number;
  version: string;
  changedFiles: readonly string[];
}

export interface DriftVariantGoneItem {
  featureId: string;
  featureName: string;
  variantTitle: string;
  rejected: boolean;
}

export interface DriftProblemItem {
  id: string;
  firstFeatureId: string | null;
  label: string;
  detail: string;
  kind: "broken" | "shifted";
}

export interface DriftHealItem {
  key: string;
  feature: string;
  proposalHash: string;
  label: string;
  file: string;
  tag: string;
  to: string;
  scorePercent: number;
  accepted: boolean;
  canAccept: boolean;
}

export interface BoardsMirrorProps {
  synced: boolean;
  canvases: readonly MirrorCanvasCardView[];
  t: (text: string) => string;
}

export interface BoardsDriftListProps {
  synced: boolean;
  unboundControlCount: number;
  variantsGone: readonly DriftVariantGoneItem[];
  problems: readonly DriftProblemItem[];
  ruleCount: number;
  syncedWhen: string;
  heals: readonly DriftHealItem[];
  onOpenFeatureDrawer: (featureId: string) => void;
  onAcceptHeal: (item: DriftHealItem) => void;
  t: (text: string) => string;
}

export interface CoverageFeatureChip {
  id: string;
  name: string;
  steps: number;
}

export interface CoverageControlItem {
  kind?: string;
  tag?: string;
  label: string;
}

export interface BoardsCoverageRowView {
  key: string;
  boardTitle: string;
  canvasTitle: string;
  /** The canvas's own mark on the board: agreed, under discussion, refused… */
  standing?: { k: string; t: string; why?: string } | null;
  features: readonly CoverageFeatureChip[];
  elementCount: number;
  unbound: readonly CoverageControlItem[];
  changed: {
    added: readonly CoverageControlItem[];
    removed: readonly CoverageControlItem[];
    when: string;
  } | null;
}

export interface BoardsCoverageProps {
  rows: readonly BoardsCoverageRowView[];
  onOpenDesign: (featureId: string) => void;
  t: (text: string) => string;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Synced design canvas mirror cards shown above the drift and coverage lists. */
export function BoardsMirror({ synced, canvases, t }: BoardsMirrorProps) {
  if (!synced) {
    return (
      <p className="who" data-boards-mirror-island="">
        {t(
          "Not synced yet: the page shows the design copies it was built from.",
        )}
      </p>
    );
  }
  return (
    <>
      {canvases.map((canvas, index) => (
        <article
          key={`${canvas.id}:${index}`}
          className="card mcard"
          data-boards-mirror-island=""
        >
          <h3 data-i18n-skip="">
            {canvas.title}
            {canvas.url && (
              <a
                className="ext"
                href={canvas.url}
                target="_blank"
                rel="noopener"
              >
                {t("Open in Claude")}
                <SvgIcon name="i-ext" />
              </a>
            )}
          </h3>
          <p>
            {t(
              `${plural(canvas.fileCount, "file")} in step with the design · version ${canvas.version || "unknown"}`,
            )}
          </p>
          <p className="who">
            {canvas.changedFiles.length
              ? `${t("Changed in the last sync:")} ${canvas.changedFiles.join(", ")}`
              : t("No design changes since the map was first synced.")}
          </p>
        </article>
      ))}
    </>
  );
}

/** Drift items: unbound control counts, gone variants, broken/shifted rules, and match fixes. */
export function BoardsDriftList({
  synced,
  unboundControlCount,
  variantsGone,
  problems,
  ruleCount,
  syncedWhen,
  heals,
  onOpenFeatureDrawer,
  onAcceptHeal,
  t,
}: BoardsDriftListProps) {
  if (!synced) return null;
  return (
    <>
      {unboundControlCount > 0 && (
        <li className="who" data-boards-drift-island="">
          {t(
            `${plural(unboundControlCount, "control")} on the screens below ${unboundControlCount === 1 ? "is" : "are"} not bound to any feature: bind them, or leave them if they belong to no feature.`,
          )}
        </li>
      )}
      {variantsGone.map((item, index) => (
        <li
          key={`vg:${item.featureId}:${item.variantTitle}:${index}`}
          data-boards-drift-island=""
        >
          <button
            type="button"
            onClick={() => onOpenFeatureDrawer(item.featureId)}
          >
            <span data-i18n-skip="">
              {item.featureName}
              <small>
                {item.variantTitle}{" "}
                {t(
                  item.rejected
                    ? "is no longer on the design, as decided"
                    : "is no longer on the design; no way was chosen yet",
                )}
              </small>
            </span>
          </button>
        </li>
      ))}
      {!problems.length ? (
        <li className="who" data-boards-drift-island="">
          {t(
            `Every binding was found in the current designs (${ruleCount} rules) · synced ${syncedWhen}.`,
          )}
        </li>
      ) : (
        <>
          {problems.map((problem, index) => (
            <li key={`prob:${problem.id}:${index}`} data-boards-drift-island="">
              <button
                type="button"
                onClick={() => {
                  if (problem.firstFeatureId) {
                    onOpenFeatureDrawer(problem.firstFeatureId);
                  }
                }}
              >
                <span data-i18n-skip="">
                  {problem.label}
                  <small>{problem.detail}</small>
                </span>
                <span
                  className={`sts${problem.kind === "broken" ? "" : " off"}`}
                >
                  {t(
                    problem.kind === "broken"
                      ? "Binding lost"
                      : "May point elsewhere",
                  )}
                </span>
              </button>
            </li>
          ))}
          {heals.map((item, index) => (
            <li key={`heal:${item.key}:${index}`} data-boards-drift-island="">
              <div className="heal">
                <span>
                  <b>{t("Fix offered: ")}</b>
                  {t(
                    `“${item.label}” is gone from ${item.file}; the closest element now is ${item.tag} “${item.to}” (${item.scorePercent}% alike).`,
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
                    data-fkey={`heal:${item.key}`}
                    onClick={() => onAcceptHeal(item)}
                  >
                    {t("Use this match")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </>
      )}
    </>
  );
}

function ControlMiniList({
  items,
  sign = "",
  t,
}: {
  items: readonly CoverageControlItem[];
  sign?: string;
  t: (text: string) => string;
}) {
  if (!items.length) return null;
  return (
    <ul className="mini">
      {items.map((item, idx) => (
        <li key={`${sign}:${item.label}:${idx}`}>
          {t(
            `${sign}${item.kind === "heading" ? "heading" : item.tag || ""} “${item.label}”`,
          )}
        </li>
      ))}
    </ul>
  );
}

/** Per-board binding coverage table body for the Boards view. */
export function BoardsCoverageBody({
  rows,
  onOpenDesign,
  t,
}: BoardsCoverageProps) {
  return (
    <>
      {rows.map((row) => (
        <tr key={row.key} data-boards-coverage-island="">
          <td data-i18n-skip="">
            <span className="cellrow">
              <span className="tt">{row.boardTitle}</span>
              {row.standing && (
                <span
                  className={`tier${/^(done|partial|agreed)$/.test(row.standing.k) ? " t1" : ""}`}
                  title={row.standing.why}
                >
                  {row.standing.t}
                </span>
              )}
            </span>
            <span className="sub mono">{row.canvasTitle}</span>
          </td>
          <td>
            {row.features.length ? (
              <div className="fchips">
                {row.features.map((feat) => (
                  <button
                    key={feat.id}
                    type="button"
                    className="fchip"
                    data-i18n-skip=""
                    onClick={() => onOpenDesign(feat.id)}
                  >
                    {feat.name}
                    {feat.steps > 0 && (
                      <i aria-label={t(`${feat.steps} steps`)}>
                        {`▶ ${feat.steps}`}
                      </i>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <span className="muted">{t("None yet")}</span>
            )}
          </td>
          <td className="r num">{row.elementCount}</td>
          <td>
            {row.unbound.length ? (
              <details className="dd">
                <summary>{t(plural(row.unbound.length, "control"))}</summary>
                <ControlMiniList items={row.unbound} t={t} />
              </details>
            ) : (
              <span className="muted">—</span>
            )}
          </td>
          <td>
            {row.changed &&
            (row.changed.added.length || row.changed.removed.length) ? (
              <details className="dd">
                <summary>
                  {`+${row.changed.added.length} / −${row.changed.removed.length}${row.changed.when ? ` · ${row.changed.when}` : ""}`}
                </summary>
                <ControlMiniList items={row.changed.added} sign="+ " t={t} />
                <ControlMiniList items={row.changed.removed} sign="− " t={t} />
              </details>
            ) : (
              <span className="muted">
                {row.changed ? t("Changed, same controls") : "—"}
              </span>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}
