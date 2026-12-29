export interface QueryToolMetadata {
  name: string;
  cliCommand: string;
  description: string;
  readOnly: true;
  inputSchema: Record<string, unknown>;
}

export interface ProjectPhaseDefinition {
  k: string;
  t: string;
  s?: string;
  short?: string;
}

export interface ProjectStatusDefinition {
  k: string;
  t: string;
  s?: string;
}

export interface ProjectPriorityDefinition {
  k: string;
  t: string;
  exclude?: boolean;
}

export interface ProjectPlatformDefinition {
  k: string;
  t: string;
  match?: string;
}

export interface ProjectVocabularies {
  phases: ProjectPhaseDefinition[];
  phaseByKey: Record<string, ProjectPhaseDefinition>;
  currentPhase: string;
  phaseOrder: Record<string, number>;
  words: Record<string, string>;
  statuses: ProjectStatusDefinition[];
  statusByKey: Record<string, ProjectStatusDefinition>;
  statusOrder: Record<string, number>;
  priorities: ProjectPriorityDefinition[];
  priorityByKey: Record<string, ProjectPriorityDefinition>;
  platforms: ProjectPlatformDefinition[];
  readyText: string;
  tiers: string[];
  designStatus: "bindings" | "list";
}

export interface VariantChoice {
  chosen: string;
  rejected: string[];
  why?: string;
}

export interface ResolvedVariantChoice extends VariantChoice {
  why: string;
  file: boolean;
}

export const QUERY_TOOL_NAME_PATTERN: RegExp;
export const MAX_QUERY_TOOL_NAME_LENGTH: number;
export const QUERY_TOOL_DEFINITIONS: readonly QueryToolMetadata[];

export function assertValidQueryToolName(
  name: string,
  mcpServerName?: string,
): void;
export function getQueryToolDefinition(
  name: string,
): QueryToolMetadata | undefined;
export function listQueryTools(): QueryToolMetadata[];
export function executeProductQuery(
  snapshot: Record<string, unknown>,
  toolName: string,
  input?: unknown,
): Record<string, unknown>;

export function buildDesignCatalogue(options: {
  projectBoards: readonly Record<string, unknown>[];
  canvases: readonly {
    id: string;
    title: string;
    kind: string;
    boards: readonly { file: string; title: string; live?: boolean }[];
  }[];
  designScreens: readonly {
    code: string;
    canvas: string;
    board: string;
    label?: string;
  }[];
  projectScreens?: Readonly<Record<string, readonly [string, string]>>;
  slug: (value: string) => string;
}): {
  boards: Array<{
    id: string;
    title: string;
    canvas?: string | null;
    files?: readonly string[] | null;
    tier?: string;
    aliases?: readonly string[];
  }>;
  boardById: Record<string, Record<string, unknown>>;
  screens: Record<string, { board: string; label?: string }>;
};
export function createFeatureSourceResolver(options: {
  boards: readonly { id: string; title: string; aliases?: readonly string[] }[];
  screens?: Readonly<Record<string, { board: string; label?: string }>>;
  sourceAliases?: Readonly<Record<string, readonly string[]>>;
  sourcePatterns?: readonly {
    pattern: string;
    board: string;
    strip?: string;
  }[];
  docs?: Readonly<Record<string, unknown>>;
}): (
  source: string,
) => Array<
  { board: string; code?: string | null; label?: string } | { doc: string } | { raw: string }
>;
export function resolveProjectVocabularies(
  project: Record<string, unknown>,
): ProjectVocabularies;
export function resolveFeatureDesignStatus(input: {
  listedStatus: string;
  clickableNote: boolean;
  deriveFromBindings: boolean;
  bindingFacts: { steps: number; bound: number; liveBound: boolean };
  statusOrder: Readonly<Record<string, number>>;
  gapFromNotes: boolean;
  hasNote: boolean;
}): { status: string; provenance: unknown; gap: boolean };
export function hasLiveBinding(
  bindings: readonly { canvas: string; board: string; step?: number | null }[],
  canvases: readonly {
    id: string;
    boards: readonly { file: string; live?: boolean }[];
  }[],
): boolean;
export function isExcluded(
  row: { id: string; kind: string; phase: string; retired?: boolean },
  override: { phase?: string; priority?: string },
  priorities: Record<string, { exclude?: boolean }>,
): boolean;
export function isAssessmentExcluded(
  alreadyExcluded: boolean,
  appState: string | null | undefined,
): boolean;
export function isBuilt(state: string | null | undefined): boolean;
export function isAppFeaturePresent(
  state: string | null | undefined,
): boolean;
export function resolveVariantChoice(
  workspaceChoice:
    | { chosen?: string | null; rejected?: readonly string[] | null; why?: string | null }
    | null
    | undefined,
  bindingChoice:
    | { chosen?: string | null; rejected?: readonly string[] | null; why?: string | null }
    | null
    | undefined,
): ResolvedVariantChoice;
export function settledStatus(
  saved: string | null | undefined,
  outcome: string | null | undefined,
): string;
export function designStanding(
  bindings: readonly { canvas: string; board: string }[],
  canvases: readonly {
    id: string;
    boards: readonly {
      file: string;
      standing?:
        | { k: "done" | "partial" | "agreed" | "discuss" | "later" | "refused" }
        | null
        | undefined;
    }[];
  }[],
): "done" | "partial" | "agreed" | "discuss" | "later" | "refused" | null;
export function variantState(choice: VariantChoice, name: string): string;
export function needsVariant(
  kind: string,
  variants: readonly { name: string }[],
  choice: VariantChoice,
): boolean;
export function allPlatformsWork(
  platforms: readonly { k: string }[],
  checks: Readonly<Record<string, { v?: unknown } | null | undefined>>,
): boolean;
export function countOpenAssessmentItems(
  items: readonly { id: string; outcome?: string | null | undefined }[],
  records: Readonly<Record<string, { status?: string | null } | undefined>>,
): number;
export function countPendingAssessmentSuggestions(
  suggestions: readonly { id: string; outcome?: string | null | undefined }[],
  records: Readonly<Record<string, { status?: string | null } | undefined>>,
): number;
export function blockersOf(
  row: { kind: string; status: string; quality?: boolean },
  facts: {
    excluded: boolean;
    phase: string;
    openCount: number;
    needsVariant: boolean;
    pendingSuggestions: number;
    standing?:
      | "done"
      | "partial"
      | "agreed"
      | "discuss"
      | "later"
      | "refused"
      | null;
    inApp?: boolean;
    priority: string;
    hasPlatforms: boolean;
    built?: boolean;
    unconfirmed?: boolean;
    fullyChecked: boolean;
  },
): string[] | null;
export function conditionOf(
  row: { kind: string; status: string; quality?: boolean },
  facts: {
    excluded: boolean;
    phase: string;
    openCount: number;
    needsVariant: boolean;
    pendingSuggestions: number;
    inApp?: boolean;
  },
  chosen: string | undefined,
  allowed: Record<string, unknown>,
): string;
export function featureIdsFromReference(reference: string): string[];
export function latestFeatureDesignChangeAt(
  featureId: string,
  newsLog:
    | readonly {
        at?: string | null;
        changed?: readonly string[] | null;
        bound?: readonly string[] | null;
        unbound?: readonly string[] | null;
      }[]
    | null
    | undefined,
): string | null;
export function isApprovalOutdated(input: {
  savedCondition?: string | null | undefined;
  approvedAt?: string | null | undefined;
  recordAt?: string | null | undefined;
  latestDesignChangeAt?: string | null | undefined;
  hasDrift?: boolean | undefined;
  syncedAt?: string | null | undefined;
}): boolean;
