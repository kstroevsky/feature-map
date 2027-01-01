import type { ServerResponse } from "node:http";
import type { Person } from "../data/people";
import { Refusal } from "../refusal";

interface Listener {
  person: string;
  session: string;
  res: ServerResponse;
  /** Waiting bytes after which this browser is too slow: it reconnects and starts afresh. */
  patience: number;
}

/** Waiting bytes of changes, on top of the whole state that each connection begins with. */
const TOO_FAR_BEHIND = 8 * 1024 * 1024;

/** Open pages of one person. Each holds the whole state until its browser has read it. */
const PAGES = 50;

const block = (event: string, data: unknown, at: number) =>
  `id: ${at}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** Open connections that hear of every change, as server-sent events. */
export class Live {
  readonly #listeners = new Set<Listener>();
  readonly #beat: NodeJS.Timeout;
  #last = 0;

  constructor(
    readonly isSignedIn: (session: string) => boolean,
    beatMs = 25_000,
  ) {
    // Proxies close a connection on which nothing happens.
    this.#beat = setInterval(() => this.#check(), beatMs);
    this.#beat.unref();
  }

  /** The number of the last change told. Whoever wrote it waits to hear it. */
  get last(): number {
    return this.#last;
  }

  add(
    res: ServerResponse,
    person: Person,
    session: string,
    state: unknown,
  ): void {
    const open = [...this.#listeners].filter((one) => one.person === person.id);
    if (open.length >= PAGES) {
      throw new Refusal("quota_exceeded", "Too many pages of the map are open");
    }
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    });
    const text = `retry: 2000\n\n${block("state", state, this.#last)}`;
    const patience = Buffer.byteLength(text) + TOO_FAR_BEHIND;
    const listener = { person: person.id, session, res, patience };
    this.#listeners.add(listener);
    res.on("close", () => this.#listeners.delete(listener));
    res.write(text);
  }

  tell(event: string, data: unknown): void {
    this.#last += 1;
    const text = block(event, data, this.#last);
    for (const { res, patience } of this.#listeners) {
      if (res.writableLength > patience) res.destroy();
      else res.write(text);
    }
  }

  endPerson(person: string): void {
    this.#end((one) => one.person === person);
  }

  endSession(session: string): void {
    this.#end((one) => one.session === session);
  }

  close(): void {
    clearInterval(this.#beat);
    this.#end(() => true);
  }

  #check(): void {
    this.#end((one) => !this.isSignedIn(one.session));
    for (const { res } of this.#listeners) res.write(": still here\n\n");
  }

  #end(which: (listener: Listener) => boolean): void {
    for (const listener of [...this.#listeners]) {
      if (!which(listener)) continue;
      this.#listeners.delete(listener);
      listener.res.end();
    }
  }
}
