import { orderBy } from "./list-order";

export interface WorkspaceList {
  id: string;
  t: string;
  kind: "mine" | "queue" | "smart" | "flow";
  ids: string[];
}

export interface SavedWorkspaceListRecord {
  title?: string;
  deleted?: boolean;
  ids?: string[];
  [key: string]: unknown;
}

export interface SavedWorkspaceList extends SavedWorkspaceListRecord {
  id: string;
  title: string;
}

export interface WorkspaceListFeature {
  id: string;
  status: string;
  phase: string;
  isNew: boolean;
  hasNote: boolean;
  unbound: boolean;
}

export interface WorkspaceListSources {
  savedLists: readonly SavedWorkspaceList[];
  queueIds: string[];
  statusDefinitions: readonly { k: string; t: string }[];
  currentPhase: { id: string; title: string; subtitle?: string } | null;
  features: readonly WorkspaceListFeature[];
  flows: readonly { id: string; title: string; featureIds: string[] }[];
  savedOrders: Readonly<Record<string, { order?: string[] } | undefined>>;
  isFeature: (id: string) => boolean;
  includeOut?: boolean;
}

/** Return the active saved lists in the title order used by the legacy panel. */
export function projectSavedLists(
  records: Readonly<
    Record<string, SavedWorkspaceListRecord | null | undefined>
  >,
): SavedWorkspaceList[] {
  return Object.keys(records)
    .map((id) => Object.assign({ id }, records[id] || {}))
    .filter((list) => !list.deleted && !!list.title)
    .sort((left, right) =>
      String(left.title).localeCompare(String(right.title)),
    ) as SavedWorkspaceList[];
}

/** Derive every workspace list from resolved feature facts and saved manual orders. */
export function projectWorkspaceLists(
  sources: WorkspaceListSources,
): WorkspaceList[] {
  const out: WorkspaceList[] = [];
  sources.savedLists.forEach((list) => {
    out.push({
      id: list.id,
      t: list.title,
      kind: "mine",
      ids: (list.ids || []).filter(sources.isFeature),
    });
  });

  const smart = (key: string, title: string, members: string[]) => {
    const saved = sources.savedOrders["smart:" + key] || {};
    out.push({
      id: "smart:" + key,
      t: title,
      kind: "smart",
      ids: orderBy(members, saved.order),
    });
  };
  const matching = (matches: (row: WorkspaceListFeature) => boolean) =>
    sources.features.filter(matches).map((row) => row.id);

  out.push({
    id: "smart:queue",
    t: "Your queue",
    kind: "queue",
    ids: sources.queueIds.slice(),
  });
  sources.statusDefinitions.forEach((status) => {
    if (status.k !== "out" || sources.includeOut) {
      smart(
        status.k,
        status.t,
        matching((row) => row.status === status.k),
      );
    }
  });
  if (sources.currentPhase) {
    const phase = sources.currentPhase;
    smart(
      "phase",
      phase.title + (phase.subtitle ? " · " + phase.subtitle : ""),
      matching((row) => row.phase === phase.id),
    );
  }
  smart(
    "new",
    "New since your last visit",
    matching((row) => row.isNew),
  );
  smart(
    "notes",
    "With your notes",
    matching((row) => row.hasNote),
  );
  smart(
    "unbound",
    "Not on the design",
    matching((row) => row.unbound),
  );
  sources.flows.forEach((flow) => {
    const saved = sources.savedOrders["smart:flow:" + flow.id] || {};
    out.push({
      id: "smart:flow:" + flow.id,
      t: flow.title,
      kind: "flow",
      ids: orderBy(flow.featureIds.filter(sources.isFeature), saved.order),
    });
  });
  return out;
}
