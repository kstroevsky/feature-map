import { context, MARKER } from "./project";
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
 * Projects opt in with `"commit": true` in .feature-map.json. On a branch of its own the tool saves each command itself.
 */
export async function commitSync(
  $: any,
  c: Ctx,
  title: string,
  lines: string[],
): Promise<string> {
  if (!c.mk.commit || c.own) return "";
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
  const message = [title, "", ...lines.map((l) => "- " + l)].join("\n").trim();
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
