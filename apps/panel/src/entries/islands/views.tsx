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
  GraphActionBar,
  GraphHeader,
  GraphPeekCard,
  type GraphActionBarProps,
  type GraphHeaderProps,
  type GraphPeekCardProps,
} from "../../ui/graph/feature-graph-overlays";
import {
  GraphPopover,
  type GraphPopoverProps,
} from "../../ui/graph/feature-graph-popovers";
import {
  WorkspaceActionBar,
  WorkspaceKeyPanel,
  WorkspaceTopBar,
  type WorkspaceActionBarProps,
  type WorkspaceKeyPanelProps,
  type WorkspaceTopBarProps,
} from "../../ui/workspace/workspace-chrome";
import {
  WorkspaceEdgeCard,
  WorkspacePeekCard,
  WorkspacePopover,
  type WorkspaceEdgeCardProps,
  type WorkspacePeekCardProps,
  type WorkspacePopoverProps,
} from "../../ui/workspace/workspace-overlays";
import {
  WorkspaceRail,
  type WorkspaceRailProps,
} from "../../ui/workspace/workspace-rail";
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
import { createSyncMount, mountIsland } from "./host";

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
    mountIsland(mirrorHost, <BoardsMirror {...props} />);
    mountIsland(driftHost, <BoardsDriftList {...props} />);
  });
}

export const mountBoardsCoverage =
  createSyncMount<BoardsCoverageProps>(BoardsCoverageBody);
export const mountFeatureTable =
  createSyncMount<FeatureTableProps>(FeatureTableBody);
export const mountFeatureTableCopyMenu =
  createSyncMount<FeatureTableCopyMenuProps>(FeatureTableCopyMenu);
export const mountFeatureRoadmap =
  createSyncMount<FeatureRoadmapProps>(FeatureRoadmap);
export const mountFeatureGraph = createSyncMount<
  FeatureGraphProps,
  SVGSVGElement
>(FeatureGraph);
export const mountGraphHeader = createSyncMount<GraphHeaderProps>(GraphHeader);
export const mountGraphActionBar =
  createSyncMount<GraphActionBarProps>(GraphActionBar);
export const mountGraphPeekCard =
  createSyncMount<GraphPeekCardProps>(GraphPeekCard);
export const mountGraphPopover =
  createSyncMount<GraphPopoverProps>(GraphPopover);
export const mountWorkspaceTopBar =
  createSyncMount<WorkspaceTopBarProps>(WorkspaceTopBar);
export const mountWorkspaceActionBar =
  createSyncMount<WorkspaceActionBarProps>(WorkspaceActionBar);
export const mountWorkspaceKeyPanel =
  createSyncMount<WorkspaceKeyPanelProps>(WorkspaceKeyPanel);
export const mountWorkspaceRail =
  createSyncMount<WorkspaceRailProps>(WorkspaceRail);
export const mountWorkspacePeekCard =
  createSyncMount<WorkspacePeekCardProps>(WorkspacePeekCard);
export const mountWorkspaceEdgeCard =
  createSyncMount<WorkspaceEdgeCardProps>(WorkspaceEdgeCard);
export const mountWorkspacePopover =
  createSyncMount<WorkspacePopoverProps>(WorkspacePopover);
export const mountFeatureFacets =
  createSyncMount<FeatureFacetsProps>(FeatureFacets);
export const mountFeatureKpis = createSyncMount<FeatureKpisProps>(FeatureKpis);
export const mountFeatureQueue =
  createSyncMount<FeatureQueueProps>(FeatureQueue);
export const mountFeatureNews = createSyncMount<FeatureNewsProps>(FeatureNews);
export const mountPanelTopbar = createSyncMount<PanelTopbarProps>(PanelTopbar);
export const mountActiveFilterBar =
  createSyncMount<ActiveFilterBarProps>(ActiveFilterBar);
export const mountViewModeControls =
  createSyncMount<ViewModeControlsProps>(ViewModeControls);
export const mountKeyboardHelpDialog =
  createSyncMount<KeyboardHelpDialogProps>(KeyboardHelpDialog);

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
  mountIsland(legendHost, <FlowLegend {...props} />);
  mountIsland(listHost, <FlowList {...props} />);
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
    mountIsland(filterHost, <DecisionsSuggestionFilter {...props} />);
    mountIsland(tableBodyHost, <DecisionsSuggestionTableBody {...props} />);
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
