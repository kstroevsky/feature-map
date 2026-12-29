import type {
  WorkspaceRelationship,
  WorkspaceRelationshipLayer,
  WorkspaceRelationshipReason,
} from "../graph/relationships/workspace";
import type { Point } from "../graph/minimum-spanning-tree";

export interface TileLinkReason {
  layer: WorkspaceRelationshipLayer;
  /** For "needs": whether this feature needs the other, or the other needs it. */
  dir: "out" | "in" | "";
  why: readonly WorkspaceRelationshipReason[];
}

export interface TileLink {
  id: string;
  reasons: TileLinkReason[];
}

const ORDER: readonly WorkspaceRelationshipLayer[] = [
  "needs",
  "related",
  "decision",
  "flow",
  "screen",
];

/** Every feature this one is linked to by the layers that are on, the person's own links first, each with its reasons. */
export function tileLinks(
  id: string,
  relationships: readonly WorkspaceRelationship[],
  screenGroups: readonly { ids: readonly string[]; t: string }[],
  layers: Readonly<Record<string, boolean>>,
): TileLink[] {
  const byId = new Map<string, TileLink>();
  const add = (other: string, reason: TileLinkReason) => {
    const link = byId.get(other) || { id: other, reasons: [] };
    byId.set(other, link);
    const same = link.reasons.find(
      (known) => known.layer === reason.layer && known.dir === reason.dir,
    );
    if (same) same.why = same.why.concat(reason.why);
    else link.reasons.push(reason);
  };
  for (const edge of relationships) {
    if (!layers[edge.layer] || (edge.a !== id && edge.b !== id)) continue;
    const out = edge.a === id;
    add(out ? edge.b : edge.a, {
      layer: edge.layer,
      dir: edge.layer === "needs" ? (out ? "out" : "in") : "",
      why: edge.why,
    });
  }
  if (layers.screen) {
    for (const group of screenGroups) {
      if (!group.ids.includes(id)) continue;
      for (const other of group.ids) {
        if (other !== id) {
          add(other, { layer: "screen", dir: "", why: [{ board: group.t }] });
        }
      }
    }
  }
  const rank = (link: TileLink) =>
    Math.min(...link.reasons.map((reason) => ORDER.indexOf(reason.layer)));
  const links = [...byId.values()];
  for (const link of links) {
    link.reasons.sort(
      (a, b) => ORDER.indexOf(a.layer) - ORDER.indexOf(b.layer),
    );
  }
  return links.sort((a, b) => rank(a) - rank(b));
}

/** What links a feature, counted as things a reader can name: one user flow counts once, however many features it reaches. */
export function linkTies(
  links: readonly TileLink[],
): Partial<Record<WorkspaceRelationshipLayer, number>> {
  const things: Partial<Record<WorkspaceRelationshipLayer, Set<unknown>>> = {};
  for (const { layer, why } of links.flatMap((link) => link.reasons)) {
    const known = (things[layer] ||= new Set());
    for (const one of why) known.add(one.flow ?? one.g ?? one.board ?? one);
  }
  return Object.fromEntries(
    Object.entries(things).map(([layer, known]) => [layer, known.size]),
  );
}

export interface AreaReach {
  area: string;
  count: number;
  /** The linked feature nearest on the map: one line stands for all of them. */
  id: string;
}

/** The other areas a feature reaches, the most linked first. */
export function reachedAreas(
  id: string,
  links: readonly { id: string }[],
  areaOf: (id: string) => string,
  centers: Readonly<Record<string, Point>>,
): AreaReach[] {
  const from = centers[id];
  if (!from) return [];
  const home = areaOf(id);
  const byArea = new Map<string, AreaReach & { far: number }>();
  for (const link of links) {
    const at = centers[link.id];
    const area = areaOf(link.id);
    if (!at || area === home) continue;
    const far = Math.hypot(at.x - from.x, at.y - from.y);
    const known = byArea.get(area);
    if (!known) byArea.set(area, { area, count: 1, id: link.id, far });
    else {
      known.count += 1;
      if (far < known.far) Object.assign(known, { id: link.id, far });
    }
  }
  return [...byArea.values()]
    .sort((a, b) => b.count - a.count || a.far - b.far)
    .map(({ area, count, id: nearest }) => ({ area, count, id: nearest }));
}

export interface AreaTie {
  area: string;
  /** Distinct scenarios, decisions, screens and own links that join the two areas, by layer. */
  counts: Partial<Record<WorkspaceRelationshipLayer, number>>;
  total: number;
}

/** What ties one area to the others, counted as things a reader can name, not as pairs of features. */
export function areaTies(
  area: string,
  relationships: readonly WorkspaceRelationship[],
  layers: Readonly<Record<string, boolean>>,
  areaOf: (id: string) => string,
): AreaTie[] {
  const seen = new Map<string, Map<WorkspaceRelationshipLayer, Set<unknown>>>();
  for (const edge of relationships) {
    if (!layers[edge.layer]) continue;
    const a = areaOf(edge.a);
    const b = areaOf(edge.b);
    if (a === b || (a !== area && b !== area)) continue;
    const other = a === area ? b : a;
    const byLayer = seen.get(other) || new Map();
    seen.set(other, byLayer);
    const things = byLayer.get(edge.layer) || new Set();
    byLayer.set(edge.layer, things);
    for (const reason of edge.why) {
      things.add(reason.flow ?? reason.g ?? reason.board ?? edge);
    }
  }
  return [...seen]
    .map(([other, byLayer]) => {
      const counts: AreaTie["counts"] = {};
      let total = 0;
      for (const [layer, things] of byLayer) {
        counts[layer] = things.size;
        total += things.size;
      }
      return { area: other, counts, total };
    })
    .sort((a, b) => b.total - a.total);
}
