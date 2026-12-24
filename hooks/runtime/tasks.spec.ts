import { describe, expect, it, vi } from "vitest";
import { compareTasks, listTasks, normalizeTask } from "./tasks";

const ROOT = "/proj";
const MAP = "https://claude.ai/artifact/map";

function makeRuntime(options: {
  marker?: Record<string, unknown> | null;
  own?: boolean;
  tasks?: Record<string, unknown>;
  deny?: string;
}) {
  const marker =
    options.marker === null
      ? null
      : (options.marker ?? {
          config: "feature-map/config.json",
          map: MAP,
        });
  const configRel =
    typeof marker?.config === "string"
      ? marker.config
      : "feature-map/config.json";
  const home = options.own ? `${ROOT}/.feature-map` : ROOT;
  const files: Record<string, string> = {
    [`${home}/${configRel}`]: JSON.stringify({ canvases: [] }),
  };
  if (marker !== null) {
    files[`${home}/.feature-map.json`] = JSON.stringify(marker);
  }
  const calls: Record<string, unknown>[] = [];
  const $ = {
    session: {
      root: vi.fn(async () => ROOT),
    },
    fs: {
      exists: vi.fn(async (path: string) => path in files),
      read: vi.fn(async (path: string) => files[path]),
    },
    tool: {
      call: vi.fn(async (request: Record<string, unknown>) => {
        calls.push(request);
        if (options.deny) {
          return { deny: options.deny, isError: true, text: options.deny };
        }
        return {
          result: {
            db_read: {
              docs: Object.entries(options.tasks ?? {}).map(([id, data]) => ({
                id,
                data,
              })),
            },
          },
        };
      }),
    },
  };
  return { $, calls };
}

describe("hooks runtime tasks inspection", () => {
  it("normalizes malformed entries safely and sorts newest first with deterministic tie-breakers", () => {
    expect(normalizeTask("bad-1", null)).toBeNull();
    expect(normalizeTask("bad-2", ["not", "an", "object"])).toBeNull();

    const older = normalizeTask("task-a", {
      status: "accepted",
      updatedAt: "2026-12-20T09:00:00.000Z",
    })!;
    const newer = normalizeTask("task-b", {
      status: "running",
      updatedAt: "2026-12-20T12:00:00+01:00",
    })!;
    const sameTime = normalizeTask("task-0", {
      status: "pending",
      dispatchedAt: "2026-12-20T11:00:00.000Z",
    })!;
    const createdOnly = normalizeTask("task-c", {
      status: "pending",
      createdAt: "2026-12-20T08:00:00.000Z",
    })!;
    const undated = normalizeTask("task-u", { status: "pending" })!;

    expect(
      [older, undated, createdOnly, newer, sameTime]
        .sort(compareTasks)
        .map((t) => t.id),
    ).toEqual(["task-0", "task-b", "task-a", "task-c", "task-u"]);
  });

  it("handles missing marker, missing map URL, and ArtifactData read errors", async () => {
    const missing = makeRuntime({ marker: null });
    await expect(listTasks(missing.$)).resolves.toBe(
      "No .feature-map.json here.",
    );

    const noMap = makeRuntime({
      marker: { config: "feature-map/config.json" },
    });
    await expect(listTasks(noMap.$)).resolves.toBe(
      "The marker names no map URL to read tasks from.",
    );

    const denied = makeRuntime({ deny: "ArtifactData denied" });
    await expect(listTasks(denied.$)).resolves.toBe(
      "Could not read tasks: could not read pmTasks: ArtifactData denied",
    );
  });

  it("lists open tasks by default, supports all/status filters, and prints details for one task ID", async () => {
    const tasks = {
      "task-open": {
        id: "task-open",
        status: "accepted",
        featureIds: ["export"],
        instruction: "Add CSV export option and verify parity",
        assignee: "claude",
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:05:00.000Z",
      },
      "task-done": {
        id: "task-done",
        status: "completed",
        featureIds: ["search", "export"],
        instruction: "Implement search filter",
        result: {
          summary: "Implemented and verified",
          details: "Added search tests and staged proposal",
          proposalIds: ["prop-1"],
        },
        updatedAt: "2026-12-20T11:00:00.000Z",
      },
      "task-failed": {
        id: "task-failed",
        status: "failed",
        featureIds: ["sync"],
        instruction: "Run sync migration",
        error: "Permission required before dispatch",
        updatedAt: "2026-12-20T09:00:00.000Z",
      },
    };
    const { $, calls } = makeRuntime({ tasks });

    const openText = await listTasks($);
    expect(calls[0]).toEqual({
      tool: "ArtifactData",
      action: "list",
      url: MAP,
      collection: "pmTasks",
      query: { limit: 1000 },
    });
    expect(openText).toContain(
      "Open tasks (1 of 3 total: 1 accepted, 1 completed, 1 failed):",
    );
    expect(openText).toContain(
      "- task-open [accepted] (export) — Add CSV export option and verify parity",
    );
    expect(openText).not.toContain("task-done");

    const allText = await listTasks($, "all");
    expect(allText).toContain(
      "Agent tasks (3: 1 accepted, 1 completed, 1 failed):",
    );
    expect(allText).toContain("[proposals: prop-1]");
    expect(allText).toContain("[error: Permission required before dispatch]");

    const failedText = await listTasks($, "failed");
    expect(failedText).toContain(
      "Tasks with status failed (1 of 3 total: 1 accepted, 1 completed, 1 failed):",
    );
    expect(failedText).toContain("task-failed");
    expect(failedText).not.toContain("task-open");

    const detail = await listTasks($, "task-done");
    expect(detail).toContain("Task task-done [completed]");
    expect(detail).toContain("Features: search, export");
    expect(detail).toContain("Summary: Implemented and verified");
    expect(detail).toContain("Details: Added search tests and staged proposal");
    expect(detail).toContain("Proposals: prop-1");
    expect(detail).toContain(
      "Task is terminal (completed); no further task-result transitions are allowed.",
    );
    expect(detail).not.toContain("Format result:");

    const openDetail = await listTasks($, "task-open");
    expect(openDetail).toContain(
      'Format result: node tools/feature-bind/bind.mjs task-result feature-map/config.json --task task-open --status completed --summary "..."',
    );

    const explicitOpen = await listTasks($, "open");
    expect(explicitOpen).toBe(openText);

    const noneRunning = await listTasks($, "running");
    expect(noneRunning).toBe(
      "No running tasks (3 total: 1 accepted, 1 completed, 1 failed).",
    );

    const missingId = await listTasks($, "constructor");
    expect(missingId).toContain('Task "constructor" not found');
  });

  it("emits transition-aware hints, prioritizes docId lookup, quotes shell arguments, and counts custom statuses", async () => {
    const { $ } = makeRuntime({
      marker: {
        config: "feature map/config.json",
        tool: "tools/my bind/bind.mjs",
        map: MAP,
      },
      tasks: {
        "pending-doc": {
          id: "pending-doc",
          status: "pending",
          featureIds: ["export"],
          updatedAt: "2026-12-20T12:00:00.000Z",
        },
        "doc-real": {
          id: "alias-only",
          status: "running",
          featureIds: ["export"],
          updatedAt: "2026-12-20T09:00:00.000Z",
        },
        "newer-doc": {
          id: "doc-real",
          status: "cancelled",
          featureIds: ["sync"],
          updatedAt: "2026-12-20T13:00:00.000Z",
        },
        "weird 'id'\n;rm -rf": {
          id: "weird 'id'\n;rm -rf",
          status: "queued",
          featureIds: ["sync"],
          updatedAt: "2026-12-20T08:00:00.000Z",
        },
      },
    });

    const pendingDetail = await listTasks($, "pending-doc");
    expect(pendingDetail).toContain(
      "Format result: node 'tools/my bind/bind.mjs' task-result 'feature map/config.json' --task pending-doc --status accepted",
    );

    const exactDocDetail = await listTasks($, "doc-real");
    expect(exactDocDetail).toContain("Task alias-only [running]");
    expect(exactDocDetail).toContain("Document ID: doc-real");
    expect(exactDocDetail).toContain(
      "--task doc-real --status completed --summary",
    );

    const cancelledDetail = await listTasks($, "newer-doc");
    expect(cancelledDetail).toContain(
      "Task is terminal (cancelled); no further task-result transitions are allowed.",
    );
    expect(cancelledDetail).not.toContain("Format result:");

    const quotedDetail = await listTasks($, "weird 'id'\n;rm -rf");
    expect(quotedDetail).toContain(
      "--task 'weird '\\''id'\\'' ;rm -rf' --kind improve",
    );
    expect(quotedDetail).not.toContain("Format result:");

    const all = await listTasks($, "all");
    expect(all).toContain(
      "Agent tasks (4: 1 pending, 1 running, 1 cancelled, 1 queued):",
    );
  });

  it("names the tool and the config in .feature-map/ when the map has a branch of its own", async () => {
    const { $ } = makeRuntime({
      own: true,
      marker: { config: "config.json", tool: "tool/bind.mjs", map: MAP },
      tasks: { "task-1": { id: "task-1", status: "pending" } },
    });
    expect(await listTasks($, "task-1")).toContain(
      "Format result: node .feature-map/tool/bind.mjs task-result .feature-map/config.json --task task-1 --status accepted",
    );
  });

  it("reports clearly when there are no tasks or no open tasks", async () => {
    const empty = makeRuntime({ tasks: {} });
    await expect(listTasks(empty.$)).resolves.toBe(
      "No agent tasks recorded in pmTasks yet.",
    );
    await expect(listTasks(empty.$, "task-99")).resolves.toBe(
      'Task "task-99" not found (no agent tasks recorded in pmTasks yet).',
    );

    const closedOnly = makeRuntime({
      tasks: {
        "task-1": { id: "task-1", status: "completed", featureIds: ["export"] },
      },
    });
    await expect(listTasks(closedOnly.$)).resolves.toBe(
      "No open tasks (1 total: 1 completed). Run /designs tasks all to list them.",
    );
  });
});
