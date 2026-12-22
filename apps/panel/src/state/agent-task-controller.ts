import type {
  AgentTaskPort,
  AgentTaskRecord,
  AgentTaskStatus,
  AgentTaskSubmission,
} from "../ports/page-host";

export interface AgentTaskControllerDependencies {
  getTaskPort(): AgentTaskPort | null;
  getUserId(): string | null;
  canWrite(): boolean;
  getTask(id: string): AgentTaskRecord | undefined;
  write(
    id: string,
    patch: Record<string, unknown>,
  ): Promise<unknown> | undefined;
  createId(): string;
  now(): string;
  onPersistenceError?(id: string, error: unknown): void;
}

export type AgentTaskRequest = Omit<AgentTaskSubmission, "id">;

/** Prepare a portable request for both Claude comments and other host adapters. */
export function createFeatureTaskRequest(
  source: Element,
  feature: { id: string; name: string },
  baseUrl: string,
  instruction: string,
  productContext: string,
  ideas: readonly { id: string; kind: string; text: string }[],
): AgentTaskRequest {
  const url = `${baseUrl}#f-${feature.id}`;
  return {
    source,
    instruction,
    text: `Feature: ${feature.name} (${feature.id})\n${url}\n\n${instruction}`.slice(
      0,
      3900,
    ),
    featureIds: [feature.id],
    context: {
      feature: { id: feature.id, name: feature.name },
      url,
      productContext,
      notes: ideas.map(({ id, kind, text }) => ({ id, kind, text })),
    },
  };
}

/** Present the latest tasks for a feature, even when records are shared by features. */
export function featureTaskHistory(
  tasks: Record<string, AgentTaskRecord>,
  featureId: string,
): AgentTaskRecord[] {
  return Object.values(tasks)
    .filter(
      (task) =>
        task &&
        Array.isArray(task.featureIds) &&
        task.featureIds.includes(featureId),
    )
    .sort((a, b) =>
      (b.updatedAt || b.createdAt || "").localeCompare(
        a.updatedAt || a.createdAt || "",
      ),
    );
}

export interface AgentTaskController {
  submit(request: AgentTaskRequest): Promise<{ id: string }>;
  cancel(id: string): Promise<void>;
  transition(
    id: string,
    status: AgentTaskStatus,
    details?: Partial<
      Pick<AgentTaskRecord, "assignee" | "result" | "error" | "dispatchedAt">
    >,
  ): Promise<boolean>;
}

const CANCELLABLE_STATUSES: readonly AgentTaskStatus[] = [
  "pending",
  "accepted",
  "running",
];

const ALLOWED_TRANSITIONS: Readonly<
  Record<AgentTaskStatus, readonly AgentTaskStatus[]>
> = {
  pending: ["accepted", "failed", "cancelled"],
  accepted: ["running", "completed", "failed", "cancelled"],
  running: ["completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};

function errorMessage(error: unknown): string {
  if (typeof error === "string" && error) return error;
  // Hosts reject with plain { code, message } objects, not only with Errors.
  const { message, code } = (error || {}) as {
    message?: unknown;
    code?: unknown;
  };
  if (typeof message === "string" && message) return message;
  return typeof code === "string" && code ? code : "Task submission failed";
}

function requireWrite(
  dependencies: AgentTaskControllerDependencies,
  id: string,
  patch: Record<string, unknown>,
): Promise<unknown> {
  const pending = dependencies.write(id, patch);
  if (!pending) throw new Error("Task tracking requires edit access.");
  return pending;
}

/** Persist each task before dispatch and keep its record aligned with handoff state. */
export function createAgentTaskController(
  dependencies: AgentTaskControllerDependencies,
): AgentTaskController {
  const pendingTransitions = new Map<string, Promise<void>>();

  async function update(
    id: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    await requireWrite(dependencies, id, {
      ...patch,
      updatedAt: dependencies.now(),
    });
  }

  async function reportPersistenceError(id: string, error: unknown) {
    try {
      dependencies.onPersistenceError?.(id, error);
    } catch {
      // A secondary reporting failure must not mask the original task outcome.
    }
  }

  return {
    async submit(request) {
      const taskPort = dependencies.getTaskPort();
      if (!taskPort) throw new Error("No task destination is available.");
      const availability = await taskPort.availability();
      if (availability) throw new Error(availability);
      if (!dependencies.canWrite()) {
        throw new Error("Task tracking requires edit access.");
      }

      const by = dependencies.getUserId();
      if (!by) throw new Error("Task tracking requires a signed-in user.");

      const text = request.text.trim();
      if (!text) throw new Error("Task instruction cannot be empty.");
      const instruction = request.instruction.trim();
      if (!instruction) throw new Error("Task instruction cannot be empty.");

      const featureIds = [...new Set(request.featureIds)].filter(Boolean);
      if (!featureIds.length) {
        throw new Error("An agent task must reference at least one feature.");
      }

      let id = "";
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = dependencies.createId().trim();
        if (candidate && !dependencies.getTask(candidate)) {
          id = candidate;
          break;
        }
      }
      if (!id) throw new Error("Could not create a unique agent task ID.");

      const anchor = await taskPort.resolveAnchor?.(request.source);

      const timestamp = dependencies.now();
      const record: AgentTaskRecord = {
        id,
        featureIds,
        instruction,
        context: request.context,
        status: "pending",
        createdAt: timestamp,
        updatedAt: timestamp,
        by,
        at: timestamp,
      };

      await requireWrite(dependencies, id, { ...record });

      try {
        const submitted = await taskPort.submit({
          ...request,
          ...(anchor === undefined ? {} : { anchor }),
          id,
          text,
          featureIds,
        });
        if (!submitted || submitted.id !== id) {
          throw new Error(
            "The task destination returned an unexpected task ID.",
          );
        }
      } catch (error) {
        try {
          await transition(id, "failed", { error: errorMessage(error) });
        } catch (persistenceError) {
          await reportPersistenceError(id, persistenceError);
        }
        throw error;
      }

      try {
        await transition(id, "accepted", {
          assignee: taskPort.label,
          dispatchedAt: dependencies.now(),
        });
      } catch (error) {
        await reportPersistenceError(id, error);
      }

      return { id };
    },

    async cancel(id) {
      const task = dependencies.getTask(id);
      if (!task || !CANCELLABLE_STATUSES.includes(task.status)) return;
      if (!dependencies.canWrite()) {
        throw new Error("Task tracking requires edit access.");
      }
      const taskPort = dependencies.getTaskPort();
      if (taskPort?.cancel) await taskPort.cancel(id);
      await transition(id, "cancelled");
    },

    transition,
  };

  function transition(
    id: string,
    status: AgentTaskStatus,
    details: Partial<
      Pick<AgentTaskRecord, "assignee" | "result" | "error" | "dispatchedAt">
    > = {},
  ): Promise<boolean> {
    // Re-check the current status when this transition reaches the front of the
    // queue. Otherwise a late "running" write could reopen a completed task.
    const previous = pendingTransitions.get(id) || Promise.resolve();
    const operation = previous.then(async () => {
      const task = dependencies.getTask(id);
      if (!task || !ALLOWED_TRANSITIONS[task.status].includes(status)) {
        return false;
      }
      if (!dependencies.canWrite()) {
        throw new Error("Task tracking requires edit access.");
      }
      await update(id, { ...details, status });
      return true;
    });
    const settled = operation.then(
      () => undefined,
      () => undefined,
    );
    pendingTransitions.set(id, settled);
    void settled.then(() => {
      if (pendingTransitions.get(id) === settled) pendingTransitions.delete(id);
    });
    return operation;
  }
}

export function canCancelAgentTask(status: AgentTaskStatus): boolean {
  return CANCELLABLE_STATUSES.includes(status);
}
