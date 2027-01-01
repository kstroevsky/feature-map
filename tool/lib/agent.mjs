// @ts-check
// feature-bind · Read-only agent query snapshot, controlled plan/ proposals, and structured pmTasks result reporting.

import fs from "node:fs";
import path from "node:path";
import { savedAnswers } from "./answer-record.mjs";
import { WHY_TEXT, citedPlace, hashOf, onAnotherBranch } from "./answers.mjs";
import { appOptions, appPath, gatherApp, verdictsPath } from "./app.mjs";
import { codeView } from "./code-view.mjs";
import { readCode } from "./map/code.mjs";
import { evidenceRoot } from "./paths.mjs";
import { evidencePath, gatherEvidence } from "./evidence.mjs";
import { screensOf, variantGroups } from "./heal.mjs";
import { additionId, slug } from "./html.mjs";
import { checksPath } from "./imports.mjs";
import { repositoryOf } from "./git.mjs";
import { holds, resolveRef } from "./ref.mjs";
import { loadPlan, loadProject, snapshotPath } from "./layout.mjs";
import { check, loadFeatures, rel } from "./project.mjs";
import { closest, schemaOf, validate } from "./validation.mjs";
import {
  allPlatformsWork,
  blockersOf,
  buildDesignCatalogue,
  conditionOf,
  countOpenAssessmentItems,
  countPendingAssessmentSuggestions,
  createFeatureSourceResolver,
  designStanding,
  executeProductQuery,
  featureIdsFromReference,
  hasLiveBinding,
  isAppFeaturePresent,
  isApprovalOutdated,
  isAssessmentExcluded,
  isBuilt,
  isExcluded,
  latestFeatureDesignChangeAt,
  listQueryTools,
  needsVariant,
  resolveFeatureDesignStatus,
  resolveProjectVocabularies,
  resolveVariantChoice,
  settledStatus,
  variantState,
} from "../panel/fm-queries.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */

/** @type {Readonly<Record<string, readonly string[]>>} */
const ALLOWED_TASK_TRANSITIONS = Object.freeze({
  pending: ["accepted", "failed", "cancelled"],
  accepted: ["running", "completed", "failed", "cancelled"],
  running: ["completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
});

const ALLOWED_CONDITIONS = Object.freeze({
  review: 1,
  approved: 1,
  decision: 1,
  develop: 1,
  experimental: 1,
  out: 1,
});

const PROPOSAL_KINDS = [
  "improve",
  "add",
  "feature-change",
  "relationship",
  "decision",
];

const REPORTABLE_TASK_STATUSES = [
  "accepted",
  "running",
  "completed",
  "failed",
  "cancelled",
];

/**
 * Prototype-safe own-property lookup.
 * @template T
 * @param {Record<string, T> | null | undefined} record
 * @param {string} key
 * @returns {T | undefined}
 */
function own(record, key) {
  return record && Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

/**
 * @param {string | undefined | null} value
 * @returns {string}
 */
function trimText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * @param {string} file
 * @returns {Record<string, any> | null}
 */
function readOptionalJson(file) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * Says of an answer that it was never about the code here, and which branch it is about: as its places say, else the
 * branch the map reads that has its commit, else the commit. "" for one about this code.
 * @param {WorkspaceConfig} cfg
 * @param {import("./types.js").CodeView} view
 * @returns {(answer: import("./types.js").AppVerdict) => string}
 */
function notHere(cfg, view) {
  const { code = [], ref, branches = [] } = appOptions(cfg) || {};
  /** @type {Array<{ name: string, commit: string }> | undefined} */
  let read;
  const root = () => repositoryOf(code)?.root || view.root;
  return (answer) => {
    if (!onAnotherBranch(answer, view)) return "";
    const commit = hashOf(answer);
    read ||= [ref, ...branches].flatMap((name) => {
      const at = name && resolveRef(root(), name);
      return at ? [{ name, commit: at.commit }] : [];
    });
    const about =
      (answer.files || []).map((f) => citedPlace(f).ref).find(Boolean) ||
      read.find((b) => holds(root(), commit, b.commit))?.name ||
      commit.slice(0, 7);
    return `about ${about}, not the code here`;
  };
}

/**
 * Load PM call records from an explicit export file or the project's committed snapshot.json.
 * @param {WorkspaceConfig} cfg
 * @param {string | undefined} [pmFile]
 * @returns {Record<string, Record<string, any>>}
 */
export function loadPmSnapshot(cfg, pmFile) {
  if (pmFile) {
    const abs = path.resolve(pmFile);
    if (!fs.existsSync(abs))
      throw new Error(`PM snapshot file not found: ${pmFile}`);
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  }
  const snap = readOptionalJson(snapshotPath(cfg));
  return snap && typeof snap === "object" && !Array.isArray(snap) ? snap : {};
}

/**
 * Build a canonical read-only ProductQuerySnapshot from project files and optional PM snapshot.
 * Reuses the exact FMCore vocabularies, design-status resolution, variant choice, and
 * readiness blockers compiled into tool/panel/fm-queries.mjs so CLI and page queries agree.
 * Never writes to project files, PM collections, or designs.
 * @param {WorkspaceConfig} cfg
 * @param {{ pmFile?: string }} [options]
 * @returns {Record<string, unknown>}
 */
export function buildProjectQuerySnapshot(cfg, { pmFile } = {}) {
  const project = /** @type {Record<string, any>} */ (loadProject(cfg) || {});
  const checked = check(cfg);
  const plan = /** @type {Record<string, any>} */ (loadPlan(cfg) || {});
  const variants = variantGroups(cfg);
  const pm = loadPmSnapshot(cfg, pmFile);

  const pmFeatures = /** @type {Record<string, any>} */ (pm.pmFeatures || {});
  const pmDecisions = /** @type {Record<string, any>} */ (pm.pmDecisions || {});
  const pmSuggestions = /** @type {Record<string, any>} */ (
    pm.pmSuggestions || {}
  );
  const pmFlows = /** @type {Record<string, any>} */ (pm.pmFlows || {});
  const pmVariants = /** @type {Record<string, any>} */ (pm.pmVariants || {});
  const pmIdeas = /** @type {Record<string, any>} */ (pm.pmIdeas || {});
  const pmTasks = /** @type {Record<string, any>} */ (pm.pmTasks || {});

  // Agents work on this checkout, so the app is read here at each call, whatever branch the map describes.
  const options = appOptions(cfg);
  /** @type {Record<string, any> | null} */
  const appData = options
    ? gatherApp(cfg, {
        options: { ...options, ref: undefined },
        bindings: checked.bindings,
      })
    : readOptionalJson(appPath(cfg));
  const hasVerdictsFile = fs.existsSync(verdictsPath(cfg));
  const view = codeView(cfg);
  const answers = savedAnswers(cfg, view);
  const elsewhere = notHere(cfg, view);
  const appPhase = options?.phase || "";
  const appMap = appData?.byFeature || appData?.by || appData?.features || null;
  // Read here for the same reason: the saved report is about the code the published map reads. Without a project root
  // there is nothing to read, and the saved one does not say of which commit it is: it is told only where none is named.
  /** @type {Record<string, any> | null} */
  const evidData = evidenceRoot(cfg)
    ? gatherEvidence(cfg, { view })
    : cfg.import?.evidence === false || view.commit
      ? null
      : readOptionalJson(evidencePath(cfg));
  const changelogData = readOptionalJson(
    rel(cfg, cfg.changelog || "changelog.json"),
  );
  const newsEntries = Array.isArray(changelogData?.entries)
    ? changelogData.entries
    : [];
  const syncData = readOptionalJson(rel(cfg, cfg.syncFile || "sync.json"));
  const syncedAt =
    typeof syncData?.syncedAt === "string" && syncData.syncedAt
      ? syncData.syncedAt
      : null;
  /** @type {Set<string>} */
  const driftedFeatures = new Set();
  for (const problem of checked.problems || []) {
    if (problem.kind !== "broken" && problem.kind !== "shifted") continue;
    for (const id of featureIdsFromReference(String(problem.id || ""))) {
      if (id) driftedFeatures.add(id);
    }
  }
  const checksData = readOptionalJson(checksPath(cfg));
  const checksByFeature = /** @type {Record<string, any>} */ (
    checksData &&
    typeof checksData.status === "object" &&
    !Array.isArray(checksData.status)
      ? checksData.status
      : {}
  );

  const vocab = resolveProjectVocabularies(project);
  const clickableRe =
    typeof project.clickablePattern === "string" && project.clickablePattern
      ? new RegExp(project.clickablePattern, "i")
      : null;
  const deriveDesignFromBindings = vocab.designStatus === "bindings";

  /** @type {Map<string, string>} */
  const boardTitleByKey = new Map();
  /** @type {ReturnType<typeof screensOf>} */
  const designScreens = [];
  const seenScreenCode = new Set();
  for (const canvas of checked.canvases) {
    for (const board of canvas.boards) {
      boardTitleByKey.set(`${canvas.id}/${board.file}`, board.title);
      if (board.path && !board.image && fs.existsSync(board.path)) {
        for (const sc of screensOf(
          canvas,
          board,
          fs.readFileSync(board.path, "utf8"),
        )) {
          if (!seenScreenCode.has(sc.code)) {
            seenScreenCode.add(sc.code);
            designScreens.push(sc);
          }
        }
      }
    }
  }
  const designCatalogue = buildDesignCatalogue({
    projectBoards: Array.isArray(plan.boards) ? plan.boards : [],
    canvases: checked.canvases.map((canvas) => ({
      id: canvas.id,
      title: canvas.title || canvas.id,
      kind: canvas.kind || "dc",
      boards: canvas.boards.map((board) => ({
        file: board.file,
        title: board.title || board.file,
        live: !!board.live,
      })),
    })),
    designScreens,
    projectScreens:
      plan.screens && typeof plan.screens === "object"
        ? plan.screens
        : undefined,
    slug,
  });
  const resolveFeatureSources = createFeatureSourceResolver({
    boards: designCatalogue.boards,
    screens: designCatalogue.screens,
    sourceAliases:
      project.sourceAliases && typeof project.sourceAliases === "object"
        ? project.sourceAliases
        : undefined,
    sourcePatterns: Array.isArray(project.sourcePatterns)
      ? project.sourcePatterns
      : undefined,
    docs: plan.docs && typeof plan.docs === "object" ? plan.docs : undefined,
  });

  /** @type {Record<string, Array<Record<string, unknown>>>} */
  const bindingsByFeature = Object.create(null);
  /** @type {Record<string, Record<string, unknown>>} */
  const variantsByFeature = Object.create(null);
  /** @type {Record<string, Array<Record<string, unknown>>>} */
  const ideasByFeature = Object.create(null);
  /** @type {Record<string, Record<string, unknown>>} */
  const appEvidenceByFeature = Object.create(null);
  /** @type {Record<string, Array<Record<string, unknown>>>} */
  const docEvidenceByFeature = Object.create(null);
  /** @type {Record<string, { links?: Array<{ to: string, kind: string }> }>} */
  const linksByFeature = Object.create(null);

  for (const [id, idea] of Object.entries(pmIdeas)) {
    if (!idea || idea.deleted || typeof idea.f !== "string") continue;
    if (!own(ideasByFeature, idea.f)) ideasByFeature[idea.f] = [];
    ideasByFeature[idea.f].push({
      id,
      featureId: idea.f,
      kind: idea.kind || "idea",
      text: String(idea.text || ""),
      done: !!idea.done,
      by: idea.by ?? null,
      createdAt: idea.created || idea.at || null,
    });
  }

  /** @type {Array<{ id: string, [key: string]: any }>} */
  const planDecisions = Array.isArray(plan.decisions) ? plan.decisions : [];
  /** @type {Array<{ id: string, [key: string]: any }>} */
  const planConflicts = Array.isArray(plan.conflicts) ? plan.conflicts : [];
  /** @type {Array<{ id: string, [key: string]: any }>} */
  const planSuggestions = Array.isArray(plan.suggestions)
    ? plan.suggestions
    : [];
  /** @type {Array<Record<string, any>>} */
  const planFlows = Array.isArray(plan.flows) ? plan.flows : [];
  const planScreens = /** @type {Record<string, any>} */ (plan.screens || {});

  const seenFeatureIds = new Set(checked.features.map((feature) => feature.id));

  const features = checked.features.map((feature) => {
    const pmFeat = own(pmFeatures, feature.id) || {};
    const bindings = own(checked.bindings, feature.id) || [];
    const walkthroughSteps = new Set(
      bindings
        .filter((item) => typeof item.step === "number")
        .map((item) => item.step),
    ).size;
    const listedStatus = feature.status || "none";
    const resolvedDesign = resolveFeatureDesignStatus({
      listedStatus,
      clickableNote: Boolean(
        listedStatus === "drawn" &&
          clickableRe &&
          clickableRe.test(feature.note || ""),
      ),
      deriveFromBindings: deriveDesignFromBindings,
      bindingFacts: {
        steps: walkthroughSteps,
        bound: bindings.length,
        liveBound: Boolean(
          deriveDesignFromBindings &&
            walkthroughSteps > 0 &&
            hasLiveBinding(bindings, checked.canvases),
        ),
      },
      statusOrder: vocab.statusOrder,
      gapFromNotes: false,
      hasNote: Boolean(feature.note),
    });
    const designStatus = resolvedDesign.status;

    // App evidence & verdict precedence: when plan/app.json (or layout 1-2 app-verdicts.json)
    // exists, it is authoritative (including cleared verdicts reverting to appEntry.auto);
    // otherwise fall back to any verdict embedded in log/app.json. One whose code has changed counts for nothing and is
    // told as out of date.
    const appEntry = own(appMap, feature.id);
    const entryVerdict =
      appEntry && typeof appEntry === "object"
        ? appEntry.verdict ||
          (appEntry.v && typeof appEntry.v === "object"
            ? {
                state: appEntry.v.s,
                note: appEntry.v.n,
                files: appEntry.v.f,
              }
            : undefined)
        : undefined;
    const rawAutoState =
      appEntry && typeof appEntry === "object"
        ? appEntry.auto ||
          appEntry.a ||
          appEntry.state ||
          appEntry.s ||
          appEntry.status ||
          ""
        : "";
    const saved = answers(feature.id, String(rawAutoState));
    const activeVerdict = hasVerdictsFile ? saved.verdict : entryVerdict;
    const outOfDate =
      saved.earlier && saved.standing?.why
        ? `${elsewhere(saved.earlier) || `out of date (${WHY_TEXT[saved.standing.why]})`}: ${saved.earlier.note || `it said "${saved.earlier.state}"`}`
        : undefined;
    const resolvedAppState = activeVerdict?.state
      ? activeVerdict.state === "in"
        ? rawAutoState === "ui"
          ? "ui"
          : "code"
        : String(activeVerdict.state)
      : appEntry && typeof appEntry === "object"
        ? String(
            hasVerdictsFile
              ? appEntry.auto ||
                  appEntry.a ||
                  appEntry.state ||
                  appEntry.s ||
                  appEntry.status ||
                  "none"
              : appEntry.state ||
                  appEntry.s ||
                  appEntry.status ||
                  appEntry.auto ||
                  appEntry.a ||
                  "none",
          )
        : appMap
          ? "none"
          : "";

    if (
      (appEntry && typeof appEntry === "object") ||
      activeVerdict ||
      outOfDate ||
      appMap
    ) {
      const matchExamples = Array.isArray(appEntry?.examples)
        ? appEntry.examples
        : Array.isArray(appEntry?.hits)
          ? appEntry.hits
              .slice(0, 4)
              .map(
                (/** @type {any} */ hit) =>
                  `${hit.path || ""}${hit.line ? ":" + hit.line : ""}`,
              )
              .filter(Boolean)
          : Array.isArray(appEntry?.h)
            ? appEntry.h
                .slice(0, 4)
                .map((/** @type {any} */ hit) =>
                  Array.isArray(hit)
                    ? `${hit[1]}${hit[2] ? ":" + hit[2] : ""}`
                    : String(hit),
                )
            : [];
      const cited = activeVerdict && (saved.standing || activeVerdict).files;
      const verdictFiles = Array.isArray(cited) ? cited.slice(0, 4) : [];
      appEvidenceByFeature[feature.id] = {
        status: resolvedAppState || "none",
        screens: Array.isArray(appEntry?.screens)
          ? appEntry.screens
          : Array.isArray(appEntry?.w)
            ? appEntry.w
            : [],
        examples: matchExamples.length ? matchExamples : verdictFiles,
        verdictNote: outOfDate || activeVerdict?.note || undefined,
      };
    }

    const rawSourcePhase = String(feature.phase || "-");
    const placedByApp = Boolean(
      appPhase &&
        rawSourcePhase === "-" &&
        isAppFeaturePresent(resolvedAppState),
    );
    const sourcePhase = placedByApp ? appPhase : rawSourcePhase;
    const effectivePhase =
      pmFeat.phase != null && pmFeat.phase !== ""
        ? String(pmFeat.phase)
        : sourcePhase;
    const priority = typeof pmFeat.priority === "string" ? pmFeat.priority : "";

    bindingsByFeature[feature.id] = bindings.map((item) => ({
      canvas: item.canvas,
      board: item.board,
      boardTitle:
        boardTitleByKey.get(`${item.canvas}/${item.board}`) || item.board,
      tag: item.tag,
      label: item.label || "",
      step: item.step,
      ...(item.variant ? { variant: item.variant } : {}),
    }));

    const variantGroup = own(variants.groups, feature.id);
    const pmVar = own(pmVariants, feature.id);
    let featNeedsVariant = false;
    if (variantGroup && variantGroup.variants.length) {
      const choice = resolveVariantChoice(pmVar, variantGroup.chosen);
      featNeedsVariant = needsVariant("feature", variantGroup.variants, choice);
      variantsByFeature[feature.id] = {
        variants: variantGroup.variants.map((variant) => ({
          name: variant.name,
          title: variant.title,
          boards: [...variant.boards],
          state: variantState(choice, variant.name) || "open",
        })),
        choice: {
          ...(choice.chosen ? { chosen: choice.chosen } : {}),
          ...(choice.rejected.length ? { rejected: [...choice.rejected] } : {}),
          ...(choice.why ? { why: choice.why } : {}),
        },
      };
    }

    if (Array.isArray(pmFeat.links) && pmFeat.links.length) {
      linksByFeature[feature.id] = {
        links: pmFeat.links
          .filter(
            (/** @type {any} */ link) =>
              link && typeof link.to === "string" && link.to,
          )
          .map((/** @type {any} */ link) => ({
            to: link.to,
            kind: typeof link.kind === "string" ? link.kind : "related",
          })),
      };
    }

    const evidEntry = own(
      evidData?.byFeature || evidData?.by || evidData?.features,
      feature.id,
    );
    if (evidEntry && typeof evidEntry === "object") {
      /** @type {Array<Record<string, unknown>>} */
      const docs = [];
      for (const hit of evidEntry.docs || evidEntry.d || []) {
        if (Array.isArray(hit)) {
          docs.push({
            source: `${hit[0]}:${hit[1]}`,
            kind: "doc",
            excerpt: hit[2],
          });
        } else if (hit && typeof hit === "object") {
          docs.push({
            source: `${hit.path || hit.file || ""}${hit.line ? ":" + hit.line : ""}`,
            kind: "doc",
            excerpt: hit.text || hit.excerpt || "",
          });
        }
      }
      for (const hit of evidEntry.code || evidEntry.c || []) {
        if (Array.isArray(hit)) {
          docs.push({
            source: `${hit[0]}:${hit[1]}`,
            kind: hit[2] ? "test" : "code",
          });
        } else if (hit && typeof hit === "object") {
          docs.push({
            source: `${hit.path || hit.file || ""}${hit.line ? ":" + hit.line : ""}`,
            kind: hit.test ? "test" : "code",
          });
        }
      }
      for (const hit of evidEntry.boards || evidEntry.b || []) {
        if (Array.isArray(hit)) {
          const canvasId = String(hit[0] || "");
          const boardFile = String(hit[1] || "");
          docs.push({
            source: `${canvasId}/${boardFile}`,
            kind: "board",
            board: boardFile,
            label: boardTitleByKey.get(`${canvasId}/${boardFile}`) || boardFile,
          });
        } else if (hit && typeof hit === "object") {
          const canvasId = String(hit.canvas || "");
          const boardFile = String(hit.file || hit.board || "");
          docs.push({
            source: `${canvasId}/${boardFile}`,
            kind: "board",
            board: boardFile,
            label: boardTitleByKey.get(`${canvasId}/${boardFile}`) || boardFile,
          });
        }
      }
      if (docs.length) docEvidenceByFeature[feature.id] = docs;
    }

    const featDecisions = planDecisions.filter(
      (item) =>
        Array.isArray(item.features) && item.features.includes(feature.id),
    );
    const featConflicts = planConflicts.filter(
      (item) =>
        Array.isArray(item.features) && item.features.includes(feature.id),
    );
    const featImproveSuggestions = planSuggestions.filter(
      (item) =>
        item.kind === "improve" &&
        Array.isArray(item.features) &&
        item.features.includes(feature.id),
    );

    const baseExcluded = isExcluded(
      {
        id: feature.id,
        kind: "feature",
        phase: String(feature.phase || "-"),
        retired: !!feature.retired,
      },
      { phase: effectivePhase, priority },
      vocab.priorityByKey,
    );
    const excluded = isAssessmentExcluded(baseExcluded, resolvedAppState);

    const assessmentFacts = {
      excluded,
      phase: effectivePhase,
      openCount: countOpenAssessmentItems(
        featDecisions.concat(featConflicts),
        pmDecisions,
      ),
      needsVariant: featNeedsVariant,
      pendingSuggestions: countPendingAssessmentSuggestions(
        featImproveSuggestions,
        pmSuggestions,
      ),
      inApp: isAppFeaturePresent(resolvedAppState),
      standing: designStanding(bindings, checked.canvases),
    };
    const assessableRow = {
      kind: "feature",
      status: designStatus,
      quality: !!feature.quality,
    };
    const rawBlockers = blockersOf(assessableRow, {
      ...assessmentFacts,
      priority,
      built: isBuilt(resolvedAppState),
      unconfirmed: resolvedAppState === "code" && !activeVerdict,
      hasPlatforms: vocab.platforms.length > 0,
      fullyChecked: allPlatformsWork(
        vocab.platforms,
        own(checksByFeature, feature.id) || {},
      ),
    });
    const blockers = rawBlockers || [];
    const condition = conditionOf(
      assessableRow,
      assessmentFacts,
      typeof pmFeat.cond === "string" ? pmFeat.cond : undefined,
      ALLOWED_CONDITIONS,
    );
    const approvalOutdated = isApprovalOutdated({
      savedCondition: typeof pmFeat.cond === "string" ? pmFeat.cond : undefined,
      approvedAt:
        pmFeat.approvedAt === null || typeof pmFeat.approvedAt === "string"
          ? pmFeat.approvedAt
          : undefined,
      recordAt: typeof pmFeat.at === "string" ? pmFeat.at : undefined,
      latestDesignChangeAt: latestFeatureDesignChangeAt(
        feature.id,
        newsEntries,
      ),
      hasDrift: driftedFeatures.has(feature.id),
      syncedAt,
    });

    const sourceBoardIds = [
      ...new Set(
        resolveFeatureSources(feature.src || "")
          .filter(
            (/** @type {any} */ hit) =>
              "board" in hit && typeof hit.board === "string",
          )
          .map((/** @type {any} */ hit) => hit.board),
      ),
    ];

    return {
      id: feature.id,
      kind: "feature",
      name: feature.name,
      area: feature.area || "",
      description: feature.desc || "",
      phase: effectivePhase,
      sourcePhase:
        sourcePhase !== "-"
          ? sourcePhase
          : feature.phase
            ? String(feature.phase)
            : undefined,
      inferred: !!feature.inferred || placedByApp,
      priority,
      designStatus,
      designNote: feature.note || undefined,
      condition,
      ...(approvalOutdated ? { approvalOutdated: true } : {}),
      source: feature.src || undefined,
      boundCount: bindings.length,
      walkthroughSteps,
      boardIds: [
        ...new Set([
          ...bindings.map((b) => `${b.canvas}:${b.board}`),
          ...sourceBoardIds,
        ]),
      ],
      sourceBoardIds,
      ready: !excluded && rawBlockers !== null && blockers.length === 0,
      excluded: excluded || undefined,
      blockers,
      confirmed: !!pmFeat.confirmed,
      pmNote: typeof pmFeat.note === "string" ? pmFeat.note : undefined,
    };
  });

  // Include suggested additions (`kind: "add"`) not yet folded into features.json
  // and deduplicated against existing feature IDs, the id the fold would give, and names.
  const featureNames = new Set(checked.features.map((feature) => feature.name));
  for (const suggestion of planSuggestions) {
    if (suggestion.kind !== "add") continue;
    const suggestionId = typeof suggestion.id === "string" ? suggestion.id : "";
    if (
      !suggestionId ||
      seenFeatureIds.has(suggestionId) ||
      seenFeatureIds.has(additionId(suggestion)) ||
      featureNames.has(suggestion.title)
    ) {
      continue;
    }
    seenFeatureIds.add(suggestionId);
    features.push({
      id: suggestionId,
      kind: "add",
      name: suggestion.title || suggestionId,
      area: suggestion.area || "",
      description: suggestion.proposal || suggestion.problem || "",
      phase:
        suggestion.phase != null && suggestion.phase !== ""
          ? String(suggestion.phase)
          : "-",
      sourcePhase:
        suggestion.phase != null && suggestion.phase !== ""
          ? String(suggestion.phase)
          : undefined,
      inferred: false,
      priority: "",
      designStatus: "none",
      designNote: undefined,
      condition: "experimental",
      source: suggestion.proposedBy
        ? `Proposed by ${suggestion.proposedBy}`
        : "Suggestion",
      boundCount: 0,
      walkthroughSteps: 0,
      boardIds: [],
      sourceBoardIds: [],
      ready: false,
      excluded: undefined,
      blockers: [],
      confirmed: false,
      pmNote: undefined,
    });
  }

  const tasks = Object.entries(pmTasks)
    .filter(([, record]) => record && typeof record.instruction === "string")
    .map(([id, record]) => ({
      id: record.id || id,
      featureIds: Array.isArray(record.featureIds) ? record.featureIds : [],
      instruction: record.instruction,
      status: record.status || "pending",
      assignee: record.assignee,
      result: record.result,
      error: record.error,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }));

  return {
    project: {
      name: project.name || "",
      summary: project.summary || undefined,
      rules: Array.isArray(project.rules) ? project.rules : [],
      currentPhase: vocab.currentPhase || undefined,
      phases: vocab.phases.map((phase) => ({
        key: String(phase.k),
        title: phase.t || String(phase.k),
        summary: phase.s || undefined,
      })),
      priorities: vocab.priorities
        .filter((item) => item.k)
        .map((item) => ({
          key: String(item.k),
          label: item.t || String(item.k),
        })),
      statuses: vocab.statuses.map((item) => ({
        key: String(item.k),
        label: item.t || String(item.k),
      })),
    },
    features,
    canvases: checked.canvases.map((canvas) => ({
      id: canvas.id,
      title: canvas.title || canvas.id,
      boards: canvas.boards.map((board) => ({
        file: board.file,
        title: board.title || board.file,
      })),
    })),
    boards: designCatalogue.boards.map((board) => ({
      id: board.id,
      title: board.title,
      canvas: board.canvas ?? undefined,
      files: board.files ? [...board.files] : undefined,
      tier: board.tier || undefined,
    })),
    bindingsByFeature,
    variantsByFeature,
    appEvidenceByFeature,
    docEvidenceByFeature,
    flows: planFlows.map((flow) => {
      const saved = own(pmFlows, flow.id);
      return {
        id: flow.id,
        title: flow.title || flow.id,
        persona: flow.persona || undefined,
        goal: flow.goal || undefined,
        status: saved?.status || undefined,
        note: saved?.note || undefined,
        steps: (Array.isArray(flow.steps) ? flow.steps : []).map(
          (/** @type {any} */ step, /** @type {number} */ index) => {
            const screenRef =
              typeof step.screen === "string"
                ? own(planScreens, step.screen)
                : undefined;
            const board = Array.isArray(screenRef)
              ? screenRef[0]
              : screenRef?.board;
            const screenName = Array.isArray(screenRef)
              ? screenRef[1]
              : screenRef?.label;
            return {
              n: index + 1,
              title: step.title || "",
              does: step.does || undefined,
              features: Array.isArray(step.features) ? step.features : [],
              screen: step.screen || undefined,
              screenName: screenName || undefined,
              board: board || undefined,
              gap: step.gap || undefined,
            };
          },
        ),
      };
    }),
    decisions: planDecisions.map((decision) => {
      const saved = own(pmDecisions, decision.id);
      return {
        id: decision.id,
        question: decision.question || "",
        assumption: decision.assumption || undefined,
        why: decision.why || undefined,
        features: Array.isArray(decision.features)
          ? [...decision.features]
          : [],
        status: settledStatus(saved?.status, decision.outcome) || "open",
        decision: saved?.text || decision.answer || undefined,
        note: saved?.note || undefined,
      };
    }),
    conflicts: planConflicts.map((conflict) => {
      const saved = own(pmDecisions, conflict.id);
      return {
        id: conflict.id,
        title: conflict.title || "",
        quote: conflict.quote || undefined,
        where: conflict.where || undefined,
        resolution: conflict.resolution || undefined,
        decision: saved?.text || undefined,
        dependsOnDecision: conflict.decision || undefined,
        suggestionId: conflict.suggestion || undefined,
        features: Array.isArray(conflict.features)
          ? [...conflict.features]
          : [],
        status: settledStatus(saved?.status, conflict.outcome) || "open",
        note: saved?.note || undefined,
      };
    }),
    suggestions: planSuggestions.map((suggestion) => {
      const saved = own(pmSuggestions, suggestion.id);
      return {
        id: suggestion.id,
        kind: suggestion.kind || "improve",
        title: suggestion.title || "",
        area: suggestion.area || undefined,
        phase:
          suggestion.phase != null && suggestion.phase !== ""
            ? String(suggestion.phase)
            : undefined,
        features: Array.isArray(suggestion.features)
          ? [...suggestion.features]
          : [],
        problem: suggestion.problem || undefined,
        proposal: suggestion.proposal || undefined,
        status: settledStatus(saved?.status, suggestion.outcome),
        taskId: suggestion.taskId || undefined,
        proposedBy: suggestion.proposedBy || undefined,
      };
    }),
    linksByFeature,
    ideasByFeature,
    tasks,
  };
}

/**
 * List metadata for every registered read-only query tool.
 */
export function listAgentQueryTools() {
  return listQueryTools();
}

/**
 * Execute a named read-only product query tool against a project config.
 * @param {WorkspaceConfig} cfg
 * @param {string} toolName
 * @param {Record<string, unknown>} [input]
 * @param {{ pmFile?: string }} [options]
 */
export function runAgentQuery(cfg, toolName, input = {}, options = {}) {
  const snapshot = buildProjectQuerySnapshot(cfg, options);
  const result = executeProductQuery(snapshot, toolName, input);
  const code = readCode(cfg);
  if (!code) return result;
  const { branch, commit, changed = false } = code;
  return { ...result, code: { branch, commit, changed } };
}

/**
 * @param {WorkspaceConfig} cfg
 * @returns {string}
 */
function suggestionsPath(cfg) {
  if (!cfg.plan) {
    throw new Error(
      "project config has no plan directory (migrate to layout 3 first)",
    );
  }
  return path.join(rel(cfg, cfg.plan), "suggestions.json");
}

/**
 * Validate and stage (or write) an additive agent proposal in plan/suggestions.json.
 * Never mutates product/features.json, decisions/snapshot.json, or designs.
 * @param {WorkspaceConfig} cfg
 * @param {{
 *   id?: string,
 *   kind: string,
 *   title: string,
 *   area?: string,
 *   phase?: string | number,
 *   features?: string[],
 *   problem?: string,
 *   proposal?: string,
 *   taskId?: string,
 *   proposedBy?: string,
 *   createdAt?: string,
 *   decisionId?: string,
 *   relation?: { from: string, to: string, kind: string },
 *   changes?: Record<string, unknown>,
 * }} input
 * @param {{ write?: boolean }} [options]
 */
export function proposeChange(cfg, input, { write = false } = {}) {
  const kind = trimText(input.kind);
  if (!PROPOSAL_KINDS.includes(kind)) {
    throw new Error(
      `invalid proposal kind "${kind}" (expected one of: ${PROPOSAL_KINDS.join(", ")})`,
    );
  }
  const title = trimText(input.title);
  if (!title) throw new Error("proposal requires --title");

  const knownFeatures = loadFeatures(cfg);
  const knownFeatureIds = knownFeatures.map((feature) => feature.id);
  const knownSet = new Set(knownFeatureIds);

  /** @param {string} id @param {string} label */
  const assertKnownFeature = (id, label) => {
    if (!knownSet.has(id)) {
      const hint = closest(id, knownFeatureIds);
      throw new Error(
        `unknown ${label} "${id}"${hint ? ` (did you mean "${hint}"?)` : ""}`,
      );
    }
  };

  /** @type {string[]} */
  const featureList = [
    ...new Set(
      (input.features || []).map((item) => String(item).trim()).filter(Boolean),
    ),
  ];

  let relation;
  if (kind === "relationship") {
    const from = trimText(input.relation?.from);
    const to = trimText(input.relation?.to);
    const relKind = trimText(input.relation?.kind);
    if (!from || !to || !relKind) {
      throw new Error(
        "relationship proposals require --from <feature>, --to <feature>, and --relation <kind>",
      );
    }
    if (from === to) {
      throw new Error("relationship proposal cannot link a feature to itself");
    }
    assertKnownFeature(from, "source feature");
    assertKnownFeature(to, "target feature");
    relation = { from, to, kind: relKind };
    if (!featureList.includes(from)) featureList.push(from);
    if (!featureList.includes(to)) featureList.push(to);
  }

  for (const id of featureList) {
    assertKnownFeature(id, "feature");
  }

  if (kind === "feature-change" && !featureList.length) {
    throw new Error(
      "feature-change proposals require at least one --feature <id>",
    );
  }

  const decisionId = trimText(input.decisionId);
  const plan = /** @type {Record<string, any>} */ (loadPlan(cfg) || {});
  if (decisionId) {
    const knownDecisions = [
      ...(Array.isArray(plan.decisions) ? plan.decisions : []),
      ...(Array.isArray(plan.conflicts) ? plan.conflicts : []),
    ]
      .map((/** @type {any} */ d) => d?.id)
      .filter((/** @type {any} */ d) => typeof d === "string");
    if (!knownDecisions.includes(decisionId)) {
      const hint = closest(decisionId, knownDecisions);
      throw new Error(
        `unknown decision "${decisionId}"${hint ? ` (did you mean "${hint}"?)` : ""}`,
      );
    }
  }

  const file = suggestionsPath(cfg);
  /** @type {Array<Record<string, unknown>>} */
  const existing = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : [];
  if (!Array.isArray(existing)) {
    throw new Error(`${file} must contain a JSON array`);
  }

  const id =
    trimText(input.id) ||
    slug(`${kind}-${title}`) ||
    `proposal-${existing.length + 1}`;
  if (existing.some((item) => item && item.id === id)) {
    throw new Error(`proposal "${id}" already exists in plan/suggestions.json`);
  }

  const area = trimText(input.area);
  const phase =
    typeof input.phase === "number"
      ? input.phase
      : trimText(input.phase) || undefined;
  const problem = trimText(input.problem);
  const proposal = trimText(input.proposal);
  const taskId = trimText(input.taskId);
  const proposedBy = trimText(input.proposedBy) || "agent";
  const createdAt = trimText(input.createdAt) || new Date().toISOString();

  /** @type {Record<string, unknown>} */
  const record = {
    id,
    kind,
    title,
    ...(area ? { area } : {}),
    ...(phase !== undefined ? { phase } : {}),
    ...(featureList.length ? { features: featureList } : {}),
    ...(problem ? { problem } : {}),
    ...(proposal ? { proposal } : {}),
    ...(taskId ? { taskId } : {}),
    proposedBy,
    createdAt,
    ...(decisionId ? { decisionId } : {}),
    ...(relation ? { relation } : {}),
    ...(input.changes && Object.keys(input.changes).length
      ? { changes: input.changes }
      : {}),
  };

  const next = [...existing, record];
  const schema = schemaOf("suggestions");
  if (!schema) throw new Error("missing suggestions.schema.json");
  const problems = validate(schema, next, "suggestions");
  if (problems.length) {
    throw new Error(`invalid proposal: ${problems.join("; ")}`);
  }

  if (write) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next, null, 1) + "\n");
  }

  return {
    written: !!write,
    file,
    proposal: record,
    totalProposals: next.length,
  };
}

/**
 * Validate and construct a structured pmTasks result record for human-reviewed handoff.
 * Never mutates PM decisions, features.json, or designs directly.
 * @param {WorkspaceConfig} cfg
 * @param {{
 *   taskId: string,
 *   status: string,
 *   summary?: string,
 *   details?: string,
 *   proposalIds?: string[],
 *   error?: string,
 *   assignee?: string,
 *   by?: string,
 *   now?: string,
 * }} input
 * @param {{ pmFile?: string, out?: string }} [options]
 */
export function buildTaskResultRecord(cfg, input, { pmFile, out } = {}) {
  const taskId = trimText(input.taskId);
  if (!taskId) throw new Error("task-result requires --task <task-id>");

  const status = trimText(input.status);
  if (!REPORTABLE_TASK_STATUSES.includes(status)) {
    throw new Error(
      `invalid task status "${status}" (expected one of: ${REPORTABLE_TASK_STATUSES.join(", ")})`,
    );
  }

  const summary = trimText(input.summary);
  const details = trimText(input.details);
  const errorText = trimText(input.error);
  const assignee = trimText(input.assignee);
  const by = trimText(input.by) || assignee || "agent";
  const proposalIds = [
    ...new Set(
      (input.proposalIds || [])
        .map((item) => String(item).trim())
        .filter(Boolean),
    ),
  ];

  if (status === "completed" && !summary && !details) {
    throw new Error("completed task results require --summary or --details");
  }
  if (status === "failed" && !errorText && !summary) {
    throw new Error("failed task results require --error or --summary");
  }

  if (proposalIds.length) {
    const plan = /** @type {Record<string, any>} */ (loadPlan(cfg) || {});
    const knownProposals = new Set(
      (Array.isArray(plan.suggestions) ? plan.suggestions : []).map(
        (/** @type {any} */ item) => item?.id,
      ),
    );
    for (const proposalId of proposalIds) {
      if (!knownProposals.has(proposalId)) {
        throw new Error(
          `unknown proposal "${proposalId}" in plan/suggestions.json`,
        );
      }
    }
  }

  const pm = loadPmSnapshot(cfg, pmFile);
  const existingTask = own(pm.pmTasks, taskId);
  if (existingTask && typeof existingTask.status === "string") {
    const allowed = own(ALLOWED_TASK_TRANSITIONS, existingTask.status) || [];
    if (!allowed.includes(status)) {
      throw new Error(
        `invalid task transition for "${taskId}": "${existingTask.status}" → "${status}"`,
      );
    }
  }

  const timestamp = trimText(input.now) || new Date().toISOString();
  const hasResult = Boolean(summary || details || proposalIds.length);
  /** @type {Record<string, unknown>} */
  const result = {
    ...(summary ? { summary } : {}),
    ...(details ? { details } : {}),
    ...(proposalIds.length ? { proposalIds } : {}),
  };

  /** @type {Record<string, unknown>} */
  const patch = {
    id: taskId,
    status,
    ...(assignee ? { assignee } : {}),
    ...(hasResult ? { result } : {}),
    ...(errorText ? { error: errorText } : {}),
    updatedAt: timestamp,
    by,
    at: timestamp,
  };

  /** @type {Record<string, unknown>} */
  const record = existingTask ? { ...existingTask, ...patch } : patch;

  const pmSchema = /** @type {{ definitions?: Record<string, any> } | null} */ (
    schemaOf("pm-documents")
  );
  const taskSchema = pmSchema?.definitions?.pmTasks;
  if (!taskSchema)
    throw new Error("missing pmTasks definition in pm-documents.schema.json");
  const problems = validate(taskSchema, record, "pmTasks");
  if (problems.length) {
    throw new Error(`invalid pmTasks record: ${problems.join("; ")}`);
  }

  const payload = {
    collection: "pmTasks",
    id: taskId,
    previousStatus: existingTask?.status || null,
    record,
    patch,
  };

  if (out) {
    const outPath = path.resolve(out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");
  }

  return payload;
}
