// What every tile of the workspace map says, and how features and areas are linked.
import { fmCore, type AppFeatureRow } from "../globals";
import { BYID, feats } from "../project-data";
import { rtOperationSequence } from "../runtime";
import {
  approvalOutdated,
  gLayout,
  needsVariant,
  NEWS,
  openCount,
  pmF,
  tileStatusOf,
} from "../selectors";
import { getSeen, PM } from "../ui-state";
import { WSV } from "./session";

export interface WsTile {
  r: AppFeatureRow;
  id: string;
  status: ReturnType<typeof tileStatusOf>;
  /** Open questions, conflicts and ways to choose: the number on a "decide" tile. */
  calls: number;
  size: 0 | 1 | 2;
  isNew: boolean;
  outdated: boolean;
}

type Core = ReturnType<typeof fmCore>;
type Relationships = ReturnType<Core["projectWorkspaceRelationships"]>;

let memo: {
  key: string;
  tiles: Record<string, WsTile>;
  rels: Relationships;
} = { key: "", tiles: {}, rels: [] };

function relationships(): Relationships {
  const core = fmCore();
  const layout = gLayout();
  type Args = Parameters<typeof core.projectWorkspaceRelationships>;
  return core.projectWorkspaceRelationships(
    feats as unknown as Args[0],
    layout.flows as unknown as Args[1],
    layout.dgroups as unknown as Args[2],
    feats as unknown as Args[3],
    (id) => pmF(id).links || [],
  );
}

function current() {
  const key = `${PM.ver}|${rtOperationSequence()}|${getSeen().entryBase}`;
  if (memo.key === key) return memo;
  const core = fmCore();
  const rels = relationships();
  const linked: Record<string, Set<string>> = {};
  for (const { a, b } of rels) {
    (linked[a] ||= new Set()).add(b);
    (linked[b] ||= new Set()).add(a);
  }
  const news = NEWS().ids;
  const tiles: Record<string, WsTile> = {};
  for (const r of feats) {
    tiles[r.id] = {
      r,
      id: r.id,
      status: tileStatusOf(r),
      calls: openCount(r) + Number(needsVariant(r)),
      size: core.tileSize(linked[r.id]?.size || 0),
      isNew: !!news[r.id],
      outdated: approvalOutdated(r),
    };
  }
  memo = { key, tiles, rels };
  return memo;
}

export const wsTiles = (): Record<string, WsTile> => current().tiles;

export const areaOf = (id: string): string => BYID[id]?.area || "";

/** Features drawn on one screen, screen by screen. */
export const screens = () =>
  gLayout().sgroups as unknown as ReturnType<Core["screenGroups"]>;

/** Everything a feature is linked to by the kinds of links that are on, with the reasons. */
export function linksOf(id: string) {
  return fmCore().tileLinks(id, current().rels, screens(), WSV.links);
}

/** Links that leave an area, the features drawn on a common screen included when that kind is on. */
function linksOutOf(area: string): Relationships {
  const out = current().rels.filter(
    (edge) =>
      WSV.links[edge.layer] &&
      (areaOf(edge.a) === area) !== (areaOf(edge.b) === area),
  );
  if (!WSV.links.screen) return out;
  for (const group of screens()) {
    const inside = group.ids.filter((id) => areaOf(id) === area);
    for (const b of group.ids) {
      if (!inside.length || areaOf(b) === area) continue;
      for (const a of inside) {
        out.push({
          layer: "screen",
          a,
          b,
          dir: false,
          why: [{ board: group.t }],
        });
      }
    }
  }
  return out;
}

/** What ties an area to the others, and the features on both ends of those ties. */
export function tiesOf(area: string) {
  const out = linksOutOf(area);
  return {
    ties: fmCore().areaTies(area, out, WSV.links, areaOf),
    ids: [...new Set(out.flatMap((edge) => [edge.a, edge.b]))],
  };
}
