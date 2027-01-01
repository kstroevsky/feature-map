import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Person } from "../data/people";
import { readJsonBody } from "../web/http";
import { createAsker, type AskEvent, type AskOptions } from "./ask";
import { startStandIn, type Turn } from "./stand-in";

const person = (id: string): Person => ({
  id,
  name: id,
  role: "editor",
  joined: true,
});
const text = (words: string) => ({ type: "text", text: words });
const call = (id: string, input: object = {}) => ({
  type: "tool_use",
  id,
  name: "get_feature",
  input,
});
const TOOL = {
  name: "get_feature",
  description: "One feature",
  inputSchema: { type: "object", properties: { id: { type: "string" } } },
};
const QUESTION = { messages: [{ role: "user", content: "Is it built?" }] };

const open: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of open.splice(0)) await close();
});

/** A server with only the asking part, in front of a stand-in for the Claude API. */
async function start(turns: Turn[], options: Partial<AskOptions> = {}) {
  const api = await startStandIn(turns);
  const asker = createAsker({
    apiKey: "test-key",
    baseURL: api.url,
    maxRetries: 0,
    ...options,
  });
  const server = http.createServer((req, res) => {
    readJsonBody(req)
      .then((question) =>
        asker.ask(person(String(req.headers["x-person"])), question, res),
      )
      .catch((error: { code?: string }) => {
        res.writeHead(400).end(JSON.stringify({ code: error.code }));
      });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  open.push(api.close, () => {
    server.closeAllConnections();
    return new Promise((done) => server.close(done));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function ask(
    body: unknown,
    who = "anna",
    onEvent: (event: AskEvent) => void = () => {},
    signal?: AbortSignal,
  ) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "x-person": who },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return (await response.json()) as { code: string };
    const events: AskEvent[] = [];
    let rest = "";
    for await (const part of response.body!.pipeThrough(
      new TextDecoderStream(),
    )) {
      const lines = (rest + part).split("\n");
      rest = lines.pop()!;
      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line) as AskEvent;
        events.push(event);
        onEvent(event);
      }
    }
    return events;
  }
  return { api, asker, ask };
}
const answerOf = (events: unknown) =>
  (events as AskEvent[])
    .map((event) => (event.type === "text" ? event.text : ""))
    .join("");
const last = (events: unknown) => (events as AskEvent[]).at(-1);

describe("asking Claude", () => {
  it("streams the answer, and keeps the key on the server", async () => {
    const { api, ask } = await start([
      { stop: "end_turn", content: [text("Yes, since March.")] },
    ]);
    const events = await ask(QUESTION);
    expect(answerOf(events)).toBe("Yes, since March.");
    expect(last(events)).toEqual({ type: "done" });
    expect(JSON.stringify(events)).not.toContain("test-key");
    expect(api.sent[0]).toMatchObject({
      key: "test-key",
      beta: expect.stringContaining("server-side-fallback-2026-07-01"),
      body: {
        model: "claude-opus-5-6",
        stream: true,
        fallbacks: "default",
        output_config: { effort: "medium" },
        messages: [{ role: "user", content: "Is it built?" }],
      },
    });
  });

  it("lets Claude use the page's own tools, which run in the browser", async () => {
    const thinking = { type: "thinking", thinking: "", signature: "s" };
    const { api, asker, ask } = await start([
      {
        stop: "tool_use",
        content: [thinking, call("t1", { id: "a" }), call("t2", { id: "b" })],
      },
      { stop: "end_turn", content: [text("Both are.")] },
    ]);
    let id = "";
    const events = await ask(
      { ...QUESTION, tools: [TOOL] },
      "anna",
      (event) => {
        if (event.type === "start") id = event.id;
        if (event.type !== "tools") return;
        expect(event.calls).toEqual([
          { id: "t1", name: "get_feature", input: { id: "a" } },
          { id: "t2", name: "get_feature", input: { id: "b" } },
        ]);
        asker.results(person("anna"), id, [
          { id: "t2", content: "B is built" },
          { id: "t1", content: "No such feature", isError: true },
        ]);
      },
    );
    expect(answerOf(events)).toBe("Both are.");
    expect(api.sent[0]!.body.tools).toEqual([
      {
        name: "get_feature",
        description: "One feature",
        input_schema: TOOL.inputSchema,
      },
    ]);
    // All results in one message, and Claude's own turn unchanged before it.
    expect(api.sent[1]!.body.messages).toEqual([
      { role: "user", content: "Is it built?" },
      {
        role: "assistant",
        content: [thinking, call("t1", { id: "a" }), call("t2", { id: "b" })],
      },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            content: "No such feature",
            is_error: true,
          },
          { type: "tool_result", tool_use_id: "t2", content: "B is built" },
        ],
      },
    ]);
  });

  it("takes results only from the person who asked", async () => {
    const { asker, ask } = await start(
      [
        { stop: "tool_use", content: [call("t1")] },
        { stop: "end_turn", content: [text("No answer came.")] },
      ],
      { resultsMs: 100 },
    );
    let id = "";
    let refused = "";
    await ask({ ...QUESTION, tools: [TOOL] }, "anna", (event) => {
      if (event.type === "start") id = event.id;
      if (event.type !== "tools") return;
      try {
        asker.results(person("boris"), id, [{ id: "t1", content: "x" }]);
      } catch (error) {
        refused = (error as { code: string }).code;
      }
    });
    expect(refused).toBe("invalid_argument");
  });

  it("goes on without a tool that never answers, and stops after too many rounds", async () => {
    const turns = Array.from({ length: 20 }, (_, i) => ({
      stop: "tool_use",
      content: [call(`t${i}`)],
    }));
    const { api, ask } = await start(turns, { resultsMs: 10 });
    const events = await ask({ ...QUESTION, tools: [TOOL] });
    expect(last(events)).toEqual({ type: "error", code: "unavailable" });
    expect(api.sent.length).toBe(10);
    expect(JSON.stringify(api.sent[1]!.body.messages)).toContain(
      '"is_error":true',
    );
  });

  it("sends back only what belongs to the model that took over", async () => {
    const fallback = {
      type: "fallback",
      from: { model: "a" },
      to: { model: "b" },
      trigger: { type: "refusal", category: null },
    };
    const { api, asker, ask } = await start([
      {
        stop: "tool_use",
        content: [
          { type: "thinking", thinking: "", signature: "s" },
          text("First "),
          call("old"),
          fallback,
          call("new"),
        ],
      },
      { stop: "end_turn", content: [text("done")] },
    ]);
    let id = "";
    await ask({ ...QUESTION, tools: [TOOL] }, "anna", (event) => {
      if (event.type === "start") id = event.id;
      if (event.type !== "tools") return;
      expect(event.calls.map((one) => one.id)).toEqual(["new"]);
      asker.results(person("anna"), id, [{ id: "new", content: "x" }]);
    });
    expect(api.sent[1]!.body.messages[1]!.content).toEqual([
      text("First "),
      fallback,
      call("new"),
    ]);
  });

  it("says in the page's own words what went wrong", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cases: Array<[Turn, string]> = [
      [{ status: 401, type: "authentication_error" }, "not_granted"],
      [{ status: 403, type: "permission_error" }, "not_granted"],
      [{ status: 429, type: "rate_limit_error" }, "rate_limited"],
      [{ status: 529, type: "overloaded_error" }, "rate_limited"],
      [{ status: 400, type: "invalid_request_error" }, "unavailable"],
      [{ status: 500, type: "api_error" }, "unavailable"],
      [{ stop: "refusal", content: [] }, "refused"],
    ];
    const { ask } = await start(cases.map(([turn]) => turn));
    for (const [, code] of cases) {
      expect(last(await ask(QUESTION))).toEqual({ type: "error", code });
    }
  });

  it("keeps an answer that was cut at the length limit", async () => {
    const { ask } = await start([
      { stop: "max_tokens", content: [text("A long")] },
    ]);
    expect(last(await ask(QUESTION))).toEqual({ type: "done" });
  });

  it("limits each person by the hour and the whole map by the day", async () => {
    let now = 0;
    const turn = { stop: "end_turn", content: [text("Yes")] };
    const { api, ask } = await start(
      Array.from({ length: 9 }, () => turn),
      { perHour: 2, perDay: 3, now: () => now },
    );
    await ask(QUESTION);
    await ask(QUESTION);
    expect(last(await ask(QUESTION))).toEqual({
      type: "error",
      code: "rate_limited",
    });
    await ask(QUESTION, "boris");
    now += 61 * 60 * 1000;
    expect(last(await ask(QUESTION))).toMatchObject({ code: "rate_limited" });
    expect(api.sent).toHaveLength(3);
    now += 24 * 60 * 60 * 1000;
    expect(last(await ask(QUESTION))).toEqual({ type: "done" });
  });

  it("stops asking, and paying, when the person closes the page", async () => {
    const { api, asker, ask } = await start(["silence"]);
    const stop = new AbortController();
    const asked = ask(QUESTION, "anna", () => {}, stop.signal).catch(() => {});
    await vi.waitFor(() => expect(api.sent).toHaveLength(1));
    expect(asker.running()).toBe(1);
    stop.abort();
    await asked;
    await vi.waitFor(() => expect(asker.running()).toBe(0));
  });

  it("stops at once when the person loses access, and says so", async () => {
    const { asker, ask } = await start(["silence", "silence"]);
    const events = ask(QUESTION, "anna", (event) => {
      if (event.type === "start") setTimeout(() => asker.stop("anna"), 50);
    });
    expect(last(await events)).toEqual({ type: "error", code: "not_granted" });
    expect(asker.running()).toBe(0);
  });

  it("sends Claude no more from the page's tools than a map needs", async () => {
    const { api, asker, ask } = await start([
      { stop: "tool_use", content: [call("t1")] },
      { stop: "tool_use", content: [call("t2"), call("t3")] },
      { stop: "end_turn", content: [text("Enough.")] },
    ]);
    let id = "";
    await ask({ ...QUESTION, tools: [TOOL] }, "anna", (event) => {
      if (event.type === "start") id = event.id;
      if (event.type !== "tools") return;
      const content = "x".repeat(400_000);
      asker.results(
        person("anna"),
        id,
        event.calls.map((one) => ({ id: one.id, content })),
      );
    });
    expect(JSON.stringify(api.sent[1]!.body).length).toBeGreaterThan(400_000);
    expect(JSON.stringify(api.sent[2]!.body).length).toBeLessThan(600_000);
    expect(api.sent[2]!.body.messages.at(-1)!.content).toEqual(
      ["t2", "t3"].map((tool_use_id) => ({
        type: "tool_result",
        tool_use_id,
        content: "This is too much to read. Ask for less.",
        is_error: true,
      })),
    );
  });

  it("finds out at the start that the key or the model is wrong", async () => {
    const { api, asker } = await start([
      { model: "claude-opus-5-6" },
      { status: 401, type: "authentication_error" },
      { status: 404, type: "not_found_error" },
      { status: 500, type: "api_error" },
    ]);
    await asker.check();
    await expect(asker.check()).rejects.toThrow(/ANTHROPIC_API_KEY/);
    await expect(asker.check()).rejects.toThrow(/claude-opus-5-6/);
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    await asker.check();
    expect(warn).toHaveBeenCalledOnce();
    expect(api.sent).toHaveLength(4);
  });

  it("refuses what the page would not send", async () => {
    const { api, ask } = await start([]);
    for (const body of [
      null,
      {},
      { messages: [] },
      { messages: [{ role: "system", content: "x" }] },
      { messages: [{ role: "user", content: [{ type: "image" }] }] },
      { messages: [{ role: "user", content: "" }] },
      { ...QUESTION, tools: "all" },
      { ...QUESTION, tools: [{ type: "web_search_20260318", name: "web" }] },
      { ...QUESTION, tools: [{ ...TOOL, name: "bad name" }] },
      { ...QUESTION, tools: Array.from({ length: 40 }, () => TOOL) },
    ]) {
      expect(await ask(body)).toEqual({ code: "invalid_argument" });
    }
    expect(api.sent).toHaveLength(0);
  });
});
