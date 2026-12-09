import type {
  CommentsPort,
  DatabasePort,
  IdentityPort,
  InferencePort,
} from "../platform/hosts/ports";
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
  idea: PmRecordMap;
  heal: PmRecordMap;
  vari: PmRecordMap;
  list: PmRecordMap;
  sample: InferencePort | null;
  comments: CommentsPort | null;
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
  "idea",
  "heal",
  "vari",
  "list",
  "sample",
  "comments",
  "names",
  "loaded",
  "pending",
  "ver",
] as const satisfies readonly (keyof PmDatabaseFields)[];

/** Keep the legacy PM object compatible while Zustand owns its top-level state. */
export function bindPmDatabase<T extends PmDatabaseFields>(target: T) {
  return bindLegacyFields(target, databaseFields);
}
