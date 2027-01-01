import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { People } from "./people";

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = "correct horse battery";
let dir: string;
let now: number;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-people-"));
  now = Date.parse("2027-01-01T10:00:00Z");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const open = () => new People(dir, { now: () => now, passwordCost: 2 ** 10 });
const saved = () => fs.readFileSync(path.join(dir, "people.json"), "utf8");

async function joined(people: People, name: string, role: "owner" | "editor") {
  const { person, link } = people.add(name, role);
  return { person, session: await people.join(link, PASSWORD) };
}

describe("People", () => {
  it("lets a person choose a password with their link, and sign in with it after a restart", async () => {
    const { person } = await joined(open(), "Anna", "owner");
    const session = await open().signIn("  anna ", PASSWORD);
    expect(open().bySession(session)).toEqual({
      id: person.id,
      name: "Anna",
      role: "owner",
      joined: true,
    });
  });

  it("keeps no password, link or session in its file", async () => {
    const people = open();
    const { link } = people.add("Anna", "owner");
    expect(saved()).not.toContain(link);
    const session = await people.join(link, PASSWORD);
    expect(saved()).not.toContain(PASSWORD);
    expect(saved()).not.toContain(session);
  });

  it("takes a link once, and only for a week", async () => {
    const people = open();
    const { link } = people.add("Anna", "owner");
    expect(people.byLink(link)?.name).toBe("Anna");
    await people.join(link, PASSWORD);
    expect(people.byLink(link)).toBeNull();
    await expect(people.join(link, PASSWORD)).rejects.toThrow(/link/);

    const late = people.add("Boris", "editor").link;
    now += 7 * DAY + 1;
    expect(people.byLink(late)).toBeNull();
    await expect(people.join(late, PASSWORD)).rejects.toThrow(/link/);
  });

  it("does not let two people use one link at the same moment", async () => {
    const people = open();
    const { link } = people.add("Anna", "owner");
    const both = await Promise.allSettled([
      people.join(link, PASSWORD),
      people.join(link, "another long password"),
    ]);
    expect(both.map((one) => one.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
  });

  it("asks for a password of 12 characters or more", async () => {
    const people = open();
    const { link } = people.add("Anna", "owner");
    await expect(people.join(link, "short")).rejects.toThrow(/12/);
    expect(people.byLink(link)).not.toBeNull();
  });

  it("says the same for a wrong password and a name nobody has", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    const failure = (run: Promise<unknown>) =>
      run.then(
        () => "signed in",
        (error: Error) => error.message,
      );
    const wrong = await failure(people.signIn("Anna", "not the password"));
    expect(await failure(people.signIn("Nobody", "not the password"))).toBe(
      wrong,
    );
    people.add("Boris", "editor");
    expect(await failure(people.signIn("Boris", ""))).toBe(wrong);
  });

  it("stops guessing after ten wrong passwords, for a quarter of an hour", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    for (let i = 0; i < 10; i++) {
      await expect(people.signIn("Anna", `guess ${i}`)).rejects.toThrow();
    }
    await expect(people.signIn("Anna", PASSWORD)).rejects.toThrow(/15 minutes/);
    now += 15 * 60 * 1000 + 1;
    await people.signIn("Anna", PASSWORD);
  });

  it("locks a name nobody has in the same way, so that guessing finds no names", async () => {
    const people = open();
    for (let i = 0; i < 10; i++) {
      await expect(people.signIn("Nobody", "guess")).rejects.toThrow(/right/);
    }
    await expect(people.signIn(" NOBODY", "guess")).rejects.toThrow(
      /15 minutes/,
    );
  });

  it("turns sign-ins away while it is checking too many passwords at once", async () => {
    const people = open();
    const all = await Promise.allSettled(
      Array.from({ length: 40 }, (_, i) => people.signIn(`name ${i}`, "guess")),
    );
    const reasons = all.map((one) =>
      one.status === "rejected" ? (one.reason as Error).message : "",
    );
    expect(reasons.filter((text) => /busy/.test(text)).length).toBeGreaterThan(
      0,
    );
    await expect(people.signIn("name 50", "guess")).rejects.toThrow(/right/);
  });

  it("does not hold a right password against anyone while it is too busy to check it", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    const others = Array.from({ length: 16 }, (_, i) =>
      people.signIn(`name ${i}`, "guess").catch(() => {}),
    );
    for (let i = 0; i < 12; i++) {
      await expect(people.signIn("Anna", PASSWORD)).rejects.toThrow(/busy/);
    }
    await Promise.all(others);
    await people.signIn("Anna", PASSWORD);
  });

  it("checks one password at a time for a link, however often it is sent", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    const { link } = people.add("Boris", "editor");
    const again = open();
    const joins = Promise.allSettled(
      Array.from({ length: 24 }, () => again.join(link, PASSWORD)),
    );
    // The first sign-in after a start, while the links are being used.
    await again.signIn("Anna", PASSWORD);
    expect(
      (await joins).filter((one) => one.status === "fulfilled"),
    ).toHaveLength(1);
    await expect(again.signIn("Nobody", PASSWORD)).rejects.toThrow(/right/);
  });

  it("stops the address that guesses, not the person whose name it uses", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    for (let i = 0; i < 10; i++) {
      await expect(people.signIn("Anna", "guess", "192.0.2.1")).rejects.toThrow(
        /right/,
      );
    }
    await expect(people.signIn("Anna", PASSWORD, "192.0.2.1")).rejects.toThrow(
      /15 minutes/,
    );
    await people.signIn("Anna", PASSWORD, "192.0.2.2");
  });

  it("stops an address that tries many names, and a name that many addresses try", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    for (let i = 0; i < 100; i++) {
      await expect(
        people.signIn(`name ${i}`, "guess", "192.0.2.1"),
      ).rejects.toThrow(/right/);
      await expect(
        people.signIn("Anna", "guess", `198.51.100.${i}`),
      ).rejects.toThrow(/right/);
    }
    await expect(people.signIn("new", "guess", "192.0.2.1")).rejects.toThrow(
      /15 minutes/,
    );
    await expect(people.signIn("Anna", PASSWORD, "192.0.2.9")).rejects.toThrow(
      /15 minutes/,
    );
  });

  it("opens nothing with an old password that was still being checked when it changed", async () => {
    const people = open();
    const { person } = await joined(people, "Anna", "owner");
    let password = PASSWORD;
    for (let i = 0; i < 12; i++) {
      const next = `another password ${i}`;
      const change = people.join(people.newLink(person.id), next);
      const old = people.signIn("Anna", password).catch(() => "");
      await change;
      expect(people.bySession(await old)).toBeNull();
      password = next;
    }
  });

  it("ends a session on sign-out and after 30 days", async () => {
    const people = open();
    const { session } = await joined(people, "Anna", "owner");
    const other = await people.signIn("Anna", PASSWORD);
    people.signOut(session);
    expect(people.bySession(session)).toBeNull();
    expect(people.bySession(other)?.name).toBe("Anna");
    now += 30 * DAY + 1;
    expect(people.bySession(other)).toBeNull();
    expect(people.bySession("")).toBeNull();
  });

  it("gives a new link to someone who forgot the password, which ends their sessions once used", async () => {
    const people = open();
    const { person, session } = await joined(people, "Anna", "owner");
    const first = people.newLink(person.id);
    const second = people.newLink(person.id);
    expect(people.byLink(first)).toBeNull();
    expect(people.bySession(session)).not.toBeNull();
    await people.join(second, "a whole new password");
    expect(people.bySession(session)).toBeNull();
    await expect(people.signIn("Anna", PASSWORD)).rejects.toThrow();
  });

  it("removes a person at once, but still knows the name on what they did", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    const { person, session } = await joined(people, "Boris", "editor");
    const ended: string[] = [];
    people.onAccessChange((id) => ended.push(id));
    people.remove(person.id);
    expect(ended).toEqual([person.id]);
    expect(people.bySession(session)).toBeNull();
    await expect(people.signIn("Boris", PASSWORD)).rejects.toThrow();
    expect(people.list().map((one) => one.name)).toEqual(["Anna"]);
    expect(people.names()).toMatchObject({ [person.id]: "Boris" });
    expect(people.add("Boris", "viewer").person.id).not.toBe(person.id);
  });

  it("changes a role at once", async () => {
    const people = open();
    await joined(people, "Anna", "owner");
    const { person, session } = await joined(people, "Boris", "editor");
    const changed: string[] = [];
    people.onAccessChange((id) => changed.push(id));
    people.setRole(person.id, "viewer");
    expect(people.bySession(session)?.role).toBe("viewer");
    expect(changed).toEqual([person.id]);
  });

  it("never leaves the map without an owner who can sign in", async () => {
    const people = open();
    const { person } = await joined(people, "Anna", "owner");
    const invited = people.add("Boris", "owner").person;
    expect(() => people.remove(person.id)).toThrow(/owner/);
    expect(() => people.setRole(person.id, "viewer")).toThrow(/owner/);
    people.remove(invited.id);
  });

  it("lets the first owner choose their name with their link", async () => {
    const people = open();
    const link = people.firstOwnerLink()!;
    expect(people.byLink(link)).toMatchObject({ name: "", role: "owner" });
    await expect(people.join(link, PASSWORD)).rejects.toThrow(/name/i);
    const session = await people.join(link, PASSWORD, " Anna ");
    expect(people.bySession(session)).toMatchObject({
      name: "Anna",
      role: "owner",
    });
    expect(people.firstOwnerLink()).toBeNull();
  });

  it("gives the first owner a new link at each start until they join", () => {
    const people = open();
    const first = people.firstOwnerLink()!;
    const second = people.firstOwnerLink()!;
    expect(people.byLink(first)).toBeNull();
    expect(people.byLink(second)).not.toBeNull();
    expect(people.list()).toHaveLength(1);
  });

  it("keeps the name that an owner gave, whatever the link's page sends", async () => {
    const people = open();
    const { link } = people.add("Boris", "editor");
    const session = await people.join(link, PASSWORD, "Anna");
    expect(people.bySession(session)?.name).toBe("Boris");
  });

  it("gives an owner a link from the server's own command line", async () => {
    const people = open();
    const anna = people.ownerLink("Anna");
    await people.join(anna, PASSWORD);
    expect(people.byLink(people.ownerLink())?.name).toBe("Anna");
    people.add("Boris", "viewer");
    expect(people.byLink(people.ownerLink("boris"))).toMatchObject({
      name: "Boris",
      role: "owner",
    });
    await people.join(people.ownerLink("Boris"), PASSWORD);
    expect(() => people.ownerLink()).toThrow(/Anna, Boris/);
  });

  it("refuses a second person with the same name, an empty name and an unknown role", () => {
    const people = open();
    people.add("Anna", "owner");
    expect(() => people.add(" ANNA ", "editor")).toThrow(/already/);
    expect(() => people.add("   ", "editor")).toThrow(/name/i);
    expect(() => people.add("x".repeat(100), "editor")).toThrow(/name/i);
    expect(() => people.add("Boris", "admin" as never)).toThrow(/role/i);
  });
});
