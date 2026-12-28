/** What one tile says about its feature. The map never shows two of them at once. */
export type TileStatus =
  | "ready"
  | "approved"
  | "decision"
  | "idea"
  | "update"
  | "refine"
  | "experimental"
  | "out";

export interface TileStatusFacts {
  /** The workspace status: approved, decision, refine, experimental or out. */
  status: string;
  /** A person set it; the map did not work it out. */
  setBy: boolean;
  /** Open questions, open conflicts and variants still to choose. */
  openCalls: number;
  /** Kinds of the suggestions that wait for a call. */
  suggestionKinds: readonly string[];
}

/**
 * Split two workspace statuses a reader has to tell apart: "approved" by the map or by a person, and "decision"
 * for a question that blocks the feature or only for a suggestion about it.
 */
export function tileStatus(facts: TileStatusFacts): TileStatus {
  if (facts.status === "approved") return facts.setBy ? "approved" : "ready";
  if (facts.status !== "decision") return facts.status as TileStatus;
  if (facts.setBy || facts.openCalls || !facts.suggestionKinds.length) {
    return "decision";
  }
  return facts.suggestionKinds.every((kind) => kind === "feature-change")
    ? "update"
    : "idea";
}

/** How connected a feature is: no links, some, or many. */
export function tileSize(links: number): 0 | 1 | 2 {
  return links > 5 ? 2 : links ? 1 : 0;
}

export interface AreaTally {
  total: number;
  ready: number;
  waiting: number;
  ideas: number;
  refine: number;
  experimental: number;
}

/** Count an area's tiles for its title and bar. Left-out features keep a tile but are not counted. */
export function tallyTiles(statuses: readonly TileStatus[]): AreaTally {
  const tally: AreaTally = {
    total: 0,
    ready: 0,
    waiting: 0,
    ideas: 0,
    refine: 0,
    experimental: 0,
  };
  for (const status of statuses) {
    if (status === "out") continue;
    tally.total += 1;
    if (status === "ready" || status === "approved") tally.ready += 1;
    else if (status === "decision") tally.waiting += 1;
    else if (status === "idea" || status === "update") tally.ideas += 1;
    else tally[status] += 1;
  }
  return tally;
}

export interface OpenItem {
  id: string;
  kind: "q" | "c" | "s";
  t: string;
  ids: readonly string[];
}

/** Open items in the order to take them: decisions before suggestions, then by how many features wait. */
export function rankOpenItems<T extends OpenItem>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        Number(a.item.kind === "s") - Number(b.item.kind === "s") ||
        b.item.ids.length - a.item.ids.length ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}
