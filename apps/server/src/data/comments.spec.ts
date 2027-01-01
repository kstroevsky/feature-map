import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Comments } from "./comments";
import type { Person } from "./people";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-comments-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const open = () => new Comments(dir, () => Date.parse("2027-01-01T10:00:00Z"));
const person = (id: string, role: Person["role"]): Person => ({
  id,
  name: id,
  role,
  joined: true,
});
const anna = person("anna", "owner");
const boris = person("boris", "editor");
const vera = person("vera", "viewer");

describe("Comments", () => {
  it("keeps a thread with its place, its answers and who wrote them", () => {
    const comments = open();
    const { id } = comments.start(vera, {
      place: "f-profile-edit",
      title: "Profile edit",
      text: "  Is this in the app?  ",
    });
    comments.reply(boris, id, "Since March.");
    expect(open().all()).toEqual([
      {
        id,
        place: "f-profile-edit",
        title: "Profile edit",
        resolved: null,
        messages: [
          expect.objectContaining({
            by: "vera",
            at: "2027-01-01T10:00:00.000Z",
            text: "Is this in the app?",
          }),
          expect.objectContaining({ by: "boris", text: "Since March." }),
        ],
      },
    ]);
  });

  it("resolves a thread and opens it again, also by answering", () => {
    const comments = open();
    const { id } = comments.start(vera, { place: "", title: "", text: "A" });
    comments.resolve(boris, id, true);
    expect(comments.all()[0]?.resolved).toMatchObject({ by: "boris" });
    comments.reply(vera, id, "Not quite");
    expect(comments.all()[0]?.resolved).toBeNull();
  });

  it("lets a viewer resolve only the thread they started", () => {
    const comments = open();
    const theirs = comments.start(vera, { place: "", title: "", text: "A" });
    const other = comments.start(anna, { place: "", title: "", text: "B" });
    comments.resolve(vera, theirs.id, true);
    expect(() => comments.resolve(vera, other.id, true)).toThrow(/editors/);
  });

  it("lets people delete their own words, and an owner anyone's", () => {
    const comments = open();
    const { id } = comments.start(vera, { place: "", title: "", text: "A" });
    comments.reply(boris, id, "B");
    const [first, second] = comments.all()[0]!.messages;
    expect(() => comments.remove(boris, id, first!.id)).toThrow(/own/);
    comments.remove(anna, id, first!.id);
    expect(comments.all()[0]?.messages.map((one) => one.text)).toEqual(["B"]);
    comments.remove(boris, id, second!.id);
    expect(comments.all()).toEqual([]);
  });

  it("refuses empty and endless text, and places that are not in the map's own links", () => {
    const comments = open();
    const start = (place: unknown, text: unknown, title: unknown = "") =>
      comments.start(vera, { place, title, text });
    expect(() => start("", "  ")).toThrow(/Write/);
    expect(() => start("", "x".repeat(4001))).toThrow(/long/);
    expect(() => start("javascript:alert(1)", "A")).toThrow(/place/);
    expect(() => start("x".repeat(301), "A")).toThrow(/place/);
    expect(() => start("", 5)).toThrow(/Write/);
    expect(comments.all()).toEqual([]);
  });

  it("tells listeners which thread changed", () => {
    const comments = open();
    const seen: Array<[string, number]> = [];
    comments.onChange((id, thread) =>
      seen.push([id, thread?.messages.length ?? 0]),
    );
    const { id } = comments.start(vera, { place: "", title: "", text: "A" });
    comments.remove(vera, id, comments.all()[0]!.messages[0]!.id);
    expect(seen).toEqual([
      [id, 1],
      [id, 0],
    ]);
  });

  it("takes sixty comments in ten minutes from one person, and has an end", () => {
    let now = Date.parse("2027-01-01T10:00:00Z");
    const comments = new Comments(dir, () => now, { bytes: 20_000 });
    const say = (who: Person, text = "x") =>
      comments.start(who, { place: "a", title: "", text });
    for (let i = 0; i < 60; i++) say(vera);
    expect(() => say(vera)).toThrow(/wait/i);
    say(boris);
    now += 10 * 60 * 1000 + 1;
    say(vera);
    const before = comments.all().length;
    expect(() => {
      for (let i = 0; i < 10; i++) say(anna, "y".repeat(3000));
    }).toThrow(/too many comments/);
    expect(comments.all().length).toBeLessThan(before + 10);
  });
});
