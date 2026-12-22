import type {
  AgentTaskPort,
  AgentTaskSubmission,
  CollectionPort,
  CommentsPort,
  DatabasePort,
  DocumentPort,
  IdentityPort,
  InferencePort,
  PageHost,
} from "../../ports/page-host";
import { resolveWriteAccess } from "./capabilities";

type ServiceName = "db" | "user" | "sample" | "comments";
type Provider = (name: ServiceName) => Promise<unknown>;

// Keep native method receivers, promise rejections, snapshot metadata, and error
// codes intact. The hosted compatibility matrix will determine which of these
// semantics need explicit normalization after scratch-Artifact experiments.
function databasePort(native: DatabasePort): DatabasePort {
  return {
    collection(name) {
      const collection = native.collection(name);
      const port: CollectionPort = {
        onSnapshot: (next, error) => collection.onSnapshot(next, error),
        doc(id) {
          const document = collection.doc(id);
          const port: DocumentPort = {
            set: (value) => document.set(value),
            delete: () => document.delete(),
          };
          if (typeof document.get === "function") {
            port.get = () => document.get!();
          }
          if (typeof document.update === "function") {
            port.update = (patch) => document.update!(patch);
          }
          return port;
        },
      };
      if (typeof collection.get === "function") {
        port.get = () => collection.get!();
      }
      return port;
    },
  };
}

function identityPort(native: IdentityPort): IdentityPort {
  const port: IdentityPort = {
    id: () => native.id(),
    can: (permission) => native.can(permission),
  };
  if (typeof native.isOwner === "function") {
    port.isOwner = () => native.isOwner!();
  }
  if (typeof native.canEdit === "function") {
    port.canEdit = () => native.canEdit!();
  }
  if (typeof native.profiles === "function") {
    port.profiles = (ids) => native.profiles!(ids);
  }
  return port;
}

function isCommentsPort(service: unknown): service is CommentsPort {
  if (!service || typeof service !== "object") return false;
  const comments = service as Partial<CommentsPort>;
  return (
    typeof comments.anchorFor === "function" &&
    typeof comments.sendToClaude === "function" &&
    typeof comments.canSendToClaude === "function"
  );
}

function commentsPort(native: CommentsPort): CommentsPort {
  const port: CommentsPort = {
    anchorFor: (element) => native.anchorFor(element),
    sendToClaude: (request) => native.sendToClaude(request),
    canSendToClaude: () => native.canSendToClaude(),
  };
  if (typeof native.openComposer === "function") {
    port.openComposer = (options) => native.openComposer!(options);
  }
  return port;
}

function isAgentTaskPort(service: unknown): service is AgentTaskPort {
  if (!service || typeof service !== "object") return false;
  const tasks = service as Partial<AgentTaskPort>;
  return (
    typeof tasks.label === "string" &&
    typeof tasks.description === "string" &&
    typeof tasks.availability === "function" &&
    typeof tasks.submit === "function"
  );
}

function normalizeTaskSubmissionError(error: unknown): unknown {
  if (!error || typeof error !== "object") return error;
  const nativeError = error as { code?: string; message?: string };
  const code = nativeError.code;
  let normalizedCode: string | undefined;
  switch (code) {
    case "consent_required":
      normalizedCode = "authorization_required";
      break;
    case "claude_unavailable":
      normalizedCode = "temporarily_unavailable";
      break;
    case "forbidden":
      normalizedCode = "permission_denied";
      break;
    default:
      return error;
  }

  return Object.assign(
    new Error(nativeError.message || "Task submission failed"),
    {
      code: normalizedCode,
      originalCode: code,
      cause: error,
    },
  );
}

/** Include the stored feature context in the anchored Claude request when space permits. */
function claudeTaskText(request: AgentTaskSubmission): string {
  const identifier = `\n\nFeature Map task ID: ${request.id}`;
  const base = request.text.slice(0, 4000 - identifier.length);
  const notes = Array.isArray(request.context.notes)
    ? request.context.notes
        .filter(
          (note): note is { text: string } =>
            !!note && typeof note === "object" && typeof note.text === "string",
        )
        .map((note) => `- ${note.text}`)
        .join("\n")
    : "";
  const productContext =
    typeof request.context.productContext === "string"
      ? request.context.productContext
      : "";
  const context = [
    notes && `Feature notes:\n${notes}`,
    productContext && `Product and feature context:\n${productContext}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const available = 4000 - base.length - identifier.length - 2;
  const excerpt = available >= 80 ? context.slice(0, available) : "";
  return `${base}${excerpt ? `\n\n${excerpt}` : ""}${identifier}`;
}

function claudeAgentTaskPort(comments: CommentsPort): AgentTaskPort {
  return {
    label: "Claude",
    description:
      "Claude Code receives the anchored request in this page's comment thread and can inspect the project and designs.",
    async availability() {
      const status = await comments.canSendToClaude();
      if (status === "available") return null;
      if (status === "no_session")
        return "No Claude session. Open Claude Code on this project.";
      if (status === "writers_only") return "Only page editors can send tasks.";
      return status === "off"
        ? "Task handoff is disabled here."
        : "Task handoff is unavailable in this view.";
    },
    async resolveAnchor(source) {
      try {
        return await comments.anchorFor(source);
      } catch (error) {
        throw normalizeTaskSubmissionError(error);
      }
    },
    async submit(request) {
      try {
        const anchor =
          request.anchor ?? (await comments.anchorFor(request.source));
        await comments.sendToClaude({
          anchor,
          text: claudeTaskText(request),
        });
        return { id: request.id };
      } catch (error) {
        throw normalizeTaskSubmissionError(error);
      }
    },
  };
}

function createHost(
  provider: Provider,
  agentTaskProvider?: () => Promise<unknown>,
  fallbackToClaudeAgentTasks = true,
): PageHost {
  let commentsPromise: Promise<CommentsPort | null> | undefined;
  const getComments = () => {
    if (!commentsPromise) {
      commentsPromise = provider("comments")
        .then((service) =>
          isCommentsPort(service) ? commentsPort(service) : null,
        )
        .catch((error) => {
          commentsPromise = undefined;
          throw error;
        });
    }
    return commentsPromise;
  };

  return {
    resolveWriteAccess,
    async database() {
      const service = (await provider("db")) as DatabasePort | null;
      return service && typeof service.collection === "function"
        ? databasePort(service)
        : null;
    },
    async identity() {
      const service = (await provider("user")) as IdentityPort | null;
      return service &&
        typeof service.id === "function" &&
        typeof service.can === "function"
        ? identityPort(service)
        : null;
    },
    async inference() {
      const service = await provider("sample");
      return typeof service === "function" ? (service as InferencePort) : null;
    },
    async comments() {
      return getComments();
    },
    async agentTasks() {
      if (agentTaskProvider) {
        const service = await agentTaskProvider();
        if (service != null) return isAgentTaskPort(service) ? service : null;
        if (!fallbackToClaudeAgentTasks) return null;
      }

      const comments = await getComments();
      return comments ? claudeAgentTaskPort(comments) : null;
    },
  };
}

/** Only this module accesses the native Claude page global. */
export function detectClaudeHost(environment: {
  claude?: { use?: (name: string) => Promise<unknown> };
}): PageHost | null {
  const claude = environment.claude;
  if (!claude || typeof claude.use !== "function") return null;
  return createHost((name) => claude.use!(name));
}

/** Local test and development hosts use the exact same page ports. */
export function createDevelopmentHost(services: {
  db?: DatabasePort | null;
  user?: IdentityPort | null;
  sample?: InferencePort | null;
  comments?: CommentsPort | null;
  agentTasks?: AgentTaskPort | null;
}): PageHost {
  return createHost(
    async (name) => (services as Record<string, unknown>)[name] ?? null,
    async () => services.agentTasks ?? null,
    false,
  );
}
