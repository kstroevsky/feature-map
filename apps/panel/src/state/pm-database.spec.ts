import { describe, expect, it } from "vitest";
import {
  bindPmDatabase,
  createPmDatabaseState,
  PM_COLLECTIONS,
  PM_COLLECTION_KINDS,
  type PmDatabaseFields,
} from "./pm-database";

const initial: PmDatabaseFields = {
  mode: "local",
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
  ver: 0,
};

describe("PM database state", () => {
  it("maps task records to the shared pmTasks collection", () => {
    expect(PM_COLLECTIONS.task).toBe("pmTasks");
    expect(PM_COLLECTION_KINDS).toContain("task");
  });

  it("publishes legacy and store updates through one state owner", () => {
    const legacyState = { ...initial };
    const database = bindPmDatabase(legacyState);

    legacyState.mode = "live";
    legacyState.feat = { export: { note: "legacy update" } };
    const observations: number[] = [];
    database.subscribe((state) => observations.push(state.pending));
    legacyState.pending = 1;

    expect(database.getState()).toMatchObject({
      mode: "live",
      feat: { export: { note: "legacy update" } },
      pending: 1,
    });

    database.setState({
      canWrite: true,
      feat: { settings: { note: "store update" } },
      pending: 2,
    });

    expect(legacyState).toMatchObject({
      canWrite: true,
      feat: { settings: { note: "store update" } },
      pending: 2,
    });
    expect(observations).toEqual([1, 2]);
  });

  it("keeps legacy fields enumerable and replaceable during migration", () => {
    const legacyState = { ...initial };
    bindPmDatabase(legacyState);

    expect(Object.keys(legacyState)).toContain("feat");
    expect(Object.getOwnPropertyDescriptor(legacyState, "feat")).toMatchObject({
      configurable: true,
      enumerable: true,
    });
  });

  it("owns record, permission, load, and synchronization mutations", () => {
    const legacyState = { ...initial, loaded: { sugg: true } };
    const database = createPmDatabaseState(legacyState);
    const originalRecords = legacyState.feat;
    const feature = { priority: "high" };

    database.setRecord("feat", "feature-1", feature);
    expect(legacyState.feat).not.toBe(originalRecords);
    expect(legacyState.feat).toEqual({ "feature-1": feature });

    database.setRecord("feat", "feature-2", { note: "temporary" });
    database.deleteRecord("feat", "feature-2");
    expect(database.store.getState().feat).toEqual({ "feature-1": feature });

    const snapshot = { "feature-3": { note: "from snapshot" } };
    database.replaceRecords("feat", snapshot);
    expect(legacyState.feat).toBe(snapshot);

    expect(database.changePendingCount(2)).toBe(2);
    expect(database.changePendingCount(-1)).toBe(1);
    expect(database.bumpVersion()).toBe(1);
    database.setCanWrite(true);
    database.setMode("live");
    database.markCollectionLoaded("feat");

    expect(database.store.getState()).toMatchObject({
      canWrite: true,
      mode: "live",
      loaded: { feat: true, sugg: true },
      pending: 1,
      ver: 1,
    });
    expect(legacyState).toMatchObject({
      canWrite: true,
      mode: "live",
      loaded: { feat: true, sugg: true },
      pending: 1,
      ver: 1,
    });
  });

  it("owns host connection, service, identity, and profile updates", () => {
    const legacyState = { ...initial };
    const database = createPmDatabaseState(legacyState);
    const db = {} as NonNullable<PmDatabaseFields["db"]>;
    const user = {} as NonNullable<PmDatabaseFields["user"]>;
    const inference = (() =>
      Promise.resolve({ text: "answer" })) as NonNullable<
      PmDatabaseFields["sample"]
    >;
    const comments = {} as NonNullable<PmDatabaseFields["comments"]>;
    const agentTasks = {} as NonNullable<PmDatabaseFields["agentTasks"]>;

    database.setConnection(db, user);
    database.setUserId("user-1");
    database.setInference(inference);
    database.setComments(comments);
    database.setAgentTasks(agentTasks);
    database.mergeNames({ "user-1": "Ada", "user-2": "Grace" });
    database.mergeNames({ "user-2": "Grace Hopper", "user-3": "Linus" });

    expect(database.store.getState()).toMatchObject({
      db,
      user,
      uid: "user-1",
      sample: inference,
      comments,
      agentTasks,
      names: {
        "user-1": "Ada",
        "user-2": "Grace Hopper",
        "user-3": "Linus",
      },
    });
    expect(legacyState).toMatchObject({
      db,
      user,
      uid: "user-1",
      sample: inference,
      comments,
      agentTasks,
      names: {
        "user-1": "Ada",
        "user-2": "Grace Hopper",
        "user-3": "Linus",
      },
    });
  });

  it("clears host-owned records and metadata after pending operations settle", () => {
    const legacyState: PmDatabaseFields = {
      ...initial,
      mode: "live",
      canWrite: true,
      uid: "old-user",
      db: {} as NonNullable<PmDatabaseFields["db"]>,
      user: {} as NonNullable<PmDatabaseFields["user"]>,
      comments: {} as NonNullable<PmDatabaseFields["comments"]>,
      agentTasks: {} as NonNullable<PmDatabaseFields["agentTasks"]>,
      feat: { old: { title: "Old host" } },
      sugg: { old: { title: "Old suggestion" } },
      task: { old: { status: "running" } },
      names: { "old-user": "Old user" },
      loaded: { feat: true, sugg: true },
      ver: 4,
    };
    const database = createPmDatabaseState(legacyState);

    database.resetForConnection();

    expect(database.store.getState()).toMatchObject({
      mode: "connecting",
      canWrite: false,
      uid: null,
      db: null,
      user: null,
      comments: null,
      agentTasks: null,
      feat: {},
      sugg: {},
      task: {},
      names: {},
      loaded: {},
      pending: 0,
      ver: 5,
    });
  });

  it("refuses to clear host-owned state while writes are pending", () => {
    const legacyState = { ...initial, pending: 1 };
    const database = createPmDatabaseState(legacyState);

    expect(() => database.resetForConnection()).toThrow(
      "Cannot reset PM state while operations are pending",
    );
    expect(database.store.getState().pending).toBe(1);
  });

  it("fills only missing fields when given an empty or partial target", () => {
    const partial = {
      uid: "u1",
      feat: { export: { priority: "must" } },
    } as unknown as PmDatabaseFields;
    const database = createPmDatabaseState(partial);

    expect(database.store.getState()).toMatchObject({
      mode: "local",
      canWrite: false,
      uid: "u1",
      feat: { export: { priority: "must" } },
      sugg: {},
      task: {},
      pending: 0,
      ver: 0,
    });
  });
});
