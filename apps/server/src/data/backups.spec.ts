import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Backups, restore } from "./backups";
import { Comments } from "./comments";
import { DocumentStore } from "./documents";
import { People } from "./people";

let dir: string;
let now: number;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-backups-"));
  now = Date.parse("2027-01-01T10:00:00Z");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function open(name = "data") {
  const data = path.join(dir, name);
  fs.mkdirSync(data, { recursive: true });
  const parts = {
    documents: new DocumentStore(data),
    comments: new Comments(data),
    people: new People(data, { passwordCost: 2 ** 10 }),
  };
  return {
    ...parts,
    data,
    backups: new Backups(data, parts, { now: () => now, keep: 3 }),
  };
}
const files = (data: string) =>
  fs.readdirSync(path.join(data, "backups")).sort();

describe("Backups", () => {
  it("saves a copy when something changed, and none when nothing did", () => {
    const { documents, backups, data } = open();
    documents.set("pmFeatures", "a", { note: "1" }, "p");
    expect(backups.save()).toMatch(/2027-01-01T10-00-00/);
    now += 1000;
    expect(backups.save()).toBeNull();
    documents.set("pmFeatures", "a", { note: "2" }, "p");
    expect(backups.save()).not.toBeNull();
    expect(files(data)).toHaveLength(2);
  });

  it("knows after a restart that nothing changed since the last copy", () => {
    const first = open();
    first.documents.set("pmFeatures", "a", { note: "1" }, "p");
    first.backups.save();
    now += 1000;
    expect(open().backups.save()).toBeNull();
  });

  it("keeps the newest copies and leaves other files in the folder alone", () => {
    const { documents, backups, data } = open();
    fs.mkdirSync(path.join(data, "backups"), { recursive: true });
    fs.writeFileSync(path.join(data, "backups", "mine.json"), "{}");
    for (let i = 0; i < 5; i++) {
      documents.set("pmFeatures", "a", { note: String(i) }, "p");
      now += 1000;
      backups.save();
    }
    expect(files(data)).toEqual([
      "2027-01-01T10-00-03.000Z.json",
      "2027-01-01T10-00-04.000Z.json",
      "2027-01-01T10-00-05.000Z.json",
      "mine.json",
    ]);
  });

  it("brings decisions and comments back, and first saves what it replaces", () => {
    const { documents, comments, people, backups, data } = open();
    const { person } = people.add("Anna", "owner");
    documents.set("pmFeatures", "a", { note: "before" }, "p");
    comments.start(person, { place: "", title: "", text: "before" });
    const copy = backups.save()!;
    now += 1000;
    documents.set("pmFeatures", "a", { note: "after" }, "p");
    documents.set("pmFeatures", "b", {}, "p");
    people.add("Boris", "editor");
    const { replaced } = restore(
      copy,
      { documents, comments, people },
      backups,
    );
    expect(documents.all().pmFeatures).toMatchObject({ a: { note: "before" } });
    expect(documents.all().pmFeatures).not.toHaveProperty("b");
    expect(comments.all()).toHaveLength(1);
    expect(people.list().map((one) => one.name)).toEqual(["Anna", "Boris"]);
    expect(fs.readFileSync(replaced!, "utf8")).toContain("after");
    expect(files(data)).toHaveLength(2);
  });

  it("gives a new server its people too, without their links and sessions", async () => {
    const old = open();
    const { link } = old.people.add("Anna", "owner");
    const session = await old.people.join(link, "correct horse battery");
    old.documents.set("pmFeatures", "a", {}, "p");
    const copy = old.backups.save()!;
    const fresh = open("fresh");
    restore(copy, fresh, fresh.backups);
    expect(fresh.people.bySession(session)).toBeNull();
    await fresh.people.signIn("Anna", "correct horse battery");
  });

  it("starts from a file with the decisions of an Artifact", () => {
    const fresh = open();
    const file = path.join(dir, "pm-export.json");
    fs.writeFileSync(
      file,
      JSON.stringify({ pmFeatures: { a: { priority: "high", by: "x" } } }),
    );
    restore(file, fresh, fresh.backups);
    expect(fresh.documents.get("pmFeatures", "a")).toEqual({
      priority: "high",
      by: "x",
    });
  });

  it("changes nothing when a copy is not whole", () => {
    const { documents, comments, people, backups } = open();
    documents.set("pmFeatures", "a", { note: "kept" }, "p");
    const file = path.join(dir, "half.json");
    const copy = { kind: "feature-map-backup", version: 1 };
    const pmFeatures = { a: { note: "other" } };
    for (const rest of [
      { documents: { pmFeatures }, people: { people: [] } },
      { documents: { pmFeatures }, comments: [] },
      { documents: { pmFeatures }, comments: [{}], people: { people: [] } },
    ]) {
      fs.writeFileSync(file, JSON.stringify({ ...copy, ...rest }));
      expect(() =>
        restore(file, { documents, comments, people }, backups),
      ).toThrow(/not whole/);
      expect(documents.get("pmFeatures", "a")?.note).toBe("kept");
    }
  });

  it("changes nothing when the file is something else", () => {
    const fresh = open();
    fresh.documents.set("pmFeatures", "a", { note: "kept" }, "p");
    for (const [name, text] of [
      ["package.json", '{"name":"x"}'],
      ["list.json", "[]"],
      ["bad.json", '{"pmFeatures":{"a":5}}'],
      ["later.json", '{"kind":"feature-map-backup","version":99}'],
    ] as const) {
      const file = path.join(dir, name);
      fs.writeFileSync(file, text);
      expect(() => restore(file, fresh, fresh.backups)).toThrow();
    }
    expect(fresh.documents.get("pmFeatures", "a")).toMatchObject({
      note: "kept",
    });
  });
});
