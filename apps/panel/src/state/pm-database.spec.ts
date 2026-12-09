import { describe, expect, it } from "vitest";
import { bindPmDatabase, type PmDatabaseFields } from "./pm-database";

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
  idea: {},
  heal: {},
  vari: {},
  list: {},
  sample: null,
  comments: null,
  names: {},
  loaded: {},
  pending: 0,
  ver: 0,
};

describe("PM database state", () => {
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
});
