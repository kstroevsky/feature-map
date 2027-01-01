export type ServerRole = "owner" | "editor" | "viewer";
export type ServerDocument = Record<string, unknown>;
export type ServerCollection = Record<string, ServerDocument>;

export interface ServerMessage {
  id: string;
  by: string;
  at: string;
  text: string;
}

export interface ServerThread {
  id: string;
  /** The part of the map's link after `#`, such as `f-profile-edit`. */
  place: string;
  title: string;
  resolved: { by: string; at: string } | null;
  messages: ServerMessage[];
}

export interface ServerState {
  me: { id: string; name: string; role: ServerRole; canAsk: boolean };
  names: Record<string, string>;
  documents: Record<string, ServerCollection>;
  comments: ServerThread[];
}

export type LinkStatus = "connecting" | "live" | "offline" | "signed-out";
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

interface Watcher {
  name: string;
  next: (docs: ServerCollection) => void;
  error: (error: unknown) => void;
}

/** A break shorter than this is not worth a word. */
const SHORT_BREAK_MS = 4000;
const ECHO_MS = 3000;
const RETRY_MS = [2000, 5000, 15_000, 30_000];

export type ServerLink = ReturnType<typeof createServerLink>;

/** One live connection for the whole page: what the server holds, and how to change it. */
export function createServerLink(env: {
  fetch: Fetch;
  EventSource: typeof EventSource;
}) {
  const watchers = new Set<Watcher>();
  const listeners = new Set<() => void>();
  const waiting = new Set<{ at: number; done: () => void }>();
  let state: ServerState | null = null;
  let status: LinkStatus = "connecting";
  let firstRole: ServerRole | null = null;
  /** The number of the last change heard. */
  let heard = 0;
  let source: EventSource;
  let breakTimer: ReturnType<typeof setTimeout> | undefined;
  let isReady: (state: ServerState) => void;
  const ready = new Promise<ServerState>((resolve) => {
    isReady = resolve;
  });

  const tell = () => listeners.forEach((listener) => listener());
  const give = ({ name, next }: Watcher) => next({ ...state?.documents[name] });

  function setStatus(next: LinkStatus): void {
    clearTimeout(breakTimer);
    breakTimer = undefined;
    if (status === next) return;
    status = next;
    if (next === "offline" || next === "signed-out") {
      const error = { code: "unavailable", message: "No connection" };
      watchers.forEach((watcher) => watcher.error(error));
    }
    tell();
  }

  function open(): void {
    source = new env.EventSource("/api/live");
    const on = <T>(type: string, apply: (data: T) => void) =>
      source.addEventListener(type, (event) => {
        const { data, lastEventId } = event as MessageEvent<string>;
        apply(JSON.parse(data) as T);
        // A restarted server counts from the start again.
        heard = Number(lastEventId) || 0;
        for (const one of waiting) if (one.at <= heard) one.done();
      });
    on<ServerState>("state", (next) => {
      state = next;
      firstRole ??= next.me.role;
      status = "live";
      setStatus("live");
      isReady(next);
      watchers.forEach(give);
      tell();
    });
    on<{ collection: string; id: string; value: ServerDocument | null }>(
      "change",
      ({ collection, id, value }) => {
        if (!state) return;
        const docs = { ...state.documents[collection] };
        if (value) docs[id] = value;
        else delete docs[id];
        state.documents = { ...state.documents, [collection]: docs };
        watchers.forEach((one) => one.name === collection && give(one));
      },
    );
    on<{ id: string; thread: ServerThread | null }>(
      "thread",
      ({ id, thread }) => {
        if (!state) return;
        const at = state.comments.findIndex((one) => one.id === id);
        const comments = [...state.comments];
        if (at < 0) comments.push(...(thread ? [thread] : []));
        else comments.splice(at, 1, ...(thread ? [thread] : []));
        state = { ...state, comments };
        tell();
      },
    );
    on<Record<string, string>>("names", (names) => {
      if (state) state = { ...state, names };
      tell();
    });
    source.onerror = () => {
      breakTimer ??= setTimeout(() => setStatus("offline"), SHORT_BREAK_MS);
      // The browser tries again by itself, except after an answer such as 401 or 502.
      if (source.readyState === 2) void reopen(0);
    };
  }

  async function reopen(attempt: number): Promise<void> {
    const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)];
    await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const answer = await env.fetch("/api/me");
      if (answer.status === 401) return setStatus("signed-out");
      if (answer.ok) return open();
    } catch {
      // Still no server.
    }
    return reopen(attempt + 1);
  }

  async function request(
    method: string,
    url: string,
    body?: unknown,
  ): Promise<unknown> {
    let answer: Response;
    try {
      answer = await env.fetch(url, {
        method,
        ...(body === undefined
          ? {}
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }),
      });
    } catch {
      throw { code: "unavailable", message: "No connection" };
    }
    const text = await answer.text();
    let data: { code?: string; message?: string } | null = null;
    try {
      data = JSON.parse(text) as { code?: string; message?: string };
    } catch {
      // A proxy answers in its own words.
    }
    if (answer.status === 401) {
      setStatus("signed-out");
      throw { code: "revoked", message: "Signed out" };
    }
    if (!answer.ok) {
      throw {
        code: data?.code ?? "unavailable",
        message: data?.message ?? "",
      };
    }
    return data;
  }

  /** Until the page has heard of its own change, an older one could undo it on the screen. */
  function hear(at: number): Promise<void> {
    if (at <= heard) return Promise.resolve();
    return new Promise((resolve) => {
      const one = {
        at,
        done: () => {
          clearTimeout(timer);
          waiting.delete(one);
          resolve();
        },
      };
      const timer = setTimeout(one.done, ECHO_MS);
      waiting.add(one);
    });
  }

  open();

  return {
    ready,
    state: () => state,
    status: () => status,
    /** The page settled what it offers when it opened. */
    roleChanged: () => state !== null && state.me.role !== firstRole,
    request,
    async write(method: string, url: string, body?: unknown): Promise<void> {
      const saved = (await request(method, url, body)) as {
        at?: number;
      } | null;
      await hear(saved?.at ?? 0);
    },
    watch(
      name: string,
      next: (docs: ServerCollection) => void,
      error: (error: unknown) => void,
    ): () => void {
      const watcher = { name, next, error };
      watchers.add(watcher);
      if (state) give(watcher);
      return () => watchers.delete(watcher);
    },
    onChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
