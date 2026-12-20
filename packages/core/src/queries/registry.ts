import { DEFAULT_QUERY_CORE } from "./executors";
import {
  assertValidQueryToolName,
  cloneQueryToolSchema,
  createPageQueryToolsWithCore,
  createQueryToolDefinitions,
  normalizeQueryInput,
} from "./runtime";
import type {
  PageQueryTool,
  ProductQuerySnapshot,
  QueryToolDefinition,
  QueryToolName,
  QueryToolSchema,
} from "./types";

export { assertValidQueryToolName };

/** Single canonical read-only query registry shared by page tools and CLI commands. */
export const QUERY_TOOL_DEFINITIONS: readonly QueryToolDefinition[] =
  createQueryToolDefinitions(DEFAULT_QUERY_CORE);

const definitionByName = new Map<string, QueryToolDefinition>(
  QUERY_TOOL_DEFINITIONS.map((definition) => [definition.name, definition]),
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
      inputSchema: cloneQueryToolSchema(inputSchema),
    }),
  );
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
  const normalized = normalizeQueryInput(input);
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
  return createPageQueryToolsWithCore(getSnapshot, DEFAULT_QUERY_CORE);
}
