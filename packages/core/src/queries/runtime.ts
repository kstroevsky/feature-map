import type { featureConnections } from "../graph/feature-connections";
import type { decisionGroups, screenGroups } from "../graph/relationships";
import type { matchesRow, SearchRow } from "../features/feature-filter";
import {
  MAX_QUERY_TOOL_NAME_LENGTH,
  QUERY_TOOL_NAME_PATTERN,
  type PageQueryTool,
  type ProductQuerySnapshot,
  type QueryAgentTaskRecord,
  type QueryAppEvidence,
  type QueryFeatureRecord,
  type QuerySchemaProperty,
  type QueryToolDefinition,
  type QueryToolSchema,
} from "./types";

export interface QueryCoreHelpers {
  featureConnections: typeof featureConnections;
  decisionGroups: typeof decisionGroups;
  screenGroups: typeof screenGroups;
  matchesRow: typeof matchesRow;
}

const DEFAULT_SEARCH_LIMIT = 50;
const MAX_SEARCH_LIMIT = 200;

function own<T>(
  record: Readonly<Record<string, T>> | undefined | null,
  key: string,
): T | undefined {
  return record && Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function compact<T extends Record<string, unknown>>(
  record: T,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function readString(
  input: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const value = input[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
}

function readBoolean(
  input: Readonly<Record<string, unknown>>,
  key: string,
): boolean | undefined {
  return typeof input[key] === "boolean" ? (input[key] as boolean) : undefined;
}

function readLimit(input: Readonly<Record<string, unknown>>): number {
  const raw = input.limit;
  if (typeof raw !== "number" || !Number.isFinite(raw))
    return DEFAULT_SEARCH_LIMIT;
  return Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.floor(raw)));
}

function findFeature(
  snapshot: ProductQuerySnapshot,
  featureId: string,
): QueryFeatureRecord | undefined {
  const exact = snapshot.features.find((feature) => feature.id === featureId);
  if (exact) return exact;
  const lower = featureId.toLowerCase();
  return snapshot.features.find(
    (feature) =>
      feature.id.toLowerCase() === lower ||
      feature.name.toLowerCase() === lower,
  );
}

function closestFeatureIds(
  snapshot: ProductQuerySnapshot,
  query: string,
): string[] {
  const needle = query.toLowerCase();
  const tokens = needle.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return snapshot.features
    .map((feature) => {
      const idLower = feature.id.toLowerCase();
      const nameLower = feature.name.toLowerCase();
      let score =
        idLower.includes(needle) || nameLower.includes(needle) ? 3 : 0;
      for (const token of tokens) {
        if (idLower.includes(token)) score += 2;
        else if (nameLower.includes(token)) score += 1;
      }
      return { id: feature.id, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 5)
    .map((entry) => entry.id);
}

function unknownFeatureError(
  snapshot: ProductQuerySnapshot,
  featureId: string,
  extra?: Record<string, unknown>,
) {
  return {
    ok: true,
    found: false,
    featureId,
    error: `Unknown feature "${featureId}".`,
    suggestions: closestFeatureIds(snapshot, featureId),
    ...extra,
  };
}

function resolveFeatureOrError(
  snapshot: ProductQuerySnapshot,
  input: Readonly<Record<string, unknown>>,
):
  | { feature: QueryFeatureRecord; error?: undefined }
  | { feature?: undefined; error: Record<string, unknown> } {
  const featureId = readString(input, "featureId");
  if (!featureId) {
    return {
      error: { ok: false, found: false, error: "featureId is required." },
    };
  }
  const feature = findFeature(snapshot, featureId);
  if (!feature) return { error: unknownFeatureError(snapshot, featureId) };
  return { feature };
}

function pick<T extends object>(
  item: T,
  keys: string,
  nonEmpty = "",
  arrays = "",
): Record<string, unknown> {
  const src = item as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of keys ? keys.split(" ") : [])
    if (src[k] !== undefined) out[k] = src[k];
  for (const k of nonEmpty ? nonEmpty.split(" ") : [])
    if (src[k]) out[k] = src[k];
  for (const k of arrays ? arrays.split(" ") : [])
    if (Array.isArray(src[k])) out[k] = [...(src[k] as unknown[])];
  return out;
}

const cloneFeatureSummary = (feature: QueryFeatureRecord) => ({
  ...pick(
    feature,
    "id name area description phase inferred priority designStatus boundCount walkthroughSteps confirmed",
    "sourcePhase designNote condition approvalOutdated excluded pmNote",
  ),
  kind: feature.kind || "feature",
  ready: !feature.excluded && feature.ready,
  blockers: Array.isArray(feature.blockers) ? [...feature.blockers] : [],
});

const cloneVariants = (snapshot: ProductQuerySnapshot, featureId: string) => {
  const info = own(snapshot.variantsByFeature, featureId);
  if (!info) return { options: [] };
  return compact({
    options: info.variants.map((v) =>
      pick(v, "name title state", "", "boards"),
    ),
    choice: info.choice
      ? pick(info.choice, "", "chosen why", "rejected")
      : undefined,
  });
};

const cloneAppEvidence = (appEvidence: QueryAppEvidence | undefined) =>
  appEvidence
    ? compact({
        status: appEvidence.status,
        screens: [...appEvidence.screens],
        examples: [...appEvidence.examples],
        verdictNote: appEvidence.verdictNote ?? undefined,
        checkedCount: appEvidence.checkedCount ?? undefined,
      })
    : undefined;

const tasksForFeature = (
  tasks: readonly QueryAgentTaskRecord[] | undefined,
  featureId: string,
) =>
  (tasks || [])
    .filter((task) => task.featureIds.includes(featureId))
    .map((task) =>
      compact({
        ...pick(
          task,
          "id instruction status",
          "assignee error createdAt updatedAt",
          "featureIds",
        ),
        result: task.result
          ? pick(task.result, "", "summary details", "proposalIds")
          : undefined,
      }),
    )
    .sort((a, b) =>
      String(b.updatedAt || b.createdAt || "").localeCompare(
        String(a.updatedAt || a.createdAt || ""),
      ),
    );

const cloneDecision = (item: ProductQuerySnapshot["decisions"][number]) =>
  pick(item, "id question status", "assumption why decision note", "features");

const cloneConflict = (item: ProductQuerySnapshot["conflicts"][number]) =>
  pick(
    item,
    "id title status",
    "quote where resolution decision dependsOnDecision suggestionId note",
    "features",
  );

const cloneSuggestion = (item: ProductQuerySnapshot["suggestions"][number]) =>
  pick(
    item,
    "id kind title status",
    "area phase problem proposal taskId proposedBy",
    "features",
  );

const cloneBinding = (
  item: NonNullable<ProductQuerySnapshot["bindingsByFeature"][string]>[number],
) => pick(item, "canvas board label step", "boardTitle tag variant");

const cloneDocEvidence = (
  item: NonNullable<
    NonNullable<ProductQuerySnapshot["docEvidenceByFeature"]>[string]
  >[number],
) => pick(item, "source kind excerpt board label");

const cloneIdea = (
  item: NonNullable<
    NonNullable<ProductQuerySnapshot["ideasByFeature"]>[string]
  >[number],
) => pick(item, "id featureId kind text done by createdAt");

/** Build the 7 read-only query executors using caller-supplied pure core helpers. */
export function createQueryExecutors(core: QueryCoreHelpers) {
  const queryProjectContext = (
    snapshot: ProductQuerySnapshot,
  ): Record<string, unknown> => {
    const realFeatures = snapshot.features.filter(
      (feature) => feature.kind !== "add",
    );
    const byArea = new Map<
      string,
      { total: number; bound: number; ready: number }
    >();
    const byPhase = new Map<string, { total: number; ready: number }>();

    let boundFeatures = 0;
    let walkthroughFeatures = 0;
    let readyFeatures = 0;
    for (const feature of realFeatures) {
      const isReady = !feature.excluded && feature.ready;
      if (feature.boundCount > 0) boundFeatures += 1;
      if (feature.walkthroughSteps > 0) walkthroughFeatures += 1;
      if (isReady) readyFeatures += 1;
      const areaStats = byArea.get(feature.area) || {
        total: 0,
        bound: 0,
        ready: 0,
      };
      areaStats.total += 1;
      if (feature.boundCount > 0) areaStats.bound += 1;
      if (isReady) areaStats.ready += 1;
      byArea.set(feature.area, areaStats);

      const phaseStats = byPhase.get(feature.phase) || { total: 0, ready: 0 };
      phaseStats.total += 1;
      if (isReady) phaseStats.ready += 1;
      byPhase.set(feature.phase, phaseStats);
    }

    const tasks = snapshot.tasks || [];
    return {
      project: compact({
        name: snapshot.project.name,
        summary: snapshot.project.summary || undefined,
        rules: [...snapshot.project.rules],
        currentPhase: snapshot.project.currentPhase || undefined,
        phases: snapshot.project.phases.map((phase) =>
          compact({
            key: phase.key,
            title: phase.title,
            summary: phase.summary || undefined,
            featureCount: byPhase.get(phase.key)?.total || 0,
            readyCount: byPhase.get(phase.key)?.ready || 0,
          }),
        ),
        priorities: snapshot.project.priorities
          ? snapshot.project.priorities.map((item) => ({
              key: item.key,
              label: item.label,
            }))
          : undefined,
        statuses: snapshot.project.statuses
          ? snapshot.project.statuses.map((item) => ({
              key: item.key,
              label: item.label,
            }))
          : undefined,
      }),
      totals: {
        features: realFeatures.length,
        boundFeatures,
        walkthroughFeatures,
        readyFeatures,
        areas: byArea.size,
        boards: snapshot.canvases.reduce(
          (sum, canvas) => sum + canvas.boards.length,
          0,
        ),
        flows: snapshot.flows.length,
        decisions: snapshot.decisions.length,
        openDecisions: snapshot.decisions.filter(
          (decision) => !decision.status || decision.status === "open",
        ).length,
        conflicts: snapshot.conflicts.length,
        suggestions: snapshot.suggestions.length,
        pendingSuggestions: snapshot.suggestions.filter(
          (suggestion) => !suggestion.status,
        ).length,
        tasks: tasks.length,
        activeTasks: tasks.filter((task) =>
          ["pending", "accepted", "running"].includes(task.status),
        ).length,
      },
      areas: [...byArea.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([name, counts]) => ({ name, ...counts })),
    };
  };

  const queryFeature = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const resolved = resolveFeatureOrError(snapshot, input);
    if (resolved.error) return resolved.error;
    const feature = resolved.feature;
    const docEvidence = (
      own(snapshot.docEvidenceByFeature, feature.id) || []
    ).map(cloneDocEvidence);

    return compact({
      ok: true,
      found: true,
      feature: cloneFeatureSummary(feature),
      bindings: (own(snapshot.bindingsByFeature, feature.id) || []).map(
        cloneBinding,
      ),
      variants: cloneVariants(snapshot, feature.id),
      flows: snapshot.flows
        .filter((flow) =>
          flow.steps.some((step) => step.features.includes(feature.id)),
        )
        .map((flow) =>
          compact({
            id: flow.id,
            title: flow.title,
            persona: flow.persona || undefined,
            goal: flow.goal || undefined,
            status: flow.status || undefined,
            steps: flow.steps
              .filter((step) => step.features.includes(feature.id))
              .map((step) =>
                compact({
                  n: step.n,
                  title: step.title,
                  does: step.does || undefined,
                  state: step.state,
                }),
              ),
          }),
        ),
      decisions: snapshot.decisions
        .filter((item) => item.features.includes(feature.id))
        .map(cloneDecision),
      conflicts: snapshot.conflicts
        .filter((item) => item.features.includes(feature.id))
        .map(cloneConflict),
      suggestions: snapshot.suggestions
        .filter((item) => item.features.includes(feature.id))
        .map(cloneSuggestion),
      ideas: (own(snapshot.ideasByFeature, feature.id) || []).map(cloneIdea),
      tasks: tasksForFeature(snapshot.tasks, feature.id),
      appEvidence: cloneAppEvidence(
        own(snapshot.appEvidenceByFeature, feature.id),
      ),
      docEvidence: docEvidence.length ? docEvidence : undefined,
    });
  };

  const querySearchFeatures = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const lower = (key: string) => readString(input, key)?.toLowerCase();
    const query = lower("query") || "";
    const area = lower("area");
    const phase = lower("phase");
    const priority = lower("priority");
    const status = lower("status");
    const ready = readBoolean(input, "ready");
    const includeSuggestions =
      readBoolean(input, "includeSuggestions") ?? false;
    const limit = readLimit(input);
    const same = (want: string | undefined, actual: unknown) =>
      !want || String(actual ?? "").toLowerCase() === want;

    const matched = snapshot.features.filter((feature) => {
      const searchRow: SearchRow = {
        id: feature.id,
        kind: feature.kind || "feature",
        name: feature.name,
        desc: feature.description,
        area: feature.area,
        src: feature.source || "",
        pnote: feature.designNote || "",
        boardIds: [...feature.boardIds],
      };
      const isReady = !feature.excluded && feature.ready;
      return (
        core.matchesRow(searchRow, [], {
          includeSuggestions,
          selected: {},
          source: "",
          onlyIds: null,
          query,
          note: feature.pmNote || "",
        }) &&
        same(area, feature.area) &&
        same(phase, feature.phase) &&
        same(priority, feature.priority) &&
        same(status, feature.designStatus) &&
        (ready === undefined || isReady === ready)
      );
    });

    return {
      ok: true,
      total: matched.length,
      returned: Math.min(matched.length, limit),
      features: matched.slice(0, limit).map(cloneFeatureSummary),
    };
  };

  const queryRelationships = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const resolved = resolveFeatureOrError(snapshot, input);
    if (resolved.error) return resolved.error;
    const feature = resolved.feature;

    const featureMap = new Map(
      snapshot.features.map((item) => [item.id, item]),
    );
    const isFeature = (id: string) => {
      const entry = featureMap.get(id);
      return !!entry && entry.kind !== "add";
    };

    const bindingsMap = Object.create(null) as Record<
      string,
      Array<{ canvas: string; board: string }>
    >;
    for (const [id, items] of Object.entries(snapshot.bindingsByFeature)) {
      bindingsMap[id] = items.map((item) => ({
        canvas: item.canvas,
        board: item.board,
      }));
    }

    const linksMap = Object.create(null) as Record<
      string,
      { links: Array<{ to: string; kind: string }> }
    >;
    for (const [id, entry] of Object.entries(snapshot.linksByFeature)) {
      linksMap[id] = { links: entry?.links ? [...entry.links] : [] };
    }

    const realFeatures = snapshot.features.filter(
      (item) => item.kind !== "add",
    );
    const toIdTitle = <T extends { id: string; features: readonly string[] }>(
      items: readonly T[],
    ) => items.map((item) => ({ ...item, features: [...item.features] }));
    const connections = core.featureConnections({
      featureId: feature.id,
      flows: snapshot.flows.map((flow) => ({
        id: flow.id,
        title: flow.title,
        steps: flow.steps.map((step) => ({
          n: step.n,
          features: [...step.features],
        })),
      })),
      decisionGroups: core.decisionGroups(
        toIdTitle(snapshot.decisions),
        toIdTitle(snapshot.conflicts),
        toIdTitle(snapshot.suggestions),
        isFeature,
      ),
      screenGroups: core.screenGroups(
        realFeatures,
        bindingsMap,
        snapshot.canvases.map((canvas) => ({
          id: canvas.id,
          boards: canvas.boards.map((board) => ({
            file: board.file,
            title: board.title,
          })),
        })),
      ),
      features: realFeatures,
      linksByFeature: linksMap,
      isFeature,
    });

    const relatedIds = new Set<string>();
    for (const connection of connections) {
      if (connection.layer === "links")
        relatedIds.add(connection.otherFeatureId);
      else connection.relatedFeatureIds.forEach((id) => relatedIds.add(id));
    }

    return {
      ok: true,
      found: true,
      feature: { id: feature.id, name: feature.name, area: feature.area },
      connections: connections.map((connection) => {
        if (connection.layer === "flows") {
          return {
            layer: "flows",
            flowId: connection.flowId,
            title: connection.title,
            stepNumbers: [...connection.stepNumbers],
            totalSteps: connection.totalSteps,
            relatedFeatureIds: [...connection.relatedFeatureIds],
          };
        }
        if (connection.layer === "decisions") {
          return {
            layer: "decisions",
            id: connection.group.id,
            kind: connection.group.kind,
            title: connection.group.t,
            relatedFeatureIds: [...connection.relatedFeatureIds],
          };
        }
        if (connection.layer === "screens") {
          return {
            layer: "screens",
            canvas: connection.group.canvas,
            board: connection.group.board,
            title: connection.group.t,
            relatedFeatureIds: [...connection.relatedFeatureIds],
          };
        }
        return {
          layer: "links",
          direction: connection.direction,
          kind: connection.kind,
          otherFeatureId: connection.otherFeatureId,
        };
      }),
      relatedFeatures: [...relatedIds]
        .sort()
        .map((id) => featureMap.get(id))
        .filter((item): item is QueryFeatureRecord => !!item)
        .map((item) => ({
          id: item.id,
          name: item.name,
          area: item.area,
          phase: item.phase,
          designStatus: item.designStatus,
        })),
    };
  };

  const queryUserFlows = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const flowId = readString(input, "flowId");
    const featureId = readString(input, "featureId");
    let targetFeatureId: string | undefined;
    if (featureId) {
      const feature = findFeature(snapshot, featureId);
      if (!feature) {
        return unknownFeatureError(snapshot, featureId, {
          total: 0,
          flows: [],
        });
      }
      targetFeatureId = feature.id;
    }

    const byFlow = flowId
      ? snapshot.flows.filter((flow) => flow.id === flowId)
      : snapshot.flows;

    if (flowId && !byFlow.length) {
      return {
        ok: true,
        found: false,
        flowId,
        error: `Unknown user flow "${flowId}".`,
        total: 0,
        flows: [],
      };
    }

    const filtered = targetFeatureId
      ? byFlow.filter((flow) =>
          flow.steps.some((step) => step.features.includes(targetFeatureId)),
        )
      : byFlow;

    return {
      ok: true,
      found: true,
      total: filtered.length,
      flows: filtered.map((flow) => ({
        ...pick(flow, "id title", "persona goal summary status note"),
        steps: flow.steps.map((step) =>
          pick(
            step,
            "n title",
            "does state screen screenName board gap",
            "features",
          ),
        ),
      })),
    };
  };

  const queryDecisions = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const featureId = readString(input, "featureId");
    const statusFilter = readString(input, "status")?.toLowerCase();
    const kindFilter = readString(input, "kind")?.toLowerCase();
    let targetFeatureId: string | undefined;
    if (featureId) {
      const feature = findFeature(snapshot, featureId);
      if (!feature) {
        return {
          ok: true,
          found: false,
          featureId,
          error: `Unknown feature "${featureId}".`,
          closestFeatures: closestFeatureIds(snapshot, featureId),
          totals: { decisions: 0, conflicts: 0, suggestions: 0 },
          decisions: [],
          conflicts: [],
          suggestions: [],
        };
      }
      targetFeatureId = feature.id;
    }

    const pick = <T extends { features: readonly string[]; status: string }>(
      items: readonly T[],
      kindName: string,
      cloneItem: (item: T) => Record<string, unknown>,
    ) =>
      !kindFilter || kindFilter === "all" || kindFilter === kindName
        ? items
            .filter((item) => {
              if (targetFeatureId && !item.features.includes(targetFeatureId))
                return false;
              if (!statusFilter) return true;
              const normalizedStatus = (item.status || "").toLowerCase();
              if (kindName === "suggestion" && statusFilter === "untriaged") {
                return !normalizedStatus || normalizedStatus === "untriaged";
              }
              return normalizedStatus === statusFilter;
            })
            .map(cloneItem)
        : [];

    const decisions = pick(snapshot.decisions, "decision", cloneDecision);
    const conflicts = pick(snapshot.conflicts, "conflict", cloneConflict);
    const suggestions = pick(
      snapshot.suggestions,
      "suggestion",
      cloneSuggestion,
    );

    return {
      ok: true,
      found: true,
      totals: {
        decisions: decisions.length,
        conflicts: conflicts.length,
        suggestions: suggestions.length,
      },
      decisions,
      conflicts,
      suggestions,
    };
  };

  const queryDesignEvidence = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const resolved = resolveFeatureOrError(snapshot, input);
    if (resolved.error) return resolved.error;
    const feature = resolved.feature;

    const bindings = (own(snapshot.bindingsByFeature, feature.id) || []).map(
      cloneBinding,
    );
    const boardLookup = new Map<string, Record<string, unknown>>();
    const canvasesByFile = new Map<string, string[]>();
    for (const canvas of snapshot.canvases) {
      for (const board of canvas.boards) {
        boardLookup.set(
          `${canvas.id}\n${board.file}`,
          compact({
            canvas: canvas.id,
            board: board.file,
            title: board.title,
            tier: board.tier || undefined,
          }),
        );
        const list = canvasesByFile.get(board.file) || [];
        list.push(canvas.id);
        canvasesByFile.set(board.file, list);
      }
    }

    const seen = new Set<string>();
    const seenFileCanvases = new Set<string>();
    const boards: Record<string, unknown>[] = [];
    const addBoard = (key: string, entry: Record<string, unknown>) => {
      if (seen.has(key)) return;
      seen.add(key);
      if (typeof entry.board === "string" && typeof entry.canvas === "string") {
        seenFileCanvases.add(entry.canvas);
      }
      boards.push(entry);
    };

    for (const b of bindings) {
      const key = `${b.canvas}\n${b.board}`;
      addBoard(
        key,
        boardLookup.get(key) || {
          canvas: b.canvas,
          board: b.board,
          title: b.boardTitle || b.board,
        },
      );
    }

    const projectBoards = new Map(
      (snapshot.boards || []).map((board) => [board.id, board]),
    );
    const canvasOnlyRefs: Array<
      NonNullable<ProductQuerySnapshot["boards"]>[number]
    > = [];
    for (const ref of feature.sourceBoardIds ?? feature.boardIds ?? []) {
      const b = projectBoards.get(ref);
      if (b) {
        const files = b.files || [];
        if (files.length) {
          for (const file of files) {
            const m = canvasesByFile.get(file) || [];
            const cid = b.canvas || (m.length === 1 ? m[0] : "");
            const key = cid ? `${cid}\n${file}` : `file:${b.id}\n${file}`;
            addBoard(
              key,
              (cid && boardLookup.get(key)) ||
                compact({
                  id: b.id,
                  canvas: cid || undefined,
                  board: file,
                  title: b.title,
                  tier: b.tier || undefined,
                }),
            );
          }
        } else {
          canvasOnlyRefs.push(b);
        }
        continue;
      }
      const sep = ref.indexOf(":") > 0 ? ref.indexOf(":") : ref.indexOf("/");
      if (sep > 0) {
        const key = `${ref.slice(0, sep)}\n${ref.slice(sep + 1)}`;
        const looked = boardLookup.get(key);
        if (looked) addBoard(key, looked);
      }
    }
    for (const b of canvasOnlyRefs) {
      if (!b.canvas || !seenFileCanvases.has(b.canvas)) {
        addBoard(
          `board:${b.id}`,
          compact({
            id: b.id,
            canvas: b.canvas || undefined,
            title: b.title,
            tier: b.tier || undefined,
          }),
        );
      }
    }

    return compact({
      ok: true,
      found: true,
      feature: compact({
        id: feature.id,
        name: feature.name,
        area: feature.area,
        designStatus: feature.designStatus,
        designNote: feature.designNote || undefined,
        boundCount: feature.boundCount,
        walkthroughSteps: feature.walkthroughSteps,
      }),
      boards,
      bindings,
      walkthrough: bindings
        .filter((binding) => typeof binding.step === "number")
        .sort((a, b) => Number(a.step || 0) - Number(b.step || 0)),
      variants: cloneVariants(snapshot, feature.id),
      appEvidence: cloneAppEvidence(
        own(snapshot.appEvidenceByFeature, feature.id),
      ),
      docEvidence: (own(snapshot.docEvidenceByFeature, feature.id) || []).map(
        cloneDocEvidence,
      ),
    });
  };

  return {
    queryProjectContext,
    queryFeature,
    querySearchFeatures,
    queryRelationships,
    queryUserFlows,
    queryDecisions,
    queryDesignEvidence,
  };
}

export function cloneQueryToolSchema(schema: QueryToolSchema): QueryToolSchema {
  const properties: Record<string, QuerySchemaProperty> = {};
  for (const [key, prop] of Object.entries(schema.properties)) {
    properties[key] = {
      ...prop,
      ...(prop.enum ? { enum: [...prop.enum] } : {}),
      ...(prop.items ? { items: { ...prop.items } } : {}),
    };
  }
  return {
    ...schema,
    properties,
    ...(schema.required ? { required: [...schema.required] } : {}),
  };
}

function freezeSchema(schema: QueryToolSchema): QueryToolSchema {
  for (const prop of Object.values(schema.properties)) {
    if (prop.enum) Object.freeze(prop.enum);
    if (prop.items) Object.freeze(prop.items);
    Object.freeze(prop);
  }
  Object.freeze(schema.properties);
  if (schema.required) Object.freeze(schema.required);
  return Object.freeze(schema);
}

function objectSchema(
  properties: Readonly<Record<string, QuerySchemaProperty>>,
  required?: readonly string[],
): QueryToolSchema {
  return freezeSchema({
    type: "object",
    properties,
    ...(required?.length ? { required } : {}),
    additionalProperties: false,
  });
}

const featureIdSchema = /* @__PURE__ */ objectSchema(
  { featureId: { type: "string", description: "Feature ID or exact name." } },
  ["featureId"],
);

/** Assert a tool name satisfies the Claude API pattern and optional MCP prefix budget. */
export function assertValidQueryToolName(
  name: string,
  mcpServerName?: string,
): void {
  const target = mcpServerName ? `mcp__${mcpServerName}__${name}` : name;
  if (
    !QUERY_TOOL_NAME_PATTERN.test(name) ||
    !QUERY_TOOL_NAME_PATTERN.test(target) ||
    target.length > MAX_QUERY_TOOL_NAME_LENGTH
  ) {
    throw new Error(
      `Invalid query tool name "${target}": must match ${QUERY_TOOL_NAME_PATTERN} (max ${MAX_QUERY_TOOL_NAME_LENGTH} chars)`,
    );
  }
}

const str = (description: string, enumVals?: readonly string[]) =>
  ({
    type: "string",
    description,
    ...(enumVals ? { enum: enumVals } : {}),
  }) as QuerySchemaProperty;
const bool = (description: string): QuerySchemaProperty => ({
  type: "boolean",
  description,
});

const TOOL_SPECS: readonly [
  QueryToolDefinition["name"],
  string,
  string,
  () => QueryToolSchema,
  keyof ReturnType<typeof createQueryExecutors>,
][] = [
  [
    "get_project_context",
    "context",
    "Product overview, rules, phases, areas, and totals.",
    () => objectSchema({}),
    "queryProjectContext",
  ],
  [
    "get_feature",
    "context",
    "Full feature context: plan, blockers, flows, decisions, suggestions, notes, tasks, evidence.",
    () => featureIdSchema,
    "queryFeature",
  ],
  [
    "search_features",
    "search",
    "Search features by text, area, phase, priority, status, or readiness.",
    () =>
      objectSchema({
        query: str("Search query."),
        area: str("Area name."),
        phase: str("Phase key."),
        priority: str("Priority key."),
        status: str("Design status key."),
        ready: bool("Readiness filter."),
        includeSuggestions: bool("Include suggested additions."),
        limit: { type: "number", description: "Max results (1-200)." },
      }),
    "querySearchFeatures",
  ],
  [
    "get_relationships",
    "relations",
    "Feature relationships across flows, decisions, screens, and links.",
    () => featureIdSchema,
    "queryRelationships",
  ],
  [
    "get_user_flows",
    "flows",
    "User flows and steps, filtered by flow or feature.",
    () =>
      objectSchema({
        flowId: str("Flow ID."),
        featureId: str("Feature ID."),
      }),
    "queryUserFlows",
  ],
  [
    "get_decisions",
    "decisions",
    "Decisions, conflicts, and suggestions with status.",
    () =>
      objectSchema({
        featureId: str("Feature ID."),
        kind: str("Kind filter.", [
          "all",
          "decision",
          "conflict",
          "suggestion",
        ]),
        status: str("Status filter."),
      }),
    "queryDecisions",
  ],
  [
    "get_design_evidence",
    "evidence",
    "Design bindings, walkthroughs, boards, variants, app and doc evidence.",
    () => featureIdSchema,
    "queryDesignEvidence",
  ],
];

export type QueryExecutors = ReturnType<typeof createQueryExecutors>;

/** Build frozen query tool definitions from a caller-provided executor provider (keeps runtime tree-shakeable). */
export function createQueryToolDefinitionsFromExecutors(
  getExecutors: () => QueryExecutors,
): readonly QueryToolDefinition[] {
  return Object.freeze(
    TOOL_SPECS.map(([name, cliCommand, description, makeSchema, method]) => {
      assertValidQueryToolName(name, "feature_map");
      const inputSchema = makeSchema();
      const definition: QueryToolDefinition = {
        name,
        cliCommand,
        description,
        readOnly: true as const,
        inputSchema,
        execute: (
          snapshot: ProductQuerySnapshot,
          rawInput?: Readonly<Record<string, unknown>>,
        ) => {
          const normalized = normalizeQueryInput(rawInput);
          if (!normalized) {
            return {
              ok: false,
              error: `Invalid "${name}" input: expected object.`,
            };
          }
          return (
            validateQueryInput(definition, normalized) ||
            getExecutors()[method](snapshot, normalized)
          );
        },
      };
      return Object.freeze(definition);
    }),
  );
}

/** Build frozen query tool definitions bound to caller-provided (or lazily resolved) core helpers. */
export function createQueryToolDefinitions(
  coreOrGetter: QueryCoreHelpers | (() => QueryCoreHelpers),
): readonly QueryToolDefinition[] {
  const getExecutors =
    typeof coreOrGetter === "function"
      ? () => createQueryExecutors(coreOrGetter())
      : (() => {
          const bound = createQueryExecutors(coreOrGetter);
          return () => bound;
        })();
  return createQueryToolDefinitionsFromExecutors(getExecutors);
}

export function normalizeQueryInput(
  input: unknown,
): Record<string, unknown> | null {
  if (input === undefined) return {};
  if (input === null || typeof input !== "object" || Array.isArray(input))
    return null;
  return input as Record<string, unknown>;
}

/** Validate normalized tool arguments strictly against the tool's advertised JSON schema. */
export function validateQueryInput(
  definition: QueryToolDefinition,
  input: Readonly<Record<string, unknown>>,
): Record<string, unknown> | null {
  const { properties, required } = definition.inputSchema;
  const bad = (msg: string) => ({
    ok: false,
    error: `Invalid "${definition.name}" input: ${msg}`,
  });
  for (const key of Object.keys(input)) {
    if (!Object.prototype.hasOwnProperty.call(properties, key))
      return bad(`unknown "${key}".`);
    const value = input[key];
    if (value === undefined) continue;
    const prop = properties[key]!;
    if (
      prop.type === "array"
        ? !Array.isArray(value) ||
          !value.every((entry) => typeof entry === "string")
        : typeof value !== prop.type ||
          (prop.type === "number" && !Number.isFinite(value))
    ) {
      return bad(`"${key}" must be ${prop.type}.`);
    }
    if (prop.type === "string" && !(value as string).trim().length) {
      return key === "featureId" && required?.includes("featureId")
        ? { ok: false, found: false, error: "featureId is required." }
        : bad(`"${key}" cannot be blank.`);
    }
    if (
      prop.enum &&
      !prop.enum.includes((value as string).trim().toLowerCase())
    ) {
      return bad(`"${key}" must be one of ${prop.enum.join(", ")}.`);
    }
  }
  for (const req of required || []) {
    const value = input[req];
    if (typeof value !== "string" || !value.trim().length) {
      return {
        ok: false,
        ...(req === "featureId" ? { found: false } : {}),
        error: `${req} is required.`,
      };
    }
  }
  return null;
}

/** Build live read-only page tools from a caller-provided executor provider. */
export function createPageQueryToolsFromExecutors(
  getSnapshot: () => ProductQuerySnapshot,
  getExecutors: () => QueryExecutors,
): PageQueryTool[] {
  return createQueryToolDefinitionsFromExecutors(getExecutors).map(
    (definition) => {
      const run = (input?: Record<string, unknown>) =>
        definition.execute(getSnapshot(), input as Record<string, unknown>);
      return {
        name: definition.name,
        description: definition.description,
        inputSchema: cloneQueryToolSchema(definition.inputSchema),
        parameters: cloneQueryToolSchema(definition.inputSchema),
        readOnly: true,
        execute: run,
        handler: run,
      };
    },
  );
}

/** Build live read-only page tools using caller-provided (or lazily resolved) core helpers. */
export function createPageQueryToolsWithCore(
  getSnapshot: () => ProductQuerySnapshot,
  coreOrGetter: QueryCoreHelpers | (() => QueryCoreHelpers),
): PageQueryTool[] {
  const getExecutors =
    typeof coreOrGetter === "function"
      ? () => createQueryExecutors(coreOrGetter())
      : (() => {
          const bound = createQueryExecutors(coreOrGetter);
          return () => bound;
        })();
  return createPageQueryToolsFromExecutors(getSnapshot, getExecutors);
}
