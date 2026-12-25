import {
  createPageQueryToolsFromExecutors,
  type createQueryExecutors,
  type QueryCoreHelpers,
} from "../../../../../packages/core/src/queries/runtime";
import { settledStatus } from "../../../../../packages/core/src/decisions/decision-review";
import type {
  PageQueryTool,
  ProductQuerySnapshot,
  QueryAppEvidence,
  QueryBindingRecord,
  QueryBoardSummary,
  QueryDocEvidence,
  QueryIdeaRecord,
  QueryVariantChoice,
  QueryVariantRecord,
} from "../../../../../packages/core/src/queries/types";

export interface PanelQueryCore extends QueryCoreHelpers {
  createQueryExecutors?: typeof createQueryExecutors;
}

function own<T>(
  record: Readonly<Record<string, T>> | undefined | null,
  key: string,
): T | undefined {
  return record && Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export interface PanelQuerySourceFeature {
  id: string;
  kind?: string;
  name: string;
  area?: string;
  desc?: string;
  phase?: string | number;
  inf?: boolean;
  status?: string;
  pnote?: string;
  src?: string;
  srcs?: readonly { board?: string }[];
  bound?: number;
  steps?: number;
  boardIds?: readonly string[];
}

export interface PanelEvidenceEntry {
  d?: readonly (readonly [string, number | string, string])[];
  c?: readonly (readonly [string, number | string, (boolean | number)?])[];
  b?: readonly (readonly [string, string])[];
}

export interface PanelQuerySourceInput {
  project: { name?: string; summary?: string };
  rules: readonly string[];
  currentPhase?: string;
  phases: readonly { k: string; t: string; s?: string }[];
  priorities: readonly { k: string; t: string }[];
  statuses: readonly { k: string; t: string }[];
  features: readonly PanelQuerySourceFeature[];
  canvases: readonly {
    id: string;
    title?: string;
    boards?: readonly { file: string; title?: string; tier?: string }[];
  }[];
  boards?: readonly QueryBoardSummary[];
  bindings: Readonly<
    Record<
      string,
      readonly {
        canvas: string;
        board: string;
        tag?: string;
        label?: string;
        step?: number | null;
        variant?: string;
      }[]
    >
  >;
  evidence?: Readonly<Record<string, PanelEvidenceEntry | undefined>>;
  flows: readonly {
    id: string;
    title: string;
    persona?: string;
    goal?: string;
    summary?: string;
    steps?: readonly {
      n: number;
      title: string;
      does?: string;
      features?: readonly string[];
      state?: string;
      screen?: string;
      screenName?: string;
      board?: string;
      gap?: string;
    }[];
  }[];
  decisions: readonly {
    outcome?: string;
    answer?: string;
    id: string;
    question: string;
    assumption?: string;
    why?: string;
    features?: readonly string[];
  }[];
  conflicts: readonly {
    outcome?: string;
    id: string;
    title: string;
    quote?: string;
    where?: string;
    resolution?: string;
    decision?: string;
    suggestion?: string;
    features?: readonly string[];
  }[];
  suggestions: readonly {
    outcome?: string;
    id: string;
    kind?: string;
    title: string;
    area?: string;
    phase?: string | number;
    features?: readonly string[];
    problem?: string;
    proposal?: string;
    taskId?: string;
    proposedBy?: string;
  }[];
  pm: {
    feat: Readonly<
      Record<
        string,
        | {
            note?: string;
            confirmed?: boolean;
            links?: readonly { to: string; kind: string }[];
          }
        | undefined
      >
    >;
    dec: Readonly<
      Record<
        string,
        { status?: string; text?: string; note?: string } | undefined
      >
    >;
    sugg: Readonly<Record<string, { status?: string } | undefined>>;
    flow: Readonly<
      Record<string, { status?: string; note?: string } | undefined>
    >;
    task: Readonly<
      Record<
        string,
        | {
            id?: string;
            featureIds?: readonly string[];
            instruction?: string;
            status?: string;
            assignee?: string;
            result?: {
              summary?: string;
              details?: string;
              proposalIds?: readonly string[];
            };
            error?: string;
            createdAt?: string;
            updatedAt?: string;
          }
        | undefined
      >
    >;
  };
  core?: PanelQueryCore;
  helpers: {
    effectivePhase(
      feature: PanelQuerySourceFeature,
    ): string | number | undefined;
    priority(feature: PanelQuerySourceFeature): string;
    condition(feature: PanelQuerySourceFeature): string;
    approvalOutdated?(feature: PanelQuerySourceFeature): boolean;
    /** Matches FMCore.blockersOf: null when feature is excluded/retired/removed/suggested. */
    blockers(feature: PanelQuerySourceFeature): readonly string[] | null;
    ideas(featureId: string): readonly {
      id: string;
      kind: string;
      text: string;
      done?: boolean;
      by?: string | null;
      created?: string | null;
      at?: string | null;
    }[];
    variants(featureId: string): readonly QueryVariantRecord[];
    variantChoice(featureId: string): {
      chosen?: string;
      rejected?: readonly string[];
      why?: string;
    };
    appEvidence?(feature: PanelQuerySourceFeature): QueryAppEvidence | null;
    boardTitle?(canvasId: string, boardFile: string): string;
  };
}

function projectEvidence(
  entry: PanelEvidenceEntry | undefined,
  boardTitle?: (canvasId: string, boardFile: string) => string,
): QueryDocEvidence[] {
  if (!entry) return [];
  const out: QueryDocEvidence[] = [];
  for (const hit of entry.d || []) {
    out.push({
      source: `${hit[0]}:${hit[1]}`,
      kind: "doc",
      excerpt: hit[2],
    });
  }
  for (const hit of entry.c || []) {
    out.push({
      source: `${hit[0]}:${hit[1]}`,
      kind: hit[2] ? "test" : "code",
    });
  }
  for (const hit of entry.b || []) {
    out.push({
      source: `${hit[0]}/${hit[1]}`,
      kind: "board",
      board: hit[1],
      label: boardTitle ? boardTitle(hit[0], hit[1]) : hit[1],
    });
  }
  return out;
}

/** Build a canonical read-only query snapshot from live panel state without duplicating domain rules. */
export function buildPanelQuerySnapshot(
  source: PanelQuerySourceInput,
): ProductQuerySnapshot {
  const bindingsByFeature: Record<string, QueryBindingRecord[]> =
    Object.create(null);
  const variantsByFeature: Record<
    string,
    {
      variants: readonly QueryVariantRecord[];
      choice?: QueryVariantChoice | undefined;
    }
  > = Object.create(null);
  const ideasByFeature: Record<string, QueryIdeaRecord[]> = Object.create(null);
  const appEvidenceByFeature: Record<string, QueryAppEvidence | undefined> =
    Object.create(null);
  const docEvidenceByFeature: Record<string, QueryDocEvidence[]> =
    Object.create(null);

  const features = source.features.map((feature) => {
    const pmFeature = own(source.pm.feat, feature.id) || {};
    const rawBlockers = source.helpers.blockers(feature);
    const isAdd = feature.kind === "add";
    const excluded = rawBlockers === null && !isAdd;
    const blockers = rawBlockers ? [...rawBlockers] : [];
    const rawPhase = source.helpers.effectivePhase(feature);

    bindingsByFeature[feature.id] = (
      own(source.bindings, feature.id) || []
    ).map((b) => ({
      canvas: b.canvas,
      board: b.board,
      boardTitle: source.helpers.boardTitle?.(b.canvas, b.board),
      tag: b.tag,
      label: b.label || "",
      step: b.step,
      variant: b.variant,
    }));

    const variants = source.helpers.variants(feature.id);
    if (variants.length) {
      const choice = source.helpers.variantChoice(feature.id);
      variantsByFeature[feature.id] = {
        variants: variants.map((variant) => ({
          name: variant.name,
          title: variant.title,
          boards: [...variant.boards],
          state: variant.state,
        })),
        choice: choice
          ? {
              ...(choice.chosen !== undefined ? { chosen: choice.chosen } : {}),
              ...(choice.rejected ? { rejected: [...choice.rejected] } : {}),
              ...(choice.why !== undefined ? { why: choice.why } : {}),
            }
          : undefined,
      };
    }

    const ideas = source.helpers.ideas(feature.id);
    if (ideas.length) {
      ideasByFeature[feature.id] = ideas.map((idea) => ({
        id: idea.id,
        featureId: feature.id,
        kind: idea.kind,
        text: idea.text,
        done: !!idea.done,
        by: idea.by ?? null,
        createdAt: idea.created || idea.at || null,
      }));
    }

    const appEvidence = source.helpers.appEvidence?.(feature);
    if (appEvidence) {
      appEvidenceByFeature[feature.id] = {
        status: appEvidence.status,
        screens: [...appEvidence.screens],
        examples: [...appEvidence.examples],
        verdictNote: appEvidence.verdictNote,
        checkedCount: appEvidence.checkedCount,
      };
    }

    const docEvidence = projectEvidence(
      own(source.evidence, feature.id),
      source.helpers.boardTitle,
    );
    if (docEvidence.length) docEvidenceByFeature[feature.id] = docEvidence;

    return {
      id: feature.id,
      kind: feature.kind || "feature",
      name: feature.name,
      area: feature.area || "",
      description: feature.desc || "",
      phase: rawPhase == null ? "" : String(rawPhase),
      sourcePhase:
        feature.phase != null && feature.phase !== ""
          ? String(feature.phase)
          : undefined,
      inferred: !!feature.inf,
      priority: source.helpers.priority(feature) || "",
      designStatus: feature.status || "none",
      designNote: feature.pnote,
      condition: source.helpers.condition(feature),
      approvalOutdated: source.helpers.approvalOutdated?.(feature) || undefined,
      source: feature.src,
      boundCount: feature.bound || 0,
      walkthroughSteps: feature.steps || 0,
      boardIds: [...(feature.boardIds || [])],
      sourceBoardIds: Array.isArray(feature.srcs)
        ? [
            ...new Set(
              feature.srcs
                .map((entry) =>
                  typeof entry?.board === "string" ? entry.board : "",
                )
                .filter(Boolean),
            ),
          ]
        : undefined,
      ready: !excluded && !isAdd && blockers.length === 0,
      excluded: excluded || undefined,
      blockers,
      confirmed: !!pmFeature.confirmed,
      pmNote: pmFeature.note,
    };
  });

  const tasks = Object.entries(source.pm.task || {})
    .filter(([, record]) => !!record && typeof record.instruction === "string")
    .map(([id, record]) => ({
      id: record!.id || id,
      featureIds: Array.isArray(record!.featureIds)
        ? [...record!.featureIds]
        : [],
      instruction: record!.instruction || "",
      status: record!.status || "pending",
      assignee: record!.assignee,
      result: record!.result
        ? {
            summary: record!.result.summary,
            details: record!.result.details,
            proposalIds: record!.result.proposalIds
              ? [...record!.result.proposalIds]
              : undefined,
          }
        : undefined,
      error: record!.error,
      createdAt: record!.createdAt,
      updatedAt: record!.updatedAt,
    }));

  const linksByFeature: Record<
    string,
    { links?: readonly { to: string; kind: string }[] }
  > = Object.create(null);
  for (const [id, entry] of Object.entries(source.pm.feat || {})) {
    if (entry?.links) {
      linksByFeature[id] = {
        links: entry.links.map((link) => ({ to: link.to, kind: link.kind })),
      };
    }
  }

  return {
    project: {
      name: source.project.name || "",
      summary: source.project.summary,
      rules: [...source.rules],
      currentPhase: source.currentPhase,
      phases: source.phases.map((p) => ({
        key: p.k,
        title: p.t,
        summary: p.s,
      })),
      priorities: source.priorities.map((p) => ({ key: p.k, label: p.t })),
      statuses: source.statuses.map((s) => ({ key: s.k, label: s.t })),
    },
    features,
    canvases: source.canvases.map((c) => ({
      id: c.id,
      title: c.title || c.id,
      boards: (c.boards || []).map((b) => ({
        file: b.file,
        title: b.title || b.file,
        tier: b.tier,
      })),
    })),
    boards: source.boards
      ? source.boards.map((b) => ({
          id: b.id,
          title: b.title,
          canvas: b.canvas ?? undefined,
          files: b.files ? [...b.files] : undefined,
          tier: b.tier,
        }))
      : undefined,
    bindingsByFeature,
    variantsByFeature,
    appEvidenceByFeature,
    docEvidenceByFeature,
    flows: source.flows.map((flow) => {
      const saved = own(source.pm.flow, flow.id);
      return {
        id: flow.id,
        title: flow.title,
        persona: flow.persona,
        goal: flow.goal,
        summary: flow.summary,
        status: saved?.status,
        note: saved?.note,
        steps: (flow.steps || []).map((step) => ({
          n: step.n,
          title: step.title,
          does: step.does,
          features: [...(step.features || [])],
          state: step.state,
          screen: step.screen,
          screenName: step.screenName,
          board: step.board,
          gap: step.gap,
        })),
      };
    }),
    decisions: source.decisions.map((d) => {
      const saved = own(source.pm.dec, d.id);
      return {
        id: d.id,
        question: d.question,
        assumption: d.assumption,
        why: d.why,
        features: [...(d.features || [])],
        status: settledStatus(saved?.status, d.outcome) || "open",
        decision: saved?.text ?? d.answer,
        note: saved?.note,
      };
    }),
    conflicts: source.conflicts.map((c) => {
      const saved = own(source.pm.dec, c.id);
      return {
        id: c.id,
        title: c.title,
        quote: c.quote,
        where: c.where,
        resolution: c.resolution,
        decision: saved?.text,
        dependsOnDecision: c.decision,
        suggestionId: c.suggestion,
        features: [...(c.features || [])],
        status: settledStatus(saved?.status, c.outcome) || "open",
        note: saved?.note,
      };
    }),
    suggestions: source.suggestions.map((s) => {
      const saved = own(source.pm.sugg, s.id);
      return {
        id: s.id,
        kind: s.kind || "improve",
        title: s.title,
        area: s.area,
        phase: s.phase !== undefined ? String(s.phase) : undefined,
        features: [...(s.features || [])],
        problem: s.problem,
        proposal: s.proposal,
        status: settledStatus(saved?.status, s.outcome),
        taskId: s.taskId,
        proposedBy: s.proposedBy,
      };
    }),
    linksByFeature,
    ideasByFeature,
    tasks,
  };
}

/** Expose the shared read-only query registry as page tools for `PM.sample` via `FMCore`. */
export function createPanelQueryTools(
  getSource: () => PanelQuerySourceInput,
  core?: PanelQueryCore,
): PageQueryTool[] {
  let activeSource: PanelQuerySourceInput | undefined;
  return createPageQueryToolsFromExecutors(
    () => {
      activeSource = getSource();
      return buildPanelQuerySnapshot(activeSource);
    },
    () => {
      const source = activeSource;
      activeSource = undefined;
      const globalCore = (globalThis as { FMCore?: PanelQueryCore }).FMCore;
      const resolved = core || source?.core || globalCore;
      const factory =
        resolved?.createQueryExecutors || globalCore?.createQueryExecutors;
      if (!resolved || !factory) {
        throw new Error(
          "FMCore query helpers are required for panel query tools.",
        );
      }
      return factory(resolved);
    },
  );
}
