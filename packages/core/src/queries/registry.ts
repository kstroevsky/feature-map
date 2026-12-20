import {
  queryDecisions,
  queryDesignEvidence,
  queryFeature,
  queryProjectContext,
  queryRelationships,
  querySearchFeatures,
  queryUserFlows,
} from "./executors";
import {
  MAX_QUERY_TOOL_NAME_LENGTH,
  QUERY_TOOL_NAME_PATTERN,
  type PageQueryTool,
  type ProductQuerySnapshot,
  type QuerySchemaProperty,
  type QueryToolDefinition,
  type QueryToolName,
  type QueryToolSchema,
} from "./types";

function cloneSchema(schema: QueryToolSchema): QueryToolSchema {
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

/** Single canonical read-only query registry shared by page tools and CLI commands. */
export const QUERY_TOOL_DEFINITIONS: readonly QueryToolDefinition[] =
  Object.freeze(
    (
      [
        {
          name: "get_project_context",
          cliCommand: "context",
          description:
            "Product overview, rules, phases, areas, and readiness totals.",
          readOnly: true,
          inputSchema: objectSchema({}),
          execute: (snapshot) => queryProjectContext(snapshot),
        },
        {
          name: "get_feature",
          cliCommand: "context",
          description:
            "Complete feature context: phase, priority, status, blockers, flows, decisions, suggestions, notes, tasks, and evidence.",
          readOnly: true,
          inputSchema: featureIdSchema,
          execute: (snapshot, input) => queryFeature(snapshot, input),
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
          execute: (snapshot, input) => querySearchFeatures(snapshot, input),
        },
        {
          name: "get_relationships",
          cliCommand: "relations",
          description:
            "Feature relationships across flows, decisions, screens, and PM links.",
          readOnly: true,
          inputSchema: featureIdSchema,
          execute: (snapshot, input) => queryRelationships(snapshot, input),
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
          execute: (snapshot, input) => queryUserFlows(snapshot, input),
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
          execute: (snapshot, input) => queryDecisions(snapshot, input),
        },
        {
          name: "get_design_evidence",
          cliCommand: "evidence",
          description:
            "Design bindings, walkthroughs, boards, variants, app checks, and doc evidence for a feature.",
          readOnly: true,
          inputSchema: featureIdSchema,
          execute: (snapshot, input) => queryDesignEvidence(snapshot, input),
        },
      ] as QueryToolDefinition[]
    ).map((definition) => Object.freeze(definition)),
  );

const definitionByName = new Map<string, QueryToolDefinition>(
  QUERY_TOOL_DEFINITIONS.map((definition) => {
    assertValidQueryToolName(definition.name, "feature_map");
    return [definition.name, definition];
  }),
);

/** Look up one registered query tool definition by name. */
export function getQueryToolDefinition(
  name: string,
): QueryToolDefinition | undefined {
  return definitionByName.get(name);
}

/** List serializable metadata for every registered read-only query tool. */
export function listQueryTools(): Array<{
  name: QueryToolName;
  cliCommand: string;
  description: string;
  readOnly: true;
  inputSchema: QueryToolSchema;
}> {
  return QUERY_TOOL_DEFINITIONS.map(
    ({ name, cliCommand, description, inputSchema }) => ({
      name,
      cliCommand,
      description,
      readOnly: true,
      inputSchema: cloneSchema(inputSchema),
    }),
  );
}

function normalizeInput(input: unknown): Record<string, unknown> | null {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

/** Execute a named read-only product query against a canonical snapshot. */
export function executeProductQuery(
  snapshot: ProductQuerySnapshot,
  toolName: string,
  input?: unknown,
): Record<string, unknown> {
  const definition = definitionByName.get(toolName);
  if (!definition) {
    return {
      ok: false,
      error: `Unknown query tool "${toolName}".`,
      availableTools: QUERY_TOOL_DEFINITIONS.map((tool) => tool.name),
    };
  }
  const normalized = normalizeInput(input);
  if (!normalized) {
    return {
      ok: false,
      error: `Invalid input for "${toolName}": expected an object.`,
    };
  }
  return definition.execute(snapshot, normalized);
}

/** Build live read-only page tools for host inference (`PM.sample` `options.tools`). */
export function createPageQueryTools(
  getSnapshot: () => ProductQuerySnapshot,
): PageQueryTool[] {
  return QUERY_TOOL_DEFINITIONS.map((definition) => {
    const run = (input?: Record<string, unknown>) => {
      const normalized = normalizeInput(input);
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
      inputSchema: cloneSchema(definition.inputSchema),
      parameters: cloneSchema(definition.inputSchema),
      readOnly: true,
      execute: run,
      handler: run,
    };
  });
}
