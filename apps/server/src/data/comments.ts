import { randomBytes } from "node:crypto";
import path from "node:path";
import { Limiter } from "../limiter";
import { Refusal } from "../refusal";
import { readJson, writeFileAtomic } from "./files";
import type { Person } from "./people";

export interface Message {
  id: string;
  by: string;
  at: string;
  text: string;
}

export interface Thread {
  id: string;
  /** Where in the map it belongs: the part of the link after `#`, such as `f-profile-edit`. */
  place: string;
  /** What the place was called then, for a feature that is gone later. */
  title: string;
  resolved: { by: string; at: string } | null;
  messages: Message[];
}

const LIMITS = {
  text: 4000,
  place: 300,
  title: 200,
  threads: 5000,
  answers: 500,
  bytes: 16 * 1024 * 1024,
  /** From one person in ten minutes. */
  recent: 60,
};
const refuse = (message: string) => new Refusal("invalid_argument", message);
const newId = () => randomBytes(9).toString("base64url");

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Whether what a copy holds can be shown and answered. */
export const isThreads = (given: unknown): given is Thread[] =>
  Array.isArray(given) &&
  given.every(
    (one) =>
      isObject(one) &&
      typeof one.id === "string" &&
      typeof one.place === "string" &&
      Array.isArray(one.messages) &&
      one.messages.every((message) => isObject(message)),
  );

/** Conversations about a place in the map. They stay on this server: `fold` does not read them. */
export class Comments {
  readonly #file: string;
  readonly #now: () => number;
  readonly #listeners = new Set<(id: string, thread: Thread | null) => void>();
  readonly #recent: Limiter;
  readonly #bytes: number;
  #threads: Thread[];

  constructor(
    dir: string,
    now: () => number = Date.now,
    limits: { bytes?: number } = {},
  ) {
    this.#file = path.join(dir, "comments.json");
    this.#now = now;
    this.#recent = new Limiter(LIMITS.recent, 10 * 60 * 1000, now);
    this.#bytes = limits.bytes ?? LIMITS.bytes;
    this.#threads = readJson<Thread[]>(this.#file, []);
  }

  onChange(listener: (id: string, thread: Thread | null) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  all(): Thread[] {
    return this.#threads;
  }

  start(
    person: Person,
    given: { place: unknown; title: unknown; text: unknown },
  ): Thread {
    const { place, title } = given;
    if (
      typeof place !== "string" ||
      place.length > LIMITS.place ||
      !/^[\p{L}\p{N}_.~%/-]*$/u.test(place)
    ) {
      throw refuse("There is no such place in the map.");
    }
    if (this.#threads.length >= LIMITS.threads) {
      throw new Refusal("quota_exceeded", "There are too many comments.");
    }
    const thread: Thread = {
      id: newId(),
      place,
      title: typeof title === "string" ? title.slice(0, LIMITS.title) : "",
      resolved: null,
      messages: [this.#message(person, given.text)],
    };
    this.#save(thread.id, [...this.#threads, thread]);
    return thread;
  }

  reply(person: Person, id: string, text: unknown): void {
    const thread = this.#find(id);
    if (thread.messages.length >= LIMITS.answers) {
      throw new Refusal("quota_exceeded", "This conversation is full.");
    }
    const message = this.#message(person, text);
    this.#change(id, {
      resolved: null,
      messages: [...thread.messages, message],
    });
  }

  resolve(person: Person, id: string, resolved: boolean): void {
    const thread = this.#find(id);
    if (person.role === "viewer" && thread.messages[0]?.by !== person.id) {
      throw new Refusal("revoked", "Only editors resolve others' comments.");
    }
    const at = new Date(this.#now()).toISOString();
    this.#change(id, { resolved: resolved ? { by: person.id, at } : null });
  }

  remove(person: Person, id: string, message: string): void {
    const thread = this.#find(id);
    const found = thread.messages.find((one) => one.id === message);
    if (!found) throw refuse("There is no such comment.");
    if (found.by !== person.id && person.role !== "owner") {
      throw new Refusal("revoked", "You can delete only your own comments.");
    }
    const messages = thread.messages.filter((one) => one !== found);
    if (messages.length) this.#change(id, { messages });
    else
      this.#save(
        id,
        this.#threads.filter((one) => one.id !== id),
      );
  }

  /** Put back a whole set, for a restore. */
  replaceAll(threads: Thread[]): void {
    writeFileAtomic(this.#file, JSON.stringify(threads, null, 1));
    this.#threads = threads;
  }

  #find(id: string): Thread {
    const thread = this.#threads.find((one) => one.id === id);
    if (!thread) throw refuse("There is no such comment.");
    return thread;
  }

  #message(person: Person, text: unknown): Message {
    const given = typeof text === "string" ? text.trim() : "";
    if (!given) throw refuse("Write something first.");
    if (given.length > LIMITS.text) {
      throw refuse("The comment is too long: 4,000 characters at most.");
    }
    if (this.#recent.isFull(person.id)) {
      throw new Refusal("quota_exceeded", "Wait a few minutes, then go on.");
    }
    if (JSON.stringify(this.#threads).length + given.length > this.#bytes) {
      throw new Refusal("quota_exceeded", "There are too many comments.");
    }
    this.#recent.add(person.id);
    const at = new Date(this.#now()).toISOString();
    return { id: newId(), by: person.id, at, text: given };
  }

  #change(id: string, change: Partial<Thread>): void {
    this.#save(
      id,
      this.#threads.map((one) => (one.id === id ? { ...one, ...change } : one)),
    );
  }

  #save(id: string, threads: Thread[]): void {
    try {
      this.replaceAll(threads);
    } catch (error) {
      console.error("Could not save:", error);
      throw new Refusal("unavailable", "The server could not save this");
    }
    const thread = threads.find((one) => one.id === id) ?? null;
    for (const tell of this.#listeners) tell(id, thread);
  }
}
