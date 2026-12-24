// @ts-check
// Areas: does the grouping of features match how the product is built and used? An area is a promise that its
// features belong together; three signals the grouping is not made from can check it: the app screens a feature lives
// on (the app check), the boards it is drawn on (the bindings) and the flow steps it is used in (plan/flows.json).
// Features that share one are neighbours. The grouping is scored by modularity: the share of neighbour links inside
// areas, minus what areas of the same sizes would keep by chance (0: no better than chance; one area for everything
// also scores 0, so merging areas does not raise the score by itself). The report names features whose neighbours sit
// mostly in another area, areas whose links mostly go to one other area, and areas spread across the product. It only
// advises: what moves where is decided in `import.areas` (see imports.mjs), by a person.

import fs from "node:fs";
import path from "node:path";
import { shortHash } from "./fingerprint.mjs";
import { gatherBranches } from "./app-branches.mjs";
import { appOptions, appPath, gatherApp } from "./app.mjs";
import { loadPlan } from "./layout.mjs";
import { check, loadFeatures, rel } from "./project.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").BindingIndex} BindingIndex */
/** @typedef {import("./app.mjs").AppReport} AppReport */
/** @typedef {{ id: string, name?: string, area?: string, retired?: unknown }} AreaFeature */
/** @typedef {{ kind: "screen" | "board" | "flow", name: string, members: string[] }} Signal */
/**
 * @typedef {object} AreaReport
 * @property {{ modularity: number | null, areas: number, features: number, withSignal: number, smallest: number, largest: number }} score
 * @property {Array<{ area: string, n: number, kept: number | null, places: number, noSignal: number, mostlyTo?: { area: string, share: number } }>} byArea
 * @property {Array<{ id: string, name: string, area: string, to: string, own: number, other: number, screens: string[], boards: string[], flows: string[] }>} pulled
 * @property {string[]} noSignal
 * @property {string[]} warnings
 * @property {{ screens: number, boards: number, flows: number }} signals
 * @property {{ basis: string, grouping: string }} signature
 */

const DEFAULT_MAX = 15,
  DEFAULT_MIN = 4;
/** Weights of a shared place: a flow step says more than sharing a screen or a board. */
const WEIGHT = { screen: 1, board: 1, flow: 2 };

/**
 * The app check's report: read fresh when asked (the `areas` command), else the one the last build wrote.
 * @param {WorkspaceConfig} cfg
 * @param {boolean} fresh
 * @returns {AppReport | null}
 */
function appReportOf(cfg, fresh) {
  if (fresh) {
    const options = appOptions(cfg);
    const main = options && gatherApp(cfg, { options });
    return main ? gatherBranches(cfg, main, { options }) : null;
  }
  const f = appPath(cfg);
  if (!fs.existsSync(f)) return null;
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Scores the grouping of features into areas against the app's screens, the design's boards and the user flows.
 * @param {WorkspaceConfig} cfg
 * @param {{ features?: AreaFeature[], app?: AppReport | null, bindings?: BindingIndex, flows?: unknown, fresh?: boolean }} [given]
 * @returns {AreaReport}
 */
export function gatherAreas(cfg, given = {}) {
  const features = /** @type {AreaFeature[]} */ (
    given.features || loadFeatures(cfg)
  ).filter((f) => f && f.id && !f.retired);
  const opts = (cfg.import && cfg.import.areas) || {};
  const max = opts.max || DEFAULT_MAX,
    min = opts.min || DEFAULT_MIN;
  const app =
    given.app !== undefined ? given.app : appReportOf(cfg, !!given.fresh);
  const bindings = given.bindings || check(cfg).bindings;
  const flows =
    /** @type {Array<{ id?: string, steps?: Array<{ features?: string[] }> }>} */ (
      Array.isArray(given.flows)
        ? given.flows
        : /** @type {{ flows?: unknown }} */ (loadPlan(cfg)).flows || []
    );
  const ids = new Set(features.map((f) => f.id));
  /** @type {Map<string, string>} */
  const areaOf = new Map(features.map((f) => [f.id, String(f.area || "")]));
  const boardName = new Map(
    (cfg.canvases || []).flatMap((c) =>
      (c.boards || []).map((b) => {
        const file = typeof b === "string" ? b : b.file;
        const title = typeof b === "string" ? b : b.title || b.file;
        return [JSON.stringify([c.id, file]), `${c.id}/${file} (${title})`];
      }),
    ),
  );

  // Places features share. A place most of the product sits in (the app's shell, an overview board) says nothing.
  const maxSpecificMembers = Math.max(
    2,
    Math.min(
      Math.floor(features.length / 2),
      Math.max(12, Math.round(features.length * 0.15)),
    ),
  );
  /** @type {Signal[]} */
  const signals = [];
  /** @param {"screen" | "board"} kind @param {(f: AreaFeature) => Array<{ key: string, name: string }>} get */
  const collect = (kind, get) => {
    /** @type {Map<string, { name: string, members: string[] }>} */
    const by = new Map();
    for (const f of features) {
      const seen = new Set();
      for (const place of get(f)) {
        if (seen.has(place.key)) continue;
        seen.add(place.key);
        let group = by.get(place.key);
        if (!group) {
          group = { name: place.name, members: [] };
          by.set(place.key, group);
        }
        group.members.push(f.id);
      }
    }
    for (const { name, members } of by.values())
      if (members.length >= 2 && members.length <= maxSpecificMembers)
        signals.push({ kind, name, members });
  };
  if (app)
    collect("screen", (f) => {
      const r = app.byFeature[f.id];
      return r ? r.screens.map((name) => ({ key: name, name })) : [];
    });
  collect("board", (f) =>
    (bindings[f.id] || []).map((b) => {
      const key = JSON.stringify([b.canvas, b.board]);
      return {
        key,
        name: boardName.get(key) || `${b.canvas}/${b.board}`,
      };
    }),
  );
  flows.forEach((fl, i) =>
    (fl.steps || []).forEach((st, k) => {
      const members = [
        ...new Set((st.features || []).filter((x) => ids.has(x))),
      ];
      if (members.length >= 2 && members.length <= maxSpecificMembers)
        signals.push({
          kind: "flow",
          name: (fl.id || "flow " + (i + 1)) + " · " + (k + 1),
          members,
        });
    }),
  );

  // Neighbours, weighted.
  /** @type {Map<string, Map<string, number>>} */
  const nb = new Map();
  /** @type {Map<string, Signal[]>} */
  const placesOf = new Map();
  for (const s of signals)
    for (const a of s.members) {
      (placesOf.get(a) || placesOf.set(a, []).get(a))?.push(s);
      for (const b of s.members)
        if (a !== b) {
          const m = nb.get(a) || nb.set(a, new Map()).get(a);
          m?.set(b, (m.get(b) || 0) + WEIGHT[s.kind]);
        }
    }

  // Modularity of the grouping.
  let m2 = 0,
    inside = 0;
  /** @type {Map<string, number>} */
  const degree = new Map();
  for (const [a, m] of nb)
    for (const [b, w] of m) {
      m2 += w;
      if (areaOf.get(a) === areaOf.get(b)) inside += w;
      const ar = /** @type {string} */ (areaOf.get(a));
      degree.set(ar, (degree.get(ar) || 0) + w);
    }
  const modularity = m2
    ? Math.round(
        (inside / m2 -
          [...degree.values()].reduce((x, d) => x + (d / m2) ** 2, 0)) *
          1000,
      ) / 1000 || 0
    : null;

  // Per feature: where its neighbours are.
  /** @type {AreaReport["pulled"]} */
  const pulled = [];
  /** @type {string[]} */
  const noSignal = [];
  /** Per area: weight inside, outside by area. @type {Map<string, { own: number, total: number, out: Map<string, number> }>} */
  const flow = new Map();
  for (const f of features) {
    const area = /** @type {string} */ (areaOf.get(f.id));
    const m = nb.get(f.id);
    const a =
      flow.get(area) ||
      flow.set(area, { own: 0, total: 0, out: new Map() }).get(area);
    if (!m || !a) {
      noSignal.push(f.id);
      continue;
    }
    /** @type {Map<string, number>} */
    const by = new Map();
    let total = 0;
    for (const [b, w] of m) {
      const to = /** @type {string} */ (areaOf.get(b));
      by.set(to, (by.get(to) || 0) + w);
      total += w;
    }
    const own = by.get(area) || 0;
    a.own += own;
    a.total += total;
    for (const [to, w] of by)
      if (to !== area) a.out.set(to, (a.out.get(to) || 0) + w);
    const outside = [...by.entries()]
      .filter(([to]) => to !== area)
      .sort((x, y) => y[1] - x[1]);
    const best = outside[0],
      second = outside[1];
    if (
      best &&
      (!second || best[1] > second[1]) &&
      total >= 4 &&
      best[1] > total / 2 &&
      best[1] >= 2 * own
    ) {
      // The places that tie it to the other area: the evidence a person needs to judge the move.
      const ties = (placesOf.get(f.id) || []).filter((s) =>
        s.members.some((x) => x !== f.id && areaOf.get(x) === best[0]),
      );
      /** @param {"screen" | "board" | "flow"} kind */
      const names = (kind) =>
        ties.filter((s) => s.kind === kind).map((s) => s.name);
      pulled.push({
        id: f.id,
        name: String(f.name || f.id),
        area,
        to: best[0],
        own,
        other: best[1],
        screens: names("screen"),
        boards: names("board"),
        flows: names("flow"),
      });
    }
  }
  pulled.sort(
    (a, b) => b.other - b.own - (a.other - a.own) || (a.id < b.id ? -1 : 1),
  );

  // Per area.
  /** @type {string[]} */
  const order = [];
  for (const f of features) {
    const a = /** @type {string} */ (areaOf.get(f.id));
    if (!order.includes(a)) order.push(a);
  }
  /** @type {AreaReport["byArea"]} */
  const byArea = order.map((area) => {
    const members = features.filter((f) => areaOf.get(f.id) === area);
    const a = flow.get(area) || { own: 0, total: 0, out: new Map() };
    const places = new Set(
      members.flatMap((f) =>
        (placesOf.get(f.id) || [])
          .filter((s) => s.kind !== "flow")
          .map((s) => s.kind + ":" + s.name),
      ),
    );
    const outside = a.total - a.own;
    const sortedOutside = [...a.out.entries()].sort((x, y) => y[1] - x[1]);
    const first = sortedOutside[0],
      second = sortedOutside[1];
    const top = first && (!second || first[1] > second[1]) ? first : null;
    return {
      area,
      n: members.length,
      kept: a.total ? Math.round((100 * a.own) / a.total) / 100 : null,
      places: places.size,
      noSignal: members.filter((f) => noSignal.includes(f.id)).length,
      ...(top && outside
        ? {
            mostlyTo: {
              area: top[0],
              share: Math.round((100 * top[1]) / outside) / 100,
            },
          }
        : {}),
    };
  });

  // What to look at.
  /** @type {string[]} */
  const warnings = [];
  if (order.length > max)
    warnings.push(
      `${order.length} areas: past ${max}, the Workspace is hard to read; group headings with import.areas (level: 2, map)`,
    );
  const small = byArea.filter((a) => a.n < min);
  if (small.length && features.length >= 10 * min)
    warnings.push(
      `${small.length} area${small.length === 1 ? " has" : "s have"} fewer than ${min} features: ${small.map((a) => `«${a.area}» (${a.n})`).join(", ")}; merge with import.areas.map`,
    );
  for (const a of byArea) {
    if (a.kept == null || a.n < min || a.noSignal * 2 > a.n) continue;
    if (a.kept < 0.25 && a.places >= 8)
      warnings.push(
        `«${a.area}» spreads over ${a.places} screens and boards and keeps ${Math.round(a.kept * 100)}% of its features' links inside: a collection from across the product rather than an area (import.areas.deltas or move)`,
      );
    else if (a.kept < 0.35 && a.mostlyTo && a.mostlyTo.share >= 0.5)
      warnings.push(
        `«${a.area}» keeps ${Math.round(a.kept * 100)}% of its features' links inside and sends ${Math.round(a.mostlyTo.share * 100)}% of the rest to «${a.mostlyTo.area}»: one area split in two? (import.areas.map)`,
      );
  }
  if (pulled.length)
    warnings.push(
      `${pulled.length} feature${pulled.length === 1 ? "'s" : "s'"} neighbours are mostly in another area: \`areas <config>\` lists them with what ties them there`,
    );

  const sizes = byArea.map((a) => a.n);
  /** @param {string} a @param {string} b */
  const compareIds = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const pairs = [...nb.entries()]
    .flatMap(([a, neighbours]) =>
      [...neighbours.entries()]
        .filter(([b]) => a < b)
        .map(
          ([b, weight]) =>
            /** @type {[string, string, number]} */ ([a, b, weight]),
        ),
    )
    .sort(([a, b], [c, d]) => compareIds(a, c) || compareIds(b, d));
  const membership = features
    .map(
      (f) => /** @type {[string, string]} */ ([f.id, areaOf.get(f.id) || ""]),
    )
    .sort(([a], [b]) => compareIds(a, b));
  return {
    // The score is comparable only while the feature graph stays the same.
    signature: {
      basis: shortHash(
        JSON.stringify([features.map((f) => f.id).sort(), pairs]),
      ),
      grouping: shortHash(JSON.stringify(membership)),
    },
    score: {
      modularity,
      areas: order.length,
      features: features.length,
      withSignal: features.length - noSignal.length,
      smallest: sizes.length ? Math.min(...sizes) : 0,
      largest: sizes.length ? Math.max(...sizes) : 0,
    },
    byArea,
    pulled,
    noSignal,
    warnings,
    signals: {
      screens: signals.filter((s) => s.kind === "screen").length,
      boards: signals.filter((s) => s.kind === "board").length,
      flows: signals.filter((s) => s.kind === "flow").length,
    },
  };
}

/** Where each build records the grouping's score. @param {WorkspaceConfig} cfg */
export function areasPath(cfg) {
  return rel(cfg, (cfg.layout || 1) >= 2 ? "log/areas.json" : "areas.json");
}

/**
 * Records the score of this build's grouping beside the earlier ones, and says what it was before.
 * @param {WorkspaceConfig} cfg
 * @param {AreaReport} r
 * @param {{ write?: boolean, today?: string }} [opts]
 * @returns {{ areas: number, modularity: number | null, changed: boolean, comparable: boolean, was: number | null, wasAreas: number | null, warnings: number }}
 */
export function recordAreas(
  cfg,
  r,
  { write = true, today = new Date().toISOString().slice(0, 10) } = {},
) {
  const f = areasPath(cfg);
  /** @type {{ history?: Array<{ date: string, areas: number, modularity: number | null, basis?: string, grouping?: string }> }} */
  let old = {};
  if (fs.existsSync(f)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(f, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("expected a JSON object");
      old = parsed;
    } catch (error) {
      throw new Error(
        `Cannot read area history ${f}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (old.history !== undefined && !Array.isArray(old.history))
    throw new Error(
      `Cannot read area history ${f}: "history" must be an array`,
    );
  const history = Array.isArray(old.history) ? old.history : [];
  if (
    history.some(
      (entry) =>
        !entry ||
        typeof entry.date !== "string" ||
        !Number.isInteger(entry.areas) ||
        entry.areas < 0 ||
        (entry.modularity !== null &&
          (typeof entry.modularity !== "number" ||
            !Number.isFinite(entry.modularity))) ||
        (entry.basis !== undefined && !/^[0-9a-f]{12}$/.test(entry.basis)) ||
        (entry.grouping !== undefined &&
          !/^[0-9a-f]{12}$/.test(entry.grouping)),
    )
  )
    throw new Error(`Cannot read area history ${f}: invalid history entry`);
  const last = history[history.length - 1];
  const comparable = !!last && last.basis === r.signature.basis;
  const changed =
    !last ||
    last.areas !== r.score.areas ||
    last.modularity !== r.score.modularity ||
    last.basis !== r.signature.basis ||
    last.grouping !== r.signature.grouping;
  if (changed)
    history.push({
      date: today,
      areas: r.score.areas,
      modularity: r.score.modularity,
      ...r.signature,
    });
  if (write) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const temp = `${f}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(
        temp,
        JSON.stringify(
          {
            score: r.score,
            warnings: r.warnings,
            pulled: r.pulled.map((p) => ({ id: p.id, area: p.area, to: p.to })),
            history: history.slice(-50),
          },
          null,
          1,
        ) + "\n",
      );
      fs.renameSync(temp, f);
    } catch (error) {
      try {
        fs.rmSync(temp, { force: true });
      } catch {}
      throw error;
    }
  }
  return {
    areas: r.score.areas,
    modularity: r.score.modularity,
    changed,
    comparable,
    was: changed && last ? last.modularity : null,
    wasAreas: changed && last ? last.areas : null,
    warnings: r.warnings.length,
  };
}
