// What is drawn over the tiles: links of one feature, ties of one area, the path of a user flow.
import { plural, T } from "../../dom";
import { fmCore } from "../../globals";
import { FLOWBY } from "../../project-data";
import { areaOf, linksOf, tiesOf } from "../model";
import { WS } from "../session";
import { textWidth, type Layout, type Point } from "./places";

/** From the middle of a tile to where its lines begin. */
const RADIUS = 17;

/** One curve to the nearest linked tile of every linked area; one line stands for all links to that area. */
export function wires(
  id: string,
  centers: Record<string, Point>,
  most: number,
) {
  const links = linksOf(id);
  const areas = fmCore().reachedAreas(id, links, areaOf, centers);
  let line = "";
  let head = "";
  for (const reach of areas.slice(0, most)) {
    const curve = fmCore().tileCurve(centers[id]!, centers[reach.id]!, RADIUS);
    line += curve.line;
    head += curve.head;
  }
  return { ids: links.map((link) => link.id), areas, line, head };
}

export function tieWords(counts: Partial<Record<string, number>>): string[] {
  const own = (counts.needs || 0) + (counts.related || 0);
  return [
    counts.flow ? plural(counts.flow, "user flow") : "",
    counts.decision ? plural(counts.decision, "shared decision") : "",
    counts.screen ? plural(counts.screen, "common screen") : "",
    own ? plural(own, "link of yours", "links of yours") : "",
  ]
    .filter(Boolean)
    .map(T);
}

/** Bands from one area to every area it is tied to; three widths for one, two, and three or more ties. */
export function tiesFrom(layout: Layout) {
  const middle = Object.fromEntries(
    layout.boxes.map((b) => [
      b.area,
      { x: b.x + b.w / 2, y: b.y + b.h * 0.57 },
    ]),
  );
  return (area: string) => {
    const from = middle[area];
    const { ties, ids } = tiesOf(area);
    if (!from || !ties.length) return null;
    const bands = ["", "", ""];
    const labels = [{ area, x: from.x, y: from.y, words: [] as string[] }];
    for (const tie of ties) {
      const to = middle[tie.area];
      if (!to) continue;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy) || 1;
      const bow = Math.min(48, length * 0.16) * (dx < 0 ? 1 : -1);
      const mx = (from.x + to.x) / 2 - (dy / length) * bow;
      const my = (from.y + to.y) / 2 + (dx / length) * bow;
      bands[Math.min(3, tie.total) - 1] +=
        `M${from.x} ${from.y}Q${mx} ${my} ${to.x} ${to.y}`;
      labels.push({ area: tie.area, ...to, words: tieWords(tie.counts) });
    }
    return { bands, labels, ids, areas: labels.map((label) => label.area) };
  };
}

/** The user flow whose steps are numbered on the map, when its list is open. */
export function shownFlow() {
  return WS.list.startsWith("smart:flow:")
    ? FLOWBY[WS.list.slice("smart:flow:".length)] || null
    : null;
}

export function flowPath(layout: Layout, centers: Record<string, Point>) {
  const flow = shownFlow();
  if (!flow) return null;
  const core = fmCore();
  const ids = core.scenarioStops(
    flow.steps.map((step) => step.features),
    centers,
  );
  const stops = ids.flatMap((id, i) =>
    id
      ? [{ id, n: i + 1, at: centers[id]!, name: T(flow.steps[i]!.title) }]
      : [],
  );
  const names = stops.map((stop) => `${stop.n} • ${stop.name}`);
  const tags = core.stepTags(
    stops.map((stop, i) => ({
      at: stop.at,
      width: Math.min(230, textWidth(names[i]!, "400 12px") + 18),
    })),
    layout,
  );
  return {
    ...core.scenarioPath(
      stops.map((stop) => stop.at),
      RADIUS,
    ),
    stops: stops.map(({ id, n, at }) => ({
      id,
      n,
      x: at.x - 18,
      y: at.y - 18,
    })),
    tags: tags.flatMap((tag, i) => (tag ? [{ ...tag, text: names[i]! }] : [])),
    others: flow.featureIds.filter((id) => !ids.includes(id)),
  };
}
