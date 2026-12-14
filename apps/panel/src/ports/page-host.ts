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

export type InferencePort = (
  messages: readonly { role: string; content: string }[],
  options: { onText?: (chunk: { text: string }) => void },
) => Promise<{ text?: string }>;

export interface CommentsPort {
  anchorFor(element: Element): Promise<unknown>;
  sendToClaude(request: { anchor: unknown; text: string }): Promise<unknown>;
  canSendToClaude(): Promise<string>;
  openComposer?(options: unknown): Promise<unknown>;
}

/** Application-owned contract implemented by each supported page host. */
export interface PageHost {
  database(): Promise<DatabasePort | null>;
  identity(): Promise<IdentityPort | null>;
  inference(): Promise<InferencePort | null>;
  comments(): Promise<CommentsPort | null>;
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
