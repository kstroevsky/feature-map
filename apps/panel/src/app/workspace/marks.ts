// Spotlights: one group of features lit on the map, from a row of the key, an open item or a screen.
import { T } from "../dom";
import { fmCore } from "../globals";
import { CONF, DEC, feats, SUG, WREL, WSTK } from "../project-data";
import { rtOpenDrawer, rtShowDecision, rtShowSuggestion } from "../runtime";
import {
  decState,
  isFeat,
  match,
  needsVariant,
  suggStatus,
  wsList,
} from "../selectors";
import { screens, wsTiles, type WsTile } from "./model";
import { WS } from "./session";

export interface OpenWork {
  id: string;
  kind: "q" | "c" | "s";
  t: string;
  ids: string[];
  open: () => void;
}

/** Everything about features on the map that waits for a call, the most blocking first. */
export function openWork(): OpenWork[] {
  const items: OpenWork[] = [];
  const kept = (ids: readonly string[]) =>
    ids.filter((id) => isFeat(id) && wsTiles()[id]?.status !== "out");
  const add = (item: OpenWork) => {
    if (item.ids.length) items.push(item);
  };
  for (const [kind, source] of [
    ["c", CONF],
    ["q", DEC],
  ] as const) {
    for (const d of source) {
      if (decState(d.id) !== "open") continue;
      add({
        id: d.id,
        kind,
        t: d.question || d.title || d.id,
        ids: kept(d.features),
        open: () => rtShowDecision(d.id),
      });
    }
  }
  for (const r of feats) {
    if (!needsVariant(r)) continue;
    add({
      id: "way:" + r.id,
      kind: "q",
      t: `${T("Choose a way for")} “${r.name}”`,
      ids: kept([r.id]),
      open: () => rtOpenDrawer(r.id, true),
    });
  }
  for (const s of SUG) {
    if (suggStatus(s.id)) continue;
    add({
      id: s.id,
      kind: "s",
      t: s.title,
      ids: kept(s.features),
      open: () => rtShowSuggestion(s.id),
    });
  }
  return fmCore().rankOpenItems(items);
}

export const TILE_NAMES: Record<string, string> = {
  ready: "Ready to approve",
  approved: "You approved",
  decision: WSTK.decision!.t,
  idea: "Idea to consider",
  update: "Update to consider",
  refine: WSTK.refine!.t,
  experimental: WSTK.experimental!.t,
  out: WSTK.out!.t,
};

/** The same in a word, for the key, the card and the list of one area. */
export const TILE_WORDS: Record<WsTile["status"], string> = {
  ready: "Ready",
  approved: "You approved",
  decision: "Decide",
  idea: "Idea",
  update: "Update",
  refine: "Refine",
  experimental: "Experiment",
  out: WSTK.out!.t,
};

export const LINK_NAMES = ["No links", "Some links", "Many links"] as const;

/** The person's own titles stay as typed. The map's "Approved" also holds what is only ready for approval. */
export const listName = (L: { id: string; kind: string; t: string }): string =>
  L.kind === "mine"
    ? L.t
    : T(L.id === "smart:approved" ? "Ready or approved" : L.t);

/** What a spotlight is called and which features it lights; null when nothing is spotlit. */
export function wsMark(key = WS.mark): { title: string; ids: string[] } | null {
  if (!key) return null;
  const at = key.indexOf(":");
  const kind = key.slice(0, at);
  const value = key.slice(at + 1);
  const tiles = Object.values(wsTiles());
  const pick = (title: string, test: (tile: WsTile) => boolean) => ({
    title: T(title),
    ids: tiles.filter(test).map((tile) => tile.id),
  });
  if (kind === "st") {
    return pick(TILE_NAMES[value] || value, (tile) => tile.status === value);
  }
  if (kind === "kind") {
    const quality = value === "quality";
    return pick(
      quality ? "Quality spec" : "Feature",
      (tile) => !!tile.r.quality === quality,
    );
  }
  if (kind === "size") {
    return pick(
      LINK_NAMES[Number(value)] || "",
      (tile) => tile.size === Number(value),
    );
  }
  if (kind === "is" && value === "new") {
    return pick("New since your last visit", (tile) => tile.isNew);
  }
  if (kind === "ask") {
    const item = openWork().find((x) => x.id === value);
    return item ? { title: T(item.t), ids: item.ids } : null;
  }
  if (kind === "screen") {
    const group = screens().find((g) => g.id === value);
    return group
      ? {
          title: `${T(WREL[2].t)}: ${T(group.t)}`,
          ids: group.ids.filter(isFeat),
        }
      : null;
  }
  return null;
}

/** The features the open list, the spotlight and the filters leave lit; the others stay on the map, dimmed. */
export function wsLit(): Set<string> {
  const list = WS.list ? wsList(WS.list) : null;
  const inList = list && new Set(list.ids);
  const mark = wsMark();
  const inMark = mark && new Set(mark.ids);
  const lit = new Set<string>();
  for (const r of feats) {
    if (inList && !inList.has(r.id)) continue;
    if (inMark && !inMark.has(r.id)) continue;
    if (match(r)) lit.add(r.id);
  }
  return lit;
}
