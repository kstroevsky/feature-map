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
  if (!feature) {
    return {
      error: {
        ok: true,
        found: false,
        featureId,
        error: `Unknown feature "${featureId}".`,
        suggestions: closestFeatureIds(snapshot, featureId),
      },
    };
  }
  return { feature };
}

function cloneFeatureSummary(feature: QueryFeatureRecord) {
  const blockers = Array.isArray(feature.blockers) ? [...feature.blockers] : [];
  return compact({
    id: feature.id,
    kind: feature.kind || "feature",
    name: feature.name,
    area: feature.area,
    description: feature.description,
    phase: feature.phase,
    sourcePhase: feature.sourcePhase || undefined,
    inferred: feature.inferred,
    priority: feature.priority,
    designStatus: feature.designStatus,
    designNote: feature.designNote || undefined,
    condition: feature.condition || undefined,
    boundCount: feature.boundCount,
    walkthroughSteps: feature.walkthroughSteps,
    ready: !feature.excluded && feature.ready,
    excluded: feature.excluded || undefined,
    blockers,
    confirmed: feature.confirmed,
    pmNote: feature.pmNote || undefined,
  });
}

function cloneVariants(snapshot: ProductQuerySnapshot, featureId: string) {
  const info = own(snapshot.variantsByFeature, featureId);
  if (!info) return { options: [] };
  return compact({
    options: info.variants.map((variant) =>
      compact({
        name: variant.name,
        title: variant.title,
        boards: [...variant.boards],
        state: variant.state,
      }),
    ),
    choice: info.choice
      ? compact({
          chosen: info.choice.chosen || undefined,
          rejected: info.choice.rejected
            ? [...info.choice.rejected]
            : undefined,
          why: info.choice.why || undefined,
        })
      : undefined,
  });
}

function cloneAppEvidence(appEvidence: QueryAppEvidence | undefined) {
  if (!appEvidence) return undefined;
  return compact({
    status: appEvidence.status,
    screens: [...appEvidence.screens],
    examples: [...appEvidence.examples],
    verdictNote: appEvidence.verdictNote ?? undefined,
    checkedCount: appEvidence.checkedCount ?? undefined,
  });
}

function tasksForFeature(
  tasks: readonly QueryAgentTaskRecord[] | undefined,
  featureId: string,
) {
  return (tasks || [])
    .filter((task) => task.featureIds.includes(featureId))
    .map((task) =>
      compact({
        id: task.id,
        featureIds: [...task.featureIds],
        instruction: task.instruction,
        status: task.status,
        assignee: task.assignee || undefined,
        result: task.result
          ? compact({
              summary: task.result.summary || undefined,
              details: task.result.details || undefined,
              proposalIds: task.result.proposalIds
                ? [...task.result.proposalIds]
                : undefined,
            })
          : undefined,
        error: task.error || undefined,
        createdAt: task.createdAt || undefined,
        updatedAt: task.updatedAt || undefined,
      }),
    )
    .sort((a, b) =>
      String(b.updatedAt || b.createdAt || "").localeCompare(
        String(a.updatedAt || a.createdAt || ""),
      ),
    );
}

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

    for (const feature of realFeatures) {
      const isReady = !feature.excluded && feature.ready;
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
        priorities: snapshot.project.priorities?.map((item) => ({
          key: item.key,
          label: item.label,
        })),
        statuses: snapshot.project.statuses?.map((item) => ({
          key: item.key,
          label: item.label,
        })),
      }),
      totals: {
        features: realFeatures.length,
        boundFeatures: realFeatures.filter((feature) => feature.boundCount > 0)
          .length,
        walkthroughFeatures: realFeatures.filter(
          (feature) => feature.walkthroughSteps > 0,
        ).length,
        readyFeatures: realFeatures.filter(
          (feature) => !feature.excluded && feature.ready,
        ).length,
        areas: byArea.size,
        boards: snapshot.canvases.reduce(
          (sum, canvas) => sum + canvas.boards.length,
          0,
        ),
        flows: snapshot.flows.length,
        decisions: snapshot.decisions.length,
        openDecisions: snapshot.decisions.filter(
          (decision) =>
            !decision.status ||
            decision.status === "open" ||
            decision.status === "waiting",
        ).length,
        conflicts: snapshot.conflicts.length,
        suggestions: snapshot.suggestions.length,
        pendingSuggestions: snapshot.suggestions.filter(
          (suggestion) =>
            !suggestion.status ||
            ["open", "waiting", "pending"].includes(suggestion.status),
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
    ).map((item) => ({ ...item }));

    return compact({
      ok: true,
      found: true,
      feature: cloneFeatureSummary(feature),
      bindings: (own(snapshot.bindingsByFeature, feature.id) || []).map(
        (item) => ({ ...item }),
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
        .map((item) => ({ ...item, features: [...item.features] })),
      conflicts: snapshot.conflicts
        .filter((item) => item.features.includes(feature.id))
        .map((item) => ({ ...item, features: [...item.features] })),
      suggestions: snapshot.suggestions
        .filter((item) => item.features.includes(feature.id))
        .map((item) => ({ ...item, features: [...item.features] })),
      ideas: (own(snapshot.ideasByFeature, feature.id) || []).map((idea) => ({
        ...idea,
      })),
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
    const query = (readString(input, "query") || "").toLowerCase();
    const area = readString(input, "area")?.toLowerCase();
    const phase = readString(input, "phase")?.toLowerCase();
    const priority = readString(input, "priority")?.toLowerCase();
    const status = readString(input, "status")?.toLowerCase();
    const ready = readBoolean(input, "ready");
    const includeSuggestions =
      readBoolean(input, "includeSuggestions") ?? false;
    const limit = readLimit(input);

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
        (!area || String(feature.area || "").toLowerCase() === area) &&
        (!phase || String(feature.phase ?? "").toLowerCase() === phase) &&
        (!priority ||
          String(feature.priority || "").toLowerCase() === priority) &&
        (!status ||
          String(feature.designStatus || "").toLowerCase() === status) &&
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
        snapshot.decisions.map((item) => ({
          id: item.id,
          features: [...item.features],
          question: item.question,
        })),
        snapshot.conflicts.map((item) => ({
          id: item.id,
          features: [...item.features],
          title: item.title,
        })),
        snapshot.suggestions.map((item) => ({
          id: item.id,
          features: [...item.features],
          title: item.title,
          kind: item.kind,
        })),
        isFeature,
      ),
      screenGroups: core.screenGroups(
        realFeatures.map((item) => ({ id: item.id })),
        bindingsMap,
        snapshot.canvases.map((canvas) => ({
          id: canvas.id,
          boards: canvas.boards.map((board) => ({
            file: board.file,
            title: board.title,
          })),
        })),
      ),
      features: realFeatures.map((item) => ({
        id: item.id,
        name: item.name,
      })),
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
    const targetFeatureId = featureId
      ? findFeature(snapshot, featureId)?.id || featureId
      : undefined;

    const byFlow = flowId
      ? snapshot.flows.filter((flow) => flow.id === flowId)
      : snapshot.flows;

    if (flowId && !byFlow.length) {
      return {
        ok: true,
        found: false,
        flowId,
        error: `Unknown user flow "${flowId}".`,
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
      flows: filtered.map((flow) =>
        compact({
          id: flow.id,
          title: flow.title,
          persona: flow.persona || undefined,
          goal: flow.goal || undefined,
          summary: flow.summary || undefined,
          status: flow.status || undefined,
          note: flow.note || undefined,
          steps: flow.steps.map((step) =>
            compact({
              n: step.n,
              title: step.title,
              does: step.does || undefined,
              features: [...step.features],
              state: step.state || undefined,
              screen: step.screen || undefined,
              screenName: step.screenName || undefined,
              board: step.board || undefined,
              gap: step.gap || undefined,
            }),
          ),
        }),
      ),
    };
  };

  const queryDecisions = (
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const featureId = readString(input, "featureId");
    const statusFilter = readString(input, "status")?.toLowerCase();
    const kindFilter = readString(input, "kind")?.toLowerCase();
    const targetFeatureId = featureId
      ? findFeature(snapshot, featureId)?.id || featureId
      : undefined;

    const pick = <T extends { features: readonly string[]; status: string }>(
      items: readonly T[],
      kindName: string,
    ) =>
      !kindFilter || kindFilter === "all" || kindFilter === kindName
        ? items
            .filter(
              (item) =>
                (!targetFeatureId || item.features.includes(targetFeatureId)) &&
                (!statusFilter || item.status.toLowerCase() === statusFilter),
            )
            .map((item) => ({ ...item, features: [...item.features] }))
        : [];

    const decisions = pick(snapshot.decisions, "decision");
    const conflicts = pick(snapshot.conflicts, "conflict");
    const suggestions = pick(snapshot.suggestions, "suggestion");

    return {
      ok: true,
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
      (item) => ({ ...item }),
    );
    const boardLookup = new Map<string, Record<string, unknown>>();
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
      }
    }

    const seenBoards = new Set<string>();
    const boards: Record<string, unknown>[] = [];
    for (const binding of bindings) {
      const key = `${binding.canvas}\n${binding.board}`;
      if (seenBoards.has(key)) continue;
      seenBoards.add(key);
      boards.push(
        boardLookup.get(key) || {
          canvas: binding.canvas,
          board: binding.board,
          title: binding.boardTitle || binding.board,
        },
      );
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
        .sort((a, b) => (a.step || 0) - (b.step || 0)),
      variants: cloneVariants(snapshot, feature.id),
      appEvidence: cloneAppEvidence(
        own(snapshot.appEvidenceByFeature, feature.id),
      ),
      docEvidence: (own(snapshot.docEvidenceByFeature, feature.id) || []).map(
        (item) => ({ ...item }),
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
      type: prop.type,
      description: prop.description,
      ...(prop.enum ? { enum: [...prop.enum] } : {}),
      ...(prop.items ? { items: { type: prop.items.type } } : {}),
    };
  }
  return {
    type: "object",
    properties,
    ...(schema.required ? { required: [...schema.required] } : {}),
    additionalProperties: false,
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

const featureIdSchema = objectSchema(
  { featureId: { type: "string", description: "Feature ID or exact name." } },
  ["featureId"],
);

/** Assert a tool name satisfies the Claude API pattern and optional MCP prefix budget. */
export function assertValidQueryToolName(
  name: string,
  mcpServerName?: string,
): void {
  if (!QUERY_TOOL_NAME_PATTERN.test(name)) {
    throw new Error(
      `Invalid query tool name "${name}": must match ${QUERY_TOOL_NAME_PATTERN}`,
    );
  }
  if (mcpServerName) {
    const prefixed = `mcp__${mcpServerName}__${name}`;
    if (prefixed.length > MAX_QUERY_TOOL_NAME_LENGTH) {
      throw new Error(
        `Prefixed tool name "${prefixed}" exceeds ${MAX_QUERY_TOOL_NAME_LENGTH} characters`,
      );
    }
  }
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
  return Object.freeze(
    (
      [
        {
          name: "get_project_context",
          cliCommand: "context",
          description:
            "Product overview, rules, phases, areas, and readiness totals.",
          readOnly: true,
          inputSchema: objectSchema({}),
          execute: (snapshot) => getExecutors().queryProjectContext(snapshot),
        },
        {
          name: "get_feature",
          cliCommand: "context",
          description:
            "Complete feature context: phase, priority, status, blockers, flows, decisions, suggestions, notes, tasks, and evidence.",
          readOnly: true,
          inputSchema: featureIdSchema,
          execute: (snapshot, input) =>
            getExecutors().queryFeature(snapshot, input),
        },
        {
          name: "search_features",
          cliCommand: "search",
          description:
            "Search and filter features by text, area, phase, priority, status, or readiness.",
          readOnly: true,
          inputSchema: objectSchema({
            query: { type: "string", description: "Free-text search query." },
            area: { type: "string", description: "Exact area name." },
            phase: { type: "string", description: "Effective phase key." },
            priority: {
              type: "string",
              description: "Effective priority key.",
            },
            status: { type: "string", description: "Design status key." },
            ready: { type: "boolean", description: "Readiness filter." },
            includeSuggestions: {
              type: "boolean",
              description: "Include suggested additions.",
            },
            limit: { type: "number", description: "Max results (1-200)." },
          }),
          execute: (snapshot, input) =>
            getExecutors().querySearchFeatures(snapshot, input),
        },
        {
          name: "get_relationships",
          cliCommand: "relations",
          description:
            "Feature relationships across flows, decisions, screens, and PM links.",
          readOnly: true,
          inputSchema: featureIdSchema,
          execute: (snapshot, input) =>
            getExecutors().queryRelationships(snapshot, input),
        },
        {
          name: "get_user_flows",
          cliCommand: "flows",
          description:
            "User flows and steps, optionally filtered by flow or feature.",
          readOnly: true,
          inputSchema: objectSchema({
            flowId: { type: "string", description: "Optional user flow ID." },
            featureId: { type: "string", description: "Optional feature ID." },
          }),
          execute: (snapshot, input) =>
            getExecutors().queryUserFlows(snapshot, input),
        },
        {
          name: "get_decisions",
          cliCommand: "decisions",
          description:
            "Product decisions, conflicts, and suggestions with triage status.",
          readOnly: true,
          inputSchema: objectSchema({
            featureId: { type: "string", description: "Optional feature ID." },
            kind: {
              type: "string",
              description: "Kind filter.",
              enum: ["all", "decision", "conflict", "suggestion"],
            },
            status: { type: "string", description: "Optional status filter." },
          }),
          execute: (snapshot, input) =>
            getExecutors().queryDecisions(snapshot, input),
        },
        {
          name: "get_design_evidence",
          cliCommand: "evidence",
          description:
            "Design bindings, walkthroughs, boards, variants, app checks, and doc evidence for a feature.",
          readOnly: true,
          inputSchema: featureIdSchema,
          execute: (snapshot, input) =>
            getExecutors().queryDesignEvidence(snapshot, input),
        },
      ] as QueryToolDefinition[]
    ).map((definition) => {
      assertValidQueryToolName(definition.name, "feature_map");
      return Object.freeze(definition);
    }),
  );
}

export function normalizeQueryInput(
  input: unknown,
): Record<string, unknown> | null {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

/** Build live read-only page tools using caller-provided (or lazily resolved) core helpers. */
export function createPageQueryToolsWithCore(
  getSnapshot: () => ProductQuerySnapshot,
  coreOrGetter: QueryCoreHelpers | (() => QueryCoreHelpers),
): PageQueryTool[] {
  return createQueryToolDefinitions(coreOrGetter).map((definition) => {
    const run = (input?: Record<string, unknown>) => {
      const normalized = normalizeQueryInput(input);
      return normalized
        ? definition.execute(getSnapshot(), normalized)
        : {
            ok: false,
            error: `Invalid input for "${definition.name}": expected an object.`,
          };
    };
    return {
      name: definition.name,
      description: definition.description,
      inputSchema: cloneQueryToolSchema(definition.inputSchema),
      parameters: cloneQueryToolSchema(definition.inputSchema),
      readOnly: true,
      execute: run,
      handler: run,
    };
  });
}
