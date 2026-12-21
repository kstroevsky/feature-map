import type {
  CollectionPort,
  CollectionSnapshot,
  DatabasePort,
  DocumentPort,
  IdentityPort,
  PageHost,
  SnapshotDocument,
} from "../../ports/page-host";
import { resolveWriteAccess } from "./capabilities";

export const STANDALONE_STORAGE_PREFIX = "fmap-standalone-db:";
const STORAGE_PROBE_KEY = "__fmap_standalone_storage_probe__";

export type StandaloneHostMode = "read-only" | "local";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StorageEventLike {
  key: string | null;
}

export interface StorageEventTargetLike {
  addEventListener(
    type: "storage",
    listener: (event: StorageEventLike) => void,
  ): void;
  removeEventListener(
    type: "storage",
    listener: (event: StorageEventLike) => void,
  ): void;
}

export interface StandaloneHostOptions {
  mode?: StandaloneHostMode;
  projectKey?: string;
  userId?: string;
  userName?: string;
  storage?: StorageLike | null;
  eventTarget?: StorageEventTargetLike | null;
  initialDocuments?: Record<
    string,
    Record<string, Record<string, unknown>>
  > | null;
}

export interface StandalonePageHost extends PageHost {
  readonly mode: StandaloneHostMode;
  readonly storagePrefix: string;
  dispose(): void;
}

type CollectionMap = Record<string, Record<string, unknown>>;

interface Subscription {
  listener: (snapshot: CollectionSnapshot) => void;
  active: boolean;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isValidKey(value: unknown): value is string {
  return (
    typeof value === "string" && value.length > 0 && !UNSAFE_KEYS.has(value)
  );
}

function normalizeProjectKey(raw?: string): string {
  const slug = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "default";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || Object.getPrototypeOf(proto) === null;
}

function sanitizeClone(value: unknown, seen = new WeakSet<object>()): unknown {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "object") {
    throw { code: "invalid_argument", message: "Unsupported value type" };
  }
  if (seen.has(value)) {
    throw { code: "invalid_argument", message: "Circular document value" };
  }
  seen.add(value);
  if (Array.isArray(value)) {
    const out = value.map((item) =>
      item === undefined ? null : sanitizeClone(item, seen),
    );
    seen.delete(value);
    return out;
  }
  if (!isPlainObject(value)) {
    seen.delete(value);
    throw { code: "invalid_argument", message: "Expected plain object" };
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const item = value[key];
    if (item !== undefined) out[key] = sanitizeClone(item, seen);
  }
  seen.delete(value);
  return out;
}

function cloneDocument(value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw { code: "invalid_argument", message: "Document must be an object" };
  }
  return sanitizeClone(value) as Record<string, unknown>;
}

function mergeFields(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...current };
  for (const key of Object.keys(patch)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const value = patch[key];
    if (value === undefined) continue;
    const existing = result[key];
    result[key] =
      isPlainObject(value) && isPlainObject(existing)
        ? mergeFields(existing, value)
        : sanitizeClone(value);
  }
  return result;
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; code?: number | string };
  return (
    err.name === "QuotaExceededError" ||
    err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    err.code === 22 ||
    err.code === 1014 ||
    err.code === "quota_exceeded"
  );
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: StorageLike })
      .localStorage;
    if (
      !candidate ||
      typeof candidate.getItem !== "function" ||
      typeof candidate.setItem !== "function" ||
      typeof candidate.removeItem !== "function"
    ) {
      return null;
    }
    // Verify read access first; if localStorage is readable but currently at quota,
    // keep returning it so existing records stay readable/deletable and writes report quota_exceeded.
    candidate.getItem(STORAGE_PROBE_KEY);
    try {
      candidate.setItem(STORAGE_PROBE_KEY, "1");
      candidate.removeItem(STORAGE_PROBE_KEY);
    } catch (error) {
      if (!isQuotaError(error)) return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

function resolveDefaultEventTarget(): StorageEventTargetLike | null {
  const candidate = globalThis as unknown as Partial<StorageEventTargetLike>;
  return typeof candidate.addEventListener === "function" &&
    typeof candidate.removeEventListener === "function"
    ? (candidate as StorageEventTargetLike)
    : null;
}

function parseCollectionJson(raw: string | null): CollectionMap | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;
    const map: CollectionMap = Object.create(null);
    for (const id of Object.keys(parsed)) {
      if (UNSAFE_KEYS.has(id)) continue;
      const doc = parsed[id];
      if (isPlainObject(doc)) {
        map[id] = cloneDocument(doc);
      }
    }
    return map;
  } catch {
    return null;
  }
}

function serializeCollection(map: CollectionMap): string {
  const plain: Record<string, Record<string, unknown>> = {};
  for (const id of Object.keys(map)) {
    plain[id] = map[id]!;
  }
  return JSON.stringify(plain);
}

/**
 * Standalone browser PageHost implementing the application ports without Claude.
 * - `read-only`: serves optional seeded documents and rejects writes with `revoked`.
 * - `local`: persists PM collections to `localStorage` under a dedicated prefix
 *   (`fmap-standalone-db:<project>:`) isolated from C5 viewer storage keys.
 */
export function createStandaloneHost(
  options: StandaloneHostOptions = {},
): StandalonePageHost {
  const mode: StandaloneHostMode =
    options.mode === "local" ? "local" : "read-only";
  const storagePrefix = `${STANDALONE_STORAGE_PREFIX}${normalizeProjectKey(options.projectKey)}:`;
  const defaultUserId =
    mode === "local" ? "standalone-editor" : "standalone-viewer";
  const userId = isValidKey(options.userId) ? options.userId : defaultUserId;
  const userName =
    options.userName || (mode === "local" ? "Local editor" : "Viewer");

  const storage: StorageLike | null =
    mode === "local"
      ? options.storage !== undefined
        ? options.storage
        : resolveDefaultStorage()
      : null;

  const eventTarget: StorageEventTargetLike | null =
    mode === "local" && storage
      ? options.eventTarget !== undefined
        ? options.eventTarget
        : resolveDefaultEventTarget()
      : null;

  const seedDocuments: Record<string, CollectionMap> = Object.create(null);
  if (options.initialDocuments && isPlainObject(options.initialDocuments)) {
    for (const colName of Object.keys(options.initialDocuments)) {
      if (!isValidKey(colName)) continue;
      const col = options.initialDocuments[colName];
      if (!isPlainObject(col)) continue;
      const entries: CollectionMap = Object.create(null);
      for (const id of Object.keys(col)) {
        if (!isValidKey(id)) continue;
        if (isPlainObject(col[id])) {
          entries[id] = cloneDocument(col[id]);
        }
      }
      if (Object.keys(entries).length > 0) {
        seedDocuments[colName] = entries;
      }
    }
  }

  const cache: Record<string, CollectionMap> = Object.create(null);
  const listeners = new Map<string, Set<Subscription>>();
  let disposed = false;

  function cloneMap(source: CollectionMap): CollectionMap {
    const out: CollectionMap = Object.create(null);
    for (const id of Object.keys(source)) {
      out[id] = cloneDocument(source[id]);
    }
    return out;
  }

  function seededCopy(name: string): CollectionMap {
    return seedDocuments[name]
      ? cloneMap(seedDocuments[name]!)
      : Object.create(null);
  }

  function loadCollection(name: string): CollectionMap {
    if (cache[name]) return cache[name]!;
    if (storage) {
      let raw: string | null;
      try {
        raw = storage.getItem(`${storagePrefix}${name}`);
      } catch {
        throw { code: "unavailable", message: "Browser storage unavailable" };
      }
      const stored = parseCollectionJson(raw);
      if (stored !== null) {
        cache[name] = stored;
        return stored;
      }
    }
    const next = seededCopy(name);
    cache[name] = next;
    return next;
  }

  function reloadFromStorage(name: string): CollectionMap {
    if (!storage) return loadCollection(name);
    let raw: string | null;
    try {
      raw = storage.getItem(`${storagePrefix}${name}`);
    } catch {
      return cache[name] || seededCopy(name);
    }
    const stored = parseCollectionJson(raw);
    const next = stored !== null ? stored : seededCopy(name);
    cache[name] = next;
    return next;
  }

  function persistCollection(name: string, next: CollectionMap): void {
    if (!storage) {
      cache[name] = next;
      return;
    }
    const key = `${storagePrefix}${name}`;
    try {
      const ids = Object.keys(next);
      if (!ids.length && !seedDocuments[name]) {
        storage.removeItem(key);
      } else {
        // Keep "{}" stored when a seeded collection is emptied so deleted seeds stay deleted on reload.
        storage.setItem(key, serializeCollection(next));
      }
      cache[name] = next;
    } catch (error) {
      if (isQuotaError(error)) {
        throw { code: "quota_exceeded", message: "Browser storage quota full" };
      }
      throw { code: "unavailable", message: "Browser storage unavailable" };
    }
  }

  function buildSnapshotFromMap(map: CollectionMap): CollectionSnapshot {
    const docs: SnapshotDocument[] = Object.keys(map).map((id) => {
      const copy = cloneDocument(map[id]);
      return {
        id,
        exists: true,
        data: () => cloneDocument(copy),
      };
    });
    return {
      docs,
      metadata: { fromCache: false, hasPendingWrites: false },
    };
  }

  function buildSnapshot(name: string): CollectionSnapshot {
    return buildSnapshotFromMap(loadCollection(name));
  }

  function publish(name: string, preloaded?: CollectionMap): void {
    if (disposed) return;
    const subs = listeners.get(name);
    if (!subs || !subs.size) return;
    const snap = preloaded
      ? buildSnapshotFromMap(preloaded)
      : buildSnapshot(name);
    for (const token of [...subs]) {
      queueMicrotask(() => {
        if (!disposed && token.active) token.listener(snap);
      });
    }
  }

  const onStorageEvent = (event: StorageEventLike) => {
    if (disposed) return;
    if (event.key === null) {
      for (const name of new Set([
        ...Object.keys(cache),
        ...Object.keys(seedDocuments),
        ...listeners.keys(),
      ])) {
        const reloaded = reloadFromStorage(name);
        publish(name, reloaded);
      }
      return;
    }
    if (!event.key.startsWith(storagePrefix)) return;
    const name = event.key.slice(storagePrefix.length);
    if (!isValidKey(name)) return;
    const reloaded = reloadFromStorage(name);
    publish(name, reloaded);
  };

  if (eventTarget) {
    eventTarget.addEventListener("storage", onStorageEvent);
  }

  function collection(name: string): CollectionPort {
    if (!isValidKey(name)) {
      const invalidError = () =>
        Promise.reject({
          code: "invalid_argument",
          message: "Invalid collection name",
        });
      return {
        get: invalidError,
        onSnapshot(_onNext, onError) {
          if (onError) {
            queueMicrotask(() => {
              if (!disposed) {
                onError({
                  code: "invalid_argument",
                  message: "Invalid collection name",
                });
              }
            });
          }
          return () => {};
        },
        doc(): DocumentPort {
          return {
            get: invalidError,
            set: invalidError,
            update: invalidError,
            delete: invalidError,
          };
        },
      };
    }

    return {
      get: async () => buildSnapshot(name),
      onSnapshot(onNext, onError) {
        if (disposed) return () => {};
        let subs = listeners.get(name);
        if (!subs) {
          subs = new Set();
          listeners.set(name, subs);
        }
        const token: Subscription = { listener: onNext, active: true };
        subs.add(token);
        queueMicrotask(() => {
          if (disposed || !token.active) return;
          try {
            token.listener(buildSnapshot(name));
          } catch (error) {
            if (onError) onError(error);
          }
        });
        return () => {
          token.active = false;
          subs!.delete(token);
        };
      },
      doc(id: string): DocumentPort {
        return {
          async get() {
            if (!isValidKey(id)) {
              throw {
                code: "invalid_argument",
                message: "Invalid document ID",
              };
            }
            const map = loadCollection(name);
            const exists = Object.prototype.hasOwnProperty.call(map, id);
            const copy = exists ? cloneDocument(map[id]) : undefined;
            return {
              exists,
              data: () => (copy ? cloneDocument(copy) : undefined),
            };
          },
          async set(value: unknown) {
            if (mode !== "local") {
              throw { code: "revoked", message: "Standalone map is read-only" };
            }
            if (!isValidKey(id)) {
              throw {
                code: "invalid_argument",
                message: "Invalid document ID",
              };
            }
            const nextDoc = cloneDocument(value);
            const nextMap = cloneMap(loadCollection(name));
            nextMap[id] = nextDoc;
            persistCollection(name, nextMap);
            publish(name);
          },
          async update(patch: Record<string, unknown>) {
            if (mode !== "local") {
              throw { code: "revoked", message: "Standalone map is read-only" };
            }
            if (!isValidKey(id) || !isPlainObject(patch)) {
              throw { code: "invalid_argument", message: "Invalid patch" };
            }
            const current = loadCollection(name);
            if (!Object.prototype.hasOwnProperty.call(current, id)) {
              throw { code: "invalid_argument", message: "Document not found" };
            }
            const nextMap = cloneMap(current);
            nextMap[id] = mergeFields(nextMap[id]!, patch);
            persistCollection(name, nextMap);
            publish(name);
          },
          async delete() {
            if (mode !== "local") {
              throw { code: "revoked", message: "Standalone map is read-only" };
            }
            if (!isValidKey(id)) {
              throw {
                code: "invalid_argument",
                message: "Invalid document ID",
              };
            }
            const current = loadCollection(name);
            if (!Object.prototype.hasOwnProperty.call(current, id)) return;
            const nextMap = cloneMap(current);
            delete nextMap[id];
            persistCollection(name, nextMap);
            publish(name);
          },
        };
      },
    };
  }

  const db: DatabasePort = { collection };

  const identity: IdentityPort = {
    id: async () => userId,
    can: async (permission) => mode === "local" && permission === "data.write",
    isOwner: async () => mode === "local",
    canEdit: async () => mode === "local",
    profiles: async (ids) => {
      const result: Record<string, { name?: string }> = {};
      for (const requestedId of ids) {
        if (requestedId === userId && isValidKey(requestedId)) {
          result[requestedId] = { name: userName };
        }
      }
      return result;
    },
  };

  return {
    mode,
    storagePrefix,
    resolveWriteAccess,
    async database() {
      return db;
    },
    async identity() {
      return identity;
    },
    async inference() {
      return null;
    },
    async comments() {
      return null;
    },
    async agentTasks() {
      return null;
    },
    dispose() {
      disposed = true;
      if (eventTarget) {
        eventTarget.removeEventListener("storage", onStorageEvent);
      }
      for (const subs of listeners.values()) {
        for (const token of subs) token.active = false;
        subs.clear();
      }
      listeners.clear();
    },
  };
}
