import type { IncomingMessage, ServerResponse } from "node:http";
import type { Comments } from "../data/comments";
import type { DocumentStore } from "../data/documents";
import type { People, Person } from "../data/people";
import { Refusal } from "../refusal";

/** Answers questions with the server's own key. Null when asking is off. */
export interface Asker {
  ask(person: Person, question: unknown, res: ServerResponse): Promise<void>;
  /** What the browser's own tools found, for a question under way. */
  results(person: Person, id: string, results: unknown): void;
  /** The person with this id lost access: their questions end now. */
  stop(person: string): void;
}

export interface AppOptions {
  /** The address people open, such as `https://map.example.com`. */
  origin: string;
  /** The folder of the built map. */
  map: string;
  /** The script that connects the page to this server. */
  pageScript: string;
  documents: DocumentStore;
  comments: Comments;
  people: People;
  asker: Asker | null;
}

/** One request, taken apart. */
export interface Visit {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  path: string;
  /** The parts of the path, decoded. */
  parts: string[];
  session: string;
}

export class Missing extends Refusal {
  constructor() {
    super("invalid_argument", "There is no such page.");
  }
}

/**
 * Waits for what a request brings, and then looks who sent it. It may arrive
 * slowly, and by then the person may have lost the access they began with.
 */
export async function arrived<T>(
  people: People,
  session: string,
  body: Promise<T>,
): Promise<{ body: T; person: Person }> {
  const read = await body;
  const person = people.bySession(session);
  if (!person) throw new Refusal("revoked", "You are signed out.");
  return { body: read, person };
}
