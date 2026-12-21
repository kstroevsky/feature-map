import { flushSync } from "react-dom";
import {
  BoardTableBody,
  type BoardTableProps,
} from "../../ui/boards/board-table";
import {
  BoardsCoverageBody,
  BoardsDriftList,
  BoardsMirror,
  type BoardsCoverageProps,
  type BoardsDriftListProps,
  type BoardsMirrorProps,
} from "../../ui/boards/boards-sync";
import {
  DecisionsActivity,
  DecisionsTiles,
  type DecisionsOverviewProps,
  type DecisionsActivityItem,
  type DecisionsOverviewTile,
} from "../../ui/decisions/decisions-overview";
import {
  DecisionsCardList,
  type DecisionsCardItem,
  type DecisionsCardListProps,
} from "../../ui/decisions/decisions-cards";
import {
  DecisionsSuggestionFilter,
  DecisionsSuggestionTableBody,
  type DecisionsSuggestionFilterProps,
  type DecisionsSuggestionTableProps,
} from "../../ui/decisions/decisions-suggestions";
import {
  FlowDetailBottom,
  FlowDetailTop,
  FlowLegend,
  FlowList,
  type FlowDetailActions,
  type FlowDetailView,
  type FlowListItemView,
} from "../../ui/flows/flows-overview";
import {
  FeatureOverview,
  type FeatureOverviewProps,
} from "../../ui/overview/feature-overview";
import {
  FeatureTableBody,
  FeatureTableCopyMenu,
  type FeatureTableCopyMenuProps,
  type FeatureTableProps,
} from "../../ui/table/feature-table";
import { FeatureNews, type FeatureNewsProps } from "../../ui/news/feature-news";
import {
  PanelTopbar,
  type PanelTopbarProps,
} from "../../ui/shell/panel-topbar";
import {
  ActiveFilterBar,
  KeyboardHelpDialog,
  ViewModeControls,
  type ActiveFilterBarProps,
  type KeyboardHelpDialogProps,
  type ViewModeControlsProps,
} from "../../ui/shell/panel-controls";
import {
  FeatureRoadmap,
  type FeatureRoadmapProps,
} from "../../ui/roadmap/feature-roadmap";
import {
  FeatureGraph,
  type FeatureGraphProps,
} from "../../ui/graph/feature-graph";
import {
  FeatureFacets,
  type FeatureFacetsProps,
} from "../../ui/facets/feature-facets";
import { FeatureKpis, type FeatureKpisProps } from "../../ui/kpis/feature-kpis";
import {
  FeatureQueue,
  type FeatureQueueProps,
} from "../../ui/queue/feature-queue";
import type { FeatureOverviewRow } from "../../../../../packages/core/src/features/feature-overview";
import type { FlowStepStateCounts } from "../../../../../packages/core/src/flows/flow-summary";
import { mountIsland, unmountIsland } from "./host";

/** The board table island receives prepared rows and delegates all actions. */
export function mountBoardTable(host: Element, props: BoardTableProps): void {
  mountIsland(host, <BoardTableBody {...props} />);
}

/** Synced design canvas mirror and drift lists share one mount entry for Boards. */
export function mountBoardsSync(
  mirrorHost: Element,
  driftHost: Element,
  props: BoardsMirrorProps & Omit<BoardsDriftListProps, "synced" | "t">,
): void {
  flushSync(() => {
    mountIsland(
      mirrorHost,
      <BoardsMirror
        synced={props.synced}
        canvases={props.canvases}
        t={props.t}
      />,
    );
    mountIsland(
      driftHost,
      <BoardsDriftList
        synced={props.synced}
        unboundControlCount={props.unboundControlCount}
        variantsGone={props.variantsGone}
        problems={props.problems}
        ruleCount={props.ruleCount}
        syncedWhen={props.syncedWhen}
        heals={props.heals}
        onOpenFeatureDrawer={props.onOpenFeatureDrawer}
        onAcceptHeal={props.onAcceptHeal}
        t={props.t}
      />,
    );
  });
}

/** Per-board binding coverage table body island for the Boards view. */
export function mountBoardsCoverage(
  host: Element,
  props: BoardsCoverageProps,
): void {
  flushSync(() => mountIsland(host, <BoardsCoverageBody {...props} />));
}

/** The legacy feature list prepares its rows and retains ownership of commands. */
export function mountFeatureTable(
  host: Element,
  props: FeatureTableProps,
): void {
  flushSync(() => mountIsland(host, <FeatureTableBody {...props} />));
}

/** Render table export controls while the legacy host prepares and copies rows. */
export function mountFeatureTableCopyMenu(
  host: Element,
  props: FeatureTableCopyMenuProps,
): void {
  flushSync(() => mountIsland(host, <FeatureTableCopyMenu {...props} />));
}

/** The legacy roadmap prepares feature cards and retains ownership of commands. */
export function mountFeatureRoadmap(
  host: Element,
  props: FeatureRoadmapProps,
): void {
  flushSync(() => mountIsland(host, <FeatureRoadmap {...props} />));
}

/** The legacy host prepares graph geometry and retains all graph interactions. */
export function mountFeatureGraph(
  host: SVGSVGElement,
  props: FeatureGraphProps,
): void {
  flushSync(() => mountIsland(host, <FeatureGraph {...props} />));
}

/** The legacy host prepares facet counts and retains filter-state actions. */
export function mountFeatureFacets(
  host: Element,
  props: FeatureFacetsProps,
): void {
  flushSync(() => mountIsland(host, <FeatureFacets {...props} />));
}

/** The legacy host prepares readiness data and retains filter and navigation actions. */
export function mountFeatureKpis(host: Element, props: FeatureKpisProps): void {
  flushSync(() => mountIsland(host, <FeatureKpis {...props} />));
}

/** The legacy host prepares queue rows and retains navigation and command actions. */
export function mountFeatureQueue(
  host: Element,
  props: FeatureQueueProps,
): void {
  flushSync(() => mountIsland(host, <FeatureQueue {...props} />));
}

/** Render the last-visit feed while the legacy host owns its state and actions. */
export function mountFeatureNews(
  host: Element,
  props: FeatureNewsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureNews {...props} />));
  return () => unmountIsland(host);
}

/** The legacy controller owns topbar state and supplies each rendered update. */
export function mountPanelTopbar(
  host: Element,
  props: PanelTopbarProps,
): () => void {
  flushSync(() => mountIsland(host, <PanelTopbar {...props} />));
  return () => unmountIsland(host);
}

/** Render active filter removal chips inside #active. */
export function mountActiveFilterBar(
  host: Element,
  props: ActiveFilterBarProps,
): void {
  flushSync(() => mountIsland(host, <ActiveFilterBar {...props} />));
}

/** Render mode-specific toolbar controls inside #ovCtl. */
export function mountViewModeControls(
  host: Element,
  props: ViewModeControlsProps,
): void {
  flushSync(() => mountIsland(host, <ViewModeControls {...props} />));
}

/** Render the translated keyboard shortcuts reference inside #keysPop. */
export function mountKeyboardHelpDialog(
  host: Element,
  props: KeyboardHelpDialogProps,
): void {
  flushSync(() => mountIsland(host, <KeyboardHelpDialog {...props} />));
}

/** The legacy panel prepares the feature overview projection and owns its actions. */
export function mountFeatureOverview<T extends FeatureOverviewRow>(
  host: Element,
  props: FeatureOverviewProps<T>,
): void {
  flushSync(() => mountIsland(host, <FeatureOverview {...props} />));
}

interface FlowOverviewMountProps extends FlowDetailActions {
  counts: FlowStepStateCounts;
  flows: readonly FlowListItemView[];
  selectedId: string;
  flow: FlowDetailView | null;
  onSelectFlow: (flowId: string) => void;
  t: (text: string) => string;
}

/** The User Flows view keeps its three existing DOM containers as island roots. */
export function mountFlowOverview(
  legendHost: Element,
  listHost: Element,
  detailHost: Element,
  props: FlowOverviewMountProps,
): void {
  mountIsland(legendHost, <FlowLegend counts={props.counts} t={props.t} />);
  mountIsland(
    listHost,
    <FlowList
      flows={props.flows}
      selectedId={props.selectedId}
      onSelectFlow={props.onSelectFlow}
      t={props.t}
    />,
  );
  mountIsland(
    detailHost,
    <>
      <FlowDetailTop {...props} />
      <FlowDetailBottom {...props} />
    </>,
  );
}

interface LegacyDecisionsTile {
  k: string;
  n: number;
  s: string;
  to: string;
}

interface LegacyDecisionsActivityItem {
  at: string;
  by?: string | null;
  t?: string;
  s: string;
  action: { type: string; featureId?: string; id?: string };
  go: () => void;
}

type DecisionsOverviewMountProps = Omit<
  DecisionsOverviewProps,
  "tiles" | "activity" | "emptyMessage" | "onNavigateToSection"
> & {
  tiles: readonly LegacyDecisionsTile[];
  activity: readonly LegacyDecisionsActivityItem[];
  names: Readonly<Record<string, string>>;
  uid: string | null;
  seenBase: string | null | undefined;
  formatDate: (at: string) => string;
  localMode: boolean;
};

/** The Decisions overview keeps its two existing DOM containers as island roots. */
export function mountDecisionsOverview(
  tilesHost: Element,
  activityHost: Element,
  props: DecisionsOverviewMountProps,
): void {
  const onNavigateToSection = (targetId: string) => {
    document.getElementById(targetId)?.scrollIntoView({ block: "start" });
  };
  const tiles: DecisionsOverviewTile[] = props.tiles.map((tile) => ({
    id: tile.to,
    title: tile.k,
    count: tile.n,
    summary: tile.s,
    targetId: tile.to,
  }));
  const activity: DecisionsActivityItem[] = props.activity.map(
    (item, index) => ({
      id: `${item.action.type}:${item.action.featureId || item.action.id || ""}:${item.at}:${index}`,
      title: item.t || "",
      summary: item.s,
      byline:
        (item.by && props.names[item.by] ? props.names[item.by] + " · " : "") +
        props.formatDate(item.at),
      isNew: !!(
        item.at > (props.seenBase as string) &&
        item.by &&
        item.by !== props.uid
      ),
      onActivate: item.go,
    }),
  );
  mountIsland(
    tilesHost,
    <DecisionsTiles
      tiles={tiles}
      onNavigateToSection={onNavigateToSection}
      t={props.t}
    />,
  );
  mountIsland(
    activityHost,
    <DecisionsActivity
      activity={activity}
      expanded={props.expanded}
      emptyMessage={
        props.localMode
          ? "Open this page in Claude to see the calls recorded on it."
          : "Nothing recorded yet."
      }
      onToggleActivityExpanded={props.onToggleActivityExpanded}
      t={props.t}
    />,
  );
}

/** Decisions suggestions filter bar and triage table body share one synchronous mount entry. */
export function mountDecisionsSuggestions(
  filterHost: Element,
  tableBodyHost: Element,
  props: DecisionsSuggestionFilterProps &
    Omit<DecisionsSuggestionTableProps, "activeFilter" | "t">,
): void {
  flushSync(() => {
    mountIsland(
      filterHost,
      <DecisionsSuggestionFilter
        options={props.options}
        activeFilter={props.activeFilter}
        onSelectFilter={props.onSelectFilter}
        t={props.t}
      />,
    );
    mountIsland(
      tableBodyHost,
      <DecisionsSuggestionTableBody
        rows={props.rows}
        activeFilter={props.activeFilter}
        canWrite={props.canWrite}
        onSelectAddFeature={props.onSelectAddFeature}
        onOpenFeature={props.onOpenFeature}
        onSetStatus={props.onSetStatus}
        t={props.t}
      />,
    );
  });
}

/** Decisions open-question and conflict card lists share one synchronous mount entry. */
export function mountDecisionsCards(
  questionsHost: Element,
  conflictsHost: Element,
  props: Omit<DecisionsCardListProps, "cards"> & {
    questions: readonly DecisionsCardItem[];
    conflicts: readonly DecisionsCardItem[];
  },
): void {
  flushSync(() => {
    mountIsland(
      questionsHost,
      <DecisionsCardList {...props} cards={props.questions} />,
    );
    mountIsland(
      conflictsHost,
      <DecisionsCardList {...props} cards={props.conflicts} />,
    );
  });
}
