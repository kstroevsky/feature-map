import type { FeatureLink } from "../graph/relationships";

/** Claude API tool-name constraint (including any `mcp__<server>__` prefix). */
export const QUERY_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
export const MAX_QUERY_TOOL_NAME_LENGTH = 64;

export type QueryToolName =
  | "get_project_context"
  | "get_feature"
  | "search_features"
  | "get_relationships"
  | "get_user_flows"
  | "get_decisions"
  | "get_design_evidence";

export interface QuerySchemaProperty {
  type: "string" | "number" | "boolean" | "array";
  description: string;
  enum?: readonly string[] | undefined;
  items?: { type: "string" } | undefined;
}

export interface QueryToolSchema {
  type: "object";
  properties: Readonly<Record<string, QuerySchemaProperty>>;
  required?: readonly string[] | undefined;
  additionalProperties: false;
}

export interface QueryPhaseSummary {
  key: string;
  title: string;
  summary?: string | undefined;
}

export interface QueryVocabularyItem {
  key: string;
  label: string;
}

export interface QueryFeatureRecord {
  id: string;
  kind?: string | undefined;
  name: string;
  area: string;
  description: string;
  phase: string;
  sourcePhase?: string | undefined;
  inferred?: boolean | undefined;
  priority: string;
  designStatus: string;
  designNote?: string | undefined;
  condition?: string | undefined;
  approvalOutdated?: boolean | undefined;
  source?: string | undefined;
  boundCount: number;
  walkthroughSteps: number;
  boardIds: readonly string[];
  sourceBoardIds?: readonly string[] | undefined;
  ready: boolean;
  excluded?: boolean | undefined;
  blockers: readonly string[];
  confirmed?: boolean | undefined;
  pmNote?: string | undefined;
}

export interface QueryIdeaRecord {
  id: string;
  featureId: string;
  kind: string;
  text: string;
  done?: boolean | undefined;
  by?: string | null | undefined;
  createdAt?: string | null | undefined;
}

export interface QueryAgentTaskRecord {
  id: string;
  featureIds: readonly string[];
  instruction: string;
  status: string;
  assignee?: string | undefined;
  result?:
    | {
        summary?: string | undefined;
        details?: string | undefined;
        proposalIds?: readonly string[] | undefined;
      }
    | undefined;
  error?: string | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
}

export interface QueryVariantChoice {
  chosen?: string | undefined;
  rejected?: readonly string[] | undefined;
  why?: string | undefined;
}

export interface QueryVariantRecord {
  name: string;
  title: string;
  boards: readonly string[];
  state?: "chosen" | "rejected" | "open" | undefined;
}

export interface QueryBindingRecord {
  canvas: string;
  board: string;
  boardTitle?: string | undefined;
  tag?: string | undefined;
  label: string;
  step?: number | null | undefined;
  variant?: string | undefined;
}

export interface QueryAppEvidence {
  status: string;
  screens: readonly string[];
  examples: readonly string[];
  verdictNote?: string | null | undefined;
  checkedCount?: string | number | null | undefined;
}

export interface QueryDocEvidence {
  source: string;
  kind?: "doc" | "code" | "test" | "board" | undefined;
  excerpt?: string | undefined;
  board?: string | undefined;
  label?: string | undefined;
}

export interface QueryFlowStepRecord {
  n: number;
  title: string;
  does?: string | undefined;
  features: readonly string[];
  state?: string | undefined;
  screen?: string | undefined;
  screenName?: string | undefined;
  board?: string | undefined;
  gap?: string | undefined;
}

export interface QueryFlowRecord {
  id: string;
  title: string;
  persona?: string | undefined;
  goal?: string | undefined;
  summary?: string | undefined;
  steps: readonly QueryFlowStepRecord[];
  status?: string | undefined;
  note?: string | undefined;
}

export interface QueryDecisionRecord {
  id: string;
  question: string;
  assumption?: string | undefined;
  why?: string | undefined;
  features: readonly string[];
  status: string;
  decision?: string | undefined;
  note?: string | undefined;
}

export interface QueryConflictRecord {
  id: string;
  title: string;
  quote?: string | undefined;
  where?: string | undefined;
  resolution?: string | undefined;
  decision?: string | undefined;
  dependsOnDecision?: string | undefined;
  suggestionId?: string | undefined;
  features: readonly string[];
  status: string;
  note?: string | undefined;
}

export interface QuerySuggestionRecord {
  id: string;
  kind: string;
  title: string;
  area?: string | undefined;
  phase?: string | undefined;
  features: readonly string[];
  problem?: string | undefined;
  proposal?: string | undefined;
  status: string;
  taskId?: string | undefined;
  proposedBy?: string | undefined;
}

export interface QueryCanvasBoard {
  file: string;
  title: string;
  tier?: string | undefined;
}

export interface QueryCanvasRecord {
  id: string;
  title: string;
  boards: readonly QueryCanvasBoard[];
}

export interface QueryBoardSummary {
  id: string;
  title: string;
  canvas?: string | null | undefined;
  files?: readonly string[] | null | undefined;
  tier?: string | undefined;
}

/**
 * Canonical, read-only snapshot of product intelligence shared by page tools
 * (`PM.sample`) and CLI query commands (`bind.mjs`).
 */
export interface ProductQuerySnapshot {
  project: {
    name: string;
    summary?: string | undefined;
    rules: readonly string[];
    currentPhase?: string | undefined;
    phases: readonly QueryPhaseSummary[];
    priorities?: readonly QueryVocabularyItem[] | undefined;
    statuses?: readonly QueryVocabularyItem[] | undefined;
  };
  features: readonly QueryFeatureRecord[];
  canvases: readonly QueryCanvasRecord[];
  boards?: readonly QueryBoardSummary[] | undefined;
  bindingsByFeature: Readonly<Record<string, readonly QueryBindingRecord[]>>;
  variantsByFeature?:
    | Readonly<
        Record<
          string,
          {
            variants: readonly QueryVariantRecord[];
            choice?: QueryVariantChoice | undefined;
          }
        >
      >
    | undefined;
  appEvidenceByFeature?:
    | Readonly<Record<string, QueryAppEvidence | undefined>>
    | undefined;
  docEvidenceByFeature?:
    | Readonly<Record<string, readonly QueryDocEvidence[] | undefined>>
    | undefined;
  flows: readonly QueryFlowRecord[];
  decisions: readonly QueryDecisionRecord[];
  conflicts: readonly QueryConflictRecord[];
  suggestions: readonly QuerySuggestionRecord[];
  linksByFeature: Readonly<
    Record<string, { links?: readonly FeatureLink[] | undefined } | undefined>
  >;
  ideasByFeature?:
    | Readonly<Record<string, readonly QueryIdeaRecord[]>>
    | undefined;
  tasks?: readonly QueryAgentTaskRecord[] | undefined;
}

export interface QueryToolDefinition {
  readonly name: QueryToolName;
  readonly cliCommand: string;
  readonly description: string;
  readonly readOnly: true;
  readonly inputSchema: QueryToolSchema;
  execute(
    snapshot: ProductQuerySnapshot,
    input: Readonly<Record<string, unknown>>,
  ): Record<string, unknown>;
}

/** Page tool descriptor passed to host inference (`PM.sample` `options.tools`). */
export interface PageQueryTool {
  readonly name: QueryToolName;
  readonly description: string;
  readonly inputSchema: QueryToolSchema;
  readonly parameters: QueryToolSchema;
  readonly readOnly: true;
  execute(input?: Record<string, unknown>): Record<string, unknown>;
  handler(input?: Record<string, unknown>): Record<string, unknown>;
}
