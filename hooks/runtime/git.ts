import { context, MARKER, node } from "./project";
import type { Canvas, Ctx } from "./project";

// ---------- one session at a time; every sync committed; the history readable ----------

// Two Claude Code windows in one project would each pull, build and publish. The session holding the lock does it;
// it refreshes the lock at every check, and a lock not refreshed for a quarter of an hour is taken over.
const LOCK_STALE = 15 * 60000;
let lockId = "";
export async function holdLock($: any, c: Ctx): Promise<boolean> {
  const f = `${c.pullDir}/sync.lock`,
    now = await $.clock.now();
  if (!lockId) lockId = `${now}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    if (await $.fs.exists(f)) {
      const l = JSON.parse(await $.fs.read(f));
      if (l && l.id !== lockId && now - Number(l.at || 0) < LOCK_STALE)
        return false;
    }
  } catch {
    /* an unreadable lock is taken over */
  }
  await $.fs.write(f, JSON.stringify({ id: lockId, at: now }) + "\n");
  return true;
}
export async function dropLock($: any) {
  try {
    const c = await context($);
    if (!c || !lockId) return;
    const f = `${c.pullDir}/sync.lock`;
    if ((await $.fs.exists(f)) && JSON.parse(await $.fs.read(f)).id === lockId)
      await $.fs.remove(f);
  } catch {
    /* it goes stale by itself */
  }
}

// ---------- a map on a branch of its own: the commands of one sync run unsaved, and its end is one save ----------

/** The map's branch did not get what was made: others do not have it, so nothing is published. */
export class NotSaved extends Error {}

/**
 * What a sync has begun and not saved yet. It is noted beside the pulls, so that the next one, also of another session,
 * goes on from there.
 */
type Begun = {
  /** The design files it pulled. */
  pulled: { canvas: string; path: string }[];
  /** It came to its end, and this save stopped. */
  save?: { title: string; lines: string[] };
};
const begunFile = (c: Ctx) => `${c.pullDir}/sync-begun.json`;
async function noteBegun($: any, c: Ctx, note: Begun) {
  await $.fs.write(begunFile(c), JSON.stringify(note) + "\n");
}

export async function begun($: any, c: Ctx): Promise<Begun | null> {
  if (!c.own || !(await $.fs.exists(begunFile(c)))) return null;
  try {
    const { pulled, save } = JSON.parse(await $.fs.read(begunFile(c)));
    if (Array.isArray(pulled)) return { pulled, ...(save ? { save } : {}) };
  } catch {
    /* cut short: something was begun */
  }
  return { pulled: [] };
}

/** Nothing is left to save. */
export async function noteEnded($: any, c: Ctx) {
  if (await begun($, c)) await $.fs.remove(begunFile(c));
}

/** For a command that would save that too, or work on half of it. */
export const unfinishedText =
  "An earlier check stopped before what it changed was saved. Run /designs, which goes on with it, then try this again.";

/** Notes a design file, right before it is pulled. */
export async function notePull(
  $: any,
  c: Ctx,
  canvas: string,
  path: string,
): Promise<void> {
  if (!c.own) return;
  const { pulled } = (await begun($, c)) || { pulled: [] };
  if (!pulled.some((p) => p.canvas === canvas && p.path === path))
    pulled.push({ canvas, path });
  await noteBegun($, c, { pulled });
}

/** What an earlier sync began and did not save: the files it pulled, or null when there is nothing to go on with. */
export async function resumed($: any, c: Ctx): Promise<Begun["pulled"] | null> {
  const left = await begun($, c);
  if (!left?.save) return left && left.pulled;
  await commitSync($, c, left.save.title, left.save.lines);
  if (!left.pulled.length) return null;
  await noteBegun($, c, { pulled: left.pulled });
  return left.pulled;
}

/** Runs a command that writes to the map; `commitSync` saves what it did, with all the others. */
export async function change(
  $: any,
  c: Ctx,
  args: string[],
  timeoutMs?: number,
) {
  if (!c.own) return node($, c, args, timeoutMs);
  if (!(await begun($, c))) await noteBegun($, c, { pulled: [] });
  return node($, c, [...args, "--no-save"], timeoutMs);
}

/** Whether a command came to its end. A build that found lost bindings ends with an error too, after it wrote the page. */
export const cameToEnd = (
  cmd: string | undefined,
  r: { exitCode: number; stdout: string },
) => r.exitCode === 0 || (cmd === "build" && /^wrote /m.test(r.stdout));

/** The same for one that has to come to its end, or the branch would get half of a sync. A map in the code goes on. */
export async function changeWhole(
  $: any,
  c: Ctx,
  args: string[],
  timeoutMs?: number,
) {
  const r = await change($, c, args, timeoutMs);
  if (c.own && !cameToEnd(args[0], r))
    throw new Error(`${args[0]} stopped: ${saidBy(r).slice(0, 300)}`);
  return r;
}

const saidBy = (r: { stdout: string; stderr: string }) =>
  (r.stderr || r.stdout).trim().replace(/^feature-bind: /, "");

async function saveMap(
  $: any,
  c: Ctx,
  title: string,
  lines: string[],
): Promise<string> {
  const { pulled } = (await begun($, c)) || { pulled: [] };
  await noteBegun($, c, { pulled, save: { title, lines } });
  const r = await node($, c, ["save", messageOf(title, lines)]);
  if (r.exitCode !== 0)
    throw new NotSaved(
      `The map is not saved to its branch, and it is not published before that: ${saidBy(r).replace(/^not saved[:,] /, "")}`,
    );
  await noteEnded($, c);
  // What there is to know beside the save, such as an earlier one that is still kept.
  const [first = "", ...more] = r.stdout.trim().split("\n");
  const saved = /^nothing to save/.test(first)
    ? ""
    : ` Saved to the map's branch: ${title}.`;
  return [saved, ...more].join("\n");
}

/** The end of a session: what somebody edited in the map's folder and nobody saved. What a sync began waits for the next. */
export async function saveEdits($: any): Promise<void> {
  const c = await context($);
  if (!c?.own || (await begun($, c))) return;
  await saveMap($, c, "feature-map: edits made by hand", []);
}

const messageOf = (title: string, lines: string[]) =>
  [title, "", ...lines.map((l) => "- " + l)].join("\n").trim();

const FIXED_BRANCH_COMMIT =
  'set -e; B="refs/heads/$1"; M="$2"; shift 2; IDX="$(git rev-parse --git-dir)/feature-map-index"; P="$(git rev-parse -q --verify "$B" || git rev-parse HEAD)"; rm -f "$IDX"; GIT_INDEX_FILE="$IDX" git read-tree "$P"; GIT_INDEX_FILE="$IDX" git add -A -- "$@"; T="$(GIT_INDEX_FILE="$IDX" git write-tree)"; rm -f "$IDX"; if [ "$T" = "$(git rev-parse "$P^{tree}")" ]; then echo unchanged; exit 0; fi; C="$(git commit-tree "$T" -p "$P" -m "$M")"; git update-ref "$B" "$C"; echo "$C"';
const norm = (p: string) => {
  const out: string[] = [];
  for (const s of p.split("/")) {
    if (!s || s === ".") continue;
    if (s === "..") out.pop();
    else out.push(s);
  }
  return out.join("/");
};
/**
 * Commits what a sync changed (the feature map's folder and the design copies) with what changed as the message,
 * so every design version and every call has a history. Only those paths: anything else staged stays staged.
 * Projects opt in with `"commit": true` in .feature-map.json. On a branch of its own a map is always saved, by the tool.
 */
export async function commitSync(
  $: any,
  c: Ctx,
  title: string,
  lines: string[],
): Promise<string> {
  if (c.own) return saveMap($, c, title, lines);
  if (!c.mk.commit) return "";
  const cfgRel = norm(c.mk.config.replace(/\/?[^/]+$/, ""));
  const paths = [
    ...new Set([
      cfgRel,
      ...(c.cfg.canvases || []).map((cv: Canvas) =>
        norm(`${cfgRel}/${cv.dir}`),
      ),
    ]),
  ].filter(Boolean);
  const git = (args: string[]) =>
    $.process.run(["git", ...args], { cwd: c.root, timeoutMs: 30000 });
  const message = messageOf(title, lines);
  if (typeof c.mk.commit === "string") {
    // A fixed branch: committed through a temporary index, so the checked-out branch, the index and the working tree
    // are never touched; the branch starts from HEAD the first time.
    const r = await $.process.run(
      ["sh", "-c", FIXED_BRANCH_COMMIT, "sh", c.mk.commit, message, ...paths],
      { cwd: c.root, timeoutMs: 30000 },
    );
    if (r.exitCode !== 0)
      return ` Not committed: ${(r.stderr || r.stdout).trim().slice(0, 160)}`;
    return /unchanged/.test(r.stdout)
      ? ""
      : ` Committed to ${c.mk.commit}: ${title}.`;
  }
  const st = await git(["status", "--porcelain", "--", ...paths]);
  if (st.exitCode !== 0)
    return " Not committed: this project is not a git repository.";
  if (!st.stdout.trim()) return "";
  await git(["add", "-A", "--", ...paths]);
  const r = await git(["commit", "--only", "-m", message, "--", ...paths]);
  return r.exitCode === 0
    ? ` Committed: ${title}.`
    : ` Not committed: ${(r.stderr || r.stdout).trim().slice(0, 160)}`;
}

/** /designs log: the feature map's history, from git when the project has it, else from the change log. */
export async function historyText($: any): Promise<string> {
  const c = await context($);
  if (!c) return `No ${MARKER} here.`;
  const cfgRel = norm(c.mk.config.replace(/\/?[^/]+$/, "")) || ".";
  const r = await $.process.run(
    [
      "git",
      "log",
      "-n",
      "20",
      "--date=format:%d %b %H:%M",
      "--format=%h  %ad  %s",
      ...(c.own ? ["refs/heads/feature-map", "--"] : ["--", cfgRel]),
    ],
    { cwd: c.root, timeoutMs: 20000 },
  );
  if (r.exitCode === 0 && r.stdout.trim())
    return "The feature map in git, newest first:\n" + r.stdout.trim();
  const f = `${c.cfgDir}/${c.cfg.changelog || "changelog.json"}`;
  if (!(await $.fs.exists(f))) return "No history yet.";
  const entries: any[] = (JSON.parse(await $.fs.read(f)).entries || [])
    .slice(-20)
    .reverse();
  const n = (e: any, k: string) => (e[k] || []).length;
  return (
    "The change log, newest first:\n" +
    entries
      .map(
        (e) =>
          `${String(e.at).slice(0, 16).replace("T", " ")}  ` +
          [
            "changed",
            "bound",
            "unbound",
            "added",
            "removed",
            "moved",
            "edited",
            "boards",
          ]
            .filter((k) => n(e, k))
            .map((k) => `${n(e, k)} ${k}`)
            .join(", "),
      )
      .join("\n")
  );
}
