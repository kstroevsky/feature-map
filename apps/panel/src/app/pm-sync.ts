// Artifact host connection, PM database write coordination, snapshot sync, and sync status.
import type { PageHost } from "../ports/page-host";
import { workspaceHistoryController } from "./commands";
import { dict, newId, sameServerDocument, toast } from "./dom";
import { fmCore, fmState, panelWindow, type PmState } from "./globals";
import { BYID, FLOWBY } from "./project-data";
import { rtRenderTopbar, rtScheduleRender } from "./runtime";
import { registerFlows } from "./selectors";
import {
  COL,
  KINDS,
  loadSeen,
  panelAssistantState,
  PM,
  pmDatabase,
} from "./ui-state";

export interface SyncStatusView {
  status: string;
  text: string;
  title: string;
}

const SYNC_TEXT: Record<string, string> = {
  local: "Not connected",
  connecting: "Connecting…",
  live: "Decisions saved",
  saving: "Saving…",
  readonly: "View only",
  stale: "Can't reach saved decisions",
  error: "Not saved",
};

const SYNC_TITLE: Record<string, string> = {
  local:
    "This copy is not open in Claude, so priorities, notes and decisions cannot be saved here.",
  live: "Priorities, phase moves, notes and decisions are saved for everyone with edit access.",
  readonly: "You can see decisions; recording them needs edit access.",
  stale:
    "The saved decisions have not loaded yet; what you see may be out of date.",
};

type PmCollectionKey =
  | "feat"
  | "sugg"
  | "dec"
  | "flow"
  | "task"
  | "idea"
  | "heal"
  | "vari"
  | "list";

function pmBucket(
  pm: PmState,
  kind: string,
): Record<string, Record<string, unknown>> {
  return pm[kind as PmCollectionKey] as unknown as Record<
    string,
    Record<string, unknown>
  >;
}

let syncStatus: SyncStatusView = {
  status: "local",
  text: "Not connected",
  title: "",
};
let agentTaskAvailabilitySequence = 0;
let connectionDrainAllowsRetries = false;
let injectedHost: PageHost | null = null;
let connectionSequence = 0;
let connectionTimeout: ReturnType<typeof setTimeout> | null = null;
let stopCollectionSubscriptions: (() => void) | null = null;
let asked = dict<number>();

let documentOperationClock!: ReturnType<
  ReturnType<typeof fmState>["createDocumentOperationClock"]
>;
let writeScheduler!: ReturnType<
  ReturnType<typeof fmState>["createDocumentWriteScheduler"]
>;
let pendingWrites!: ReturnType<
  ReturnType<typeof fmState>["createPendingWriteQueue"]
>;
export let writeFailureStore!: ReturnType<
  ReturnType<typeof fmState>["createDocumentWriteFailureStore"]
>;
let recentDocumentWrites!: ReturnType<
  ReturnType<typeof fmState>["createRecentDocumentWriteStore"]
>;
let localVersions!: ReturnType<
  ReturnType<typeof fmState>["createLocalDocumentVersionStore"]
>;
let serverDocumentCache!: ReturnType<
  ReturnType<typeof fmState>["createServerDocumentCacheStore"]
>;
let documentSnapshotRefreshes!: ReturnType<
  ReturnType<typeof fmState>["createDocumentSnapshotRefreshStore"]
>;
let writeCoordinator!: ReturnType<
  ReturnType<typeof fmState>["createDocumentWriteCoordinator"]
>;
export let agentTaskController!: ReturnType<
  ReturnType<typeof fmState>["createAgentTaskController"]
>;

export function getSyncStatus(): SyncStatusView {
  return syncStatus;
}

export function nextAvailabilityToken(): number {
  return ++agentTaskAvailabilitySequence;
}

export function currentAvailabilityToken(): number {
  return agentTaskAvailabilitySequence;
}

export function currentOperationSequence(): number {
  return documentOperationClock.currentSequence();
}

function compareVersions(a: unknown, b: unknown) {
  const core = fmCore();
  return core.compareDocumentVersions(
    a as Parameters<typeof core.compareDocumentVersions>[0],
    b as Parameters<typeof core.compareDocumentVersions>[1],
    documentOperationClock.sessionId,
  );
}

function sameSessionVersion(a: unknown, b: unknown) {
  return documentOperationClock.sameSessionVersion(
    a as Parameters<typeof documentOperationClock.sameSessionVersion>[0],
    b as Parameters<typeof documentOperationClock.sameSessionVersion>[1],
  );
}

function writeFailureList(key: string) {
  return writeFailureStore.getState().getDocumentFailures(key).slice();
}

function setWriteFailureList(
  key: string,
  failures: ReturnType<typeof writeFailureList>,
) {
  writeFailureStore.getState().setDocumentFailures(key, failures);
}

function clearConfirmedWriteFailure(
  key: string,
  saved: unknown,
  previous: unknown,
) {
  const failures = writeFailureList(key);
  if (!failures.length) return;
  const stateApi = fmState();
  setWriteFailureList(
    key,
    stateApi.reconcileDocumentWriteFailures(
      failures,
      saved as Parameters<typeof stateApi.reconcileDocumentWriteFailures>[1],
      previous as Parameters<typeof stateApi.reconcileDocumentWriteFailures>[2],
    ),
  );
}

function isServerConfirmedSnapshot(
  snapshot:
    | { metadata?: { fromCache?: boolean; hasPendingWrites?: boolean } }
    | null
    | undefined,
) {
  const metadata = snapshot?.metadata;
  return !(metadata && (metadata.fromCache || metadata.hasPendingWrites));
}

function setSync(status: string, text?: string): void {
  if (status !== "saving" && status !== "error") {
    pmDatabase.setMode(status as Parameters<typeof pmDatabase.setMode>[0]);
  }
  syncStatus = {
    status,
    text: text || SYNC_TEXT[status] || status,
    title: SYNC_TITLE[status] || "",
  };
  rtRenderTopbar();
}

function updateWriteSync(savedText?: string): void {
  if (!PM.canWrite) {
    setSync("readonly");
    return;
  }
  if (PM.pending) {
    setSync("saving");
    return;
  }
  let latestFailure: { sequence: number; message: string } | null = null;
  for (const key of writeFailureStore.getState().documentKeys()) {
    for (const failed of writeFailureList(key)) {
      if (!latestFailure || failed.sequence > latestFailure.sequence) {
        latestFailure = failed;
      }
    }
  }
  if (latestFailure) {
    setSync("error", latestFailure.message);
    return;
  }
  setSync("live", savedText || "Saved");
}

function logChange(
  kind: string,
  id: string,
  patch: unknown,
  prev: unknown,
  at: string,
  operationId: string,
) {
  if (!PM.db) return;
  const key =
    "op-" +
    String(operationId)
      .replace(/[^A-Za-z0-9_-]/g, "-")
      .slice(0, 180);
  try {
    Promise.resolve(
      PM.db
        .collection("pmLog")
        .doc(key)
        .set({
          operationId,
          kind,
          id,
          patch,
          prev: prev || null,
          by: PM.uid || null,
          at,
        }),
    ).catch(() => {
      /* audit log is best effort */
    });
  } catch {
    /* idem */
  }
}

let planDocumentOverwriteNotices!: ReturnType<
  ReturnType<typeof fmState>["createDocumentOverwriteNoticePlanner"]
>;

function noticeOverwrites(
  k: string,
  m: Record<string, unknown>,
  previous: Record<string, unknown>,
) {
  for (const action of planDocumentOverwriteNotices(
    k,
    m as Parameters<typeof planDocumentOverwriteNotices>[1],
    previous as Parameters<typeof planDocumentOverwriteNotices>[2],
    PM.uid,
  )) {
    if (action.type === "clearRecentWrite") {
      recentDocumentWrites.clear(action.key);
      continue;
    }
    if (action.type === "changed") {
      const what = BYID[action.id]
        ? `“${BYID[action.id]!.name}”`
        : k === "flow" && FLOWBY[action.id]
          ? `“${FLOWBY[action.id]!.title}”`
          : "a record you just changed";
      toast(
        `${PM.names[String(action.by)] || "Someone else"} changed ${what} while your edit was recent. The saved version is now shown.`,
      );
      continue;
    }
    toast(
      `${k === "idea" ? "A note" : "A record"} you just changed was deleted. The saved version is now shown.`,
    );
  }
}

export function write(
  kind: string,
  id: string,
  patch: Record<string, unknown>,
  remove?: boolean,
): void {
  writeCoordinator.write(kind, id, patch, !!remove);
}

function waitForPendingOperations(isCurrentConnection: () => boolean) {
  return new Promise<boolean>((resolve) => {
    let unsubscribe: (() => void) | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = (drained: boolean) => {
      if (settleTimer !== null) clearTimeout(settleTimer);
      if (unsubscribe) unsubscribe();
      resolve(drained);
    };
    const check = () => {
      if (!isCurrentConnection()) {
        finish(false);
        return;
      }
      if (PM.pending || settleTimer !== null) return;
      settleTimer = setTimeout(() => {
        settleTimer = null;
        if (!isCurrentConnection()) {
          finish(false);
          return;
        }
        if (PM.pending) {
          check();
          return;
        }
        finish(true);
      }, 0);
    };
    unsubscribe = pmDatabase.store.subscribe(check);
    check();
  });
}

function resetConnectionScopedState() {
  pmDatabase.resetForConnection();
  pendingWrites.clearAll();
  localVersions.clearAll();
  serverDocumentCache.clearAll();
  documentSnapshotRefreshes.clearAll();
  recentDocumentWrites.clearAll();
  writeFailureStore.getState().clearAll();
  asked = dict();
}

function resolveNames(isCurrentConnection: () => boolean) {
  if (!PM.user || typeof PM.user.profiles !== "function") return;
  const ids: string[] = [];
  for (const k of KINDS) {
    const bucket = pmBucket(PM, k);
    for (const id of Object.keys(bucket)) {
      const by = bucket[id]?.by;
      if (typeof by === "string" && by && !asked[by]) {
        asked[by] = 1;
        ids.push(by);
      }
    }
  }
  if (!ids.length) return;
  PM.user.profiles(ids).then(
    (ps) => {
      if (!isCurrentConnection()) return;
      const names: Record<string, string> = {};
      for (const id of ids) if (ps?.[id]) names[id] = ps[id].name || "";
      pmDatabase.mergeNames(names);
      // What is new was put into words without them.
      pmDatabase.bumpVersion();
      rtScheduleRender();
    },
    () => {
      /* names are optional */
    },
  );
}

export async function connect(): Promise<void> {
  const FMS = fmState();
  const sequence = ++connectionSequence;
  if (connectionTimeout !== null) {
    clearTimeout(connectionTimeout);
    connectionTimeout = null;
  }
  if (stopCollectionSubscriptions) {
    stopCollectionSubscriptions();
    stopCollectionSubscriptions = null;
  }
  const isCurrentConnection = () => sequence === connectionSequence;
  connectionDrainAllowsRetries = connectionDrainAllowsRetries || PM.canWrite;
  pmDatabase.setConnection(null, null);
  pmDatabase.setUserId(null);
  pmDatabase.setCanWrite(false);
  pmDatabase.setInference(null);
  pmDatabase.setComments(null);
  pmDatabase.setAgentTasks(null);
  agentTaskAvailabilitySequence += 1;
  setSync("connecting");

  let host: PageHost | null = injectedHost;
  if (!host) {
    try {
      host = panelWindow.FMHost?.detect() || null;
    } catch {
      host = null;
    }
  }
  const pendingOperationsDrained =
    await waitForPendingOperations(isCurrentConnection);
  if (!pendingOperationsDrained || !isCurrentConnection()) return;
  connectionDrainAllowsRetries = false;
  resetConnectionScopedState();

  if (!host) {
    if (!isCurrentConnection()) return;
    setSync("local");
    rtScheduleRender();
    return;
  }
  setSync("connecting");
  const timer = setTimeout(() => {
    if (connectionTimeout === timer) connectionTimeout = null;
    if (isCurrentConnection() && Object.keys(PM.loaded).length < KINDS.length) {
      setSync("stale");
    }
  }, 10000);
  const clearConnTimer = () => {
    clearTimeout(timer);
    if (connectionTimeout === timer) connectionTimeout = null;
  };
  connectionTimeout = timer;

  const loadOptionalPort = <T>(
    promise: Promise<T | null>,
    apply: (value: T | null) => void,
  ) => {
    promise.then(
      (value) => {
        if (!isCurrentConnection()) return;
        apply(value || null);
        rtScheduleRender();
      },
      () => {},
    );
  };
  loadOptionalPort(host.inference(), pmDatabase.setInference);
  loadOptionalPort(host.comments(), pmDatabase.setComments);
  loadOptionalPort(host.agentTasks(), pmDatabase.setAgentTasks);

  const [db, user] = await Promise.all([
    host.database().catch(() => null),
    host.identity().catch(() => null),
  ]);
  if (!isCurrentConnection()) return;
  let userId: string | null = null;
  if (user) {
    try {
      userId = await user.id();
    } catch {
      userId = null;
    }
    if (!isCurrentConnection()) return;
  }
  if (!db) {
    clearConnTimer();
    pmDatabase.setConnection(null, user);
    pmDatabase.setUserId(userId);
    pmDatabase.setCanWrite(false);
    setSync("local");
    rtScheduleRender();
    return;
  }

  const writeAccess = await host.resolveWriteAccess(user, isCurrentConnection);
  if (!writeAccess || !isCurrentConnection()) return;
  pmDatabase.setConnection(db, user);
  pmDatabase.setUserId(userId);
  pmDatabase.setCanWrite(writeAccess.canWrite);
  loadSeen(isCurrentConnection, rtScheduleRender).catch(() => {});

  const applyCollectionSnapshot = FMS.createCollectionSnapshotApplier({
    pendingWrites,
    localVersions,
    serverDocumentCache,
    documentSnapshotRefreshes,
    isCollectionLoaded: (kind) => !!PM.loaded[kind],
    markCollectionLoaded: (kind) =>
      pmDatabase.markCollectionLoaded(
        kind as Parameters<typeof pmDatabase.markCollectionLoaded>[0],
      ),
    sameSessionVersion,
    compareVersions,
    sameServerDocument,
    isServerConfirmedSnapshot,
    noticeOverwrites: noticeOverwrites as Parameters<
      typeof FMS.createCollectionSnapshotApplier
    >[0]["noticeOverwrites"],
    clearConfirmedWriteFailures: (kind, documents, previous) => {
      const prefix = kind + "/";
      for (const key of writeFailureStore.getState().documentKeys()) {
        if (!key.startsWith(prefix)) continue;
        const id = key.slice(prefix.length);
        clearConfirmedWriteFailure(key, documents[id], previous[id]);
      }
    },
    onSnapshotApplied: (kind, documents) => {
      if (!isCurrentConnection()) return;
      pmDatabase.replaceRecords(
        kind as Parameters<typeof pmDatabase.replaceRecords>[0],
        documents as Parameters<typeof pmDatabase.replaceRecords>[1],
      );
      pmDatabase.bumpVersion();
      if (kind === "vari") registerFlows();
      if (Object.keys(PM.loaded).length === KINDS.length) {
        clearConnTimer();
        if (!PM.pending) updateWriteSync("Decisions saved");
      }
      resolveNames(isCurrentConnection);
      rtScheduleRender();
    },
  });

  const reportReadError = (err: unknown) => {
    if (!isCurrentConnection()) return;
    clearConnTimer();
    const code = (err as { code?: string } | null)?.code;
    if (code === "revoked") {
      pmDatabase.setCanWrite(false);
      setSync("readonly");
    } else {
      setSync("stale");
    }
    rtScheduleRender();
  };

  try {
    stopCollectionSubscriptions = FMS.createCollectionSubscriptionController({
      isCurrentDatabase: (candidate) =>
        isCurrentConnection() && PM.db === candidate,
      isPending: () => !!PM.pending,
      currentOperationSequence,
      applySnapshot: applyCollectionSnapshot,
      reportReadError,
    })(
      db as Parameters<
        ReturnType<typeof FMS.createCollectionSubscriptionController>
      >[0],
      KINDS as Parameters<
        ReturnType<typeof FMS.createCollectionSubscriptionController>
      >[1],
      COL,
      writeAccess.permission,
    );
  } catch (err) {
    reportReadError(err);
  }
}

export function connectWith(
  db: unknown,
  user: unknown,
  services?: Record<string, unknown>,
): Promise<void> {
  injectedHost = panelWindow.FMHost.fromServices(
    Object.assign({}, services || {}, { db, user }),
  );
  return connect();
}

export function initPmSync(): void {
  const FMS = fmState();
  documentOperationClock = FMS.createDocumentOperationClock();
  writeScheduler = FMS.createDocumentWriteScheduler();
  pendingWrites = FMS.createPendingWriteQueue();
  writeFailureStore = FMS.createDocumentWriteFailureStore();
  recentDocumentWrites = FMS.createRecentDocumentWriteStore();
  localVersions = FMS.createLocalDocumentVersionStore();
  serverDocumentCache = FMS.createServerDocumentCacheStore();
  documentSnapshotRefreshes = FMS.createDocumentSnapshotRefreshStore();

  planDocumentOverwriteNotices = FMS.createDocumentOverwriteNoticePlanner({
    recentDocumentWrites,
    pendingWrites,
    localVersions,
    getWriteFailures: writeFailureList,
  });

  const refreshQueuedWriteBase = FMS.createQueuedWriteBaseRefresher({
    documentSnapshotRefreshes,
    serverDocumentCache,
    localVersions,
    isServerConfirmedSnapshot,
    sameServerDocument,
  });

  const applyDocument = (kind: string, id: string, saved: unknown) => {
    if (saved) {
      pmDatabase.setRecord(
        kind as Parameters<typeof pmDatabase.setRecord>[0],
        id,
        saved as Parameters<typeof pmDatabase.setRecord>[2],
      );
    } else {
      pmDatabase.deleteRecord(
        kind as Parameters<typeof pmDatabase.deleteRecord>[0],
        id,
      );
    }
  };
  const bumpVersionAndRender = () => {
    pmDatabase.bumpVersion();
    rtScheduleRender();
  };

  const refreshSavedDocument = FMS.createDocumentSnapshotRefreshController({
    documentSnapshotRefreshes,
    pendingWrites,
    serverDocumentCache,
    localVersions,
    isServerConfirmedSnapshot,
    sameServerDocument,
    noticeOverwrites: noticeOverwrites as Parameters<
      typeof FMS.createDocumentSnapshotRefreshController
    >[0]["noticeOverwrites"],
    clearConfirmedWriteFailure,
    applyDocument,
    changePendingCount: (delta) => pmDatabase.changePendingCount(delta),
    getPendingCount: () => PM.pending,
    canWrite: () => PM.canWrite,
    setSync,
    updateWriteSync,
    bumpVersionAndRender,
  });

  writeCoordinator = FMS.createDocumentWriteCoordinator({
    operationClock: documentOperationClock,
    recentDocumentWrites,
    localVersions,
    serverDocumentCache,
    documentSnapshotRefreshes,
    pendingWrites,
    writeScheduler,
    writeFailures: {
      getDocumentFailures: (key) =>
        writeFailureStore.getState().getDocumentFailures(key),
      setDocumentFailures: (key, failures) =>
        writeFailureStore.getState().setDocumentFailures(key, failures),
    },
    retry: FMS.createWriteRetrier(
      () => PM.canWrite || connectionDrainAllowsRetries,
    ),
    refreshQueuedWriteBase,
    canStartWrite: () => !!PM.db && PM.canWrite,
    canRetryWrite: () => PM.canWrite || connectionDrainAllowsRetries,
    getCurrentDocument: (kind, id) =>
      (pmBucket(PM, kind)[id] || null) as ReturnType<
        Parameters<
          typeof FMS.createDocumentWriteCoordinator
        >[0]["getCurrentDocument"]
      >,
    getUserId: () => PM.uid || null,
    getDocument: (kind, id) =>
      PM.db!.collection(COL[kind]!).doc(id) as ReturnType<
        Parameters<typeof FMS.createDocumentWriteCoordinator>[0]["getDocument"]
      >,
    isCollectionLoaded: (kind) => !!PM.loaded[kind],
    getPendingCount: () => PM.pending,
    changePendingCount: (delta) => pmDatabase.changePendingCount(delta),
    applyDocument,
    setCanWrite: (canWrite) => pmDatabase.setCanWrite(canWrite),
    setSync,
    scheduleRender: rtScheduleRender,
    bumpVersionAndRender,
    updateWriteSync,
    recordWorkspaceChange: (kind, id, patch, remove) =>
      workspaceHistoryController.recordChange(kind, id, patch, remove),
    logChange,
    noticeOverwrites: noticeOverwrites as Parameters<
      typeof FMS.createDocumentWriteCoordinator
    >[0]["noticeOverwrites"],
    refreshSavedDocument,
  });

  agentTaskController = FMS.createAgentTaskController({
    getTaskPort: () => PM.agentTasks,
    getUserId: () => PM.uid,
    canWrite: () => !!PM.canWrite,
    getTask: (id) =>
      PM.task[id] as ReturnType<
        Parameters<typeof FMS.createAgentTaskController>[0]["getTask"]
      >,
    write: (id, patch) => writeCoordinator.writeAndWait("task", id, patch),
    createId: () => newId(),
    now: () => new Date().toISOString(),
    onPersistenceError: (id) => {
      const task = PM.task[id];
      for (const fid of task?.featureIds || []) {
        panelAssistantState.setTaskNotice(
          fid,
          "The task was sent, but its latest status could not be saved.",
        );
      }
      toast("An agent task was sent, but its status could not be saved.");
      rtScheduleRender();
    },
  });
}
