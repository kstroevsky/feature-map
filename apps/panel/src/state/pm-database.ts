import type {
  AgentTaskPort,
  CommentsPort,
  DatabasePort,
  IdentityPort,
  InferencePort,
} from "../ports/page-host";
import { bindLegacyFields } from "./legacy-fields";

export type PmSyncMode =
  | "local"
  | "connecting"
  | "live"
  | "saving"
  | "readonly"
  | "stale"
  | "error";

export type PmRecordMap = Record<string, Record<string, unknown>>;

/** Full legacy PM snapshot, including provider-neutral host ports and profile metadata. */
export interface PmDatabaseFields {
  mode: PmSyncMode;
  canWrite: boolean;
  uid: string | null;
  db: DatabasePort | null;
  user: IdentityPort | null;
  feat: PmRecordMap;
  sugg: PmRecordMap;
  dec: PmRecordMap;
  flow: PmRecordMap;
  task: PmRecordMap;
  idea: PmRecordMap;
  heal: PmRecordMap;
  vari: PmRecordMap;
  list: PmRecordMap;
  sample: InferencePort | null;
  comments: CommentsPort | null;
  agentTasks: AgentTaskPort | null;
  names: Record<string, string>;
  loaded: Record<string, boolean>;
  pending: number;
  ver: number;
}

const databaseFields = [
  "mode",
  "canWrite",
  "uid",
  "db",
  "user",
  "feat",
  "sugg",
  "dec",
  "flow",
  "task",
  "idea",
  "heal",
  "vari",
  "list",
  "sample",
  "comments",
  "agentTasks",
  "names",
  "loaded",
  "pending",
  "ver",
] as const satisfies readonly (keyof PmDatabaseFields)[];

export type PmCollectionKind =
  | "feat"
  | "sugg"
  | "dec"
  | "flow"
  | "task"
  | "idea"
  | "heal"
  | "vari"
  | "list";

/** Artifact database collections owned by the shared product-management state. */
export const PM_COLLECTIONS: Readonly<Record<PmCollectionKind, string>> =
  Object.freeze({
    feat: "pmFeatures",
    sugg: "pmSuggestions",
    dec: "pmDecisions",
    flow: "pmFlows",
    task: "pmTasks",
    idea: "pmIdeas",
    heal: "pmHeal",
    vari: "pmVariants",
    list: "pmLists",
  });

export const PM_COLLECTION_KINDS = Object.freeze(
  Object.keys(PM_COLLECTIONS) as PmCollectionKind[],
);

/** Keep the legacy PM object compatible while Zustand owns its top-level state. */
export function bindPmDatabase<T extends PmDatabaseFields>(target: T) {
  return bindLegacyFields(target, databaseFields);
}

function emptyPmFields(mode: PmSyncMode, ver: number): PmDatabaseFields {
  return {
    mode,
    canWrite: false,
    uid: null,
    db: null,
    user: null,
    feat: {},
    sugg: {},
    dec: {},
    flow: {},
    task: {},
    idea: {},
    heal: {},
    vari: {},
    list: {},
    sample: null,
    comments: null,
    agentTasks: null,
    names: {},
    loaded: {},
    pending: 0,
    ver,
  };
}

/** Own PM mutations while preserving the legacy object and databaseStore contract. */
export function createPmDatabaseState<T extends PmDatabaseFields>(target: T) {
  const defaults = emptyPmFields("local", 0);
  const record = target as unknown as Record<string, unknown>;
  for (const key of databaseFields) {
    if (record[key] === undefined) record[key] = defaults[key];
  }
  const store = bindPmDatabase(target);

  return {
    store,
    resetForConnection() {
      const current = store.getState();
      if (current.pending !== 0) {
        throw new Error("Cannot reset PM state while operations are pending");
      }
      store.setState(
        emptyPmFields("connecting", current.ver + 1) as Partial<
          Pick<T, keyof PmDatabaseFields>
        >,
      );
    },
    setConnection(db: PmDatabaseFields["db"], user: PmDatabaseFields["user"]) {
      store.setState({
        db,
        user,
      } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    setUserId(uid: PmDatabaseFields["uid"]) {
      store.setState({ uid } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    setInference(sample: PmDatabaseFields["sample"]) {
      store.setState({ sample } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    setComments(comments: PmDatabaseFields["comments"]) {
      store.setState({ comments } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    setAgentTasks(agentTasks: PmDatabaseFields["agentTasks"]) {
      store.setState({ agentTasks } as Partial<
        Pick<T, keyof PmDatabaseFields>
      >);
    },
    mergeNames(names: Record<string, string>) {
      store.setState({
        names: { ...store.getState().names, ...names },
      } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    setRecord(
      kind: PmCollectionKind,
      id: string,
      record: Record<string, unknown>,
    ) {
      store.setState({
        [kind]: { ...store.getState()[kind], [id]: record },
      } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    replaceRecords(kind: PmCollectionKind, records: PmRecordMap) {
      store.setState({
        [kind]: records,
      } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    deleteRecord(kind: PmCollectionKind, id: string) {
      const records = { ...store.getState()[kind] };
      delete records[id];
      store.setState({
        [kind]: records,
      } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    changePendingCount(delta: number) {
      const pending = store.getState().pending + delta;
      store.setState({ pending } as Partial<Pick<T, keyof PmDatabaseFields>>);
      return pending;
    },
    bumpVersion() {
      const ver = store.getState().ver + 1;
      store.setState({ ver } as Partial<Pick<T, keyof PmDatabaseFields>>);
      return ver;
    },
    setCanWrite(canWrite: boolean) {
      store.setState({ canWrite } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    setMode(mode: PmSyncMode) {
      store.setState({ mode } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
    markCollectionLoaded(kind: PmCollectionKind) {
      store.setState({
        loaded: { ...store.getState().loaded, [kind]: true },
      } as Partial<Pick<T, keyof PmDatabaseFields>>);
    },
  };
}
