/** The page's currently supported Artifact database contract. */
export interface SnapshotDocument {
  id: string;
  exists: boolean;
  data(): unknown;
}

export interface CollectionSnapshot {
  docs: readonly SnapshotDocument[];
  metadata?: { fromCache?: boolean; hasPendingWrites?: boolean };
}

export interface DocumentPort {
  get?(): Promise<{ exists: boolean; data(): unknown }>;
  set(value: unknown): Promise<unknown>;
  update?(patch: Record<string, unknown>): Promise<unknown>;
  delete(): Promise<unknown>;
}

export interface CollectionPort {
  doc(id: string): DocumentPort;
  get?(): Promise<CollectionSnapshot>;
  onSnapshot(
    onNext: (snapshot: CollectionSnapshot) => void,
    onError?: (error: unknown) => void,
  ): unknown;
}

export interface DatabasePort {
  collection(name: string): CollectionPort;
}

export interface IdentityPort {
  id(): Promise<string | null>;
  can(permission: string): Promise<boolean | null>;
  isOwner?(): boolean | Promise<boolean>;
  canEdit?(): boolean | Promise<boolean>;
  profiles?(ids: readonly string[]): Promise<Record<string, { name?: string }>>;
}

export type InferenceModelTier = "default" | "complex" | "quick" | "inherit";

export interface InferenceTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly parameters?: Record<string, unknown>;
  readonly readOnly?: boolean;
  execute(input?: Record<string, unknown>): unknown;
  handler?(input?: Record<string, unknown>): unknown;
}

export interface InferenceOptions {
  onText?: (chunk: { text: string }) => void;
  /** Native JSON response schema, passed through without host-specific changes. */
  json?: unknown;
  /** Page tools supplied by the shared query registry. */
  tools?: readonly InferenceTool[] | unknown;
  modelTier?: InferenceModelTier;
  signal?: AbortSignal;
}

export interface InferenceResult {
  text?: string;
  json?: unknown;
}

export type InferencePort = (
  messages: readonly { role: string; content: string }[],
  options?: InferenceOptions,
) => Promise<InferenceResult>;

/** Native comment transport exposed by supported page hosts. */
export interface CommentsPort {
  anchorFor(element: Element): Promise<unknown>;
  sendToClaude(request: { anchor: unknown; text: string }): Promise<unknown>;
  canSendToClaude(): Promise<string>;
  openComposer?(options: unknown): Promise<unknown>;
}

export type AgentTaskStatus =
  | "pending"
  | "accepted"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface AgentTaskResult {
  summary?: string;
  details?: string;
  proposalIds?: string[];
  [key: string]: unknown;
}

/** Durable task record shared by the page and coding agents through pmTasks. */
export interface AgentTaskRecord {
  id: string;
  featureIds: string[];
  instruction: string;
  context: Record<string, unknown>;
  status: AgentTaskStatus;
  assignee?: string;
  result?: AgentTaskResult;
  error?: string;
  createdAt: string;
  updatedAt: string;
  dispatchedAt?: string;
  by: string;
  at: string;
}

export interface AgentTaskSubmission {
  id: string;
  source: Element;
  /** Where to attach the request, when the port resolved it before the task was saved. */
  anchor?: unknown;
  /** The user's instruction, kept separately from the formatted handoff text. */
  instruction: string;
  /** The complete message sent through the host's task transport. */
  text: string;
  featureIds: readonly string[];
  context: Record<string, unknown>;
}

/** Transport for handing a feature request to an external or local agent. */
export interface AgentTaskPort {
  /** Destination label used by the existing handoff controls. */
  label: string;
  /** Explains where the request goes and how the recipient can respond. */
  description: string;
  /** Null means available. A string explains why submission is unavailable. */
  availability(): Promise<string | null>;
  /**
   * Resolves the request's place on the page. Called before the task is saved,
   * because saving redraws the page and can detach the source element.
   */
  resolveAnchor?(source: Element): Promise<unknown>;
  submit(request: AgentTaskSubmission): Promise<{ id: string }>;
  /** Optional transport-level cancellation. Without it, cancellation is recorded locally. */
  cancel?(id: string): Promise<void>;
}

/** Application-owned contract implemented by each supported page host. */
export interface PageHost {
  database(): Promise<DatabasePort | null>;
  identity(): Promise<IdentityPort | null>;
  inference(): Promise<InferencePort | null>;
  comments(): Promise<CommentsPort | null>;
  agentTasks(): Promise<AgentTaskPort | null>;
  resolveWriteAccess(
    identity: IdentityPort | null,
    isCurrent: () => boolean,
  ): Promise<WriteAccessResolution | null>;
}

export type WriteAccessResolution =
  | {
      state: "available";
      canWrite: true;
      role: "owner" | "editor";
      permission: boolean | null;
    }
  | {
      state: "read-only";
      canWrite: false;
      permission: boolean | null;
      reason:
        | "identity-unavailable"
        | "permission-check-failed"
        | "permission-denied"
        | "role-unverified";
    };
