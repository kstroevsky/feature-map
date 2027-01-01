import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServerLink, type ServerState } from "./link";

class FakeSource {
  static all: FakeSource[] = [];
  readyState = 1;
  onerror: (() => void) | null = null;
  readonly #listeners = new Map<string, (event: unknown) => void>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.set(type, listener);
  }
  close() {
    this.readyState = 2;
  }
  say(type: string, data: unknown, at = 0) {
    const event = { data: JSON.stringify(data), lastEventId: String(at) };
    this.#listeners.get(type)?.(event);
  }
  fail(readyState = 0) {
    this.readyState = readyState;
    this.onerror?.();
  }
}

const STATE: ServerState = {
  me: { id: "p-1", name: "Anna", role: "editor", canAsk: true },
  names: { "p-1": "Anna", "p-2": "Boris" },
  documents: { pmFeatures: { a: { note: "one" } } },
  comments: [],
};
let answers: Array<Response | Error>;
let calls: Array<[string, RequestInit | undefined]>;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.all = [];
  answers = [];
  calls = [];
});
afterEach(() => vi.useRealTimers());

function open() {
  const link = createServerLink({
    fetch: async (url, init) => {
      calls.push([String(url), init]);
      const answer = answers.shift() ?? json({});
      if (answer instanceof Error) throw answer;
      return answer;
    },
    EventSource: FakeSource as unknown as typeof EventSource,
  });
  return { link, source: () => FakeSource.all.at(-1)! };
}

describe("the link to the server", () => {
  it("gives each collection what it holds, and then every change", async () => {
    const { link, source } = open();
    const seen: unknown[] = [];
    link.watch(
      "pmFeatures",
      (docs) => seen.push(docs),
      () => {},
    );
    expect(seen).toEqual([]);
    source().say("state", STATE);
    await expect(link.ready).resolves.toMatchObject({ me: { name: "Anna" } });
    const change = {
      collection: "pmFeatures",
      id: "b",
      value: { note: "two" },
    };
    source().say("change", change);
    source().say("change", { ...change, collection: "pmIdeas" });
    source().say("change", { ...change, id: "a", value: null });
    expect(seen).toEqual([
      { a: { note: "one" } },
      { a: { note: "one" }, b: { note: "two" } },
      { b: { note: "two" } },
    ]);
  });

  it("finishes a write only when the change has come back", async () => {
    const { link, source } = open();
    source().say("state", STATE, 4);
    answers.push(json({ at: 5 }));
    let done = false;
    void link.write("PUT", "/api/db/pmFeatures/a", { note: "x" }).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(false);
    source().say("change", { collection: "pmFeatures", id: "a", value: {} }, 5);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
    expect(calls[0]).toMatchObject([
      "/api/db/pmFeatures/a",
      { method: "PUT", body: '{"note":"x"}' },
    ]);
  });

  it("does not wait forever for a change that it cannot hear", async () => {
    const { link, source } = open();
    source().say("state", STATE, 4);
    answers.push(json({ at: 5 }));
    const write = link.write("PUT", "/x", {});
    await vi.advanceTimersByTimeAsync(3000);
    await write;
  });

  it("passes on the server's reason, and its own when there is no server", async () => {
    const { link } = open();
    answers.push(json({ code: "quota_exceeded", message: "Too big" }, 413));
    await expect(link.write("PUT", "/x", {})).rejects.toMatchObject({
      code: "quota_exceeded",
      message: "Too big",
    });
    answers.push(new TypeError("Failed to fetch"));
    await expect(link.write("PUT", "/x", {})).rejects.toMatchObject({
      code: "unavailable",
    });
    answers.push(new Response("<h1>Bad gateway</h1>", { status: 502 }));
    await expect(link.write("PUT", "/x", {})).rejects.toMatchObject({
      code: "unavailable",
    });
  });

  it("says nothing of a short break, and tells of a long one until it ends", async () => {
    const { link, source } = open();
    const errors: unknown[] = [];
    link.watch(
      "pmFeatures",
      () => {},
      (error) => errors.push(error),
    );
    source().say("state", STATE);
    expect(link.status()).toBe("live");
    source().fail();
    await vi.advanceTimersByTimeAsync(1000);
    source().say("state", STATE);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(errors).toEqual([]);
    source().fail();
    await vi.advanceTimersByTimeAsync(5000);
    expect(errors).toMatchObject([{ code: "unavailable" }]);
    expect(link.status()).toBe("offline");
    source().say("state", STATE);
    expect(link.status()).toBe("live");
  });

  it("connects again by itself when the browser gives up", async () => {
    const { link, source } = open();
    source().say("state", STATE);
    answers.push(new TypeError("down"), json({ id: "p-1" }));
    source().fail(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(FakeSource.all).toHaveLength(2);
    source().say("state", STATE);
    expect(link.status()).toBe("live");
  });

  it("stops trying when the person is signed out", async () => {
    const { link, source } = open();
    source().say("state", STATE);
    answers.push(json({ code: "signed_out" }, 401));
    source().fail(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(link.status()).toBe("signed-out");
    expect(FakeSource.all).toHaveLength(1);
    answers.push(json({ code: "signed_out" }, 401));
    await expect(link.write("PUT", "/x", {})).rejects.toMatchObject({
      code: "revoked",
    });
  });

  it("keeps comments and names up to date, and says when a role changed", () => {
    const { link, source } = open();
    let told = 0;
    link.onChange(() => told++);
    source().say("state", STATE);
    const thread = {
      id: "t",
      place: "",
      title: "",
      resolved: null,
      messages: [],
    };
    source().say("thread", { id: "t", thread });
    expect(link.state()?.comments).toEqual([thread]);
    source().say("thread", { id: "t", thread: { ...thread, title: "New" } });
    expect(link.state()?.comments).toMatchObject([{ title: "New" }]);
    source().say("thread", { id: "t", thread: null });
    expect(link.state()?.comments).toEqual([]);
    source().say("names", { "p-3": "Vera" });
    expect(link.state()?.names).toEqual({ "p-3": "Vera" });
    expect(link.roleChanged()).toBe(false);
    source().say("state", { ...STATE, me: { ...STATE.me, role: "viewer" } });
    expect(link.roleChanged()).toBe(true);
    expect(told).toBe(6);
  });
});
