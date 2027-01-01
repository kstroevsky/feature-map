#!/usr/bin/env node
// @ts-check
// feature-bind: bind design elements to product features, check the bindings,
// and build a feature-map page that shows each feature on the design itself.
// Plain Node (18+), no dependencies. Run `node bind.mjs help` for usage.
// The work is in lib/ (one module per part); this file holds the version and the command line.

import fs from "node:fs";
import path from "node:path";
import {
  boundElements,
  labelOf,
  parseAttrs,
  parseHtml,
  parseTokens,
  scriptBindings,
  scriptWithKeys,
  slug,
  tagSource,
  textOf,
  tokenString,
  untagSource,
} from "./lib/html.mjs";
import { collectBoard } from "./lib/board.mjs";
import {
  applyHtmlRules,
  applyJsRules,
  extract,
  extractHtmlRules,
  extractJsRules,
  loadRules,
  readBindings,
  locatorFor,
  readBoard,
  stripHtml,
  stripJs,
} from "./lib/rules.mjs";
import {
  check,
  elementChanges,
  inventoryOf,
  loadCanvas,
  loadConfig,
  loadFeatures,
  pull,
  rel,
  scan,
  unboundOf,
} from "./lib/project.mjs";
import { nothingNewer, recordDesigns, sourceWarnings } from "./lib/sources.mjs";
import { compareVersions, init, vendor, versionAt } from "./lib/setup.mjs";
import {
  checklistAreas,
  checksPath,
  importChecklist,
  importIssues,
  importParity,
  importRuns,
  issuesPath,
  junitRun,
  parityPath,
  parseChecklist,
  shortName,
} from "./lib/imports.mjs";
import {
  EVIDENCE_NOTE,
  applyEvidence,
  dropEvidenceRules,
  evidencePath,
  gatherEvidence,
} from "./lib/evidence.mjs";
import {
  againLine,
  againLines,
  answerCommand,
  atRef,
  readAt,
  standingLines,
  toReadLines,
  unrecordedLine,
} from "./lib/answer-report.mjs";
import { codeView } from "./lib/code-view.mjs";
import { boundLine, readLines } from "./lib/evidence-report.mjs";
import { inside, isOwnMap } from "./lib/paths.mjs";
import { hereWords, importSources, refOf } from "./lib/ref.mjs";
import { SWITCHES } from "./lib/map/args.mjs";
import {
  defaultConfig,
  refuseSecond,
  runMapCommand,
  withMap,
} from "./lib/map/commands.mjs";
import { namesNoBranch } from "./lib/map/newest.mjs";
import { limitText } from "./lib/app-limits.mjs";
import { captureDevice } from "./lib/app-capture.mjs";
import { explain, gatherCoverage } from "./lib/coverage.mjs";
import {
  coverageLine,
  coverageLines,
  noteTexts,
} from "./lib/coverage-report.mjs";
import { discoverApp } from "./lib/discover.mjs";
import {
  discoveryLines,
  proposeUnit,
  rowFromCode,
} from "./lib/discover-report.mjs";
import {
  appOptions,
  appView,
  appPath,
  captureWeb,
  gatherApp,
  inApp,
} from "./lib/app.mjs";
import {
  answerGroups,
  readGroups,
  combine,
  readBranches,
  whereText,
} from "./lib/app-branches.mjs";
import { gatherJourneys, journeysPath, mergeFlows } from "./lib/journeys.mjs";
import { gatherAreas } from "./lib/areas.mjs";
import {
  LAYOUT,
  bindLiveRule,
  bindRule,
  doctor,
  featureRowsJson,
  fold,
  inventory,
  layoutReadme,
  loadPlan,
  loadProject,
  migrate,
  snapshotPath,
  stableJson,
  unbindRule,
} from "./lib/layout.mjs";
import {
  AUTO_FIX,
  applyHeal,
  applyRenames,
  boardRenames,
  healProposals,
  impactOf,
  markVariant,
  pruneVariants,
  ruleKey,
  variantGroups,
} from "./lib/heal.mjs";
import { RENDERS, dataProblems, renderCheck, validate } from "./lib/checks.mjs";
import {
  RUNTIME_PATHS,
  build,
  deps,
  designPrints,
  newsLine,
  readSync,
  recordNews,
  status,
  summaryOf,
  withKeys,
  writeViews,
} from "./lib/build.mjs";
import {
  buildProjectQuerySnapshot,
  buildTaskResultRecord,
  listAgentQueryTools,
  loadPmSnapshot,
  proposeChange,
  runAgentQuery,
} from "./lib/agent.mjs";

/** This tool's version. A project keeps its own copy in tools/feature-bind; `upgrade` replaces it with a newer one. */
export const VERSION = "0.14.0";

export {
  AUTO_FIX,
  LAYOUT,
  RENDERS,
  RUNTIME_PATHS,
  applyHeal,
  applyHtmlRules,
  applyJsRules,
  applyRenames,
  applyEvidence,
  bindLiveRule,
  bindRule,
  boardRenames,
  boundElements,
  build,
  buildProjectQuerySnapshot,
  buildTaskResultRecord,
  check,
  checksPath,
  collectBoard,
  compareVersions,
  dataProblems,
  deps,
  designPrints,
  doctor,
  elementChanges,
  extract,
  extractHtmlRules,
  extractJsRules,
  featureRowsJson,
  fold,
  checklistAreas,
  gatherApp,
  gatherAreas,
  gatherEvidence,
  gatherJourneys,
  healProposals,
  mergeFlows,
  impactOf,
  importChecklist,
  importIssues,
  importParity,
  importRuns,
  init,
  inventory,
  inventoryOf,
  issuesPath,
  junitRun,
  labelOf,
  layoutReadme,
  listAgentQueryTools,
  loadCanvas,
  loadFeatures,
  loadPlan,
  loadPmSnapshot,
  loadProject,
  locatorFor,
  markVariant,
  migrate,
  newsLine,
  parityPath,
  parseAttrs,
  parseChecklist,
  parseHtml,
  parseTokens,
  proposeChange,
  pruneVariants,
  pull,
  readBindings,
  readBoard,
  recordNews,
  renderCheck,
  ruleKey,
  runAgentQuery,
  scan,
  scriptBindings,
  scriptWithKeys,
  shortName,
  slug,
  snapshotPath,
  stableJson,
  status,
  stripHtml,
  stripJs,
  summaryOf,
  tagSource,
  textOf,
  tokenString,
  unbindRule,
  unboundOf,
  untagSource,
  validate,
  variantGroups,
  vendor,
  versionAt,
  withKeys,
  writeViews,
};

// ---------- CLI ----------

/** A grouping score as printed. @param {number | null} x */
const score = (x) => (x == null ? "–" : x.toFixed(3));

/** @typedef {import("./lib/types.js").BuildNews} BuildNews */
/**
 * @typedef {{
 *   dry?: boolean, json?: boolean, record?: boolean, force?: boolean,
 *   write?: boolean, auto?: boolean, all?: boolean, prune?: boolean,
 *   list?: boolean, plan?: boolean, suggestions?: boolean,
 *   accept?: string, as?: string, attr?: string, board?: string,
 *   canvas?: string | string[], current?: string, from?: string,
 *   issues?: string, live?: string, map?: string, mark?: string,
 *   name?: string, path?: string, phases?: string, platform?: string,
 *   pm?: string, runtime?: string, sha?: string, text?: string,
 *   title?: string, try?: string, variant?: string, nth?: string,
 *   up?: string, label?: string, note?: string, do?: string,
 *   shows?: string, tag?: string, view?: string, bind?: boolean,
 *   save?: boolean, todo?: boolean, discover?: boolean, ref?: string, add?: string, desc?: string, words?: boolean, designs?: string, explain?: string, read?: string, forget?: boolean, propose?: string, unit?: string, device?: string, capture?: string, verdict?: string, confirm?: string, here?: boolean, checkout?: boolean,
 *   state?: string, files?: string, by?: string, code?: string | string[],
 *   ui?: string | string[], phase?: string, feature?: string,
 *   journey?: string, apply?: string,
 *   query?: string, area?: string, priority?: string, status?: string,
 *   kind?: string, flow?: string, ready?: string, limit?: string,
 *   id?: string, features?: string, problem?: string, proposal?: string,
 *   task?: string, to?: string, relation?: string, decision?: string,
 *   summary?: string, details?: string, proposals?: string, error?: string,
 *   assignee?: string, out?: string, input?: string, changes?: string,
 *   "no-save"?: boolean, trust?: boolean, mine?: string | string[], branch?: string | string[],
 * }} CliOptions
 */

/** @param {string[]} argv @returns {{ opts: CliOptions, pos: string[] }} */
function parseArgs(argv) {
  /** @type {Record<string, string | string[] | boolean | undefined>} */
  const parsed = {};
  /** @type {string[]} */
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (SWITCHES.includes(k)) {
        if (parsed[k] !== undefined)
          throw new Error(`--${k} may only be specified once`);
        parsed[k] = true;
      } else {
        const v = argv[++i];
        if (v === undefined || v.startsWith("--"))
          throw new Error(`missing value for --${k}`);
        const previous = parsed[k];
        parsed[k] =
          previous === undefined
            ? v
            : Array.isArray(previous)
              ? [...previous, v]
              : [String(previous), v];
      }
    } else pos.push(a);
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (
      !["canvas", "code", "ui", "mine", "branch"].includes(key) &&
      Array.isArray(value)
    )
      throw new Error(`--${key} may only be specified once`);
  }
  return { opts: /** @type {CliOptions} */ (parsed), pos };
}

const HELP = `feature-bind: bind design elements to features and build a feature map that shows them.

  node bind.mjs tag <file> (--attr "<text in the start tag>" | --text "<visible text>")
                [--nth N] [--up N] [--label "..."] [--note "..."]
                [--do click|select|none] [--dry] <feature[:step]>...
      Adds data-feature="feature:step" to one element. --text picks the element that directly
      holds the text; --up climbs to a parent. A step number puts the element in the
      feature's walkthrough; a button or link with a step is pressed during playback.
      --do forces the step's action: click any element, select text in it, or none.

  node bind.mjs untag <file> <feature>          Removes a feature from every element in a file.
  node bind.mjs list  <config> [--json]         Lists bindings per feature.
  node bind.mjs check <config>                  Unknown feature ids, step gaps, coverage.
  node bind.mjs build <config>                  Writes the page, boards and runtime to the out folder.
                [--here]                        A local page of this checkout, uncommitted changes included, whatever
                                                branch the map describes: written under .cache/here/, never published.
  node bind.mjs extract <config> [--dry]        Turns tags in the design files into rules (bindings.json)
                                                and leaves the files exactly as the design has them.
  node bind.mjs init [folder] --name "Product" [--map <map url>] --canvas id=<design url>[,kind=html] ...
                [--phases "MVP, Beta, Launch"] [--current MVP]
                                                Creates a feature map (config, lists, settings, sync marker).
  node bind.mjs where [root] [--checkout] [--json] [--trust [--files <digest>]]
                                                Where the project's map is: in the code, or on a branch of its own,
                                                feature-map, that each checkout of the code opens in its hidden folder
                                                .feature-map/. --checkout opens that folder, or moves it forward to
                                                the branch when all in it is saved; the code's branch and files stay as
                                                they are. Without it nothing changes. A command with no <config> named
                                                works on the map in that folder, if the project has one.
                                                --trust accepts the copy of the tool there, as its files are now, for
                                                this repository, when it is no release that this copy knows;
                                                with --files only if they are still those that where named.
  node bind.mjs save "<message>" [--mine <record>]... [--branch <record>]... [--from <name>]
                                                Saves the edits in .feature-map/ to the branch feature-map, together with
                                                what other checkouts saved there. The tool's own commands do that
                                                themselves when they change the map; with --no-save a command does not.
                                                When two saves changed one record it stops and names it: --mine keeps
                                                this folder's version, --branch the saved one. <record> is written as
                                                it was printed, <file>#<record>, or a whole <file>, or all. --from
                                                settles a save that stopped in another checkout.
  node bind.mjs branch <config> [--write]       Gives a map that is a folder in the code a branch of its own, feature-map:
                                                the last committed map with its designs and the tool, opened in the
                                                hidden folder .feature-map/. Only prints what it would do; --write does
                                                it, and keeps the branch only if it builds the same page as before.
                                                The code's own branch, files and history stay as they are, the old copy
                                                of the map too, and nothing is pushed.
  node bind.mjs inventory <config> [--board <file>] [--json]
                                                Every button, link, field and heading, with a ready rule.
  node bind.mjs bind <config> <board file> (--text ... | --attr ...) [--nth N] [--label ...] [--variant <name>] [--view <id>] <feature[:step]>...
                                                Adds a rule for one element, checked against the design as it is.
  node bind.mjs bind <config> <board file> --shows "<words>" [--tag <tag>] [--label ...] <feature[:step]>...
                                                Adds a text rule: the element the board renders with these words
                                                (tabs, switches and lists a script draws have no element in the file).
  node bind.mjs evidence <config> [--bind [--all]] [--json]
                                                What the project's docs and code say about each feature (by its code):
                                                where it is described, which boards and labels they name, the code that
                                                mentions it, on the branch import.app.ref names if there is one. What
                                                is outside that branch's repository is read in this checkout, and said.
                                                --bind turns the proposals that name their board into rules marked
                                                "evidence:", replacing earlier ones; --all adds the rest. A feature
                                                bound from a checklist the branch lacks keeps the rules it has.
  node bind.mjs app <config> [--code <dir>]... [--ui <file|dir>]... [--phase <phase>] [--save] [--todo] [--feature <id>] [--json]
                                                What the app itself has, for features the canvas does not make plain:
                                                reads the app's source (its on-screen words, element ids, feature codes,
                                                screens) and saved screens of a built app, and matches each feature by
                                                its code, the labels it quotes, the words of its bound design elements
                                                and the app's strings its description holds. --save keeps the folders in
                                                the config (import.app) so every build runs it; --phase places features
                                                the app has and the list leaves unplaced; --todo lists the answers whose
                                                code changed since, then the features no match settles, with the files
                                                to read; --words those found by their words only, which nobody has read.
                                                It also compares the ranges the list promises ("from 0 to 100") with the
                                                limits of the app's controls.
                                                --ref <branch> reads the code as that branch has it, without
                                                touching the checked-out files: its copy here or on origin, whichever
                                                holds the other, and the one on origin when they have parted. --here
                                                reads this checkout when import.app.ref names a branch. The branches in
                                                import.app.branches are read beside that one: a feature counts when any
                                                of them has it, and each list names the --ref to answer with. Other settings
                                                than the project's only print; --save makes them the project's
                                                (import.app).
  node bind.mjs app <config> --capture <url> [--as <name>]
                                                Saves what a web build shows (headless Chrome) as a built-app screen.
  node bind.mjs app <config> --capture ios|android --as <screen> [--device <name or id>]
                                                Saves the screen a running simulator or device shows now (iOS through
                                                Maestro, which adds its helper app to the simulator; Android through
                                                adb). It only reads: open each screen yourself, then save it.
  node bind.mjs app <config> --discover [--json]
                                                The other way round: what the app has and the list does not. Lists the
                                                screens, sheets and panels whose own words no feature describes, those
                                                nothing opens, and places where the app says it is not finished.
                                                --unit <key> shows one's words.
  node bind.mjs app <config> --propose <key> [--title "..."] [--area "..."] [--problem "..."] [--proposal "..."]
                                                Proposes one of them as an addition (plan/suggestions.json) for the
                                                product manager to accept or decline. The list itself is not touched.
  node bind.mjs app <config> --add <key> [--id <id>] [--title "..."] [--area "..."] [--desc "..."] [--phase <key>]
                [--files a.tsx:12,b.ts] [--state in|partial] [--ref <branch>] [--write]
                                                A row for something the app already has, with the code that shows it as
                                                its source and as the check's verdict. <key> is a screen --discover
                                                prints, or a new id with --title, --area and --files for a feature found
                                                while reading. --ref names the branch whose code shows it. Without --write
                                                it is a draft to show.
  node bind.mjs app <config> --verdict <id> --state in|partial|missing|removed [--note "..."] [--files a.tsx:12,b.ts]
                [--ref <branch>] [--by claude]
                                                Records what reading the code showed (plan/app.json), with the commit
                                                and the cited code; --state clear removes it (with --ref, on a map of
                                                several branches, only the one used there). A verdict wins over the
                                                match. It is about this checkout, or the branch named with --ref; a
                                                place on another branch is written <branch>:<path>[:<line>].
                                                Once the cited code changes, the answer no longer counts and --todo
                                                lists it.
  node bind.mjs app <config> --confirm <id> [--ref <branch>] [--by claude]
                                                Records that an answer still holds in the code as it is now, after
                                                somebody looked. Where the cited line is gone it needs a new --verdict.
  node bind.mjs areas <config> [--all] [--json]   Whether the areas group features that belong together: scores the grouping
                                                against the app screens, boards and flow steps the features share
                                                (modularity: 0 is no better than chance), and lists features whose
                                                neighbours sit in another area, areas split in two or spread across the
                                                product, and areas past import.areas.max or below .min. Advice only:
                                                regroup with import.areas (level: 2, map, deltas, move).
  node bind.mjs flows <config> [--journey <name>] [--json]
                                                How people move through the app: reads its device flows (Maestro), UI
                                                tests that press controls and its docs' flowcharts, resolves each step
                                                through the control's element id or words to the screen, the features
                                                and the design element (for replay), proposes a user flow per journey
                                                and lists the features and screens no journey reaches. Writes
                                                log/journeys.json. Needs import.app (see app); the flowcharts are read
                                                on the branch import.app.ref names too.
  node bind.mjs flows <config> --apply <drafted.json> [--write]
                                                Merges drafted user flows into plan/flows.json by id (new ones added,
                                                known ones replaced), after checking them as doctor does: features,
                                                screens, and that every replay names a binding the map can find.
  node bind.mjs variants <config> [--json]      Features drawn more than one way, and proposals for features bound
                                                on several designs without a variant mark.
  node bind.mjs variants <config> --mark <feature> (--canvas <id> | --board <file>) --as <name> [--title "..."]
                                                Marks that feature's bindings on one design as a variant.
  node bind.mjs variants <config> --prune       Removes rules of rejected variants that have left the design.
  node bind.mjs heal <config> [--accept <key=proposalHash,...> | --all | --auto]
                                                Lists, or applies, the closest-match fixes offered for lost bindings.
  node bind.mjs unbind <config> <feature> [--board <file>] [--variant <name>]
  node bind.mjs fold <config> --pm <export.json> [--write]
                                                Folds phase moves and accepted additions into the feature list,
                                                and variant choices into bindings.json.
  node bind.mjs pull <config> --canvas <id> --path <published path> --from <file> [--sha <listed sha256>]
                                                Puts a file read from the design in place and keeps the copy
                                                it replaces (history/), for before/after and element changes.
                                                With --sha, a file that does not match the listing is refused.
  node bind.mjs status <config> --live <file> [--record]
                                                Compares local copies with the design in Claude (see SYNC.md);
                                                --record writes sync.json once nothing is left to pull.
  node bind.mjs import <config> [checklist <file.md> | runs <folder> | tests <junit.xml> --platform <k>
                | issues <gh.json> | parity <file.md>] [--write]
                                                Features from a coded checklist; test runs, test reports, issues and
                                                parity with an original, as data the map shows. With no source: the
                                                ones named in the config's "import", as the branch import.app.ref names
                                                has them. One it does not have is said, and what was imported from it
                                                before stays; a file named here is read as given.
  node bind.mjs migrate <config> [--write]      Moves an older feature map into the current layout; anything that
                                                reads back differently undoes every move.
  node bind.mjs sources <config> [--designs <list.json>] [--json]
                                                Whether the map is built from everything there is: branches with newer
                                                app code, boards missing locally, designs not compared lately, and, in a
                                                saved list of artifacts, other designs of the product.
  node bind.mjs coverage <config> [--json] [--all]
                                                What the map leaves out: boards, canvas notes, app screens and feature
                                                codes of the project's documents that lead to nothing on it, and where
                                                the sources say different things.
  node bind.mjs coverage <config> --read all|<canvas>/<note>
                                                The canvas's notes in full: every one not read yet, or one of them.
  node bind.mjs coverage <config> --explain <canvas>/<board or note>|app/<screen>|doc/<code>|map/<id> "<why>" [--forget]
                                                Records why one needs nothing, or what it led to (plan/coverage.json).
                                                A * covers a family of boards; a reworded note opens again.
  node bind.mjs doctor <config>                 The structure, every data file against its schema, every reference.
  node bind.mjs impact <config> <board file> <draft>
                                                The bindings a draft of a board would break, before it is published.
  node bind.mjs render-check <config> [--runtime <file>]
                                                Opens each board in headless Chrome and counts the bound elements
                                                that appear.
  node bind.mjs runtime <config> [--try <file> [--canvas <id>]]
                                                The runtime each canvas ships; --try adopts one only if every board
                                                renders at least as well with it.
  node bind.mjs query [config] --list [--json]  Lists the read-only product query tools shared with page inference.
  node bind.mjs query <config> <tool> [--input '<json>' | --feature <id> ...] [--pm <file>] [--json]
                                                Runs a registered read-only product query tool.
  node bind.mjs context <config> [feature-id] [--pm <file>] [--json]
                                                Product overview (get_project_context) or full feature context (get_feature).
  node bind.mjs search <config> [text] [--area <name>] [--phase <key>] [--priority <key>] [--status <key>]
                [--ready true|false] [--suggestions] [--limit N] [--pm <file>] [--json]
                                                Searches and filters features (search_features).
  node bind.mjs relations <config> <feature-id> [--pm <file>] [--json]
                                                Feature relationships across flows, decisions, screens, and links.
  node bind.mjs decisions <config> [--feature <id>] [--kind all|decision|conflict|suggestion]
                [--status <status>] [--pm <file>] [--json]
                                                Product decisions, conflicts, and suggestions with triage status.
  node bind.mjs flows <config> --plan [--flow <id>] [--feature <id>] [--pm <file>] [--json]
                                                Read-only user flows query (get_user_flows).
  node bind.mjs evidence <config> --feature <id> [--pm <file>] [--json]
                                                Read-only design and app evidence query (get_design_evidence).
  node bind.mjs propose <config> --kind improve|add|feature-change|relationship|decision --title "..."
                [--id <id>] [--feature <id>] [--features a,b] [--area <name>] [--phase <key>]
                [--problem "..."] [--proposal "..."] [--task <id>] [--by <agent>] [--decision <id>]
                [--from <id> --to <id> --relation <kind>] [--changes '<json>'] [--write] [--json]
                                                Validates and stages (or writes with --write) an additive proposal in
                                                plan/suggestions.json for human triage; never mutates PM decisions.
  node bind.mjs task-result <config> --task <id> --status accepted|running|completed|failed|cancelled
                [--summary "..."] [--details "..."] [--proposals a,b] [--error "..."]
                [--assignee "..."] [--by "..."] [--pm <file>] [--out <file>] [--json]
                                                Validates and emits a structured pmTasks result record.
  node bind.mjs version                         This copy's version.
  node <newer copy>/bind.mjs upgrade [project root] [--force]
                                                Replaces the project's copy of the tool with this one, in the code
                                                or on the map's branch; the feature map's own files are not touched.
`;

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { opts, pos } = parseArgs(rest);
  const selectedCanvas = Array.isArray(opts.canvas)
    ? opts.canvas[0]
    : opts.canvas;
  if (cmd !== "init" && Array.isArray(opts.canvas))
    throw new Error("--canvas may only be specified once for this command");
  if (!cmd || cmd === "help" || cmd === "--help") {
    process.stdout.write(HELP);
    return;
  }
  if (cmd === "tag") {
    const [file, ...tokens] = pos;
    if (!file || !tokens.length)
      throw new Error("usage: tag <file> --attr|--text ... <feature[:step]>");
    const src = fs.readFileSync(file, "utf8");
    const { out, el, label } = tagSource(src, opts, tokens);
    if (!opts.dry) fs.writeFileSync(file, out);
    console.log(
      `${opts.dry ? "would tag" : "tagged"} ${path.basename(file)}  <${el.tag}> "${label}"  ← ${tokens.join(" ")}`,
    );
    return;
  }
  if (cmd === "untag") {
    const [file, id] = pos;
    const { out, count } = untagSource(fs.readFileSync(file, "utf8"), id);
    if (!opts.dry) fs.writeFileSync(file, out);
    console.log(
      `removed ${id} from ${count} element(s) in ${path.basename(file)}`,
    );
    return;
  }
  if (cmd === "version") {
    console.log(VERSION);
    return;
  }
  if (cmd === "query" && opts.list) {
    const tools = listAgentQueryTools();
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, tools }, null, 2));
      return;
    }
    for (const tool of tools) {
      console.log(`  ${tool.name} (${tool.cliCommand}) — ${tool.description}`);
    }
    return;
  }
  if (cmd === "init") {
    refuseSecond(".");
    const folder = pos[0] || "feature-map";
    const canvasSpecs = Array.isArray(opts.canvas)
      ? opts.canvas
      : opts.canvas
        ? [opts.canvas]
        : [];
    const canvases = canvasSpecs.filter(Boolean).map((v) => {
      const [head, ...rest] = String(v).split(",");
      const eq = head.indexOf("=");
      /** @type {{ id: string, url: string, [key: string]: string }} */
      const c = { id: head.slice(0, eq), url: head.slice(eq + 1) };
      for (const kv of rest) {
        const [k, val] = kv.split("=");
        if (k) c[k] = val;
      }
      if (!c.id || !c.url)
        throw new Error(
          "--canvas takes id=<design url>[,kind=html][,title=...]",
        );
      return c;
    });
    const phases = opts.phases
      ? String(opts.phases)
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
      : [];
    const r = init(folder, {
      name: opts.name,
      map: opts.map || "",
      canvases,
      phases,
      current: opts.current || "",
    });
    console.log(
      `created ${path.relative(process.cwd(), r.dir)}/: config.json, product/, plan/, bindings/, README.md; and .feature-map.json`,
    );
    console.log(
      "next: /designs in Claude Code pulls the designs; add features to features.json; then bind (see README).",
    );
    return;
  }
  if (await runMapCommand(cmd, pos, opts)) return;
  const cfg = loadConfig(pos[0] || defaultConfig(), { any: cmd === "doctor" });
  /** @param {string | undefined} raw @returns {boolean | undefined} */
  const parseReadyOption = (raw) => {
    if (raw === undefined) return undefined;
    if (raw === "true") return true;
    if (raw === "false") return false;
    throw new Error('--ready must be "true" or "false"');
  };
  /** @param {string | undefined} raw @returns {number | undefined} */
  const parseLimitOption = (raw) => {
    if (raw === undefined) return undefined;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1)
      throw new Error("--limit must be a positive integer");
    return n;
  };
  /** @param {string | undefined} raw @param {string} flag @returns {Record<string, unknown>} */
  const parseJsonObjectOption = (raw, flag) => {
    if (raw === undefined) return {};
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error(
        `invalid JSON for ${flag}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error(`${flag} must be a JSON object`);
    return /** @type {Record<string, unknown>} */ (parsed);
  };
  /** @param {Record<string, unknown>} result */
  const emitQueryResult = (result) => {
    const failed = Boolean(
      result && (result.ok === false || result.found === false),
    );
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (failed) {
      const closest =
        Array.isArray(result.closestFeatures) && result.closestFeatures.length
          ? result.closestFeatures
          : Array.isArray(result.suggestions) && result.suggestions.length
            ? result.suggestions
            : [];
      const hint = closest.length ? ` (closest: ${closest.join(", ")})` : "";
      console.error(
        `feature-bind: ${String(result.error || "query failed")}${hint}`,
      );
    } else {
      console.log(JSON.stringify(result, null, 2));
    }
    if (failed) process.exitCode = 1;
  };
  if (cmd === "query") {
    const toolName = pos[1];
    if (!toolName)
      throw new Error(
        "usage: query <config> (--list | <tool-name>) [--input '<json>' | --feature <id> ...]",
      );
    const input = parseJsonObjectOption(opts.input, "--input");
    if (opts.feature !== undefined) input.featureId = opts.feature;
    if (opts.query !== undefined) input.query = opts.query;
    if (opts.area !== undefined) input.area = opts.area;
    if (opts.phase !== undefined) input.phase = opts.phase;
    if (opts.priority !== undefined) input.priority = opts.priority;
    if (opts.status !== undefined) input.status = opts.status;
    if (opts.kind !== undefined) input.kind = opts.kind;
    if (opts.flow !== undefined) input.flowId = opts.flow;
    const ready = parseReadyOption(opts.ready);
    if (ready !== undefined) input.ready = ready;
    if (opts.suggestions) input.includeSuggestions = true;
    const limit = parseLimitOption(opts.limit);
    if (limit !== undefined) input.limit = limit;
    emitQueryResult(runAgentQuery(cfg, toolName, input, { pmFile: opts.pm }));
    return;
  }
  if (cmd === "context") {
    const hasFeature = pos.length > 1 || opts.feature !== undefined;
    const featureId = pos.length > 1 ? pos[1] : opts.feature;
    const result = hasFeature
      ? runAgentQuery(
          cfg,
          "get_feature",
          { featureId: featureId ?? "" },
          { pmFile: opts.pm },
        )
      : runAgentQuery(cfg, "get_project_context", {}, { pmFile: opts.pm });
    emitQueryResult(result);
    return;
  }
  if (cmd === "search") {
    /** @type {Record<string, unknown>} */
    const input = {};
    if (pos.length > 1) input.query = pos.slice(1).join(" ");
    else if (opts.query !== undefined) input.query = opts.query;
    if (opts.area !== undefined) input.area = opts.area;
    if (opts.phase !== undefined) input.phase = opts.phase;
    if (opts.priority !== undefined) input.priority = opts.priority;
    if (opts.status !== undefined) input.status = opts.status;
    const ready = parseReadyOption(opts.ready);
    if (ready !== undefined) input.ready = ready;
    if (opts.suggestions) input.includeSuggestions = true;
    const limit = parseLimitOption(opts.limit);
    if (limit !== undefined) input.limit = limit;
    emitQueryResult(
      runAgentQuery(cfg, "search_features", input, { pmFile: opts.pm }),
    );
    return;
  }
  if (cmd === "relations") {
    const hasFeature = pos.length > 1 || opts.feature !== undefined;
    const featureId = pos.length > 1 ? pos[1] : opts.feature;
    if (!hasFeature)
      throw new Error("usage: relations <config> <feature-id> [--pm <file>]");
    emitQueryResult(
      runAgentQuery(
        cfg,
        "get_relationships",
        { featureId: featureId ?? "" },
        { pmFile: opts.pm },
      ),
    );
    return;
  }
  if (cmd === "decisions") {
    /** @type {Record<string, unknown>} */
    const input = {};
    if (opts.feature !== undefined) input.featureId = opts.feature;
    if (opts.kind !== undefined) input.kind = opts.kind;
    if (opts.status !== undefined) input.status = opts.status;
    emitQueryResult(
      runAgentQuery(cfg, "get_decisions", input, { pmFile: opts.pm }),
    );
    return;
  }
  if (cmd === "propose") {
    if (!opts.kind || !opts.title)
      throw new Error(
        'usage: propose <config> --kind improve|add|feature-change|relationship|decision --title "..." [--write]',
      );
    const features = [
      ...(opts.feature ? [opts.feature] : []),
      ...(opts.features
        ? String(opts.features)
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
        : []),
    ];
    const hasRelation = Boolean(opts.from || opts.to || opts.relation);
    const relation = hasRelation
      ? {
          from: String(opts.from || ""),
          to: String(opts.to || ""),
          kind: String(opts.relation || ""),
        }
      : undefined;
    const changes =
      opts.changes !== undefined
        ? parseJsonObjectOption(opts.changes, "--changes")
        : undefined;
    const result = proposeChange(
      cfg,
      {
        id: opts.id,
        kind: opts.kind,
        title: opts.title,
        area: opts.area,
        phase: opts.phase,
        features: features.length ? features : undefined,
        problem: opts.problem,
        proposal: opts.proposal,
        taskId: opts.task,
        proposedBy: opts.by,
        decisionId: opts.decision,
        relation,
        changes,
      },
      { write: !!opts.write },
    );
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    console.log(
      `${result.written ? "wrote" : "staged (dry run: add --write)"} proposal ${String(result.proposal.id)} (${String(result.proposal.kind)}) → ${path.relative(process.cwd(), result.file)} (${result.totalProposals} total)`,
    );
    return;
  }
  if (cmd === "task-result") {
    if (!opts.task || !opts.status)
      throw new Error(
        'usage: task-result <config> --task <id> --status accepted|running|completed|failed|cancelled [--summary "..."] [--proposals a,b]',
      );
    const proposalIds = opts.proposals
      ? String(opts.proposals)
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : undefined;
    const payload = buildTaskResultRecord(
      cfg,
      {
        taskId: opts.task,
        status: opts.status,
        summary: opts.summary,
        details: opts.details,
        proposalIds,
        error: opts.error,
        assignee: opts.assignee,
        by: opts.by,
      },
      { pmFile: opts.pm, out: opts.out },
    );
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    console.log(
      `pmTasks/${payload.id}: ${payload.previousStatus ? `${payload.previousStatus} → ` : ""}${opts.status}${opts.out ? ` → ${path.relative(process.cwd(), path.resolve(opts.out))}` : ""}`,
    );
    return;
  }
  if (cmd === "render-check") {
    const r = await renderCheck(cfg, { runtime: opts.runtime || null });
    // Said, not failed: the design may have the same hole.
    for (const m of r.missingScreens)
      console.log(
        `  ! ${m.canvas} · ${m.board}: embedded screen missing, its place stays empty: ${m.names.map((n) => n + ".dc.html").join(", ")}`,
      );
    for (const b of r.boards)
      if (b.undrawn?.length)
        console.log(
          `  ! ${b.canvas} · ${b.board}: embedded screen not drawn by the runtime: ${b.undrawn.join(", ")}`,
        );
    if (!r.chrome) {
      console.log("no Chrome found (set CHROME_PATH): nothing checked");
      return;
    }
    for (const b of r.boards)
      console.log(
        `  ${RENDERS(b) ? "✓" : "✗"} ${b.canvas} · ${b.board}: ${b.rendered} of ${b.expected} bound elements appear${b.live ? ` · text rules: ${b.liveFound} of ${b.live} shown on opening${b.liveMissing && b.liveMissing.length ? " (not yet: " + b.liveMissing.join(", ") + ")" : ""}` : ""}`,
      );
    if (!r.boards.length) {
      console.log(
        "nothing checked: no Claude Design board has a bound element to look for",
      );
      return;
    }
    const bad = r.boards.filter((b) => !RENDERS(b));
    console.log(
      bad.length
        ? `${bad.length} board(s) do not render their elements`
        : `every board renders (${r.boards.length} checked)`,
    );
    if (bad.length) process.exitCode = 1;
    return;
  }
  if (cmd === "runtime") {
    if (!opts.try) {
      for (const c of readSync(cfg)?.canvases || [])
        if (c.runtime)
          console.log(
            `${c.title || c.id}: the canvas ships ${c.runtime.path} (${c.runtime.sha.slice(0, 12)}); the map uses ${cfg.canvases?.find((x) => x.id === c.id)?.runtime || "no runtime"}`,
          );
      return;
    }
    // A candidate runtime is adopted only if every board renders at least as many bound elements as with the current one.
    const now = await renderCheck(cfg),
      cand = await renderCheck(cfg, { runtime: opts.try });
    if (!now.chrome)
      throw new Error(
        "no Chrome found (set CHROME_PATH): a runtime is never switched unchecked",
      );
    const worse = cand.boards.flatMap((b) => {
      const current = now.boards.find(
        (x) => x.canvas === b.canvas && x.board === b.board,
      );
      return current && b.rendered < current.rendered
        ? [{ board: b, current }]
        : [];
    });
    for (const { board: b, current } of worse)
      console.log(
        `  ✗ ${b.canvas} · ${b.board}: ${b.rendered} bound elements appear with it, ${current.rendered} with the current one`,
      );
    if (worse.length) {
      console.log("not adopted: the boards render worse with it");
      process.exitCode = 1;
      return;
    }
    const canvasId =
      selectedCanvas ||
      cfg.canvases?.find((c) => (c.kind || "dc") === "dc")?.id;
    if (!canvasId) throw new Error("no Claude Design canvas is configured");
    const compared = cand.boards.filter((b) => b.canvas === canvasId).length;
    if (!compared) {
      console.log(
        `not adopted: no board of ${canvasId} has a bound element to compare, and a runtime is never switched unchecked`,
      );
      process.exitCode = 1;
      return;
    }
    const dest = rel(
      cfg,
      path.join(cfg.runtimeDir || "runtime", canvasId + ".js"),
    );
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(opts.try, dest);
    const raw = JSON.parse(fs.readFileSync(cfg.__file, "utf8"));
    for (const c of raw.canvases)
      if (c.id === canvasId)
        c.runtime = path.relative(cfg.__dir, dest).split(path.sep).join("/");
    fs.writeFileSync(cfg.__file, JSON.stringify(raw, null, 2) + "\n");
    console.log(
      `adopted: every board renders at least as well (${compared} of ${canvasId} checked); ${canvasId} now uses ${path.relative(process.cwd(), dest)}`,
    );
    return;
  }
  if (cmd === "impact") {
    if (!pos[1] || !pos[2])
      throw new Error(
        "usage: impact <config> <board file> <draft of that board>",
      );
    const r = impactOf(cfg, pos[1], fs.readFileSync(pos[2], "utf8"));
    for (const x of r.breaks)
      console.log(
        `  ✗ ${x.status === "broken" ? "breaks" : "may move"} ${x.features.join(", ")} (“${x.label}”)`,
      );
    r.changes.added.forEach((x) => console.log(`  + ${x.tag} “${x.label}”`));
    r.changes.removed.forEach((x) => console.log(`  − ${x.tag} “${x.label}”`));
    console.log(
      r.breaks.length
        ? `${r.breaks.length} binding(s) on ${r.board} would break: rebind after publishing, or keep their words`
        : `no binding on ${r.board} would break`,
    );
    if (r.breaks.length) process.exitCode = 1;
    return;
  }
  if (cmd === "import") {
    // import <config> [checklist <file> | runs <dir> | tests <report> --platform <k> | issues <gh.json> | parity <file>];
    // with none, the sources named in the config's "import" (paths relative to the config), as the branch the map
    // describes has them.
    const I = cfg.import || {};
    const named = !pos[1] ? I : pos[1] === "tests" ? { runs: I.runs } : {};
    const { missing, here, ...found } = importSources(cfg, named, () =>
      codeView(cfg, { ref: refOf(cfg) }),
    );
    /** @type {Omit<typeof found, "tests"> & { tests?: import("./lib/imports.mjs").JUnitTest[], issues?: string }} */
    const what = { ...found, issues: pos[1] ? undefined : opts.issues };
    if (pos[1] === "tests") {
      if (!opts.platform) throw new Error("tests requires --platform <k>");
      what.tests = [
        {
          path: path.relative(cfg.__dir, path.resolve(pos[2])),
          platform: opts.platform,
        },
      ];
    } else if (pos[1]) Object.assign(what, { [pos[1]]: pos[2] });
    for (const l of missing) console.log("  ! " + l);
    if (here.length)
      console.log(`  ${hereWords(refOf(cfg))}: ${here.join(", ")}`);
    if (
      !missing.length &&
      !what.checklist &&
      !what.runs &&
      !what.tests &&
      !what.parity &&
      !what.issues
    )
      throw new Error(
        'usage: import <config> checklist <file.md> | runs <folder> | tests <junit.xml> --platform <k> | issues <gh.json> | parity <file.md>, or set "import" in the config',
      );
    let changed = false;
    if (what.checklist) {
      // The grouping before this import, to say how it changes (nothing to compare on a first import).
      /** @type {ReturnType<typeof gatherAreas> | null} */
      let before = null;
      /** @type {string | null} */
      let beforeError = null;
      try {
        before = gatherAreas(cfg);
      } catch (error) {
        beforeError = error instanceof Error ? error.message : String(error);
      }
      const r = importChecklist(cfg, what.checklist, {
        write: !!opts.write,
        name: what.checklistName,
      });
      const c = r.changes;
      for (const n of r.notes) console.log("  ! " + n);
      /** @type {Array<[keyof typeof c, string]>} */
      const categories = [
        ["added", "added"],
        ["updated", "updated"],
        ["retired", "no longer in the checklist"],
        ["back", "back in the checklist"],
      ];
      for (const [k, t] of categories)
        if (c[k].length) console.log(`  ${t}: ${c[k].join(", ")}`);
      changed = changed || Object.values(c).some((x) => x.length);
      console.log(
        `checklist: ${r.count} items · ${c.added.length} added, ${c.updated.length} updated, ${c.retired.length} retired${opts.write ? "" : " (dry run: add --write)"}`,
      );
      // How the grouping changes with this import: the areas and their score, before and after.
      try {
        const after = gatherAreas(cfg, {
          features: /** @type {Array<{ id: string }>} */ (r.rows),
        });
        const b = before && before.score,
          a = after.score;
        if (b && (b.areas !== a.areas || b.modularity !== a.modularity))
          console.log(
            `areas: ${b.areas} → ${a.areas}; grouping score ${score(b.modularity)} → ${score(a.modularity)} (\`areas <config>\` explains it)`,
          );
        else if (beforeError)
          console.log("  ! area comparison unavailable: " + beforeError);
      } catch (error) {
        console.log(
          "  ! area comparison unavailable: " +
            (error instanceof Error ? error.message : String(error)),
        );
      }
    }
    /** @template T @param {string} f @param {() => T} fn @returns {T} */
    const changedFile = (f, fn) => {
      const b = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
      const r = fn();
      if (opts.write && fs.existsSync(f) && fs.readFileSync(f, "utf8") !== b)
        changed = true;
      return r;
    };
    const issuesFile = what.issues;
    if (issuesFile) {
      const r = changedFile(issuesPath(cfg), () =>
        importIssues(cfg, JSON.parse(fs.readFileSync(issuesFile, "utf8")), {
          write: !!opts.write,
        }),
      );
      console.log(
        `issues: ${r.matched} of ${r.total} name a feature · ${Object.keys(r.byFeature).length} features have issues${opts.write ? "" : " (dry run: add --write)"}`,
      );
    }
    const parityFile = what.parity;
    if (parityFile) {
      const r = changedFile(parityPath(cfg), () =>
        importParity(cfg, parityFile, { write: !!opts.write }),
      );
      console.log(
        `parity: ${r.baseline} baseline entries · ${r.different} features intentionally different${opts.write ? "" : " (dry run: add --write)"}`,
      );
    }
    if (
      (what.runs && fs.existsSync(what.runs)) ||
      what.tests?.some((t) => !t.gone)
    ) {
      const before = fs.existsSync(checksPath(cfg))
        ? fs.readFileSync(checksPath(cfg), "utf8")
        : "";
      const r = importRuns(cfg, what.runs, {
        write: !!opts.write,
        tests: what.tests || [],
        runsGone: what.runsGone,
      });
      for (const u of r.unmapped)
        console.log(
          `  ! ${u}: no platform in project.js matches its device line`,
        );
      if (opts.write && fs.readFileSync(checksPath(cfg), "utf8") !== before)
        changed = true;
      console.log(
        `runs: ${r.runs.length} · ${Object.keys(r.status).length} features checked${opts.write ? "" : " (dry run: add --write)"}`,
      );
    }
    console.log(
      changed ? "the feature map's data changed: rebuild" : "nothing changed",
    );
    return;
  }
  if (cmd === "migrate") {
    const r = migrate(cfg, { write: !!opts.write });
    if (r.already) {
      console.log("already in the layout");
      return;
    }
    if (!r.planFiles || !r.config)
      throw new Error("migration returned no file plan");
    for (const m of r.moves)
      console.log(
        `  move  ${path.relative(process.cwd(), m.from)} → ${path.relative(process.cwd(), m.to)}`,
      );
    for (const f of r.planFiles)
      console.log(`  plan  ${path.relative(process.cwd(), f)}`);
    for (const c of r.converts)
      console.log(
        `  as JSON  ${path.relative(process.cwd(), c.from)} → ${path.relative(process.cwd(), c.to)}`,
      );
    console.log(
      `  config  ${path.relative(process.cwd(), r.config.from)} → ${path.relative(process.cwd(), r.config.to)}`,
    );
    console.log(
      r.written
        ? "moved; everything reads back the same (checked)"
        : "dry run: add --write",
    );
    return;
  }
  if (cmd === "doctor") {
    const ps = doctor(cfg);
    for (const p of ps) console.log("  ✗ " + p);
    // The sources, what the map leaves out, and the grouping into areas: advice, never a problem.
    for (const w of sourceWarnings(cfg)) console.log(`  ! ${w.text}`);
    try {
      const left = coverageLine(gatherCoverage(cfg));
      if (left) console.log(`  ! ${left}: \`coverage <config>\` lists them`);
    } catch (error) {
      console.log(
        "  ! coverage unavailable: " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
    try {
      for (const w of gatherAreas(cfg).warnings) console.log("  ! " + w);
    } catch (error) {
      console.log(
        "  ! area analysis unavailable: " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
    console.log(
      ps.length
        ? `${ps.length} problem(s)`
        : "the structure and every reference check out",
    );
    if (ps.length) process.exitCode = 1;
    return;
  }
  if (cmd === "sources") {
    if (opts.designs) {
      const listing = JSON.parse(fs.readFileSync(opts.designs, "utf8"));
      const found = recordDesigns(cfg, listing);
      console.log(
        found.length
          ? `designs of this product that are not on the map: ${found.length}`
          : "no other design of this product in that list",
      );
    }
    const warnings = sourceWarnings(cfg);
    if (opts.json) console.log(JSON.stringify(warnings, null, 1));
    else {
      for (const w of warnings) console.log(`  ! ${w.text}\n      ${w.fix}`);
      console.log(
        warnings.length
          ? `${warnings.length} thing${warnings.length === 1 ? "" : "s"} to settle before relying on the map`
          : nothingNewer(cfg),
      );
    }
    return;
  }
  if (cmd === "coverage") {
    if (opts.explain) {
      const why = pos.slice(1).join(" ");
      const done = explain(cfg, String(opts.explain), opts.forget ? null : why);
      console.log(
        `${opts.forget ? "took back the reason for" : "recorded why for"} ${done.key}${done.count > 1 ? ` (${done.count} boards)` : ""}`,
      );
      return;
    }
    if (opts.read) {
      const r = gatherCoverage(cfg, { app: false });
      for (const l of noteTexts(r, String(opts.read))) console.log(l);
      return;
    }
    const r = gatherCoverage(cfg);
    if (opts.json) console.log(JSON.stringify(r, null, 1));
    else for (const l of coverageLines(r, { all: !!opts.all })) console.log(l);
    return;
  }
  if (cmd === "extract") {
    const { rules, files } = extract(cfg, { write: !opts.dry });
    const target = rel(cfg, cfg.rules || "bindings.json");
    const kept = loadRules(cfg) || [];
    if (!opts.dry)
      fs.writeFileSync(
        target,
        JSON.stringify(
          {
            about:
              "feature-bind rules: each finds one element in the design as it is now and binds it to a feature. Made by bind.mjs extract; edit by hand or with bind.mjs.",
            rules: kept.concat(rules),
          },
          null,
          1,
        ) + "\n",
      );
    for (const f of files)
      console.log(
        `${opts.dry ? "would strip" : "stripped"} ${path.relative(process.cwd(), f.path)} · ${f.rules} rule(s)`,
      );
    console.log(
      `${rules.length} new rule(s) ${opts.dry ? "(dry run)" : "added to " + path.relative(process.cwd(), target) + " (" + (kept.length + rules.length) + " in all)"}`,
    );
    return;
  }
  if (cmd === "inventory") {
    const inv = inventory(cfg, { board: opts.board });
    if (opts.json) {
      console.log(JSON.stringify(inv, null, 1));
      return;
    }
    for (const b of inv) {
      console.log(
        `${b.title}  (${b.canvas} · ${b.board})${b.standing ? " · marked: " + b.standing : ""}`,
      );
      if (b.inside.length)
        console.log(
          `  draws ${b.inside.join(", ")} inside it: see \`--board\` for the words there, and bind them here with --shows`,
        );
      for (const x of b.items) {
        const foundText = "text" in x.find ? x.find.text : undefined;
        const foundAttr = "attr" in x.find ? x.find.attr : undefined;
        const locator =
          foundText != null
            ? "--text " + JSON.stringify(foundText)
            : foundAttr
              ? "--attr " + JSON.stringify(foundAttr)
              : "";
        console.log(
          `  ${x.bound ? "[" + x.bound.join(" ") + "]" : "[ ]"} ${x.kind === "heading" ? "heading" : x.tag} “${x.label}”  ${locator}${(x.find.of || 1) > 1 ? " --nth " + x.find.nth : ""}`,
        );
      }
    }
    return;
  }
  if (cmd === "bind" && opts.shows) {
    const [file, ...tokens] = pos.slice(1);
    if (!file || !tokens.length || typeof opts.shows !== "string")
      throw new Error(
        'usage: bind <config> <board file> --shows "<words>" [--tag <tag>] <feature[:step]>...',
      );
    const r = bindLiveRule(cfg, file, opts.shows, tokens, {
      canvas: selectedCanvas,
      tag: typeof opts.tag === "string" ? opts.tag : undefined,
      label: opts.label,
      note: opts.note,
      do: opts.do,
      view: opts.view,
    });
    console.log(
      `${r.merged ? "added to" : "bound"} the element showing "${r.rule.live.text}" ← ${r.rule.feature}   (${r.found} place${r.found === 1 ? "" : "s"} in the file)${r.unknown.length ? "   (not in the feature list: " + r.unknown.join(", ") + ")" : ""}`,
    );
    return;
  }
  if (cmd === "evidence") {
    if (opts.feature !== undefined) {
      if (opts.bind)
        throw new Error("--feature query cannot be combined with --bind");
      emitQueryResult(
        runAgentQuery(
          cfg,
          "get_design_evidence",
          { featureId: opts.feature },
          { pmFile: opts.pm },
        ),
      );
      return;
    }
    const r = gatherEvidence(cfg);
    if (!r.root) {
      console.log(
        "evidence: no project root (no .feature-map.json above the config); set import.evidence.root in the config",
      );
      return;
    }
    fs.mkdirSync(path.dirname(evidencePath(cfg)), { recursive: true });
    fs.writeFileSync(evidencePath(cfg), JSON.stringify(r, null, 1) + "\n");
    if (opts.json) {
      console.log(JSON.stringify(r, null, 1));
      return;
    }
    const e = Object.values(r.byFeature);
    const high = r.proposals.filter((x) => x.confidence === "high");
    for (const l of readLines(r)) console.log(l);
    console.log(
      `${e.filter((x) => x.docs.length).length} features described · ${e.filter((x) => x.boards.length).length} with boards named · ${e.filter((x) => x.code.length).length} mentioned in code`,
    );
    console.log(
      `${r.proposals.length} proposed bindings for ${new Set(r.proposals.map((x) => x.feature)).size} features (${high.length} name their board)`,
    );
    for (const x of r.proposals)
      console.log(
        `  ${x.confidence === "high" ? "●" : "○"} ${x.feature}${x.step ? ":" + x.step : ""} on ${x.file}: ${x.find ? "<" + x.find.tag + ">" : "shows"} “${x.label}”   (${x.from})`,
      );
    if (r.unknownCodes.length)
      console.log(
        `codes the docs use that the feature list lacks: ${r.unknownCodes.map((x) => x.code + " (" + x.refs[0].path + ":" + x.refs[0].line + ")").join(", ")}`,
      );
    if (opts.bind) {
      const a = applyEvidence(cfg, r.proposals, {
        medium: !!opts.all,
        gone: r.gone,
      });
      console.log(boundLine(a, r));
      // Checked on the rendered boards: a rule whose element does not appear when its board opens shows nothing, unless
      // it is a later step of a walkthrough whose first step appears (clicking it may reveal the rest).
      const rc = await renderCheck(cfg);
      if (!rc.chrome)
        console.log(
          "no Chrome found (set CHROME_PATH): the new rules were not checked on the rendered boards",
        );
      else {
        const gone = new Set(
          rc.boards.flatMap((b) =>
            (b.missing || []).map((k) => b.canvas + "|" + b.board + "|" + k),
          ),
        );
        const sc = scan(cfg);
        /** @type {Set<string>} */
        const drop = new Set();
        const opened = new Set(rc.boards.map((b) => b.canvas + "|" + b.board));
        let looked = 0;
        let unopened = 0;
        for (const list of Object.values(sc.bindings))
          for (const x of list) {
            if (!String(x.note || "").startsWith(EVIDENCE_NOTE)) continue;
            const at = x.canvas + "|" + x.board + "|";
            if (!opened.has(x.canvas + "|" + x.board)) {
              unopened += 1;
              continue;
            }
            looked += 1;
            if (!gone.has(at + x.order)) continue;
            if (x.step != null && x.step > 1) {
              const first = list.find(
                (y) =>
                  y.canvas === x.canvas && y.board === x.board && y.step === 1,
              );
              if (first && !gone.has(at + first.order)) continue;
            }
            drop.add(at + x.note);
          }
        const n = dropEvidenceRules(cfg, drop);
        if (looked)
          console.log(
            n
              ? `checked on the rendered boards: removed ${n} rules whose element does not appear (it sits behind a menu or state the docs do not name)`
              : "checked on the rendered boards: every rule finds its element",
          );
        if (unopened)
          console.log(
            `${looked ? `${unopened} of ` : ""}the new rules were not checked on the rendered boards: only Claude Design boards are opened`,
          );
      }
    }
    console.log(`wrote ${path.relative(process.cwd(), evidencePath(cfg))}`);
    return;
  }
  if (cmd === "app") {
    if (opts.here && opts.ref)
      throw new Error(
        "--here reads this checkout and --ref a branch: pass one",
      );
    /** @param {unknown} v @returns {string[]} */
    const list = (v) =>
      v == null ? [] : Array.isArray(v) ? v.map(String) : [String(v)];
    /** @param {string} name */
    const screenFile = (name) =>
      rel(
        cfg,
        path.join(
          (cfg.layout || 1) >= 2 ? "log/app-ui" : "app-ui",
          name.replace(/[^\p{L}\p{N}.-]+/gu, "-") + ".json",
        ),
      );
    if (opts.capture === "ios" || opts.capture === "android") {
      if (!opts.as)
        throw new Error(
          "name the screen that is open now: --as <name> (one file per screen)",
        );
      const got = captureDevice(
        opts.capture,
        () => screenFile(String(opts.as)),
        { device: opts.device ? String(opts.device) : "" },
      );
      console.log(
        `saved what ${got.device.name} shows: ${got.texts} texts, ${got.ids} element ids → ${path.relative(process.cwd(), got.file)}`,
      );
      if (!appOptions(cfg)?.ui.length)
        console.log(
          "add its folder to import.app.ui (or pass --ui) so the check reads it",
        );
      return;
    }
    if (opts.capture) {
      const url = String(opts.capture);
      const name = String(
        opts.as || new URL(url).host.replace(/[^\w.-]+/g, "-") || "web",
      );
      const file = screenFile(name);
      const got = await captureWeb(url, file);
      if (!got) {
        console.log("no Chrome found (set CHROME_PATH): nothing captured");
        process.exitCode = 1;
        return;
      }
      console.log(
        `saved what ${url} shows: ${got.texts} texts, ${got.ids} element ids → ${path.relative(process.cwd(), file)}`,
      );
      console.log(
        "add its folder to import.app.ui (or pass --ui) so the check reads it",
      );
      return;
    }
    if (opts.verdict || opts.confirm) {
      for (const line of answerCommand(cfg, opts)) console.log(line);
      return;
    }
    const saved = appOptions(cfg);
    const code = list(opts.code);
    const ui = list(opts.ui);
    if (!saved && !code.length) {
      const root = path.resolve(cfg.__dir, "..");
      const guess = ["src", "app", "lib", "apps", "packages", "ios", "android"]
        .filter((d) => fs.existsSync(path.join(root, d)))
        .flatMap((d) =>
          d === "apps" || d === "packages"
            ? fs
                .readdirSync(path.join(root, d))
                .filter((x) => fs.existsSync(path.join(root, d, x, "src")))
                .map((x) => d + "/" + x + "/src")
            : [d],
        );
      console.log(
        "the app check needs the app's source: pass --code <folder> (once per folder; --save keeps them)",
      );
      if (guess.length)
        console.log("folders that look like source here: " + guess.join(", "));
      process.exitCode = 1;
      return;
    }
    /** @param {string} p */
    const real = (/** @type {string} */ p) => {
      try {
        return fs.realpathSync(p);
      } catch {
        return p;
      }
    };
    const fromCfg = (/** @type {string} */ p) =>
      path
        .relative(real(cfg.__dir), real(path.resolve(process.cwd(), p)))
        .split(path.sep)
        .join("/");
    const options = {
      code: code.length
        ? code.map((p) => path.resolve(process.cwd(), p))
        : saved
          ? saved.code
          : [],
      ui: ui.length
        ? ui.map((p) => path.resolve(process.cwd(), p))
        : saved
          ? saved.ui
          : [],
      uiTyped: ui.length > 0,
      phase: opts.phase != null ? String(opts.phase) : saved ? saved.phase : "",
      exclude: saved ? saved.exclude : [],
      ref: opts.here ? undefined : opts.ref ? String(opts.ref) : saved?.ref,
      // A look at this checkout or at one branch reads that code only.
      branches:
        opts.here || (opts.ref && !opts.save) ? undefined : saved?.branches,
    };
    if (opts.save) {
      const raw = JSON.parse(fs.readFileSync(cfg.__file, "utf8"));
      raw.import = raw.import || {};
      raw.import.app = {
        ...(raw.import.app || {}),
        code: code.length
          ? code.map(fromCfg)
          : (raw.import.app || {}).code || [],
        ...(ui.length ? { ui: ui.map(fromCfg) } : {}),
        ...(opts.phase != null ? { phase: String(opts.phase) } : {}),
        ...(opts.ref ? { ref: String(opts.ref) } : {}),
      };
      if (raw.import.app.phase === "") delete raw.import.app.phase;
      if (opts.here) {
        delete raw.import.app.ref;
        delete raw.import.app.branches;
      }
      fs.writeFileSync(cfg.__file, JSON.stringify(raw, null, 2) + "\n");
      console.log(
        `saved import.app in ${path.relative(process.cwd(), cfg.__file)}: every build runs the check`,
      );
    }
    if (opts.add) {
      const key = String(opts.add);
      const text = (/** @type {unknown} */ v) => (v ? String(v) : undefined);
      const { row, verdict, file } = rowFromCode(
        cfg,
        key,
        discoverApp(cfg, options).find((u) => u.key === key),
        {
          id: text(opts.id),
          title: text(opts.title),
          area: text(opts.area),
          phase: text(opts.phase) || options.phase || undefined,
          desc: text(opts.desc),
          files: String(opts.files || "")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          state: text(opts.state),
          note: text(opts.note),
          by: text(opts.by),
          ref: options.ref,
          write: !!opts.write,
        },
      );
      console.log(JSON.stringify(row, null, 1));
      if (file)
        console.log(
          `added "${row.name}" to ${path.relative(process.cwd(), file)}`,
        );
      console.log(
        `app check: ${verdict.state}, read in ${verdict.files?.join(", ") || "the running app"}`,
      );
      if (!file) console.log("a draft: show it, then add it with --write");
      return;
    }
    // The copy of the branch that is read: what whoever opens the code themselves has to ask Git for.
    const copy = options.ref && appView(cfg, options).ref;
    if (opts.discover || opts.propose || opts.unit) {
      const units = discoverApp(cfg, options);
      const wanted = opts.propose || opts.unit;
      if (!wanted) {
        const plan = /** @type {Record<string, any>} */ (loadPlan(cfg) || {});
        const additions = (plan.suggestions || []).filter(
          (/** @type {{ kind: string }} */ s) => s.kind === "add",
        );
        if (opts.json) console.log(JSON.stringify(units, null, 1));
        else
          for (const line of discoveryLines(units, {
            additions,
            ref: options.ref,
            copy,
          }))
            console.log(line);
        return;
      }
      const unit = units.find((u) => u.key === String(wanted));
      if (!unit)
        throw new Error(
          `the app has no "${wanted}" (see app <config> --discover); known: ${units.map((u) => u.key).join(", ")}`,
        );
      if (!opts.propose) {
        console.log(
          `${unit.key} · ${unit.title} · ${unit.path} · ${unit.state}`,
        );
        if (unit.features.length)
          console.log(`  features here: ${unit.features.join(", ")}`);
        console.log("  its own words that no feature describes:");
        for (const text of unit.texts) console.log(`  · ${text}`);
        return;
      }
      if (unit.state === "listed" && !opts.title)
        throw new Error(
          `the list already describes "${unit.key}" (${unit.features.join(", ")}): pass --title to propose something else on it`,
        );
      const other = unit.suggested.find((id) => id !== "app-" + unit.key);
      if (other && !opts.title)
        throw new Error(
          `"${other}" already proposes "${unit.key}": edit it, or pass --title to propose something else on it`,
        );
      const text = (/** @type {unknown} */ v) => (v ? String(v) : undefined);
      const made = proposeUnit(cfg, unit, {
        title: text(opts.title),
        area: text(opts.area),
        phase: options.phase || undefined,
        problem: text(opts.problem),
        proposal: text(opts.proposal),
        by: text(opts.by),
      });
      console.log(
        `proposed “${made.proposal.title}” in ${path.relative(process.cwd(), made.file)}: the product manager accepts or declines it in the map`,
      );
      return;
    }
    const reads = readBranches(
      cfg,
      /** @type {import("./lib/app.mjs").AppReport} */ (
        gatherApp(cfg, { options })
      ),
      { options },
    );
    const r = combine(reads);
    // The saved report is the project's own check, as a build writes it: a look at another branch or folder only prints.
    // So does one at screens typed here, when a build reads that folder on the branch, also with --save.
    const typed = options.ref && options.uiTyped ? options.ui.map(real) : [];
    const typedOver = typed.some(
      (p) => !inside(real(cfg.__dir), p) && appView(cfg, options).at(p) !== p,
    );
    const settings = (/** @type {import("./lib/types.js").AppOptions} */ o) =>
      JSON.stringify([
        o.code.map(real),
        o.ui.map(real),
        o.phase,
        o.ref || "",
        o.branches || [],
      ]);
    const same =
      !!opts.save || (!!saved && settings(options) === settings(saved));
    const own = same && !typedOver;
    if (own) {
      fs.mkdirSync(path.dirname(appPath(cfg)), { recursive: true });
      fs.writeFileSync(appPath(cfg), JSON.stringify(r, null, 1) + "\n");
    }
    if (opts.json) {
      console.log(JSON.stringify(r, null, 1));
      return;
    }
    const names = new Map(loadFeatures(cfg).map((f) => [f.id, f.name]));
    if (opts.feature) {
      const id = String(opts.feature);
      const x = r.byFeature[id];
      if (!x) throw new Error(`unknown feature "${id}"`);
      console.log(`${id} · ${names.get(id)}`);
      console.log(
        `  ${x.state}${x.verdict ? ` (checked by ${x.verdict.by || "someone"}${x.verdict.note ? ": " + x.verdict.note : ""}; the match says ${x.auto})` : ""}${x.screens.length ? " · screens: " + x.screens.join(", ") : ""}`,
      );
      if (x.on)
        console.log(
          `  ${[[options.ref, reads.main.byFeature[id].state], ...x.on].map(([b, s]) => `${b}: ${s}`).join(" · ")}`,
        );
      for (const l of standingLines(x)) console.log("  " + l);
      for (const h of x.hits)
        console.log(
          `  ${h.neg ? "✗" : "·"} ${h.kind.padEnd(6)} ${h.path}${h.line ? ":" + h.line : ""}  ${h.text.slice(0, 120)}`,
        );
      for (const l of x.limits || []) console.log(`  # ${limitText(l)}`);
      if (x.related.length)
        console.log(`  shares files with: ${x.related.join(", ")}`);
      const from = x.only
        ? readAt(x.only, appView(cfg, { ...options, ref: x.only }).ref)
        : readAt(options.ref, copy);
      for (const l of from) console.log("  " + l);
      return;
    }
    const c = r.counts;
    const at = atRef(options.ref);
    console.log(
      `read ${copy ? `the app at ${copy}: ` : ""}${r.files.source} source files, ${r.files.tests} tests and flows, ${r.files.dicts} dictionaries in ${r.dirs.join(", ")}${r.ui.length ? `; ${r.ui.length} screen${r.ui.length === 1 ? "" : "s"} of a built app (${r.ui.map((u) => u.name).join(", ")})` : ""}`,
    );
    for (const l of r.missing || []) console.log("  ! " + l);
    for (const l of readAt(options.ref, copy)) console.log(l);
    console.log(
      `in the app: ${c.inApp} of ${c.features} features${whereText(c, options.ref)} (${c.ui} seen in the built app, ${c.code - c.words} read in the code, ${c.words} by their words only${c.partial ? `, ${c.partial} partly` : ""})${c.checked ? ` · ${c.checked} checked by reading the code` : ""}`,
    );
    console.log(
      `not settled: ${c.mention} only hinted at, ${c.none} not found${c.missing ? ` · ${c.missing} checked and missing` : ""}${c.removed ? ` · ${c.removed} removed on purpose` : ""}`,
    );
    if (r.screens.length) console.log(`screens: ${r.screens.join(", ")}`);
    // Words match where numbers do not: what a control allows against what the list promises.
    const limits = Object.entries(r.byFeature).flatMap(([id, x]) =>
      (x.limits || []).map((l) => ({ id, x, l })),
    );
    const differ = limits.filter(({ l }) => l.how === "differ");
    if (differ.length)
      console.log(
        `numbers that differ from the list (${differ.length}):\n${differ.map(({ id, x, l }) => `  ${id} · ${limitText(l)}${x.verdict ? ` (checked: ${x.verdict.state})` : ""}`).join("\n")}`,
      );
    const unseen = limits.filter(
      ({ x, l }) => l.how === "unseen" && !x.verdict && inApp(x.state),
    );
    if (unseen.length)
      console.log(
        `numbers no control confirms, read the code (${unseen.length}): ${unseen.map(({ id, l }) => `${id} (${l.says.join("–")})`).join(", ")}`,
      );
    if (opts.words) {
      const byWords = Object.entries(r.byFeature).filter(
        ([, x]) => x.state === "code" && !x.verdict,
      );
      // Each is read, and answered, on the branch it was found on.
      const from = [undefined, ...(r.branches || []).map((b) => b.branch)];
      for (const only of from) {
        const list = byWords.filter(([, x]) => x.only === only);
        if (!list.length && (only || byWords.length)) continue;
        console.log(
          `found by their words only (${list.length}); read the code and record each with --verdict <id> --state …${only ? atRef(only) : at}:`,
        );
        for (const [id, x] of list)
          console.log(
            `  ${id} · ${String(names.get(id) || "").slice(0, 90)}\n      look at: ${[...new Set(x.hits.filter((h) => !h.neg).map((h) => h.path + (h.line ? ":" + h.line : "")))].slice(0, 4).join(", ")}`,
          );
      }
    } else if (c.words)
      console.log(
        `${c.words} features are found by their words only, which shows the words are there and not that it works: list them with --words`,
      );
    const open = Object.entries(r.byFeature).filter(
      ([, x]) => !x.verdict && !x.earlier && !inApp(x.state),
    );
    const groups = answerGroups(reads, options.ref);
    const onBranches = readGroups(reads);
    const unread = onBranches.reduce(
      (n, g) => n + Object.keys(g.byFeature).length,
      open.length,
    );
    for (const l of opts.todo
      ? groups.flatMap((g) => againLines(cfg, g, { names, ref: g.ref }))
      : againLine(groups))
      console.log(l);
    if (opts.todo) {
      console.log(
        `to check by reading the code (${open.length}); record each with --verdict <id> --state …${at}:`,
      );
      for (const [id, x] of open)
        console.log(
          `  ${id} · ${String(names.get(id) || "").slice(0, 90)}${x.hits.length ? "\n      look at: " + [...new Set(x.hits.map((h) => h.path + (h.kind === "term" ? " (" + h.text + ")" : "")))].slice(0, 4).join(", ") : ""}`,
        );
      for (const g of onBranches)
        for (const l of toReadLines(g, { names, main: options.ref }))
          console.log(l);
      for (const l of unrecordedLine(reads.main, options.ref)) console.log(l);
    } else if (unread)
      console.log(
        `${unread} features no match settles: list them with --todo, read the code, record each with --verdict`,
      );
    console.log(
      own
        ? `wrote ${path.relative(process.cwd(), appPath(cfg))}`
        : same
          ? `not saved: the screens read are this checkout's, and the map's are those at ${copy}`
          : "not saved: these are not the project's own settings (--save makes them so)",
    );
    return;
  }
  if (cmd === "areas") {
    const r = gatherAreas(cfg, { fresh: true });
    if (opts.json) {
      console.log(JSON.stringify(r, null, 1));
      return;
    }
    const s = r.score;
    console.log(
      `${s.features} features in ${s.areas} areas (${s.smallest}–${s.largest} each); grouping score ${score(s.modularity)} (0: no better than chance; one area for all also scores 0)`,
    );
    console.log(
      `checked by ${r.signals.screens} app screens, ${r.signals.boards} boards and ${r.signals.flows} flow steps the features share; ${r.noSignal.length} features share none, so nothing checks their area`,
    );
    console.log("  features · links kept inside · screens and boards · area");
    for (const a of r.byArea)
      console.log(
        `  ${String(a.n).padStart(4)} ${(a.kept == null ? "–" : Math.round(a.kept * 100) + "%").padStart(6)} ${String(a.places).padStart(4)}  ${a.area || "(no area)"}${a.mostlyTo && a.kept != null && a.kept < 0.5 ? ` → mostly «${a.mostlyTo.area}» (${Math.round(a.mostlyTo.share * 100)}% of the rest)` : ""}`,
      );
    if (r.pulled.length) {
      console.log(
        `features whose neighbours are mostly in another area (${r.pulled.length}):`,
      );
      for (const p of opts.all ? r.pulled : r.pulled.slice(0, 30)) {
        const why = [
          p.screens.length ? "screens " + p.screens.join(", ") : "",
          p.boards.length ? "boards " + p.boards.join(", ") : "",
          p.flows.length ? "flows " + p.flows.join(", ") : "",
        ]
          .filter(Boolean)
          .join("; ");
        console.log(
          `  ${p.id} «${p.name}» in «${p.area}» → «${p.to}» (${p.other} vs ${p.own}): ${why}`,
        );
      }
      if (!opts.all && r.pulled.length > 30)
        console.log(`  … and ${r.pulled.length - 30} more (--all)`);
    }
    for (const w of r.warnings) console.log("  ! " + w);
    console.log(
      "regroup in the config's import.areas (level, map, deltas, move): `import <config>` shows the new score, --write applies it",
    );
    return;
  }
  if (cmd === "flows" && opts.plan) {
    if (opts.apply) throw new Error("--plan cannot be combined with --apply");
    /** @type {Record<string, unknown>} */
    const input = {};
    if (opts.flow !== undefined) input.flowId = opts.flow;
    if (opts.feature !== undefined) input.featureId = opts.feature;
    emitQueryResult(
      runAgentQuery(cfg, "get_user_flows", input, { pmFile: opts.pm }),
    );
    return;
  }
  if (cmd === "flows" && opts.apply) {
    const drafted = JSON.parse(
      fs.readFileSync(path.resolve(String(opts.apply)), "utf8"),
    );
    const m = mergeFlows(cfg, drafted, { write: !!opts.write });
    for (const p of m.problems) console.log("  ✗ " + p);
    console.log(
      `${m.added.length} new flow(s)${m.added.length ? ": " + m.added.join(", ") : ""}; ${m.replaced.length} replaced${m.replaced.length ? ": " + m.replaced.join(", ") : ""}; ${m.flows.length} in all`,
    );
    if (m.problems.length) {
      console.log("nothing written: fix the drafts first");
      process.exitCode = 1;
    } else if (!opts.write)
      console.log(
        "checked; --write merges them into " +
          path.relative(process.cwd(), m.file),
      );
    else console.log("wrote " + path.relative(process.cwd(), m.file));
    return;
  }
  if (cmd === "flows") {
    const r = gatherJourneys(cfg);
    if (!r) {
      console.log(
        "the flows need the app check's folders: run `app <config> --code <folder> --save` first",
      );
      process.exitCode = 1;
      return;
    }
    if (!opts.dry) {
      fs.mkdirSync(path.dirname(journeysPath(cfg)), { recursive: true });
      fs.writeFileSync(journeysPath(cfg), JSON.stringify(r, null, 1) + "\n");
    }
    if (opts.json) {
      console.log(JSON.stringify(r, null, 1));
      return;
    }
    if (opts.journey) {
      const want = String(opts.journey).toLowerCase();
      const j = r.journeys.find(
        (x) => x.id === want || x.path.toLowerCase().endsWith(want),
      );
      if (!j) throw new Error(`no journey "${opts.journey}"`);
      const p = r.proposals.find((x) => x.id === "fl-" + j.id);
      console.log(`${j.title}  (${j.path}:${j.line})`);
      for (const s of j.steps) {
        const what = s.target
          ? s.target.id
            ? "#" + s.target.id
            : "«" + s.target.text + "»"
          : s.value || "";
        const at = s.at
          ? `${s.at.path}:${s.at.line}${s.at.labels.length ? " «" + s.at.labels[0] + "»" : ""} · ${[...s.at.screens, s.at.sheet].filter(Boolean).join(" › ") || "?"}`
          : s.target
            ? "not found in the app"
            : "";
        console.log(
          `  ${String(s.line).padStart(4)} ${s.action.padEnd(6)} ${what}${s.optional ? " (if shown)" : ""}${at ? "  → " + at : ""}${s.features.length ? "  [" + s.features.join(" ") + "]" : ""}${s.play.length ? "  ▶ " + s.play.join(" ") : ""}`,
        );
      }
      if (p) {
        console.log("as a user flow:");
        p.steps.forEach((s, i) =>
          console.log(
            `  ${i + 1}. ${s.title} · ${[s.surface, s.sheet].filter(Boolean).join(" › ")}${s.screen ? " (" + s.screen + ")" : ""}${s.features.length ? "  [" + s.features.join(" ") + "]" : ""}${s.play.length ? "  ▶ " + s.play.join(" ") : ""}`,
          ),
        );
      }
      return;
    }
    const c = r.coverage;
    console.log(
      `read ${r.read.device} device flows, ${r.read.tests} UI test files and ${r.read.docs} docs with flowcharts: ${r.journeys.length} journeys, ${r.counts.resolved} of ${r.counts.steps} steps found in the app`,
    );
    console.log(
      `features the app has that a journey reaches: ${c.features.reached} of ${c.features.inApp}; screens and sheets opened: ${c.surfaces.reached.length} of ${c.surfaces.all.length}`,
    );
    for (const p of r.proposals.slice(0, 40)) {
      const feats = new Set(p.steps.flatMap((s) => s.features));
      console.log(
        `  ${p.id}: ${p.steps.length} steps, ${feats.size} features · ${p.title.slice(0, 90)}`,
      );
    }
    if (r.proposals.length > 40)
      console.log(`  … and ${r.proposals.length - 40} more (--json)`);
    if (c.surfaces.missed.length)
      console.log(`no journey opens: ${c.surfaces.missed.join(", ")}`);
    if (c.features.missed.length)
      console.log(
        `no journey reaches ${c.features.missed.length} features: ${c.features.missed.slice(0, 30).join(" ")}${c.features.missed.length > 30 ? " …" : ""}`,
      );
    for (const n of r.navigation)
      console.log(
        `flowchart: ${n.path}, ${n.edges.length} edges${n.here ? ` (${hereWords(refOf(cfg))})` : ""}`,
      );
    console.log(
      `${opts.dry ? "nothing written" : `wrote ${path.relative(process.cwd(), journeysPath(cfg))}`}; one journey step by step: --journey <name>`,
    );
    return;
  }
  if (cmd === "bind") {
    const [file, ...tokens] = pos.slice(1);
    if (!file || !tokens.length || (!opts.text && !opts.attr))
      throw new Error(
        "usage: bind <config> <board file> (--text ... | --attr ...) [--nth N] [--up N] [--label ...] [--do click|select|none] <feature[:step]>...",
      );
    const r = bindRule(cfg, file, { ...opts, canvas: selectedCanvas }, tokens);
    console.log(
      `${r.merged ? "added to" : "bound"} <${r.rule.find.tag}> "${r.label}" ← ${r.rule.feature}${r.unknown.length ? "   (not in the feature list: " + r.unknown.join(", ") + ")" : ""}`,
    );
    return;
  }
  if (cmd === "heal") {
    if (opts.auto) {
      // The rule alone: same kind of element, near-identical words, no close second (AUTO_FIX). Anything else waits for a person.
      const moved = boardRenames(cfg).filter((x) => x.auto);
      for (const x of moved) {
        const n = applyRenames(cfg, [x]);
        console.log(
          `  moved by rule  ${n} rule(s) from ${x.from} to ${x.to} (${x.found} of ${x.rules} found there)`,
        );
      }
      const approvals = healProposals(cfg)
        .filter((x) => x.auto)
        .map(({ key, proposalHash }) => ({ key, proposalHash }));
      const r = approvals.length ? applyHeal(cfg, approvals) : { applied: [] };
      for (const x of r.applied)
        console.log(
          `  fixed by rule  ${x.feature} on ${x.file}: now <${x.tag}> “${x.to}”`,
        );
      console.log(
        r.applied.length || moved.length
          ? `${r.applied.length} fix(es) applied by rule${moved.length ? `, ${moved.length} board rename(s) followed` : ""}`
          : "no fix met the rule",
      );
    } else if (opts.accept || opts.all) {
      const approvals = opts.all
        ? "all"
        : String(opts.accept)
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean)
            .map((value) => {
              const separator = value.lastIndexOf("=");
              if (separator < 0)
                throw new Error(
                  `exact heal approval required (KEY=PROPOSAL_HASH): ${value}`,
                );
              const key = value.slice(0, separator);
              const proposalHash = value.slice(separator + 1);
              if (!key || !/^[a-f0-9]{64}$/.test(proposalHash))
                throw new Error(`invalid exact heal approval: ${value}`);
              return { key, proposalHash };
            });
      const r = applyHeal(cfg, approvals);
      for (const x of r.applied)
        console.log(
          `  fixed  ${x.feature} on ${x.file}: now <${x.tag}> “${x.to}”`,
        );
      console.log(
        r.applied.length
          ? `${r.applied.length} rule(s) updated in ${cfg.rules || "bindings.json"}`
          : "nothing to fix",
      );
    } else
      for (const x of healProposals(cfg))
        console.log(
          `${x.key}\n  “${x.label}” → <${x.tag}> “${x.to}” (${x.score})\n  proposal hash: ${x.proposalHash}`,
        );
    return;
  }
  if (cmd === "unbind") {
    const r = unbindRule(cfg, pos[1], {
      board: opts.board,
      variant: opts.variant,
    });
    console.log(
      `removed ${pos[1]}${opts.variant ? "~" + opts.variant : ""} from ${r.removed} binding(s)`,
    );
    return;
  }
  if (cmd === "variants") {
    if (opts.mark) {
      const r = markVariant(cfg, opts.mark, {
        canvas: selectedCanvas,
        board: opts.board,
        variant: opts.as,
        title: opts.title,
      });
      console.log(
        `marked ${r.marked} binding(s) of ${opts.mark} as variant "${r.name}"`,
      );
      return;
    }
    if (opts.prune) {
      const r = pruneVariants(cfg);
      for (const x of r.removed) {
        const label = "feature" in x && x.feature ? x.feature : "script rule";
        console.log(`  removed ${label} on ${x.file}`);
      }
      console.log(
        r.removed.length
          ? `${r.removed.length} rule(s) of rejected variants removed`
          : "nothing to prune: no rejected variant has left the design",
      );
      return;
    }
    const v = variantGroups(cfg);
    if (opts.json) {
      console.log(JSON.stringify(v, null, 1));
      return;
    }
    for (const [id, g] of Object.entries(v.groups)) {
      const c = g.chosen && g.chosen.chosen;
      console.log(
        `${id}: ${g.variants.map((x) => x.title + (x.name === c ? " (chosen)" : (g.chosen && (g.chosen.rejected || []).includes(x.name)) || (c && x.name !== c) ? " (rejected)" : "")).join(" · ")}${g.shared ? " · " + g.shared + " shared element(s)" : ""}`,
      );
    }
    if (v.proposals.length)
      console.log("\nBound in more than one design, not marked as variants:");
    for (const x of v.proposals) {
      console.log(
        `  ${x.id}${x.reuse ? "   (same elements: probably reused, not a variant)" : ""}`,
      );
      for (const f of x.families)
        console.log(
          `    ${f.title}: ${f.labels
            .slice(0, 4)
            .map((l) => "“" + l + "”")
            .join(
              ", ",
            )}${f.labels.length > 4 ? " …" : ""}   → variants --mark ${x.id} ${f.whole ? "--canvas " + f.canvas : "--board " + JSON.stringify(f.boards[0])} --as ${f.name} --title ${JSON.stringify(f.title)}`,
        );
    }
    return;
  }
  if (cmd === "fold") {
    if (!opts.pm)
      throw new Error("usage: fold <config> --pm <export.json> [--write]");
    const r = fold(cfg, JSON.parse(fs.readFileSync(opts.pm, "utf8")), {
      write: !!opts.write,
    });
    for (const c of r.changes)
      console.log(
        c.kind === "phase"
          ? `  phase  ${c.id}: ${c.from} → ${c.to}`
          : c.kind === "variant"
            ? `  variant ${c.id}: ${c.chosen ? "chose " + c.chosen : "no choice"}${c.rejected.length ? ", rejected " + c.rejected.join(", ") : ""}`
            : `  add    ${c.id} (${c.area}, phase ${c.phase})`,
      );
    console.log(
      r.changes.length
        ? `${r.changes.length} change(s) ${opts.write ? "written to " + path.relative(process.cwd(), r.file) : "(dry run: add --write)"}`
        : "nothing to fold",
    );
    // One line for the plugin, which tells Claude; a dry run leaves them to be told.
    if (opts.write && r.answers.length)
      console.log(`new answers: ${JSON.stringify(r.answers)}`);
    for (const x of r.left)
      console.log(
        `not added: “${x.title}” (${x.id}) needs an id that no other feature has: give the suggestion another id, or name the column for ids of a list in columns (features.columns.id in the config)`,
      );
    if (r.snapshot)
      console.log(
        `snapshot of the map's calls written to ${path.relative(process.cwd(), snapshotPath(cfg))}`,
      );
    return;
  }
  if (cmd === "pull") {
    if (!selectedCanvas || !opts.path || !opts.from)
      throw new Error(
        "usage: pull <config> --canvas <id> --path <published path> --from <downloaded file> [--sha <listed sha256>]",
      );
    const r = pull(cfg, selectedCanvas, opts.path, opts.from, opts.sha);
    console.log(
      r.changed
        ? `pulled ${r.relPath}${r.kept ? " (previous copy kept for before/after)" : " (new file)"}`
        : `unchanged ${r.relPath}`,
    );
    return;
  }
  if (cmd === "status") {
    const live = opts.live
      ? JSON.parse(fs.readFileSync(opts.live, "utf8"))
      : null;
    const st = status(cfg, live);
    let pending = 0;
    for (const s of st) {
      const same = s.version && s.version === s.lastVersion;
      console.log(
        `${s.title}: version ${s.version || "?"}${s.lastVersion ? (same ? " (unchanged since the last sync)" : " (last synced " + s.lastVersion + ")") : " (never synced)"}`,
      );
      s.pull.forEach((f) => console.log("  pull  " + f));
      s.newBoards.forEach((f) => console.log("  new   " + f));
      s.gone.forEach((f) => console.log("  gone  " + f));
      if (s.runtimeChanged && s.runtime)
        console.log("  runtime changed  " + s.runtime.path);
      if (!s.pull.length && !s.newBoards.length && !s.gone.length && live)
        console.log("  local copies match the design");
      pending += s.pull.length + s.newBoards.length;
    }
    if (opts.record) {
      if (pending && !opts.force) {
        console.log("not recorded: pull the files above first");
        process.exitCode = 2;
        return;
      }
      const prev = readSync(cfg) || {};
      const out = {
        syncedAt: new Date().toISOString(),
        checkedAt: new Date().toISOString(),
        canvases: st.map((s) => ({
          id: s.id,
          title: s.title,
          url: s.url,
          version: s.version,
          files: s.files,
          runtime: s.runtime || undefined,
          changedInLastSync: s.changedSinceLast.length
            ? s.changedSinceLast
            : prev.canvases?.find((x) => x.id === s.id)?.changedInLastSync ||
              [],
          gone: s.gone,
        })),
      };
      if (!st.some((s) => s.changedSinceLast.length) && prev.syncedAt)
        out.syncedAt = prev.syncedAt;
      fs.mkdirSync(path.dirname(rel(cfg, cfg.syncFile || "sync.json")), {
        recursive: true,
      });
      fs.writeFileSync(
        rel(cfg, cfg.syncFile || "sync.json"),
        JSON.stringify(out, null, 1) + "\n",
      );
      console.log(
        "recorded " +
          path.relative(process.cwd(), rel(cfg, cfg.syncFile || "sync.json")),
      );
    }
    return;
  }
  if (cmd === "list") {
    const { bindings, features } = check(cfg);
    if (opts.json) {
      console.log(JSON.stringify(bindings, null, 2));
      return;
    }
    for (const f of features) {
      const b = bindings[f.id];
      if (!b) continue;
      console.log(`${f.id}  (${f.name})`);
      for (const x of b)
        console.log(
          `   ${x.step != null ? String(x.step).padStart(2) : " ·"}  ${x.board.padEnd(34)} <${x.tag}> ${x.label}${x.variant ? "   ~" + x.variant : ""}`,
        );
    }
    return;
  }
  if (cmd === "check" || cmd === "build") {
    const here = !!opts.here;
    const built = cmd === "build" ? build(cfg, { here }) : null;
    const r = built || check(cfg);
    const walk = r.bound.filter((f) =>
      r.bindings[f.id].some((b) => b.step != null),
    ).length;
    const els = Object.values(r.bindings).reduce((n, l) => n + l.length, 0);
    const nq = r.features.filter((f) => f.quality && !r.bindings[f.id]).length;
    console.log(
      `${r.bound.length} of ${r.features.length - nq} features bound${nq ? ` (${nq} more ${nq === 1 ? "is a quality" : "are qualities"} with no screen)` : ""} · ${walk} with a walkthrough · ${els} bindings on ${r.canvases.reduce((n, c) => n + c.boards.length, 0)} boards`,
    );
    for (const p of r.problems) {
      if (p.kind === "broken")
        console.log(`  ✗ binding lost: ${p.id} on ${p.detail}`);
      else if (p.kind === "variant-gone")
        console.log(
          `  ◦ variant no longer on the design: ${p.id} on ${p.detail}`,
        );
      else if (p.kind === "shifted")
        console.log(`  ! binding may point elsewhere: ${p.id} on ${p.detail}`);
      else if (p.kind === "unknown") {
        const where = p.where || [],
          hint = p.hint || [];
        console.log(
          `  ✗ unknown feature "${p.id}" on ${where.join(", ")}${hint.length ? ` (did you mean ${hint.join(", ")}?)` : ""}`,
        );
      } else console.log(`  ! ${p.id}: ${p.detail}`);
    }
    // What the map leaves out: a build can be clean with half the product missing.
    const left = coverageLine(
      gatherCoverage(cfg, { checked: r, app: false, here }),
    );
    if (left)
      // Those commands read the branch the map is of: what they list is not what this checkout has.
      console.log(
        `coverage: ${left}${here ? "" : ": `coverage <config>` lists them"}`,
      );
    // Those are about what the published map is made from, not about this checkout.
    const old = here ? [] : sourceWarnings(cfg);
    if (old.length)
      console.log(
        `sources: ${old.length} may be missing or out of date (${[...new Set(old.map((w) => w.kind))].join(", ")}): \`sources <config>\` says which`,
      );
    if (built) {
      for (const ch of built.changes) {
        ch.added.forEach((x) =>
          console.log(
            `  + ${ch.board}: ${x.kind === "heading" ? "heading" : x.tag} “${x.label}”`,
          ),
        );
        ch.removed.forEach((x) =>
          console.log(
            `  − ${ch.board}: ${x.kind === "heading" ? "heading" : x.tag} “${x.label}”`,
          ),
        );
      }
      for (const x of here ? [] : boardRenames(cfg))
        console.log(
          `  ↪ board renamed? ${x.from} → ${x.to}: ${x.found} of ${x.rules} rules find their element there${x.auto ? " · meets the rule" : ""}`,
        );
      for (const x of here ? [] : built.heal)
        console.log(
          `  ~ fix offered: ${x.feature} on ${x.file}: “${x.label}” → <${x.tag}> “${x.to}” (${x.score})${x.auto ? " · meets the rule" : ""}`,
        );
      const nUnbound = built.unbound.reduce((n, b) => n + b.items.length, 0);
      if (nUnbound)
        console.log(
          `${nUnbound} controls on ${built.unbound.filter((b) => b.items.length).length} boards are not bound to any feature (Boards view)`,
        );
      const news = here ? null : built.news;
      if (news) {
        console.log(`news recorded: ${newsLine(news)}`);
        /** @typedef {"changed" | "bound" | "unbound" | "added" | "removed" | "moved" | "edited"} NewsKind */
        /** @param {NewsKind} k @returns {string[]} */
        const ids = (k) =>
          (news[k] || []).map((x) => (typeof x === "string" ? x : x.id));
        /** @type {Array<[NewsKind, string]>} */
        const descriptions = [
          ["changed", "changed on the design"],
          ["bound", "now on the design"],
          ["unbound", "no longer on the design"],
          ["added", "added"],
          ["removed", "removed"],
          ["moved", "moved to another phase"],
          ["edited", "edited in the list"],
        ];
        for (const [k, t] of descriptions)
          if (ids(k).length) console.log(`  · ${t}: ${ids(k).join(", ")}`);
      }
      const ap = built.app;
      for (const l of ap?.missing || []) console.log("  ! " + l);
      if (ap)
        console.log(
          `app check: ${ap.inApp} of ${ap.features} features found in the app${ap.where}${ap.checked || ap.words ? ` (${[ap.checked && `${ap.checked} checked by reading the code`, ap.words && `${ap.words} by their words only`].filter(Boolean).join(", ")})` : ""}${ap.placed ? `; ${ap.placed} unplaced ones shown in ${ap.phase}` : ""}: details with \`bind.mjs app <config>${here ? " --here" : ""}\``,
        );
      // The grouping's score, when this build changed it (the first build records it).
      const ar = built.areas;
      if (built.areasError)
        console.log("  ! area analysis unavailable: " + built.areasError);
      if (ar && ar.changed && !here)
        console.log(
          ar.was !== null
            ? `areas: ${ar.wasAreas} → ${ar.areas}; grouping score ${score(ar.was)} → ${score(ar.modularity)}${!ar.comparable ? " (feature relationships changed; scores are not directly comparable)" : ar.modularity !== null && ar.modularity < ar.was - 0.02 ? " (worse: features that belong together sit further apart)" : ""}: \`areas <config>\` explains it`
            : `areas: ${ar.areas}, grouping score ${score(ar.modularity)}${ar.warnings ? `; ${ar.warnings} thing${ar.warnings === 1 ? "" : "s"} to look at` : ""}: \`areas <config>\` explains it`,
        );
      const ev = built.evidence;
      for (const l of ev?.missing || []) console.log("  ! " + l);
      if (ev && ev.proposed.length)
        console.log(
          `the project's docs place ${ev.proposed.length} unbound features on named boards (${ev.proposed.slice(0, 8).join(", ")}${ev.proposed.length > 8 ? ", …" : ""})${here ? "" : ": see them with `bind.mjs evidence <config>`, apply with --bind"}`,
        );
      if (ev && ev.unknownCodes.length)
        console.log(
          `the docs use codes the feature list lacks: ${ev.unknownCodes.join(", ")}`,
        );
      if (here) {
        console.log(`local page: ${path.relative(process.cwd(), built.page)}`);
        return;
      }
      console.log("summary:");
      for (const l of built.summary) console.log("  » " + l);
      console.log(`build id: ${built.buildId}`);
      console.log(`wrote ${path.relative(process.cwd(), built.page)}`);
      console.log(
        `one file to share outside Claude: ${path.relative(process.cwd(), built.standalone)}`,
      );
      const why = isOwnMap(cfg) ? namesNoBranch(cfg) : "";
      console.log(
        why
          ? `not for publishing: ${why}`
          : "publish files: " + JSON.stringify(built.files),
      );
    }
    if (r.problems.some((p) => p.kind === "unknown" || p.kind === "broken"))
      process.exitCode = 1;
    return;
  }
  throw new Error(`unknown command "${cmd}"\n\n${HELP}`);
}

if (
  import.meta.url === "file://" + process.argv[1] ||
  process.argv[1]?.endsWith("bind.mjs")
) {
  withMap(process.argv.slice(2), main).catch((e) => {
    console.error("feature-bind: " + e.message);
    process.exit(1);
  });
}
