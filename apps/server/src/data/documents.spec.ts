import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, DocumentStore, type Change } from "./documents";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-docs-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return null;
};

describe("DocumentStore", () => {
  it("knows exactly the collections of the shared contract", () => {
    const schema = JSON.parse(
      fs.readFileSync(
        new URL(
          "../../../../tool/schemas/pm-documents.schema.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ) as { definitions: Record<string, unknown> };
    const shared = Object.keys(schema.definitions).filter((name) =>
      name.startsWith("pm"),
    );
    expect([...COLLECTIONS].sort()).toEqual(
      shared.filter((name) => name !== "pmLog").sort(),
    );
  });

  it("keeps documents after a restart", () => {
    new DocumentStore(dir).set("pmFeatures", "a", { priority: "high" }, "anna");
    expect(new DocumentStore(dir).all().pmFeatures).toEqual({
      a: { priority: "high", by: "anna" },
    });
  });

  it("merges an update into what others saved, field by field", () => {
    const store = new DocumentStore(dir);
    store.set("pmFeatures", "a", { priority: "high", x: { one: 1 } }, "anna");
    store.update("pmFeatures", "a", { note: "Later", x: { two: 2 } }, "boris");
    expect(store.get("pmFeatures", "a")).toEqual({
      priority: "high",
      note: "Later",
      x: { one: 1, two: 2 },
      by: "boris",
    });
  });

  it("refuses an update of a document that is not there, as the Artifact does", () => {
    const store = new DocumentStore(dir);
    expect(
      code(() => store.update("pmFeatures", "a", { note: "x" }, "p")),
    ).toBe("invalid_argument");
  });

  it("signs every change with the person who made it, whatever the page says", () => {
    const store = new DocumentStore(dir);
    store.set("pmDecisions", "q", { text: "Yes", by: "someone-else" }, "anna");
    expect(store.get("pmDecisions", "q")).toMatchObject({ by: "anna" });
    store.update("pmDecisions", "q", { by: "someone-else" }, "boris");
    expect(store.get("pmDecisions", "q")).toMatchObject({ by: "boris" });
  });

  it("lets nobody confirm a feature in another person's name, and keeps an earlier confirmation", () => {
    const store = new DocumentStore(dir);
    store.set("pmFeatures", "a", { confirmedBy: "boris" }, "anna");
    expect(store.get("pmFeatures", "a")).toMatchObject({ confirmedBy: "anna" });
    store.set("pmFeatures", "a", { confirmedBy: "anna", note: "x" }, "boris");
    expect(store.get("pmFeatures", "a")).toMatchObject({
      confirmedBy: "anna",
      by: "boris",
    });
    store.update("pmFeatures", "a", { confirmedBy: null }, "boris");
    expect(store.get("pmFeatures", "a")).toMatchObject({ confirmedBy: null });
  });

  it("refuses unknown collections, unsafe names and anything that is not an object", () => {
    const store = new DocumentStore(dir);
    for (const run of [
      () => store.set("people", "a", {}, "p"),
      () => store.set("__proto__", "a", {}, "p"),
      () => store.set("pmFeatures", "__proto__", {}, "p"),
      () => store.set("pmFeatures", "", {}, "p"),
      () => store.set("pmFeatures", "x".repeat(300), {}, "p"),
      () => store.set("pmFeatures", "a", [], "p"),
      () => store.set("pmFeatures", "a", null, "p"),
    ]) {
      expect(code(run)).toBe("invalid_argument");
    }
    store.set(
      "pmFeatures",
      "a",
      JSON.parse('{"x":{"__proto__":{"admin":true}}}'),
      "p",
    );
    const saved = store.get("pmFeatures", "a") as { x: { admin?: boolean } };
    expect(saved.x.admin).toBeUndefined();
  });

  it("refuses a document that is too big, and keeps the one before", () => {
    const store = new DocumentStore(dir, { documentBytes: 200 });
    store.set("pmFeatures", "a", { note: "short" }, "p");
    expect(
      code(() =>
        store.update("pmFeatures", "a", { note: "x".repeat(300) }, "p"),
      ),
    ).toBe("quota_exceeded");
    expect(store.get("pmFeatures", "a")).toMatchObject({ note: "short" });
  });

  it("refuses one document too many, but still changes those it has", () => {
    const store = new DocumentStore(dir, { documents: 1 });
    store.set("pmFeatures", "a", {}, "p");
    expect(code(() => store.set("pmFeatures", "b", {}, "p"))).toBe(
      "quota_exceeded",
    );
    store.set("pmFeatures", "a", { note: "x" }, "p");
  });

  it("tells listeners of each change after it is saved", () => {
    const store = new DocumentStore(dir);
    const changes: Change[] = [];
    store.onChange((change) => changes.push(change));
    store.set("pmIdeas", "i", { text: "A" }, "p");
    store.remove("pmIdeas", "i");
    store.remove("pmIdeas", "i");
    expect(changes).toEqual([
      { collection: "pmIdeas", id: "i", value: { text: "A", by: "p" } },
      { collection: "pmIdeas", id: "i", value: null },
    ]);
  });

  it("changes nothing when the disk refuses the write", () => {
    const store = new DocumentStore(dir);
    store.set("pmFeatures", "a", { note: "kept" }, "p");
    fs.rmSync(path.join(dir, "documents"), { recursive: true });
    fs.writeFileSync(path.join(dir, "documents"), "in the way");
    expect(
      code(() => store.set("pmFeatures", "a", { note: "lost" }, "p")),
    ).toBe("unavailable");
    expect(store.get("pmFeatures", "a")).toMatchObject({ note: "kept" });
  });

  it("writes the history to a log that only grows, and does not hand it out", () => {
    const store = new DocumentStore(dir);
    store.set("pmLog", "op-1", { kind: "feat", by: "someone-else" }, "anna");
    store.set("pmLog", "op-2", { kind: "dec" }, "anna");
    const lines = fs
      .readFileSync(path.join(dir, "log.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines).toEqual([
      { key: "op-1", kind: "feat", by: "anna" },
      { key: "op-2", kind: "dec", by: "anna" },
    ]);
    expect(store.all()).not.toHaveProperty("pmLog");
    expect(code(() => store.remove("pmLog", "op-1"))).toBe("invalid_argument");
  });

  it("does not let one collection grow without end", () => {
    const store = new DocumentStore(dir, { collectionBytes: 1000 });
    store.set("pmIdeas", "a", { text: "x".repeat(600) }, "anna");
    expect(() =>
      store.set("pmIdeas", "b", { text: "x".repeat(600) }, "anna"),
    ).toThrow(/full/);
    store.set("pmFeatures", "b", { note: "x".repeat(600) }, "anna");
    expect(store.get("pmIdeas", "b")).toBeNull();
    store.set("pmIdeas", "a", { text: "short" }, "anna");
  });

  it("refuses lists that would stop the page for everyone", () => {
    const store = new DocumentStore(dir);
    for (const links of ["x", [null], [{ kind: "needs" }]]) {
      expect(() => store.set("pmFeatures", "a", { links }, "anna")).toThrow(
        /links/,
      );
    }
    expect(() => store.set("pmLists", "a", { ids: 5 }, "anna")).toThrow(/ids/);
    expect(() => store.set("pmLists", "a", { ids: [5] }, "anna")).toThrow(
      /ids/,
    );
    const links = [{ to: "b", kind: "needs" }];
    store.set("pmFeatures", "a", { links }, "anna");
    store.set("pmFeatures", "b", { links: null }, "anna");
    store.set("pmLists", "a", { title: "Mine", ids: ["a"] }, "anna");
    expect(() => store.update("pmLists", "a", { ids: {} }, "anna")).toThrow(
      /ids/,
    );
  });

  it("starts the log anew when it is big, and keeps the one before", () => {
    const store = new DocumentStore(dir, { logBytes: 500 });
    for (let i = 0; i < 30; i++) store.set("pmLog", `op-${i}`, { i }, "anna");
    const files = fs.readdirSync(dir).filter((name) => /^log/.test(name));
    expect(files.sort()).toEqual(["log.before.jsonl", "log.jsonl"]);
    const size = files.reduce(
      (sum, name) => sum + fs.statSync(path.join(dir, name)).size,
      0,
    );
    expect(size).toBeLessThan(1200);
  });
});
