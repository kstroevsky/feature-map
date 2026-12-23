// @ts-check
// What a canvas says about its boards beside the boards themselves: coloured areas that mark a board as built, agreed,
// under discussion or refused, the legend that explains the colours, and the notes written around them.
//
// Nothing is guessed: a colour means something only when the area's own name, the canvas's legend or the config
// (`canvases[].marks`) says so. A colour that a legend leaves out is reported, so a person can say what it means.

import { shortHash } from "./fingerprint.mjs";

/** @typedef {import("./types.js").CanvasManifest} CanvasManifest */
/** @typedef {import("./types.js").CanvasManifestNote} CanvasManifestNote */
/** @typedef {import("./types.js").CanvasMarksConfig} CanvasMarksConfig */
/** @typedef {import("./types.js").BoardStanding} BoardStanding */
/** @typedef {import("./types.js").CanvasNote} CanvasNote */
/** @typedef {import("./types.js").StandingKey} StandingKey */

/** Where a board stands, from built to refused. @type {readonly StandingKey[]} */
export const STANDINGS = [
  "done",
  "partial",
  "agreed",
  "discuss",
  "later",
  "refused",
];

/**
 * How teams word each standing. A name counts only when it starts with one of these, so a sentence that mentions
 * "approved" somewhere is not a mark. Other wordings and languages go in the config.
 * @type {ReadonlyArray<[StandingKey, RegExp]>}
 */
const WORDINGS = [
  [
    "discuss",
    /^(not (yet )?(approved|agreed|decided)|discuss|under discussion|proposal|proposed|draft|to decide|undecided|open question|considering|не (согласован|одобрен|утвержд|решен)|обсужд|на обсуждении|на согласовании|предложени|черновик|под вопросом)/,
  ],
  [
    "refused",
    /^(refused|rejected|declined|dropped|discarded|cancell?ed|superseded|won'?t do|отказ|отклонен|отменен|не берем|не делаем|убрано|заменен)/,
  ],
  [
    "later",
    /^(later|deferred|postponed|parked|on hold|not now|someday|отложен|позже|потом|не сейчас|когда-нибудь)/,
  ],
  [
    "partial",
    /^(partial|partly|partially|in progress|being built|частично|в работе|в разработке)/,
  ],
  [
    "agreed",
    /^(agreed|approved|accepted|signed off|ready (for|to) (dev|build|develop)|to build|согласован|одобрен|утвержд|принят|решено)/,
  ],
  [
    "done",
    /^(done|built|shipped|live|released|implemented|in (the )?(app|product|production)|есть в |готово|сделано|реализован|выпущен|в приложении)/,
  ],
];

/** @param {unknown} s */
const plain = (s) =>
  String(s == null ? "" : s)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .trim();

/** The standing a mark's words state, when they start with one. @param {unknown} words @returns {StandingKey | null} */
export function standingOf(words) {
  const t = plain(words);
  return (t && WORDINGS.find(([, re]) => re.test(t))?.[0]) || null;
}

/** @param {string} text */
const firstLine = (text) => text.split("\n")[0].trim();

/** A legend entry is a few words in a colour, with its explanation below: not a note that happens to be coloured. */
const LEGEND_MAX = 40;

/** @param {{ x?: number, y?: number, w?: number, h?: number }} r */
const area = (r) => (r.w || 0) * (r.h || 0);

/**
 * How far a note is from a board, edge to edge. A text note has no height of its own: its place counts as a point high.
 * @param {CanvasManifestNote} n
 * @param {{ x?: number, y?: number, w?: number, h?: number }} b
 */
function gap(n, b) {
  /** @param {number} a0 @param {number} a1 @param {number} b0 @param {number} b1 */
  const apart = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);
  const nx = n.x || 0,
    ny = n.y || 0,
    bx = b.x || 0,
    by = b.y || 0;
  return Math.hypot(
    apart(nx, nx + (n.w || n.maxW || 0), bx, bx + (b.w || 0)),
    apart(ny, ny + (n.h || 0), by, by + (b.h || 0)),
  );
}
const BESIDE = 160;

/**
 * Reads a canvas's marks and notes.
 * @param {CanvasManifest} manifest
 * @param {CanvasMarksConfig} [given]  what the project's config says about colours and single boards
 * @returns {{
 *   standings: Record<string, BoardStanding>,
 *   unknown: Array<{ color: string, name: string, boards: string[] }>,
 *   notes: CanvasNote[],
 * }}
 */
export function readMarks(manifest, given = {}) {
  const boards = manifest.boards || {};
  const all = Object.entries(manifest.notes || {});
  const sections = all.filter(([, n]) => n.kind === "section");
  const texts = all.filter(
    ([, n]) => n.kind !== "section" && String(n.text || "").trim(),
  );

  // Colours: the config first, then the legend.
  /** @type {Map<string, { k: StandingKey, t: string }>} */
  const legend = new Map();
  /** @type {Set<string>} */
  const legendNotes = new Set();
  const used = new Set(sections.map(([, s]) => s.color).filter(Boolean));
  for (const [id, n] of texts) {
    const color = n.fill || n.color,
      title = firstLine(String(n.text));
    if (!color || title.length > LEGEND_MAX || !used.has(color)) continue;
    const k = standingOf(title);
    // The areas of that colour carry the legend's words, or the note says nothing but the standing.
    if (
      !k ||
      !(
        title.split(/\s+/).length <= 3 ||
        sections.some(
          ([, s]) =>
            s.color === color && plain(s.name).startsWith(plain(title)),
        )
      )
    )
      continue;
    if (!legend.has(color)) legend.set(color, { k, t: title });
    legendNotes.add(id);
  }
  for (const [color, k] of Object.entries(given.colors || {}))
    legend.set(color, { k, t: legend.get(color)?.t || "" });

  /** @type {Record<string, BoardStanding>} */
  const standings = {};
  /** @type {Map<string, { color: string, name: string, boards: string[] }>} */
  const unknown = new Map();
  for (const [file, b] of Object.entries(boards)) {
    const cx = (b.x || 0) + (b.w || 0) / 2,
      cy = (b.y || 0) + (b.h || 0) / 2;
    const around = sections
      .filter(
        ([, s]) =>
          cx >= (s.x || 0) &&
          cx <= (s.x || 0) + (s.w || 0) &&
          cy >= (s.y || 0) &&
          cy <= (s.y || 0) + (s.h || 0),
      )
      .sort((a, z) => area(a[1]) - area(z[1]));
    for (const [id, s] of around) {
      const name = String(s.name || "").trim();
      const byColor = s.color ? legend.get(s.color) : undefined;
      const k = standingOf(name) || byColor?.k;
      if (k) {
        const [head, ...rest] = name.split(/\s+[·—–-]\s+/);
        standings[file] = {
          k,
          t: (standingOf(head) ? head : byColor?.t) || head || k,
          ...(rest.length ? { why: rest.join(" · ") } : {}),
          from: id,
        };
        break;
      }
    }
    // A legend explains the colours and this one is not in it: the mark says something nobody can read.
    const left = around[0]?.[1];
    if (!standings[file] && left?.color && legend.size) {
      const u = unknown.get(left.color) || {
        color: left.color,
        name: String(left.name || ""),
        boards: [],
      };
      u.boards.push(file);
      unknown.set(left.color, u);
    }
  }
  /** @type {CanvasNote[]} */
  const notes = texts
    .filter(([id]) => !legendNotes.has(id))
    .map(([id, n]) => {
      const text = String(n.text).trim();
      const heading = /^title/.test(n.kind || "");
      // A heading names the group below it, not the board it happens to touch.
      const near = heading
        ? undefined
        : Object.entries(boards)
            .map(([file, b]) => ({ file, d: gap(n, b) }))
            .sort((a, z) => a.d - z.d)[0];
      return {
        id,
        title: firstLine(text).slice(0, 120),
        text,
        heading,
        ...(near && near.d <= BESIDE ? { near: near.file } : {}),
        sha: shortHash(text),
      };
    });
  // A board in no area, with a note beside it that opens with its standing ("Deferred: waiting for references").
  for (const n of notes) {
    const k = n.near && !standings[n.near] ? standingOf(n.title) : null;
    if (k && n.near)
      standings[n.near] = {
        k,
        t: n.title.split(/[\s:.,;(]/)[0],
        why: n.title,
        from: n.id,
      };
  }
  for (const [file, v] of Object.entries(given.boards || {})) {
    if (!boards[file]) continue;
    const o = typeof v === "string" ? { k: v } : v;
    standings[file] = {
      k: o.k,
      t: standings[file]?.k === o.k ? standings[file].t : o.k,
      ...(o.why ? { why: o.why } : {}),
      from: "config",
    };
  }
  return { standings, unknown: [...unknown.values()], notes };
}

/** How many boards have each standing, in order, for one line of text. @param {Iterable<BoardStanding | undefined>} list */
export function countStandings(list) {
  /** @type {Map<StandingKey, { k: StandingKey, t: string, n: number }>} */
  const by = new Map();
  for (const s of list) {
    if (!s) continue;
    const x = by.get(s.k) || { k: s.k, t: s.t, n: 0 };
    x.n += 1;
    by.set(s.k, x);
  }
  return STANDINGS.flatMap((k) => by.get(k) || []);
}
