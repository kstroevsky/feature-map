import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { Refusal } from "../refusal";
import { readJson, writeFileAtomic } from "./files";
import { Guesses } from "./guesses";
import {
  checkNotBusy,
  hashPassword,
  isPassword,
  noPassword,
  PASSWORD_COST,
  type PasswordHash,
} from "./passwords";

export const ROLES = ["owner", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export interface Person {
  id: string;
  name: string;
  role: Role;
  /** False until the person has opened their link and chosen a password. */
  joined: boolean;
}

interface SavedPerson {
  id: string;
  name: string;
  role: Role;
  password: PasswordHash | null;
  /** Kept after a removal, so that what the person did keeps their name. */
  removed?: boolean;
}

/** A link or a session: only the hash of the secret is saved. */
interface Secret {
  hash: string;
  person: string;
  until: number;
}

export interface SavedPeople {
  people: SavedPerson[];
  links: Secret[];
  sessions: Secret[];
}

const DAY = 24 * 60 * 60 * 1000;
const LINK_LIFE = 7 * DAY;
const SESSION_LIFE = 30 * DAY;
const PASSWORD_LENGTH = { min: 12, max: 200 };

const refuse = (message: string) => new Refusal("invalid_argument", message);
const hashOf = (secret: string) =>
  createHash("sha256").update(secret).digest("base64url");
const nameKey = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();
const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);

const shown = (person: SavedPerson): Person => ({
  id: person.id,
  name: person.name,
  role: person.role,
  joined: person.password !== null,
});

/** Who may open the map, how they prove it, and what they may do. */
export class People {
  readonly #file: string;
  readonly #now: () => number;
  readonly #cost: number;
  readonly #guesses: Guesses;
  /** Checked when nobody has the name, so that the answer takes as long. */
  readonly #nobody: PasswordHash;
  /** People whose new password is being hashed right now. */
  readonly #joining = new Set<string>();
  readonly #listeners = new Set<(person: string) => void>();
  #saved: SavedPeople;

  constructor(
    dir: string,
    options: { now?: () => number; passwordCost?: number } = {},
  ) {
    this.#file = path.join(dir, "people.json");
    this.#now = options.now ?? Date.now;
    this.#cost = options.passwordCost ?? PASSWORD_COST;
    this.#nobody = noPassword(this.#cost);
    this.#guesses = new Guesses(this.#now);
    this.#saved = readJson<SavedPeople>(this.#file, {
      people: [],
      links: [],
      sessions: [],
    });
  }

  /** Told when someone's role changes or they lose access. */
  onAccessChange(listener: (person: string) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  list(): Person[] {
    return this.#active().map(shown);
  }

  names(): Record<string, string> {
    return Object.fromEntries(
      this.#saved.people.map((person) => [person.id, person.name]),
    );
  }

  add(name: string, role: Role): { person: Person; link: string } {
    this.#checkRole(role);
    return this.#add(this.#freeName(name), role);
  }

  /** While nobody has joined: a link for the first owner, who chooses their name with it. */
  firstOwnerLink(): string | null {
    const [first, ...others] = this.#active();
    if (!first) return this.#add("", "owner").link;
    return others.length || first.name ? null : this.newLink(first.id);
  }

  /** For whoever runs the server: a link for an owner, new or locked out. */
  ownerLink(name?: string): string {
    if (name !== undefined) {
      const known = this.#active().find((one) => sameName(one.name, name));
      if (!known) return this.add(name, "owner").link;
      if (known.role !== "owner") this.setRole(known.id, "owner");
      return this.newLink(known.id);
    }
    const first = this.firstOwnerLink();
    if (first) return first;
    const owners = this.#active().filter((one) => one.role === "owner");
    if (owners.length === 1) return this.newLink(owners[0]!.id);
    throw new Error(
      `Say whose link with --name. Owners: ${owners.map((one) => one.name).join(", ")}.`,
    );
  }

  #add(name: string, role: Role): { person: Person; link: string } {
    const person: SavedPerson = {
      id: `p-${randomBytes(9).toString("base64url")}`,
      name,
      role,
      password: null,
    };
    const link = this.#newSecret(person.id, LINK_LIFE);
    this.#save({
      people: [...this.#saved.people, person],
      links: [...this.#saved.links, link.saved],
    });
    return { person: shown(person), link: link.secret };
  }

  /** For someone who forgot the password. Earlier links of theirs stop working. */
  newLink(id: string): string {
    this.#find(id);
    const link = this.#newSecret(id, LINK_LIFE);
    this.#save({
      links: [...this.#saved.links.filter((l) => l.person !== id), link.saved],
    });
    return link.secret;
  }

  byLink(secret: string): Person | null {
    return this.#owner(this.#saved.links, secret);
  }

  /** Use a link: choose the password and sign in. */
  async join(link: string, password: string, name = ""): Promise<string> {
    const gone = "This link no longer works. Ask an owner for a new one.";
    const invited = this.byLink(link);
    if (!invited) throw refuse(gone);
    const given = invited.name || this.#freeName(name);
    if (
      password.length < PASSWORD_LENGTH.min ||
      password.length > PASSWORD_LENGTH.max
    ) {
      throw refuse("The password must have 12 to 200 characters.");
    }
    if (this.#joining.has(invited.id)) throw refuse(gone);
    this.#joining.add(invited.id);
    const hash = await hashPassword(password, this.#cost).finally(() =>
      this.#joining.delete(invited.id),
    );
    // The person may have been removed while this password was being hashed.
    const person = this.byLink(link);
    if (!person) throw refuse(gone);
    const session = this.#newSecret(person.id, SESSION_LIFE);
    const others = (secret: Secret) => secret.person !== person.id;
    this.#save({
      people: this.#saved.people.map((one) =>
        one.id === person.id ? { ...one, name: given, password: hash } : one,
      ),
      links: this.#saved.links.filter(others),
      sessions: [...this.#saved.sessions.filter(others), session.saved],
    });
    this.#tell(person.id);
    return session.secret;
  }

  async signIn(name: string, password: string, address = ""): Promise<string> {
    const person = this.#active().find((one) => sameName(one.name, name));
    checkNotBusy();
    const isRight = this.#guesses.count(nameKey(name).slice(0, 100), address);
    const given = password.slice(0, PASSWORD_LENGTH.max + 1);
    const known = person?.password ?? this.#nobody;
    const right = await isPassword(given, known);
    // The password may have changed, or the person may be gone, since the check began.
    const now = this.#active().find((one) => one.id === person?.id);
    if (!right || now?.password !== known) {
      throw refuse("The name or the password is not right.");
    }
    isRight();
    const session = this.#newSecret(now.id, SESSION_LIFE);
    this.#save({ sessions: [...this.#saved.sessions, session.saved] });
    return session.secret;
  }

  bySession(secret: string): Person | null {
    return this.#owner(this.#saved.sessions, secret);
  }

  signOut(secret: string): void {
    const hash = hashOf(secret);
    this.#save({
      sessions: this.#saved.sessions.filter((one) => one.hash !== hash),
    });
  }

  setRole(id: string, role: Role): void {
    this.#checkRole(role);
    const person = this.#find(id);
    if (role !== "owner") this.#keepAnOwner(person);
    this.#save({
      people: this.#saved.people.map((one) =>
        one.id === id ? { ...one, role } : one,
      ),
    });
    this.#tell(id);
  }

  remove(id: string): void {
    this.#keepAnOwner(this.#find(id));
    const others = (secret: Secret) => secret.person !== id;
    this.#save({
      people: this.#saved.people.map((one) =>
        one.id === id ? { ...one, password: null, removed: true } : one,
      ),
      links: this.#saved.links.filter(others),
      sessions: this.#saved.sessions.filter(others),
    });
    this.#tell(id);
  }

  /** For backups: people with their password hashes, without links and sessions. */
  export(): SavedPeople {
    return { people: this.#saved.people, links: [], sessions: [] };
  }

  /** For a restore on a new server. Never over people who are already here. */
  import(saved: SavedPeople): void {
    if (this.#saved.people.length) {
      throw new Error("There are already people on this server.");
    }
    this.#save(saved);
  }

  #freeName(name: string): string {
    const given = name.trim().replace(/\s+/g, " ");
    if (!given || given.length > 60) {
      throw refuse("The name must have 1 to 60 characters.");
    }
    if (this.#active().some((one) => sameName(one.name, given))) {
      throw refuse("Someone with this name is already here.");
    }
    return given;
  }

  #active(): SavedPerson[] {
    return this.#saved.people.filter((person) => !person.removed);
  }

  #find(id: string): SavedPerson {
    const person = this.#active().find((one) => one.id === id);
    if (!person) throw refuse("There is no such person.");
    return person;
  }

  #checkRole(role: Role): void {
    if (!ROLES.includes(role)) throw refuse("There is no such role.");
  }

  #keepAnOwner(person: SavedPerson): void {
    const others = this.#active().some(
      (one) => one.id !== person.id && one.role === "owner" && one.password,
    );
    if (person.role === "owner" && person.password && !others) {
      throw refuse("The map needs an owner. Make someone else an owner first.");
    }
  }

  #newSecret(person: string, life: number): { secret: string; saved: Secret } {
    const secret = randomBytes(32).toString("base64url");
    return {
      secret,
      saved: { hash: hashOf(secret), person, until: this.#now() + life },
    };
  }

  #owner(secrets: Secret[], secret: string): Person | null {
    const hash = hashOf(secret);
    const found = secrets.find(
      (one) => one.hash === hash && one.until > this.#now(),
    );
    const person = this.#active().find((one) => one.id === found?.person);
    return person ? shown(person) : null;
  }

  #save(change: Partial<SavedPeople>): void {
    const next = { ...this.#saved, ...change };
    const current = (secret: Secret) => secret.until > this.#now();
    next.links = next.links.filter(current);
    next.sessions = next.sessions.filter(current);
    writeFileAtomic(this.#file, JSON.stringify(next, null, 1));
    this.#saved = next;
  }

  #tell(person: string): void {
    for (const listener of this.#listeners) listener(person);
  }
}
