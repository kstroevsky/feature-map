import type {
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

function createHost(provider: Provider): PageHost {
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
      const service = (await provider("comments")) as CommentsPort | null;
      return service &&
        typeof service.anchorFor === "function" &&
        typeof service.sendToClaude === "function" &&
        typeof service.canSendToClaude === "function"
        ? commentsPort(service)
        : null;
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
}): PageHost {
  return createHost(async (name) => services[name] ?? null);
}
