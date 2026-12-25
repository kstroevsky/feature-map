// @ts-check
// What to do with the units discover.mjs found: print them, or propose one to the product manager.

import fs from "node:fs";
import path from "node:path";
import { proposeChange } from "./agent.mjs";
import { makeAnswer, saveAnswer } from "./answer-record.mjs";
import { atRef, readAt } from "./answer-report.mjs";
import { slug } from "./html.mjs";
import { addRow, loadPlan } from "./layout.mjs";
import { loadFeatures, rel } from "./project.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./discover.mjs").AppUnit} AppUnit */

/** Whole phrases, not the tails of a composed one. @param {string[]} texts */
const readable = (texts) => texts.filter((t) => /^[\p{L}\p{N}«“"]/u.test(t));

/** What still needs a proposal: not listed, reachable in the app, and not proposed before. @param {AppUnit[]} units */
export function unlistedUnits(units) {
  return units.filter(
    (u) => u.state !== "listed" && u.opened && !u.suggested.length,
  );
}

/**
 * Turns one unit into a proposed addition for the product manager. The feature list itself is not touched.
 * @param {WorkspaceConfig} cfg
 * @param {AppUnit} unit
 * @param {{ title?: string, area?: string, phase?: string, problem?: string, proposal?: string, by?: string }} [given]
 */
export function proposeUnit(cfg, unit, given = {}) {
  return proposeChange(
    cfg,
    {
      id: "app-" + unit.key,
      kind: "add",
      title: given.title || unit.title,
      area: given.area || unit.area,
      phase: given.phase,
      problem:
        given.problem ||
        `The app has this and the feature list does not: ${unit.path}${unit.from.length ? ` (opened from ${unit.from.join(", ")})` : ""}.`,
      proposal:
        given.proposal ||
        `Add it to the list. On it: ${readable(unit.texts).slice(0, 6).join(" · ")}`,
      proposedBy: given.by || "app check",
    },
    { write: true },
  );
}

/**
 * A row for something the app already has: what its code shows is a fact, not an idea for the product manager to weigh.
 * It names the files that show it, and the check records it as read. Nothing is written without `write`.
 * @param {WorkspaceConfig} cfg
 * @param {string} key  the unit's key, or a new id for a feature that is only a part of one
 * @param {AppUnit | undefined} unit
 * @param {{ id?: string, title?: string, area?: string, phase?: string, desc?: string, files?: string[], state?: string, note?: string, by?: string, ref?: string, write?: boolean, now?: string }} given
 *   ref: the branch the unit was found on, this checkout without it
 */
export function rowFromCode(cfg, key, unit, given) {
  const files = given.files?.length
    ? [...new Set(given.files)]
    : unit
      ? [unit.path]
      : [];
  const name = given.title || unit?.title || "";
  if (!name) throw new Error("a row needs a name: --title");
  if (!files.length)
    throw new Error(
      `the app has no "${key}": name the code that shows the feature, --files <path[:line],...>`,
    );
  const state = given.state || "in";
  if (!["in", "partial"].includes(state))
    throw new Error("--state must be in or partial: the app has the feature");
  // A saved screen of the running app is on no branch: with one read it shows the feature, but is no code to cite.
  const cited =
    given.ref && unit?.kind === "seen"
      ? files.filter((f) => f !== unit.path)
      : files;
  const verdict = makeAnswer(
    cfg,
    {
      state: /** @type {"in" | "partial"} */ (state),
      note: given.note,
      files: cited,
      by: given.by || "claude",
      at: (given.now || new Date().toISOString()).slice(0, 10),
    },
    { ref: given.ref },
  );
  const known = loadFeatures(cfg);
  const id = slug(given.id || (unit ? "" : key) || name) || "app-" + key;
  const same = known.find((f) => f.id === id || f.name === name);
  if (same) throw new Error(`the list already has "${same.id}" (${same.name})`);
  const area = given.area || unit?.area || "";
  if (!area) throw new Error("a row needs an area: --area");
  const row = {
    id,
    area,
    name,
    desc:
      given.desc ||
      (unit ? readable(unit.texts).slice(0, 6).join(" · ") : "") ||
      name,
    phase: given.phase || "-",
    src: "App code: " + files.join(", "),
  };
  if (!given.write) return { row, verdict, file: "" };
  const file = addRow(cfg, row);
  saveAnswer(cfg, id, verdict, given.ref);
  // A proposal to add this very screen is answered by the row.
  const plan = /** @type {Record<string, any>} */ (loadPlan(cfg));
  const asked = (plan.suggestions || []).find(
    (/** @type {{ id: string }} */ s) => s.id === "app-" + key,
  );
  if (asked && !asked.outcome && cfg.plan) {
    asked.outcome = "accepted";
    asked.outcomeFrom = row.src;
    fs.writeFileSync(
      path.join(rel(cfg, cfg.plan), "suggestions.json"),
      JSON.stringify(plan.suggestions, null, 1) + "\n",
    );
  }
  return { row, verdict, file };
}

/**
 * The findings as lines to print.
 * @param {AppUnit[]} units
 * @param {{ additions: Array<{ id: string, title: string }>, ref?: string, copy?: string }} known  additions already
 *   proposed, the branch the units were found on, and the copy of it that was read
 * @returns {string[]}
 */
export function discoveryLines(units, { additions, ref, copy }) {
  const out = [];
  const open = unlistedUnits(units);
  const listed = units.filter((u) => u.state === "listed").length;
  out.push(
    `read ${units.length} screens, sheets and panels of the app: ${listed} described by the list, ${open.length} not`,
    ...readAt(ref, copy),
  );
  /** @param {AppUnit} u */
  const where = (u) =>
    `${u.path}${u.from.length ? " · opened from " + u.from.join(", ") : ""}`;
  for (const u of open) {
    out.push(
      `  + ${u.key} · ${u.title}${u.kind === "seen" ? " (seen in the running app)" : ""}`,
    );
    out.push(`      ${where(u)}`);
    out.push(
      `      shows: ${readable(u.texts).slice(0, 5).join(" · ").slice(0, 200)}`,
    );
    if (u.features.length)
      out.push(
        `      ${u.features.join(", ")} share a word or two with it: check that they do not mean it`,
      );
    if (u.similar.length)
      out.push(`      may be proposed already: ${u.similar.join(", ")}`);
  }
  const again = units.filter(
    (u) => u.state !== "listed" && u.suggested.length > 0,
  );
  if (again.length)
    out.push(
      `proposed before, waiting for a call: ${again.map((u) => u.key).join(", ")}`,
    );
  const unopened = units.filter((u) => !u.opened);
  if (unopened.length) {
    out.push("in the code, but nothing opens them:");
    for (const u of unopened)
      out.push(
        `  ? ${u.key} · ${u.path}${u.features.length ? " · " + u.features.join(", ") + ": partly built?" : ""}`,
      );
  }
  const unfinished = units.filter((u) => u.unfinished.length);
  if (unfinished.length) {
    out.push(
      `the app says these are not finished (record it with --verdict <id> --state partial${atRef(ref)}):`,
    );
    for (const u of unfinished)
      for (const x of u.unfinished.slice(0, 3))
        out.push(
          `  ~ ${x.path}:${x.line} “${x.text.slice(0, 80)}”${u.features.length ? " · features here: " + u.features.slice(0, 8).join(", ") : ""}`,
        );
  }
  if (open.length) {
    if (additions.length)
      out.push(
        `the plan already proposes ${additions.length} additions, compare before adding: ${additions.map((s) => s.title).join("; ")}`,
      );
    out.push(
      'propose one to the product manager: --propose <key> [--title "…"] [--area "…"] [--proposal "…"]; see all its words with --unit <key>',
    );
  }
  return out;
}
