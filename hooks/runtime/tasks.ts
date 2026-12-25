import {
  configFromRoot,
  context,
  MARKER,
  readCollection,
  toolFromRoot,
} from "./project";
import type { Ctx } from "./project";
import { blocked, lastMap } from "./map";

const OPEN_STATUSES = new Set(["pending", "accepted", "running"]);
const STATUS_ORDER = [
  "pending",
  "accepted",
  "running",
  "completed",
  "failed",
  "cancelled",
] as const;
const KNOWN_STATUSES = new Set<string>(STATUS_ORDER);

export type NormalizedTask = {
  docId: string;
  id: string;
  status: string;
  featureIds: string[];
  instruction: string;
  assignee: string;
  createdAt: string;
  updatedAt: string;
  dispatchedAt: string;
  error: string;
  result: {
    summary: string;
    details: string;
    proposalIds: string[];
  } | null;
};

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const s = cleanString(item);
    if (s) out.push(s);
  }
  return out;
}

function truncate(value: string, max = 120): string {
  const singleLine = value.replace(/\s+/g, " ").trim();
  if (singleLine.length <= max) return singleLine;
  return `${singleLine.slice(0, max - 1)}…`;
}

export function normalizeTask(
  docId: string,
  raw: unknown,
): NormalizedTask | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = cleanString(rec.id) || docId;
  const status = cleanString(rec.status).toLowerCase() || "unknown";
  const rawResult = rec.result;
  let result: NormalizedTask["result"] = null;
  if (rawResult && typeof rawResult === "object" && !Array.isArray(rawResult)) {
    const r = rawResult as Record<string, unknown>;
    const summary = cleanString(r.summary);
    const details = cleanString(r.details);
    const proposalIds = cleanStringList(r.proposalIds);
    if (summary || details || proposalIds.length) {
      result = { summary, details, proposalIds };
    }
  }
  return {
    docId,
    id,
    status,
    featureIds: cleanStringList(rec.featureIds),
    instruction: cleanString(rec.instruction),
    assignee: cleanString(rec.assignee),
    createdAt: cleanString(rec.createdAt),
    updatedAt: cleanString(rec.updatedAt),
    dispatchedAt: cleanString(rec.dispatchedAt),
    error: cleanString(rec.error),
    result,
  };
}

function taskTimestamp(task: NormalizedTask): string {
  return task.updatedAt || task.dispatchedAt || task.createdAt || "";
}

export function compareTasks(a: NormalizedTask, b: NormalizedTask): number {
  const aStr = taskTimestamp(a);
  const bStr = taskTimestamp(b);
  const aMs = aStr ? Date.parse(aStr) : Number.NaN;
  const bMs = bStr ? Date.parse(bStr) : Number.NaN;
  const aValid = Number.isFinite(aMs);
  const bValid = Number.isFinite(bMs);
  if (aValid && bValid) {
    if (aMs !== bMs) return bMs - aMs;
  } else if (aValid !== bValid) {
    return aValid ? -1 : 1;
  } else if (aStr !== bStr) {
    const cmp = bStr.localeCompare(aStr);
    if (cmp !== 0) return cmp;
  }
  return a.id.localeCompare(b.id) || a.docId.localeCompare(b.docId);
}

function formatCounts(tasks: NormalizedTask[]): string {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    counts.set(task.status, (counts.get(task.status) || 0) + 1);
  }
  const ordered: string[] = [];
  for (const status of STATUS_ORDER) {
    const n = counts.get(status);
    if (n) ordered.push(`${n} ${status}`);
  }
  const extra = [...counts.keys()]
    .filter((status) => !KNOWN_STATUSES.has(status))
    .sort();
  for (const status of extra) {
    ordered.push(`${counts.get(status)} ${status}`);
  }
  return ordered.join(", ");
}

function formatTaskLine(task: NormalizedTask): string {
  const features = task.featureIds.length
    ? ` (${task.featureIds.join(", ")})`
    : "";
  const body = task.result?.summary || task.instruction || "(no instruction)";
  const extras: string[] = [];
  if (task.result?.proposalIds.length) {
    extras.push(`proposals: ${task.result.proposalIds.join(", ")}`);
  }
  if (task.error) {
    extras.push(`error: ${truncate(task.error, 80)}`);
  }
  const suffix = extras.length ? ` [${extras.join("; ")}]` : "";
  return `- ${task.id} [${task.status}]${features} — ${truncate(body)}${suffix}`;
}

const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);
const SAFE_SHELL_TOKEN = /^[A-Za-z0-9._/@:+-]+$/;

export function shellArg(value: string): string {
  // eslint-disable-next-line no-control-regex -- intentionally strip ASCII control chars from external task IDs before emitting shell hints
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!cleaned) return "''";
  if (SAFE_SHELL_TOKEN.test(cleaned)) return cleaned;
  return `'${cleaned.replace(/'/g, "'\\''")}'`;
}

function formatTaskDetail(task: NormalizedTask, c: Ctx): string {
  const tool = shellArg(toolFromRoot(c));
  const cfg = shellArg(configFromRoot(c));
  const taskArg = shellArg(task.docId);
  const lines = [
    `Task ${task.id} [${task.status}]`,
    ...(task.docId !== task.id ? [`Document ID: ${task.docId}`] : []),
    `Features: ${task.featureIds.length ? task.featureIds.join(", ") : "(none)"}`,
  ];
  if (task.assignee) lines.push(`Assignee: ${task.assignee}`);
  if (task.createdAt) lines.push(`Created: ${task.createdAt}`);
  if (task.dispatchedAt) lines.push(`Dispatched: ${task.dispatchedAt}`);
  if (task.updatedAt) lines.push(`Updated: ${task.updatedAt}`);
  if (task.instruction) lines.push(`Instruction: ${task.instruction}`);
  if (task.result?.summary) lines.push(`Summary: ${task.result.summary}`);
  if (task.result?.details) lines.push(`Details: ${task.result.details}`);
  if (task.result?.proposalIds.length) {
    lines.push(`Proposals: ${task.result.proposalIds.join(", ")}`);
  }
  if (task.error) lines.push(`Error: ${task.error}`);
  // People and agents run what stands here: nothing for a copy of the tool that this plugin does not run itself.
  const why = blocked(lastMap(c.root));
  if (why) return [...lines, why].join("\n");
  lines.push(
    `Stage proposals: node ${tool} propose ${cfg} --task ${taskArg} --kind improve --title "..." [--write]`,
  );
  if (task.status === "pending") {
    lines.push(
      `Format result: node ${tool} task-result ${cfg} --task ${taskArg} --status accepted`,
    );
  } else if (task.status === "accepted" || task.status === "running") {
    lines.push(
      `Format result: node ${tool} task-result ${cfg} --task ${taskArg} --status completed --summary "..."`,
    );
  } else if (TERMINAL_STATUSES.has(task.status)) {
    lines.push(
      `Task is terminal (${task.status}); no further task-result transitions are allowed.`,
    );
  }
  return lines.join("\n");
}

/**
 * Inspects agent tasks recorded in the live map's `pmTasks` collection via the verified
 * read-only `ArtifactData` list operation.
 */
export async function listTasks($: any, rawArg = ""): Promise<string> {
  const c = await context($);
  if (!c) return `No ${MARKER} here.`;
  if (!c.mk.map) return "The marker names no map URL to read tasks from.";

  let docs: Record<string, unknown>;
  try {
    docs = await readCollection($, c, "pmTasks");
  } catch (err: any) {
    return (
      "Could not read tasks: " +
      (err && err.message ? err.message : String(err))
    );
  }

  const tasks: NormalizedTask[] = [];
  for (const [docId, raw] of Object.entries(docs)) {
    const task = normalizeTask(docId, raw);
    if (task) tasks.push(task);
  }
  tasks.sort(compareTasks);

  const filter = String(rawArg || "").trim();
  const lower = filter.toLowerCase();

  if (!tasks.length) {
    if (
      filter &&
      lower !== "all" &&
      lower !== "open" &&
      !KNOWN_STATUSES.has(lower)
    ) {
      return `Task "${filter}" not found (no agent tasks recorded in pmTasks yet).`;
    }
    return "No agent tasks recorded in pmTasks yet.";
  }

  const counts = formatCounts(tasks);

  if (
    filter &&
    lower !== "all" &&
    lower !== "open" &&
    !KNOWN_STATUSES.has(lower)
  ) {
    const match =
      tasks.find((task) => task.docId === filter) ||
      tasks.find((task) => task.id === filter);
    if (!match) {
      return `Task "${filter}" not found (${tasks.length} task(s) in pmTasks: ${counts}). Run /designs tasks all to list them.`;
    }
    return formatTaskDetail(match, c);
  }

  const why = blocked(lastMap(c.root));
  const footer = why
    ? `Inspect one task with /designs tasks <id>.\n${why}`
    : "Inspect one task with /designs tasks <id>, stage proposals with bind.mjs propose, and format outcomes with bind.mjs task-result.";

  if (lower === "all") {
    return [
      `Agent tasks (${tasks.length}: ${counts}):`,
      ...tasks.map(formatTaskLine),
      footer,
    ].join("\n");
  }

  if (KNOWN_STATUSES.has(lower)) {
    const matching = tasks.filter((task) => task.status === lower);
    if (!matching.length) {
      return `No ${lower} tasks (${tasks.length} total: ${counts}).`;
    }
    return [
      `Tasks with status ${lower} (${matching.length} of ${tasks.length} total: ${counts}):`,
      ...matching.map(formatTaskLine),
      footer,
    ].join("\n");
  }

  const open = tasks.filter((task) => OPEN_STATUSES.has(task.status));
  if (!open.length) {
    return `No open tasks (${tasks.length} total: ${counts}). Run /designs tasks all to list them.`;
  }
  return [
    `Open tasks (${open.length} of ${tasks.length} total: ${counts}):`,
    ...open.map(formatTaskLine),
    footer,
  ].join("\n");
}
