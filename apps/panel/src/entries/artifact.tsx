import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { BoardTableBody, type BoardTableProps } from "../ui/boards/board-table";
import {
  DecisionsActivity,
  DecisionsTiles,
  type DecisionsOverviewProps,
  type DecisionsActivityItem,
  type DecisionsOverviewTile,
} from "../ui/decisions/decisions-overview";
import {
  FlowDetailBottom,
  FlowDetailTop,
  FlowLegend,
  FlowList,
  type FlowDetailActions,
  type FlowDetailView,
  type FlowListItemView,
} from "../ui/flows/flows-overview";
import {
  FeatureNoteEditor,
  type FeatureNoteEditorProps,
} from "../ui/drawer/feature-note-editor";
import {
  FeaturePlanControls,
  type FeaturePlanControlsProps,
} from "../ui/drawer/feature-plan-controls";
import {
  FeatureRelationships,
  type FeatureRelationshipsProps,
} from "../ui/drawer/feature-relationships";
import {
  FeatureVariants,
  type FeatureVariantsProps,
} from "../ui/drawer/feature-variants";
import {
  FeatureComparison,
  type FeatureComparisonMount,
  type FeatureComparisonProps,
} from "../ui/drawer/feature-comparison";
import {
  FeatureDrawerDetails,
  type FeatureDrawerDetailsProps,
} from "../ui/drawer/feature-details";
import {
  FeatureDrawerHeader,
  type FeatureDrawerHeaderProps,
} from "../ui/drawer/feature-drawer-header";
import {
  FeatureWorkspace,
  type FeatureWorkspaceProps,
} from "../ui/drawer/feature-workspace";
import {
  FeatureOverview,
  type FeatureOverviewProps,
} from "../ui/overview/feature-overview";
import {
  FeatureTableBody,
  FeatureTableCopyMenu,
  type FeatureTableCopyMenuProps,
  type FeatureTableProps,
} from "../ui/table/feature-table";
import { FeatureNews, type FeatureNewsProps } from "../ui/news/feature-news";
import { PanelTopbar, type PanelTopbarProps } from "../ui/shell/panel-topbar";
import {
  FeatureRoadmap,
  type FeatureRoadmapProps,
} from "../ui/roadmap/feature-roadmap";
import {
  FeatureGraph,
  type FeatureGraphProps,
} from "../ui/graph/feature-graph";
import {
  FeatureFacets,
  type FeatureFacetsProps,
} from "../ui/facets/feature-facets";
import { FeatureKpis, type FeatureKpisProps } from "../ui/kpis/feature-kpis";
import {
  FeatureQueue,
  type FeatureQueueProps,
} from "../ui/queue/feature-queue";
import type { FeatureOverviewRow } from "../../../../packages/core/src/features/feature-overview";
import type { FlowStepStateCounts } from "../../../../packages/core/src/flows/flow-summary";

// Used by the incremental island migration. The old panel remains the entry
// point until these mounts are introduced in the compiled Artifact template.
const roots = new WeakMap<Element, Root>();

export function mountIsland(host: Element, contents: ReactNode): void {
  let root = roots.get(host);
  if (!root) {
    root = createRoot(host);
    roots.set(host, root);
  }
  root.render(contents);
}

export function unmountIsland(host: Element): void {
  roots.get(host)?.unmount();
  roots.delete(host);
}

/** The board table island receives prepared rows and delegates all actions. */
export function mountBoardTable(host: Element, props: BoardTableProps): void {
  mountIsland(host, <BoardTableBody {...props} />);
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

/** The legacy panel prepares the feature overview projection and owns its actions. */
export function mountFeatureOverview<T extends FeatureOverviewRow>(
  host: Element,
  props: FeatureOverviewProps<T>,
): void {
  flushSync(() => mountIsland(host, <FeatureOverview {...props} />));
}

/** The legacy feature drawer keeps command ownership and mounts its plan controls here. */
export function mountFeaturePlanControls(
  host: Element,
  props: FeaturePlanControlsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeaturePlanControls {...props} />));
  return () => unmountIsland(host);
}

/** The legacy host retains feature-note drafts and their save debounce. */
export function mountFeatureNoteEditor(
  host: Element,
  props: FeatureNoteEditorProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureNoteEditor {...props} />));
  return () => unmountIsland(host);
}

/** The legacy feature drawer keeps relationship actions in its command layer. */
export function mountFeatureRelationships(
  host: Element,
  props: FeatureRelationshipsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureRelationships {...props} />));
  return () => unmountIsland(host);
}

/** The legacy feature drawer keeps variant decisions and preview actions in its command layer. */
export function mountFeatureVariants(
  host: Element,
  props: FeatureVariantsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureVariants {...props} />));
  return () => unmountIsland(host);
}

/** Mount comparison chrome and return the frame hosts to the legacy viewer. */
export function mountFeatureComparison(
  host: Element,
  props: FeatureComparisonProps,
): FeatureComparisonMount {
  const previousI18nSkip = host.getAttribute("data-i18n-skip");
  const restoreI18nSkip = () => {
    if (previousI18nSkip === null) {
      host.removeAttribute("data-i18n-skip");
    } else {
      host.setAttribute("data-i18n-skip", previousI18nSkip);
    }
  };
  host.setAttribute("data-i18n-skip", "");

  try {
    flushSync(() => mountIsland(host, <FeatureComparison {...props} />));
    const panes = Array.from(
      host.querySelectorAll<HTMLElement>(".fb-pane[data-fb-variant]"),
    ).map((pane) => {
      const fitHost = pane.querySelector<HTMLElement>("[data-fb-pane-host]");
      const errorHost = pane.querySelector<HTMLElement>(
        "[data-fb-pane-errors]",
      );
      if (!fitHost || !errorHost) {
        throw new Error("Comparison pane is missing a viewer host");
      }
      return {
        name: pane.dataset.fbVariant || "",
        fitHost,
        errorHost,
      };
    });

    if (panes.length !== props.panes.length) {
      throw new Error("Comparison island did not render both panes");
    }

    let mounted = true;
    return {
      panes,
      unmount() {
        if (!mounted) return;
        mounted = false;
        unmountIsland(host);
        restoreI18nSkip();
      },
    };
  } catch (error) {
    unmountIsland(host);
    restoreI18nSkip();
    throw error;
  }
}

/** The legacy feature drawer keeps confirmation writes in its command layer. */
export function mountFeatureDetails(
  host: Element,
  props: FeatureDrawerDetailsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureDrawerDetails {...props} />));
  return () => unmountIsland(host);
}

/** Render drawer navigation while the legacy panel owns navigation and copy actions. */
export function mountFeatureDrawerHeader(
  host: Element,
  props: FeatureDrawerHeaderProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureDrawerHeader {...props} />));
  return () => unmountIsland(host);
}

/** Mount the feature Workspace while the legacy panel keeps its command ownership. */
export function mountFeatureWorkspace(
  host: Element,
  props: FeatureWorkspaceProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureWorkspace {...props} />));
  return () => unmountIsland(host);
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
