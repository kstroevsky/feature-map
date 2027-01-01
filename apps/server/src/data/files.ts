import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Replace a file whole: after a power cut it is either the old one or the new one. */
export function writeFileAtomic(file: string, text: string): void {
  const draft = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    const handle = fs.openSync(draft, "wx", 0o600);
    try {
      fs.writeFileSync(handle, text);
      fs.fsyncSync(handle);
    } finally {
      fs.closeSync(handle);
    }
    fs.renameSync(draft, file);
  } catch (error) {
    fs.rmSync(draft, { force: true });
    throw error;
  }
}

/** A missing file gives the fallback. A broken one stops the server, so nothing is saved over it. */
export function readJson<T>(file: string, fallback: T): T {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `${file} is damaged and cannot be read. Restore a backup, or move the file away to start without it.`,
    );
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Two servers on one folder would save over each other. Returns the release. */
export function lockFolder(
  dir: string,
  owner: { pid: number; isRunning: (pid: number) => boolean } = {
    pid: process.pid,
    isRunning,
  },
): () => void {
  const file = path.join(dir, "server.lock");
  const holder = () => Number(fs.readFileSync(file, "utf8"));
  if (fs.existsSync(file)) {
    const pid = holder();
    // In a container every start has the same number: then the lock is this server's own, from before.
    if (pid && pid !== owner.pid && owner.isRunning(pid)) {
      throw new Error(
        `${dir} is already in use by a running server (process ${pid}). Stop it first.`,
      );
    }
    fs.rmSync(file, { force: true });
  }
  fs.writeFileSync(file, String(owner.pid), { flag: "wx", mode: 0o600 });
  return () => {
    if (fs.existsSync(file) && holder() === owner.pid) fs.rmSync(file);
  };
}
