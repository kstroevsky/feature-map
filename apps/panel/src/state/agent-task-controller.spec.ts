import { describe, expect, it, vi } from "vitest";
import type { AgentTaskPort, AgentTaskRecord } from "../ports/page-host";
import {
  canCancelAgentTask,
  createAgentTaskController,
  createFeatureTaskRequest,
  featureTaskHistory,
} from "./agent-task-controller";

function createHarness(
  options: { canWrite?: boolean; failStatusWrite?: boolean } = {},
) {
  const records = new Map<string, AgentTaskRecord>();
  const writes: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const onPersistenceError = vi.fn();
  const taskPort: AgentTaskPort = {
    label: "Test agent",
    description: "Test task transport",
    availability: async () => null,
    submit: vi.fn(async ({ id }) => ({ id })),
  };
  let time = 0;
  const controller = createAgentTaskController({
    getTaskPort: () => taskPort,
    getUserId: () => "user-1",
    canWrite: () => options.canWrite ?? true,
    getTask: (id) => records.get(id),
    write: async (id, patch) => {
      writes.push({ id, patch });
      if (options.failStatusWrite && "status" in patch && writes.length > 1) {
        throw new Error("Status write failed");
      }
      const current = records.get(id);
      records.set(id, { ...(current || {}), ...patch } as AgentTaskRecord);
    },
    createId: () => "task-1",
    now: () => `2026-12-19T00:0${time++}:00.000Z`,
    onPersistenceError,
  });

  return { controller, records, writes, taskPort, onPersistenceError };
}

const request = {
  source: {} as Element,
  instruction: "  Implement the selected feature  ",
  text: "  Implement the selected feature  ",
  featureIds: ["feature-1", "feature-1"],
  context: { feature: { id: "feature-1", name: "Export" } },
};

describe("agent task controller", () => {
  it("builds a task request with feature context and notes", () => {
    const request = createFeatureTaskRequest(
      {} as Element,
      { id: "f1", name: "Export" },
      "https://example.test/map",
      "Implement export",
      "Feature details and project rules",
      [{ id: "idea-1", kind: "note", text: "Use CSV" }],
    );
    expect(request).toMatchObject({
      featureIds: ["f1"],
      instruction: "Implement export",
      text: expect.stringContaining("https://example.test/map#f-f1"),
      context: {
        feature: { id: "f1", name: "Export" },
        productContext: "Feature details and project rules",
        notes: [{ id: "idea-1", kind: "note", text: "Use CSV" }],
      },
    });
  });

  it("selects and sorts shared feature tasks", () => {
    const records = {
      a: { id: "a", featureIds: ["f1"], createdAt: "2026-01-01" },
      b: { id: "b", featureIds: ["f1", "f2"], updatedAt: "2026-02-01" },
      c: { id: "c", featureIds: ["f2"], createdAt: "2026-03-01" },
    } as unknown as Record<string, AgentTaskRecord>;
    expect(featureTaskHistory(records, "f1").map(({ id }) => id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("persists the task before dispatch and marks it accepted", async () => {
    const harness = createHarness();

    await expect(harness.controller.submit(request)).resolves.toEqual({
      id: "task-1",
    });

    expect(harness.writes).toHaveLength(2);
    expect(harness.writes[0]).toMatchObject({
      id: "task-1",
      patch: {
        id: "task-1",
        featureIds: ["feature-1"],
        instruction: "Implement the selected feature",
        context: request.context,
        status: "pending",
        by: "user-1",
      },
    });
    expect(harness.taskPort.submit).toHaveBeenCalledWith({
      ...request,
      id: "task-1",
      text: "Implement the selected feature",
      featureIds: ["feature-1"],
    });
    expect(harness.records.get("task-1")).toMatchObject({
      status: "accepted",
      updatedAt: "2026-12-19T00:02:00.000Z",
    });
  });

  it("records a dispatch failure on the durable task", async () => {
    const harness = createHarness();
    vi.mocked(harness.taskPort.submit).mockRejectedValueOnce(
      Object.assign(new Error("Claude is unavailable"), {
        code: "temporarily_unavailable",
      }),
    );

    await expect(harness.controller.submit(request)).rejects.toMatchObject({
      message: "Claude is unavailable",
      code: "temporarily_unavailable",
    });
    expect(harness.records.get("task-1")).toMatchObject({
      status: "failed",
      error: "Claude is unavailable",
    });
  });

  it("anchors the source before the first write can replace it", async () => {
    const harness = createHarness();
    const anchor = { path: "h2" };
    const writesWhenAnchored: number[] = [];
    harness.taskPort.resolveAnchor = vi.fn(async (source: Element) => {
      expect(source).toBe(request.source);
      writesWhenAnchored.push(harness.writes.length);
      return anchor;
    });

    await harness.controller.submit(request);

    expect(writesWhenAnchored).toEqual([0]);
    expect(harness.taskPort.submit).toHaveBeenCalledWith(
      expect.objectContaining({ id: "task-1", anchor }),
    );
  });

  it("saves no task when the source cannot be anchored", async () => {
    const harness = createHarness();
    const failure = { code: "invalid", message: "Element is not connected" };
    harness.taskPort.resolveAnchor = () => Promise.reject(failure);

    await expect(harness.controller.submit(request)).rejects.toBe(failure);
    expect(harness.writes).toHaveLength(0);
    expect(harness.taskPort.submit).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "thread_limit", message: "Too many threads" }, "Too many threads"],
    [{ code: "upstream_error" }, "upstream_error"],
    [{}, "Task submission failed"],
  ])("records why the host rejected a task: %j", async (failure, expected) => {
    const harness = createHarness();
    vi.mocked(harness.taskPort.submit).mockRejectedValueOnce(failure);

    await expect(harness.controller.submit(request)).rejects.toBe(failure);
    expect(harness.records.get("task-1")?.error).toBe(expected);
  });

  it("does not dispatch when the task cannot be persisted", async () => {
    const harness = createHarness({ canWrite: false });

    await expect(harness.controller.submit(request)).rejects.toThrow(
      "Task tracking requires edit access.",
    );
    expect(harness.taskPort.submit).not.toHaveBeenCalled();
    expect(harness.writes).toHaveLength(0);
  });

  it("reports a failed accepted-status write without reporting dispatch failure", async () => {
    const harness = createHarness({ failStatusWrite: true });

    await expect(harness.controller.submit(request)).resolves.toEqual({
      id: "task-1",
    });
    expect(harness.onPersistenceError).toHaveBeenCalledWith(
      "task-1",
      expect.objectContaining({ message: "Status write failed" }),
    );
    expect(harness.records.get("task-1")?.status).toBe("pending");
  });

  it("cancels active tasks and leaves terminal tasks unchanged", async () => {
    const harness = createHarness();
    harness.records.set("task-1", {
      id: "task-1",
      featureIds: ["feature-1"],
      instruction: "Implement it",
      context: {},
      status: "running",
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
      by: "user-1",
      at: "2026-12-18T00:00:00.000Z",
    });

    await harness.controller.cancel("task-1");
    expect(harness.records.get("task-1")?.status).toBe("cancelled");

    harness.records.set("task-2", {
      ...harness.records.get("task-1")!,
      id: "task-2",
      status: "completed",
    });
    const writeCount = harness.writes.length;
    await harness.controller.cancel("task-2");
    expect(harness.writes).toHaveLength(writeCount);
  });

  it("serializes concurrent transitions so a completed task stays completed", async () => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const task = {
      id: "t1",
      featureIds: ["f1"],
      instruction: "Do it",
      context: {},
      status: "accepted" as const,
      createdAt: "2026-12-19",
      updatedAt: "2026-12-19",
      by: "owner",
      at: "2026-12-19",
    };
    let record: AgentTaskRecord = task;
    const controller = createAgentTaskController({
      getTaskPort: () => null,
      getUserId: () => "owner",
      canWrite: () => true,
      getTask: () => record,
      write: async (_id, patch) => {
        if (patch.status === "completed") await hold;
        record = { ...record, ...patch } as AgentTaskRecord;
      },
      createId: () => "unused",
      now: () => "2026-12-20",
    });

    const completed = controller.transition("t1", "completed");
    const lateRunning = controller.transition("t1", "running");
    release();
    await expect(completed).resolves.toBe(true);
    await expect(lateRunning).resolves.toBe(false);
    expect(record.status).toBe("completed");
  });

  it("identifies only active task statuses as cancellable", () => {
    expect(canCancelAgentTask("pending")).toBe(true);
    expect(canCancelAgentTask("accepted")).toBe(true);
    expect(canCancelAgentTask("running")).toBe(true);
    expect(canCancelAgentTask("completed")).toBe(false);
    expect(canCancelAgentTask("failed")).toBe(false);
    expect(canCancelAgentTask("cancelled")).toBe(false);
  });
});
