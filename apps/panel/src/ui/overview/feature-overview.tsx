import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import { createPortal } from "preact";
import type { KeyboardEvent } from "../shared/preact-runtime";
import type {
  FeatureOverviewFeature,
  FeatureOverviewProjection,
  FeatureOverviewRow,
  FeatureOverviewTooltipProjection,
} from "../../../../../packages/core/src/features/feature-overview";

export interface FeatureOverviewProps<T extends FeatureOverviewRow> {
  projection: FeatureOverviewProjection<T>;
  currentPhase: string;
  currentPhaseTitle: string;
  currentPhaseSummary: string;
  /** Which code the page was read from, in English; null when the map cannot say. */
  codeNote: string | null;
  /** The other branches a map of several was read from. */
  codeTitle?: string;
  selectedCategory: string | null;
  selectedFeatureId: string | null;
  showNames: boolean;
  filtersActive: boolean;
  readyText: string;
  /** Features of the current phase confirmed in the app; null when the map has no app check. */
  inAppCount?: number | null;
  waitingCallsCount: number;
  t: (text: string) => string;
  plural: (count: number, singular: string, plural?: string) => string;
  tooltipFor: (
    feature: FeatureOverviewFeature<T>,
  ) => FeatureOverviewTooltipProjection;
  onReadyClick: () => void;
  onCallsClick: () => void;
  onToggleCategory: (categoryKey: string) => void;
  onShowHighlighted: () => void;
  onClear: () => void;
  onSelectPhase: (phaseKey: string) => void;
  onSelectArea: (area: string) => void;
  onOpenFeature: (featureId: string) => void;
  onSelectFeature: (featureId: string) => void;
}

interface ActiveTooltip {
  anchor: DOMRect;
  content: FeatureOverviewTooltipProjection;
}

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function MiniBar({
  counts,
  categories,
}: {
  counts: ReadonlyMap<string, number>;
  categories: readonly {
    k: string;
    sw: string;
  }[];
}) {
  return (
    <span className="ov-mb" aria-hidden="true">
      {categories.map((category) => {
        const count = counts.get(category.k) || 0;
        return count ? (
          <i
            key={category.k}
            className={"sw-" + category.sw}
            style={{ flex: count + " 1 0" }}
          />
        ) : null;
      })}
    </span>
  );
}

export function FeatureOverview<T extends FeatureOverviewRow>({
  projection,
  currentPhase,
  currentPhaseTitle,
  currentPhaseSummary,
  codeNote,
  codeTitle,
  selectedCategory,
  selectedFeatureId,
  showNames,
  filtersActive,
  readyText,
  inAppCount = null,
  waitingCallsCount,
  t,
  plural,
  tooltipFor,
  onReadyClick,
  onCallsClick,
  onToggleCategory,
  onShowHighlighted,
  onClear,
  onSelectPhase,
  onSelectArea,
  onOpenFeature,
  onSelectFeature,
}: FeatureOverviewProps<T>) {
  const gridRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const features = useMemo(
    () =>
      projection.areas.flatMap((area) =>
        area.cells.flatMap((cell) => cell.features),
      ),
    [projection],
  );
  const initialTabStop =
    features.find((feature) => feature.row.id === selectedFeatureId)?.row.id ||
    features.find((feature) => feature.highlighted)?.row.id ||
    features[0]?.row.id ||
    null;
  const [tabStopId, setTabStopId] = useState<string | null>(initialTabStop);
  const [tooltip, setTooltip] = useState<ActiveTooltip | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState({ left: 12, top: 12 });
  const categories = projection.categories.map((summary) => summary.category);
  const picked = selectedCategory !== null;
  const total = projection.totalCount || 1;

  useEffect(() => {
    if (
      selectedFeatureId &&
      features.some((feature) => feature.row.id === selectedFeatureId)
    ) {
      setTabStopId(selectedFeatureId);
    }
  }, [features, selectedFeatureId]);

  useEffect(() => {
    if (!features.some((feature) => feature.row.id === tabStopId)) {
      setTabStopId(initialTabStop);
    }
  }, [features, initialTabStop, tabStopId]);

  useIsomorphicLayoutEffect(() => {
    const node = tooltipRef.current;
    if (!tooltip || !node) return;

    const { width, height } = node.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const left = Math.min(
      Math.max(12, tooltip.anchor.left + tooltip.anchor.width / 2 - width / 2),
      viewportWidth - width - 12,
    );
    let top = tooltip.anchor.top - height - 10;
    const headerHeight =
      document.querySelector<HTMLElement>(".top")?.offsetHeight || 0;
    if (top < 12 + headerHeight) {
      top = Math.min(tooltip.anchor.bottom + 10, viewportHeight - height - 12);
    }
    setTooltipPosition({ left, top });
  }, [tooltip]);

  useEffect(() => {
    if (!tooltip) return;
    const hide = () => setTooltip(null);
    window.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide);
      window.removeEventListener("resize", hide);
    };
  }, [tooltip]);

  const showTooltip = (
    element: HTMLButtonElement,
    feature: FeatureOverviewFeature<T>,
  ) => {
    setTooltip({
      anchor: element.getBoundingClientRect(),
      content: tooltipFor(feature),
    });
  };

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>(
      ".ot",
    );
    const grid = gridRef.current;
    if (!target || !grid) return;

    const all = Array.from(grid.querySelectorAll<HTMLButtonElement>(".ot"));
    const index = all.indexOf(target);
    let next: HTMLButtonElement | null = null;

    if (event.key === "ArrowRight") next = all[index + 1] || null;
    else if (event.key === "ArrowLeft") next = all[index - 1] || null;
    else if (event.key === "Home") next = all[0] || null;
    else if (event.key === "End") next = all[all.length - 1] || null;
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const rows = Array.from(
        grid.querySelectorAll<HTMLElement>(".ov-row:not(.ov-hr)"),
      );
      const rowIndex = rows.indexOf(target.closest<HTMLElement>(".ov-row")!);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const bounds = target.getBoundingClientRect();
      const center = bounds.left + bounds.width / 2;

      for (
        let row = rowIndex + direction;
        row >= 0 && row < rows.length && !next;
        row += direction
      ) {
        let bestDistance = Infinity;
        rows[row]!.querySelectorAll<HTMLButtonElement>(".ot").forEach(
          (item) => {
            const itemBounds = item.getBoundingClientRect();
            const distance = Math.abs(
              itemBounds.left + itemBounds.width / 2 - center,
            );
            if (distance < bestDistance) {
              bestDistance = distance;
              next = item;
            }
          },
        );
      }
    } else return;

    event.preventDefault();
    if (!next) return;
    const nextId = next.dataset.id;
    if (nextId) {
      setTabStopId(nextId);
      onSelectFeature(nextId);
    }
    next.focus();
  };

  const tooltipNode =
    tooltip && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={tooltipRef}
            className="ov-tip"
            aria-hidden="true"
            style={{
              left: tooltipPosition.left + "px",
              top: tooltipPosition.top + "px",
            }}
          >
            <b>{tooltip.content.name}</b>
            <span className="m">{tooltip.content.meta}</span>
            {tooltip.content.description ? (
              <span className="d">{tooltip.content.description}</span>
            ) : null}
            <span className="k">
              <span className={"ov-sw sw-" + tooltip.content.category.swatch} />
              {t(tooltip.content.category.title)}
            </span>
            {tooltip.content.designCategory ? (
              <span className="k">
                <span
                  className={
                    "ov-sw sw-" + tooltip.content.designCategory.swatch
                  }
                />
                {t(tooltip.content.designCategory.title)}
              </span>
            ) : null}
            <span className="m">{t(tooltip.content.designDescription)}</span>
            {tooltip.content.priorityLabel ? (
              <span className="m">
                {t("Priority")}: {t(tooltip.content.priorityLabel)}
              </span>
            ) : null}
            {tooltip.content.blockers.length ? (
              <span className="m">
                {t("Waiting on:")} {tooltip.content.blockers.join(", ")}
              </span>
            ) : null}
            {tooltip.content.newReasons.length ? (
              <span className="m">
                {t("New since your last visit")}:{" "}
                {t(tooltip.content.newReasons.join("; "))}
              </span>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="ov-top">
        <div>
          <h2 className="ov-title">
            {t(
              `${plural(projection.totalCount, "feature")} in ${plural(
                projection.areas.length,
                "area",
              )}, across ${plural(projection.plannedPhaseCount, "phase")}`,
            )}
          </h2>
          <p className="ov-sub">
            <span className="ov-now">{t("Now")}</span>
            <span>
              {t(currentPhaseTitle)}
              {currentPhaseSummary ? " · " + t(currentPhaseSummary) : ""}
            </span>
            <span>{t(plural(projection.currentPhaseCount, "feature"))}</span>
            <button
              type="button"
              className="ov-calls"
              data-fkey="ov-ready"
              onClick={onReadyClick}
            >
              <b>{inAppCount ?? projection.currentPhaseReadyCount}</b>{" "}
              {t(inAppCount == null ? readyText : "confirmed in the app")}
            </button>
            {waitingCallsCount ? (
              <button
                type="button"
                className="ov-calls"
                data-fkey="ov-calls"
                onClick={onCallsClick}
              >
                {t(`${plural(waitingCallsCount, "call")} waiting`)}
              </button>
            ) : null}
          </p>
          {codeNote ? (
            <p className="ov-code" title={codeTitle}>
              {t(codeNote)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="ov-legend">
        <div className="ov-sum" aria-hidden="true">
          {projection.categories.map(({ category, count }) =>
            count ? (
              <i
                key={category.k}
                className={"sw-" + category.sw}
                style={{ flex: count + " 1 0" }}
              />
            ) : null,
          )}
        </div>
        <div
          className="ov-keys"
          role="group"
          aria-label={t(
            "What the colors mean. Press one to light up those features.",
          )}
        >
          {projection.categories.map(({ category, count }) => {
            if (!count && category.k === "") return null;
            const pressed = picked && selectedCategory === category.k;
            return (
              <button
                key={category.k}
                type="button"
                className={"ov-key" + (count ? "" : " zero")}
                aria-pressed={pressed}
                disabled={!count && !pressed}
                data-fkey={"ovk:" + category.k}
                title={category.s ? t(category.s) : undefined}
                onClick={() => onToggleCategory(category.k)}
              >
                <span className={"ov-sw sw-" + category.sw} />
                {t(category.t)}
                <b>{count}</b>
                <span className="pc">{Math.round((count / total) * 100)}%</span>
              </button>
            );
          })}
          {projection.newCount ? (
            <span className="ov-key mark">
              <span className="ov-dot" aria-hidden="true" />
              {t("New since your last visit")}
              <b>{projection.newCount}</b>
            </span>
          ) : null}
        </div>
      </div>

      {filtersActive || picked ? (
        <div className="ov-note" role="status">
          <span>
            {t(
              `${projection.highlightedCount} of ${projection.totalCount} match`,
            )}
          </span>
          <button
            type="button"
            className="linkbtn"
            data-fkey="ov-totable"
            onClick={onShowHighlighted}
          >
            {t("Show them in the table")}
          </button>
          <button
            type="button"
            className="linkbtn"
            data-fkey="ov-clear"
            onClick={onClear}
          >
            {t("Clear")}
          </button>
        </div>
      ) : null}

      <div className="ov-scroll">
        <div
          ref={gridRef}
          className="ov-grid"
          id="ovGrid"
          style={{
            gridTemplateColumns:
              "minmax(150px, 210px) " +
              projection.phaseSummaries
                .map((summary) => {
                  const width = showNames
                    ? 190
                    : Math.max(
                        104,
                        Math.min(300, summary.maxAreaCount * 20 + 26),
                      );
                  return `minmax(${width}px, ${width}fr)`;
                })
                .join(" "),
          }}
          onKeyDown={handleGridKeyDown}
        >
          <div className="ov-row ov-hr">
            <div className="ov-corner eyebrow">{t("Area")}</div>
            {projection.phaseSummaries.map((summary) => {
              const phase = summary.phase;
              return (
                <button
                  key={phase.k}
                  type="button"
                  className={"ov-ch" + (phase.k === currentPhase ? " now" : "")}
                  data-fkey={"ovp:" + phase.k}
                  aria-label={
                    t(phase.t) +
                    ": " +
                    t(plural(summary.count, "feature")) +
                    " · " +
                    t("Show in the table")
                  }
                  onClick={() => onSelectPhase(phase.k)}
                >
                  <span className="ov-pn">
                    {t(phase.t)}
                    {phase.k === currentPhase ? (
                      <span className="ov-now">{t("Now")}</span>
                    ) : null}
                  </span>
                  {phase.s ? <span className="ov-ps">{t(phase.s)}</span> : null}
                  <span className="ov-m">
                    <MiniBar
                      counts={summary.categoryCounts}
                      categories={categories}
                    />
                    <span className="n">{summary.count}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {projection.areas.map((areaSummary) => (
            <div
              key={areaSummary.area}
              className="ov-row"
              role="group"
              aria-label={areaSummary.area}
            >
              <button
                type="button"
                className="ov-rh"
                data-fkey={"ova:" + areaSummary.area}
                aria-label={
                  areaSummary.area +
                  ": " +
                  t(plural(areaSummary.count, "feature")) +
                  " · " +
                  t("Show in the table")
                }
                onClick={() => onSelectArea(areaSummary.area)}
              >
                <span className="ov-an">{areaSummary.area}</span>
                <span className="ov-m">
                  <MiniBar
                    counts={areaSummary.categoryCounts}
                    categories={categories}
                  />
                  <span className="n">{areaSummary.count}</span>
                </span>
              </button>

              {areaSummary.cells.map((cell) => (
                <div
                  key={cell.phase.k}
                  className={
                    "ov-cell" + (cell.phase.k === currentPhase ? " now" : "")
                  }
                  role="group"
                  aria-label={
                    areaSummary.area +
                    " · " +
                    t(cell.phase.t) +
                    ": " +
                    t(plural(cell.features.length, "feature"))
                  }
                >
                  {cell.features.map((feature) => {
                    const category = projection.categories.find(
                      (summary) => summary.category.k === feature.categoryKey,
                    )?.category || {
                      k: feature.categoryKey,
                      t: "",
                      sw: "gray",
                    };
                    const retired = Boolean(
                      (feature.row as T & { retired?: boolean }).retired,
                    );
                    return (
                      <button
                        key={feature.row.id}
                        type="button"
                        className={
                          "ot sw-" +
                          category.sw +
                          (feature.highlighted ? "" : " dim") +
                          (feature.isNew ? " new" : "") +
                          (retired ? " retired" : "")
                        }
                        data-id={feature.row.id}
                        data-fkey={"o:" + feature.row.id}
                        tabIndex={tabStopId === feature.row.id ? 0 : -1}
                        aria-current={
                          selectedFeatureId === feature.row.id
                            ? "true"
                            : undefined
                        }
                        aria-label={
                          feature.row.name +
                          " · " +
                          t(category.t) +
                          (feature.isNew
                            ? " · " + t("New since your last visit")
                            : "")
                        }
                        onMouseEnter={(event) =>
                          showTooltip(event.currentTarget, feature)
                        }
                        onMouseLeave={() => setTooltip(null)}
                        onFocusIn={(event) =>
                          showTooltip(event.currentTarget, feature)
                        }
                        onFocusOut={() => setTooltip(null)}
                        onClick={() => {
                          setTooltip(null);
                          onOpenFeature(feature.row.id);
                        }}
                      >
                        {showNames ? <span>{feature.row.name}</span> : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <p className="ov-hint">
        {showNames
          ? t(
              "Point at a feature to read about it, click it to open it. Click an area or a phase to list it in the table.",
            )
          : t(
              "Each square is one feature. Point at it to read it, click it to open it. Click an area or a phase to list it in the table.",
            )}
      </p>
      {tooltipNode}
    </>
  );
}
