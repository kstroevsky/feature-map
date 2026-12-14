import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BoardTableBody, type BoardTableProps } from "../ui/boards/board-table";
import {
  DecisionsActivity,
  DecisionsTiles,
  type DecisionsOverviewProps,
  type DecisionsActivityItem,
  type DecisionsOverviewTile,
} from "../ui/decisions/decisions-overview";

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
