// What a tile looks like and what it says when it is pointed at or read aloud.
import { T } from "../../dom";
import { fmCore } from "../../globals";
import { pmF } from "../../selectors";
import { openWork, TILE_NAMES } from "../marks";
import { linksOf, wsTiles, type WsTile } from "../model";
import { WSV } from "../session";
import { shownFlow, tieWords, wires } from "./lines";
import type { Point } from "./places";

/** Lines a hover draws at most; the card draws more. */
const HOVER_LINES = 3;

/** What the mark in a tile shows; shared by the map, the lists, the card and the key. */
export function lookOf(tile: WsTile) {
  return {
    status: tile.status,
    calls: tile.calls,
    size: tile.size,
    quality: !!tile.r.quality,
    isNew: tile.isNew,
    outdated: tile.outdated,
  };
}

const statusWord = (tile: WsTile) => T(TILE_NAMES[tile.status] || "");

/** What the tile is waiting for, in the words of the open item, else its status. */
function askOf(tile: WsTile): string {
  const waits = ["decision", "idea", "update"].includes(tile.status)
    ? openWork().filter((item) => item.ids.includes(tile.id))
    : [];
  if (!waits.length) return statusWord(tile);
  const more = waits.length > 1 ? ` +${waits.length - 1}` : "";
  return `${statusWord(tile)}: ${T(waits[0]!.t)}${more}`;
}

const kindLine = (tile: WsTile) =>
  [
    tile.r.codes?.[0] || "",
    T(tile.r.quality ? "Quality spec" : "Feature"),
    tile.isNew ? T("New") : "",
    tile.r.bound || tile.r.quality ? "" : T("Not on the design"),
  ]
    .filter(Boolean)
    .join(" • ");

export const tileLabel = (tile: WsTile): string =>
  [
    tile.r.name,
    statusWord(tile) + (tile.calls ? `: ${tile.calls}` : ""),
    tile.outdated ? T("Design changed since you approved it") : "",
    tile.isNew ? T("New") : "",
    T(tile.r.quality ? "Quality spec" : "Feature"),
  ]
    .filter(Boolean)
    .join(", ");

/** What the dot says when it is pointed at: how many features are linked, and through what. */
function countOf(id: string) {
  const links = linksOf(id);
  const hidden = !Object.values(WSV.links).some(Boolean);
  const ties = tieWords(fmCore().linkTies(links)).join(", ");
  return {
    count: hidden ? "" : String(links.length),
    ties: ties ? `${T("Linked features")}: ${links.length} (${ties})` : "",
  };
}

export function hoverOf(centers: Record<string, Point>) {
  return (id: string) => {
    const tile = wsTiles()[id];
    const at = centers[id];
    if (!tile || !at) return null;
    const wire = wires(id, centers, HOVER_LINES);
    const names = wire.areas.slice(0, 3).map((x) => T(x.area));
    const more = wire.areas.length > 3 ? ` +${wire.areas.length - 3}` : "";
    const note = pmF(id).note;
    const flow = shownFlow();
    const steps = flow
      ? flow.steps
          .map((step, i) =>
            step.features.includes(id)
              ? `${T("Step")} ${i + 1} • ${T(step.title)}`
              : "",
          )
          .filter(Boolean)
      : [];
    return {
      title: tile.r.name,
      kind: kindLine(tile),
      steps,
      status: tile.status,
      ask: tile.outdated
        ? T("Design changed since you approved it")
        : askOf(tile),
      links: names.length
        ? `${T("Linked to")} ${names.join(", ")}${more}`
        : wire.ids.length
          ? `${T("Linked inside this area")}: ${wire.ids.length}`
          : T(
              Object.values(WSV.links).some(Boolean)
                ? "No links"
                : "Links are hidden",
            ),
      ...countOf(id),
      note: note ? `${T("Note")}: ${note.slice(0, 60)}` : "",
      ids: wire.ids,
      line: wire.line,
      head: wire.head,
    };
  };
}
