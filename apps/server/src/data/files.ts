import { execFileSync } from "node:child_process";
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

/** A server that was killed while it was saving leaves its draft behind. */
export function removeDrafts(dir: string): void {
  for (const name of fs.readdirSync(dir, {
    encoding: "utf8",
    recursive: true,
  })) {
    if (/\.json\.[0-9a-f]{12}\.tmp$/.test(name)) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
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

/** Differs each time the computer starts. Empty where nothing tells. */
function bootId(): string {
  try {
    return process.platform === "darwin"
      ? execFileSync("/usr/sbin/sysctl", ["-n", "kern.bootsessionuuid"], {
          encoding: "utf8",
        }).trim()
      : fs.readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
  } catch {
    return "";
  }
}

interface Owner {
  pid: number;
  isRunning: (pid: number) => boolean;
  boot?: string;
}

/** Two servers on one folder would save over each other. Returns the release. */
export function lockFolder(
  dir: string,
  { pid: own, isRunning: runs, boot = "" }: Owner = {
    pid: process.pid,
    isRunning,
    boot: bootId(),
  },
): () => void {
  const file = path.join(dir, "server.lock");
  const holder = () => {
    const [pid, since = ""] = fs.readFileSync(file, "utf8").split(" ");
    return { pid: Number(pid), since };
  };
  if (fs.existsSync(file)) {
    const { pid, since } = holder();
    // After a power cut another program may have the number of the server that was here.
    const isFromBefore = since !== "" && boot !== "" && since !== boot;
    // In a container every start has the same number: then the lock is this server's own, from before.
    if (pid && pid !== own && !isFromBefore && runs(pid)) {
      throw new Error(
        `${dir} is already in use by a running server (process ${pid}). Stop it first.`,
      );
    }
    fs.rmSync(file, { force: true });
  }
  fs.writeFileSync(file, `${own} ${boot}`, { flag: "wx", mode: 0o600 });
  return () => {
    if (fs.existsSync(file) && holder().pid === own) fs.rmSync(file);
  };
}
