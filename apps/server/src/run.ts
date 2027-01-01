import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createAsker, DEFAULT_MODEL } from "./ask/ask";
import { Backups, restore, type Data } from "./data/backups";
import { Comments } from "./data/comments";
import { DocumentStore } from "./data/documents";
import { lockFolder, removeDrafts } from "./data/files";
import { People } from "./data/people";
import type { Options } from "./options";
import { createApp } from "./web/app";

type Say = (line: string) => void;
type Command<Name> = Extract<Options, { command: Name }>;

export interface Running {
  close(): Promise<void>;
}

const DAY = 24 * 60 * 60 * 1000;

/** Everything in the data folder, which is this process's alone until released. */
function open(folder: string) {
  const dir = path.resolve(folder);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const release = lockFolder(dir);
  try {
    removeDrafts(dir);
    const data: Data = {
      documents: new DocumentStore(dir),
      comments: new Comments(dir),
      people: new People(dir),
    };
    return { ...data, backups: new Backups(dir, data), release };
  } catch (error) {
    release();
    throw error;
  }
}

/** Where a path really leads, also when its end does not exist yet. */
function realPath(file: string): string {
  const full = path.resolve(file);
  if (fs.existsSync(full)) return fs.realpathSync(full);
  const parent = path.dirname(full);
  return parent === full
    ? full
    : path.join(realPath(parent), path.basename(full));
}

function checkFolders(map: string, data: string): void {
  for (const file of ["index.html", "data/project.js"]) {
    if (!fs.existsSync(path.join(map, file))) {
      throw new Error(
        `There is no built map in ${map}: ${file} is missing. Build the map and name its dist folder.`,
      );
    }
  }
  const inside = path.relative(realPath(map), realPath(data));
  if (!inside.startsWith("..") && !path.isAbsolute(inside)) {
    throw new Error(
      "--data is inside the map's folder, where everyone who signs in could read it. Name another folder.",
    );
  }
}

export async function start(
  options: Command<"start">,
  pageScript: string,
  say: Say,
): Promise<Running> {
  const { map, origin, port, host } = options;
  checkFolders(map, options.data);
  const asker = options.askClaude
    ? createAsker({
        ...(options.model ? { model: options.model } : {}),
        ...(options.askPerDay ? { perDay: options.askPerDay } : {}),
      })
    : null;
  await asker?.check();

  const { documents, comments, people, backups, release } = open(options.data);
  const backUp = () => {
    try {
      backups.save();
    } catch (error) {
      console.error("The copy could not be saved:", error);
    }
  };
  backUp();
  const daily = setInterval(backUp, DAY);
  const app = createApp({
    origin,
    map: path.resolve(map),
    pageScript,
    documents,
    comments,
    people,
    asker,
  });
  const server = http.createServer((req, res) => void app.handle(req, res));
  // Longer than a proxy keeps it: otherwise a change may be sent just as it closes, and is lost.
  server.keepAliveTimeout = 125_000;
  const close = async () => {
    clearInterval(daily);
    app.close();
    if (server.listening) {
      const closed = new Promise((done) => server.close(done));
      server.closeAllConnections();
      await closed;
    }
    release();
  };
  try {
    await new Promise<void>((done, failed) => {
      server.once("error", failed);
      server.listen(port, host, done);
    });
  } catch (error) {
    await close();
    const { code } = error as NodeJS.ErrnoException;
    if (code !== "EADDRINUSE") throw error;
    throw new Error(
      `The port ${port} is taken by another program. Choose one with --port.`,
      { cause: error },
    );
  }

  say(`The map is open at ${origin}`);
  if (asker) {
    say(
      `Owners and editors can ask Claude (${options.model ?? DEFAULT_MODEL}), paid with this server's key.`,
    );
  }
  const first = people.firstOwnerLink();
  if (first) {
    say(
      `Nobody has joined yet. Open this link to become the owner (it works once, for 7 days):\n  ${origin}/join/${first}`,
    );
  }
  return { close };
}

export function restoreFile(options: Command<"restore">, say: Say): void {
  const { backups, release, ...data } = open(options.data);
  try {
    const { replaced } = restore(options.file, data, backups);
    say(`Put back ${options.file}.`);
    if (replaced) say(`What was there before is in ${replaced}.`);
  } finally {
    release();
  }
}

export function ownerLink(options: Command<"owner-link">, say: Say): void {
  const { people, release } = open(options.data);
  try {
    const link = people.ownerLink(options.name);
    say(`This link works once, for 7 days:\n  ${options.origin}/join/${link}`);
  } finally {
    release();
  }
}
