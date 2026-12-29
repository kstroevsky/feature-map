// @ts-check
// feature-bind · What the map leaves out, as lines to print (coverage.mjs gathers it).
import { countStandings } from "./marks.mjs";

/** @typedef {import("./types.d.ts").CoverageReport} CoverageReport */

/** @param {number} n @param {string} word @param {string} [words] */
const many = (n, word, words = word + "s") => `${n} ${n === 1 ? word : words}`;

/** One line for a build: what is not accounted for, or "" when everything is. @param {CoverageReport} r */
export function coverageLine(r) {
  const parts = [
    r.open.boards && many(r.open.boards, "board"),
    r.open.notes && many(r.open.notes, "canvas note"),
    r.open.app && many(r.open.app, "app screen"),
    r.open.docs && many(r.open.docs, "code of the docs", "codes of the docs"),
  ].filter(Boolean);
  const also = [
    r.disagree.length && many(r.disagree.length, "disagreement"),
    r.unknownMarks.length && many(r.unknownMarks.length, "unexplained colour"),
  ].filter(Boolean);
  return [
    parts.length ? `lead nowhere on the map: ${parts.join(", ")}` : "",
    also.length ? `between the sources: ${also.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

/** The report as lines to print. @param {CoverageReport} r @param {{ all?: boolean }} [options] @returns {string[]} */
export function coverageLines(r, { all = false } = {}) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} how */
  const n = (how) => r.boards.filter((b) => b.how === how).length;
  out.push(
    `${many(r.boards.length, "board")}: ${n("bound")} bound, ${n("named")} named by something on the map, ${n("state")} another state of a covered board, ${n("refused")} refused, ${n("explained")} explained, ${n("open")} leading nowhere`,
  );
  const marks = countStandings(
    r.boards.map((b) =>
      b.standing ? { k: b.standing, t: b.standing, from: "" } : undefined,
    ),
  );
  if (marks.length)
    out.push(
      `marked on the canvas: ${marks.map((m) => `${m.n} ${m.k}`).join(", ")}, ${r.boards.filter((b) => !b.standing).length} without a mark`,
    );
  for (const b of r.boards)
    if (b.how === "open" || (all && b.how === "state"))
      out.push(
        `  ${b.how === "open" ? "✗" : "·"} ${b.key} · ${b.title}${b.standing ? " · " + b.standing : ""}${b.of ? ` · shows ${b.of} in another state` : ""}`,
      );
  if (r.notes.length) {
    out.push(
      `${many(r.notes.length, "canvas note")}: ${r.notes.filter((x) => x.how === "read").length} read, ${r.open.notes} to read`,
    );
    for (const x of r.notes)
      if (x.how !== "read")
        out.push(
          `  ✗ ${x.key} “${x.title.slice(0, 90)}”${x.near ? " · beside " + x.near : ""}${x.how === "changed" ? ` · reworded since it was read (${x.why})` : ""}`,
        );
  }
  if (r.app) {
    out.push(
      !r.screensRead
        ? "no app screen was recognised, so none was compared with the list: they are found by file names such as MixerScreen, HomePage or ExportSheet, and among saved screens (import.app.ui)"
        : r.app.length
          ? `app screens the list does not describe: ${r.open.app} open, ${r.app.length - r.open.app} explained`
          : `every screen of the app is described by the list (${r.screensRead} read)`,
    );
    for (const u of r.app)
      if (u.how === "open")
        out.push(
          `  ✗ ${u.key} · ${u.title} · ${u.path}${u.features.length ? " · close to " + u.features.slice(0, 4).join(", ") : ""}`,
        );
  }
  if (r.open.docs) {
    out.push(
      `${many(r.open.docs, "code", "codes")} the documents define or use and the list does not have:`,
    );
    for (const d of r.docs)
      if (d.how === "open")
        out.push(
          `  ✗ doc/${d.key} · ${d.path}:${d.line} · ${d.text.slice(0, 140)}`,
        );
  }
  for (const u of r.unknownMarks)
    out.push(
      `  ? ${u.canvas}: ${many(u.boards.length, "board")} marked ${u.color}${u.name ? ` (“${u.name}”)` : ""}, which the legend does not explain: say what it means in the config (canvases[].marks.colors)`,
    );
  if (r.disagree.length) {
    out.push("the sources disagree:");
    for (const d of r.disagree) out.push(`  ≠ map/${d.id}: ${d.text}`);
  }
  for (const s of r.stale) out.push(`  − a reason for something gone: ${s}`);
  if (r.open.notes)
    out.push("read the notes in full: coverage <config> --read all");
  if (
    r.open.boards ||
    r.open.notes ||
    r.open.app ||
    r.open.docs ||
    r.disagree.length
  )
    out.push(
      'for each: add what is missing to the map, or say why nothing is: coverage <config> --explain <canvas>/<board or note>|app/<key>|doc/<code>|map/<id> "<what it led to, or why not>"',
    );
  return out;
}

/** The full text of the canvas's notes: one of them, or every one not read yet. @param {CoverageReport} r @param {string} which */
export function noteTexts(r, which) {
  const list = r.notes.filter((n) =>
    which === "all" ? n.how !== "read" : n.key === which,
  );
  if (!list.length && which !== "all")
    throw new Error(`no canvas note is called "${which}"`);
  return list.map(
    (n) =>
      `── ${n.key}${n.near ? ` · beside ${n.near}` : ""}${n.why ? ` · read before: ${n.why}` : ""}\n${n.text}\n`,
  );
}
