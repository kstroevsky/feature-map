import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isThreads, type Comments, type Thread } from "./comments";
import { COLLECTIONS, type Documents, type DocumentStore } from "./documents";
import { writeFileAtomic } from "./files";
import type { People, SavedPeople } from "./people";

export interface Data {
  documents: DocumentStore;
  comments: Comments;
  people: People;
}

interface Backup {
  kind: "feature-map-backup";
  version: 1;
  savedAt: string;
  /** Of everything below, to see whether anything changed since. */
  digest: string;
  documents: Documents;
  comments: Thread[];
  people: SavedPeople;
}

const NAME = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.json$/;

/** Dated copies of everything but sessions, links and the log, in the server's own folder. */
export class Backups {
  readonly #folder: string;
  readonly #data: Data;
  readonly #now: () => number;
  readonly #keep: number;

  constructor(
    dir: string,
    data: Data,
    options: { now?: () => number; keep?: number } = {},
  ) {
    this.#folder = path.join(dir, "backups");
    this.#data = data;
    this.#now = options.now ?? Date.now;
    this.#keep = options.keep ?? 30;
  }

  /** The new copy's path, or null when nothing changed since the last one. */
  save(): string | null {
    const content = {
      documents: this.#data.documents.all(),
      comments: this.#data.comments.all(),
      people: this.#data.people.export(),
    };
    const digest = createHash("sha256")
      .update(JSON.stringify(content))
      .digest("hex");
    fs.mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
    const last = this.#copies().at(-1);
    if (last && readBackup(last)?.digest === digest) return null;
    const savedAt = new Date(this.#now()).toISOString();
    const file = path.join(
      this.#folder,
      `${savedAt.replaceAll(":", "-")}.json`,
    );
    const backup: Backup = {
      kind: "feature-map-backup",
      version: 1,
      savedAt,
      digest,
      ...content,
    };
    writeFileAtomic(file, JSON.stringify(backup, null, 1));
    for (const old of this.#copies().slice(0, -this.#keep)) fs.rmSync(old);
    return file;
  }

  #copies(): string[] {
    return fs
      .readdirSync(this.#folder)
      .filter((name) => NAME.test(name))
      .sort()
      .map((name) => path.join(this.#folder, name));
  }
}

function readBackup(file: string): Backup | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Backup;
  } catch {
    return null;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Put back a copy, or start from a file of decisions as `fold --pm` reads it.
 * People come back only on a server that has none: otherwise an old copy would
 * let in someone who was removed since.
 */
export function restore(
  file: string,
  data: Data,
  backups: Backups,
): { replaced: string | null } {
  const given: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  const isBackup = isObject(given) && given.kind === "feature-map-backup";
  if (isBackup && given.version !== 1) {
    throw new Error(`${file} was saved by a newer server.`);
  }
  const isWhole =
    isBackup &&
    isThreads(given.comments) &&
    isObject(given.people) &&
    Array.isArray(given.people.people);
  if (isBackup && !isWhole) {
    throw new Error(`${file} is not whole: something is missing in it.`);
  }
  const from = isBackup ? given.documents : given;
  const names: readonly string[] = COLLECTIONS;
  if (
    !isObject(from) ||
    !Object.keys(from).some((name) => names.includes(name)) ||
    !Object.values(from).every(isObject)
  ) {
    throw new Error(`${file} holds no decisions of a feature map.`);
  }
  const documents = Object.fromEntries(
    Object.entries(from).filter(([name]) => name !== "pmLog"),
  ) as Documents;
  const replaced = backups.save();
  data.documents.replaceAll(documents);
  if (isBackup) {
    data.comments.replaceAll(given.comments as Thread[]);
    if (!data.people.list().length) {
      data.people.import(given.people as SavedPeople);
    }
  }
  return { replaced };
}
