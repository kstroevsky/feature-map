import fs from "node:fs";
import path from "node:path";
import { Refusal } from "../refusal";
import { readJson, writeFileAtomic } from "./files";

/** What the team decides in the map. The same collections as in the Artifact's database. */
export const COLLECTIONS = [
  "pmFeatures",
  "pmTasks",
  "pmSuggestions",
  "pmDecisions",
  "pmFlows",
  "pmVariants",
  "pmIdeas",
  "pmHeal",
  "pmLists",
] as const;
/** Who changed what. It only grows, nobody reads it in the page, and `fold` does not need it. */
const LOG = "pmLog";

export type Document = Record<string, unknown>;
export type Documents = Record<string, Record<string, Document>>;
export interface Change {
  collection: string;
  id: string;
  /** Null when the document was removed. */
  value: Document | null;
}

const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);
const KEY_LENGTH = 200;
const MB = 1024 * 1024;

const isObject = (value: unknown): value is Document =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function clean(value: unknown, depth = 0): unknown {
  if (depth > 40) throw new Refusal("invalid_argument", "Nested too deeply");
  if (Array.isArray(value)) return value.map((item) => clean(item, depth + 1));
  if (!isObject(value)) return value;
  const out: Document = {};
  for (const [key, item] of Object.entries(value)) {
    if (!UNSAFE.has(key)) out[key] = clean(item, depth + 1);
  }
  return out;
}

function merge(current: Document, patch: Document): Document {
  const out = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    const before = out[key];
    out[key] =
      isObject(value) && isObject(before) ? merge(before, value) : value;
  }
  return out;
}

const isText = (value: unknown) => typeof value === "string";

/** Lists that every page goes through: one that is no list would stop the page for everyone. */
function checkLists(collection: string, id: string, value: Document): void {
  const isList = (list: unknown, item: (one: unknown) => boolean) =>
    list === undefined ||
    list === null ||
    (Array.isArray(list) && list.every(item));
  const wrong =
    collection === "pmFeatures" &&
    !isList(value.links, (one) => isObject(one) && isText(one.to))
      ? "links"
      : collection === "pmLists" && !isList(value.ids, isText)
        ? "ids"
        : null;
  if (wrong) {
    const text = `${wrong} of "${id}" in ${collection} is not a usable list`;
    throw new Refusal("invalid_argument", text);
  }
}

/** The team's calls, one file per collection, written before anyone is told of a change. */
export class DocumentStore {
  readonly #folder: string;
  readonly #log: string;
  readonly #documentBytes: number;
  readonly #documents: number;
  readonly #collectionBytes: number;
  readonly #logBytes: number;
  readonly #listeners = new Set<(change: Change) => void>();
  #all = new Map<string, Map<string, Document>>();

  constructor(
    dir: string,
    limits: {
      documentBytes?: number;
      documents?: number;
      collectionBytes?: number;
      logBytes?: number;
    } = {},
  ) {
    this.#folder = path.join(dir, "documents");
    this.#log = path.join(dir, "log.jsonl");
    this.#documentBytes = limits.documentBytes ?? 256 * 1024;
    this.#documents = limits.documents ?? 20_000;
    this.#collectionBytes = limits.collectionBytes ?? 16 * MB;
    this.#logBytes = limits.logBytes ?? 50 * MB;
    fs.mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
    for (const name of COLLECTIONS) {
      const saved = readJson<Record<string, Document>>(this.#file(name), {});
      this.#all.set(name, new Map(Object.entries(saved)));
    }
  }

  onChange(listener: (change: Change) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  all(): Documents {
    return Object.fromEntries(
      [...this.#all].map(([name, docs]) => [name, Object.fromEntries(docs)]),
    );
  }

  get(collection: string, id: string): Document | null {
    return this.#collection(collection).get(id) ?? null;
  }

  set(collection: string, id: string, value: unknown, person: string): void {
    const next = this.#valid(collection, id, value);
    if (collection === LOG) {
      this.#append({ key: id, ...next, by: person });
      return;
    }
    this.#save(collection, id, this.#signed(collection, id, next, person));
  }

  update(collection: string, id: string, patch: unknown, person: string): void {
    const changes = this.#valid(collection, id, patch);
    const before = this.#collection(collection).get(id);
    if (!before) {
      throw new Refusal("invalid_argument", "There is no such document");
    }
    const signed = this.#signed(collection, id, changes, person);
    this.#save(collection, id, merge(before, signed));
  }

  remove(collection: string, id: string): void {
    if (this.#collection(collection).has(id)) this.#save(collection, id, null);
  }

  /** Put back a whole set, for a restore. Collections it does not name are emptied. */
  replaceAll(documents: Documents): void {
    for (const name of Object.keys(documents)) this.#collection(name);
    // All of it is checked before any of it is written.
    const checked = COLLECTIONS.map((name) => {
      const entries = Object.entries(documents[name] ?? {});
      return [
        name,
        new Map(
          entries.map(([id, value]) => [id, this.#valid(name, id, value)]),
        ),
      ] as const;
    });
    for (const [name, docs] of checked) this.#write(name, docs);
  }

  #file(collection: string): string {
    return path.join(this.#folder, `${collection}.json`);
  }

  #collection(name: string): Map<string, Document> {
    const docs = this.#all.get(name);
    if (!docs) throw new Refusal("invalid_argument", "Unknown collection");
    return docs;
  }

  #valid(collection: string, id: string, value: unknown): Document {
    if (!id || id.length > KEY_LENGTH || UNSAFE.has(id)) {
      throw new Refusal("invalid_argument", "Unusable document name");
    }
    if (!isObject(value)) {
      throw new Refusal("invalid_argument", "A document must be an object");
    }
    checkLists(collection, id, value);
    return clean(value) as Document;
  }

  /** The page says who made a change; only the sign-in knows. */
  #signed(
    collection: string,
    id: string,
    value: Document,
    person: string,
  ): Document {
    const next: Document = { ...value, by: person };
    if (typeof next.confirmedBy === "string") {
      const before = this.#collection(collection).get(id)?.confirmedBy;
      if (next.confirmedBy !== before) next.confirmedBy = person;
    }
    return next;
  }

  #save(collection: string, id: string, value: Document | null): void {
    const docs = new Map(this.#collection(collection));
    if (value === null) {
      docs.delete(id);
    } else {
      const size = Buffer.byteLength(JSON.stringify(value));
      if (size > this.#documentBytes) {
        throw new Refusal("quota_exceeded", "The document is too big");
      }
      if (!docs.has(id) && docs.size >= this.#documents) {
        throw new Refusal("quota_exceeded", "The collection is full");
      }
      const before = docs.get(id);
      docs.set(id, value);
      // A full one can still be made smaller.
      const grows = size > Buffer.byteLength(JSON.stringify(before ?? null));
      if (grows && this.#textOf(docs).length > this.#collectionBytes) {
        throw new Refusal("quota_exceeded", "The collection is full");
      }
    }
    this.#write(collection, docs);
    for (const tell of this.#listeners) tell({ collection, id, value });
  }

  #textOf(docs: Map<string, Document>): string {
    return JSON.stringify(Object.fromEntries(docs), null, 1);
  }

  #write(collection: string, docs: Map<string, Document>): void {
    const text = this.#textOf(docs);
    this.#onDisk(() => writeFileAtomic(this.#file(collection), text));
    this.#all.set(collection, docs);
  }

  #append(entry: Document): void {
    const line = JSON.stringify(entry);
    if (Buffer.byteLength(line) > this.#documentBytes) {
      throw new Refusal("quota_exceeded", "The log entry is too big");
    }
    this.#onDisk(() => {
      const size = fs.statSync(this.#log, { throwIfNoEntry: false })?.size ?? 0;
      if (size > this.#logBytes) {
        fs.renameSync(this.#log, this.#log.replace(/jsonl$/, "before.jsonl"));
      }
      fs.appendFileSync(this.#log, `${line}\n`, { mode: 0o600 });
    });
  }

  #onDisk(write: () => void): void {
    try {
      write();
    } catch (error) {
      console.error("Could not save:", error);
      throw new Refusal("unavailable", "The server could not save this");
    }
  }
}
