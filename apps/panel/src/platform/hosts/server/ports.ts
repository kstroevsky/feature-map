import type {
  CollectionSnapshot,
  DatabasePort,
  IdentityPort,
  InferencePort,
} from "../../../ports/page-host";
import { createServerInference } from "./ask";
import type { Fetch, ServerCollection, ServerLink } from "./link";

function snapshot(docs: ServerCollection): CollectionSnapshot {
  return {
    docs: Object.entries(docs).map(([id, value]) => ({
      id,
      exists: true,
      data: () => structuredClone(value),
    })),
    metadata: { fromCache: false, hasPendingWrites: false },
  };
}

/** What the page needs from its host, answered by the map's own server. */
export function createServerPorts(
  link: ServerLink,
  fetch: Fetch = (url, init) => globalThis.fetch(url, init),
): { db: DatabasePort; user: IdentityPort; sample: InferencePort | null } {
  const me = () => link.state()!.me;
  return {
    db: {
      collection: (name) => ({
        doc(id) {
          const url = `/api/db/${name}/${encodeURIComponent(id)}`;
          return {
            async get() {
              const { value } = (await link.request("GET", url)) as {
                value: unknown;
              };
              return { exists: value !== null, data: () => value ?? undefined };
            },
            set: (value) => link.write("PUT", url, value),
            update: (patch) => link.write("PATCH", url, patch),
            delete: () => link.write("DELETE", url),
          };
        },
        onSnapshot: (next, error = () => {}) =>
          link.watch(name, (docs) => next(snapshot(docs)), error),
      }),
    },
    user: {
      id: async () => me().id,
      can: async () => me().role !== "viewer",
      isOwner: () => me().role === "owner",
      canEdit: () => me().role !== "viewer",
      async profiles(ids) {
        const { names } = link.state()!;
        return Object.fromEntries(
          ids.filter((id) => names[id]).map((id) => [id, { name: names[id]! }]),
        );
      },
    },
    sample: me().canAsk ? createServerInference(fetch) : null,
  };
}
