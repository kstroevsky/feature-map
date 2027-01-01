import Anthropic from "@anthropic-ai/sdk";
import { randomBytes } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { Person } from "../data/people";
import { Limiter } from "../limiter";
import { Refusal } from "../refusal";
import type { Asker } from "../web/visit";
import { readQuestion, readResults, type ToolResult } from "./request";

type Block = Anthropic.Beta.Messages.BetaContentBlock;
type ToolUse = Anthropic.Beta.Messages.BetaToolUseBlock;

/** Lines of the answer, each a JSON object. */
export type AskEvent =
  | { type: "start"; id: string }
  | { type: "text"; text: string }
  | {
      type: "tools";
      calls: Array<{ id: string; name: string; input: unknown }>;
    }
  | { type: "done" }
  | { type: "error"; code: AskError };
type AskError = "not_granted" | "rate_limited" | "refused" | "unavailable";

export interface AskOptions {
  /** Left out, the SDK finds it in the environment. */
  apiKey?: string;
  model?: string;
  /** Questions of one person in an hour. */
  perHour?: number;
  /** Questions of everyone in a day. */
  perDay?: number;
  baseURL?: string;
  maxRetries?: number;
  /** How long the browser may take to run its tools. */
  resultsMs?: number;
  now?: () => number;
}

interface Running {
  person: string;
  give: ((results: ToolResult[]) => void) | null;
  /** How many more characters Claude gets from the page's tools. */
  room: number;
  stop: () => void;
}

export const DEFAULT_MODEL = "claude-opus-5-6";
export const DEFAULT_LIMITS = { perHour: 30, perDay: 200 };
const ROUNDS = 10;
/** The biggest answer of a tool on a map with 200 features is 150,000. */
const RESULT_CHARACTERS = 600_000;
const QUESTION_MS = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/** Asks with the server's key, and runs the page's tools in the browser of the person who asked. */
export function createAsker(options: AskOptions): Asker & {
  running(): number;
  /** Whether the key and the model work. Looking a model up costs nothing. */
  check(): Promise<void>;
} {
  const client = new Anthropic({
    ...(options.apiKey ? { apiKey: options.apiKey } : {}),
    ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    maxRetries: options.maxRetries ?? 2,
  });
  const model = options.model ?? DEFAULT_MODEL;
  const { resultsMs = 60_000, now } = options;
  const perPerson = new Limiter(
    options.perHour ?? DEFAULT_LIMITS.perHour,
    HOUR,
    now,
  );
  const perMap = new Limiter(
    options.perDay ?? DEFAULT_LIMITS.perDay,
    24 * HOUR,
    now,
  );
  const running = new Map<string, Running>();

  /** What the browser found, in the order asked. A tool that did not answer says so. */
  async function runInBrowser(
    question: Running,
    calls: ToolUse[],
    signal: AbortSignal,
    say: (event: AskEvent) => void,
  ): Promise<Anthropic.Beta.Messages.BetaToolResultBlockParam[]> {
    const found = await new Promise<ToolResult[]>((resolve) => {
      const late = setTimeout(() => resolve([]), resultsMs);
      signal.addEventListener("abort", () => resolve([]), { once: true });
      question.give = (results) => {
        clearTimeout(late);
        resolve(results);
      };
      say({
        type: "tools",
        calls: calls.map(({ id, name, input }) => ({ id, name, input })),
      });
    });
    question.give = null;
    return calls.map(({ id }) => {
      let result = found.find((one) => one.id === id);
      if (result && result.content.length > question.room) {
        const content = "This is too much to read. Ask for less.";
        result = { id, content, isError: true };
      }
      question.room -= result?.content.length ?? 0;
      return {
        type: "tool_result",
        tool_use_id: id,
        content: result?.content ?? "The page did not answer.",
        ...(result && !result.isError ? {} : { is_error: true }),
      };
    });
  }

  async function answer(
    question: Running,
    body: unknown,
    signal: AbortSignal,
    say: (event: AskEvent) => void,
  ): Promise<void> {
    const { messages, tools } = readQuestion(body);
    for (let round = 0; round < ROUNDS; round++) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 16_000,
          output_config: { effort: "medium" },
          cache_control: { type: "ephemeral" },
          // When a safety check stops the model, another one answers.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          messages,
          ...(tools.length ? { tools } : {}),
        },
        { signal },
      );
      stream.on("text", (text) => say({ type: "text", text }));
      const { content, stop_reason } = await stream.finalMessage();
      if (stop_reason === "refusal") {
        return say({ type: "error", code: "refused" });
      }
      if (stop_reason !== "tool_use") return say({ type: "done" });
      const kept = afterFallback(content);
      const calls = kept.filter((block) => block.type === "tool_use");
      const results = await runInBrowser(question, calls, signal, say);
      signal.throwIfAborted();
      messages.push({ role: "assistant", content: kept });
      messages.push({ role: "user", content: results });
    }
    console.error(`A question was stopped after ${ROUNDS} rounds of tools.`);
    say({ type: "error", code: "unavailable" });
  }

  function isAllowed(person: Person): boolean {
    if (perPerson.isFull(person.id) || perMap.isFull("")) return false;
    perPerson.add(person.id);
    perMap.add("");
    return true;
  }

  return {
    async ask(person, body, res) {
      readQuestion(body);
      const id = randomBytes(12).toString("base64url");
      const say = writer(res);
      say({ type: "start", id });
      if (!isAllowed(person)) {
        say({ type: "error", code: "rate_limited" });
        res.end();
        return;
      }
      const left = new AbortController();
      res.on("close", () => left.abort());
      const signal = AbortSignal.any([
        left.signal,
        AbortSignal.timeout(QUESTION_MS),
      ]);
      const question: Running = {
        person: person.id,
        give: null,
        room: RESULT_CHARACTERS,
        stop: () => left.abort(),
      };
      running.set(id, question);
      try {
        await answer(question, body, signal, say);
      } catch (error) {
        const code = left.signal.aborted ? "not_granted" : codeOf(error);
        say({ type: "error", code });
      } finally {
        running.delete(id);
        res.end();
      }
    },

    results(person, id, results) {
      const question = running.get(id);
      if (question?.person !== person.id || !question.give) {
        throw new Refusal("invalid_argument", "Nobody waits for this answer");
      }
      question.give(readResults(results));
    },

    stop(person) {
      for (const question of running.values()) {
        if (question.person === person) question.stop();
      }
    },

    running: () => running.size,

    async check() {
      try {
        await client.models.retrieve(model);
      } catch (error) {
        const status =
          error instanceof Anthropic.APIError ? error.status : undefined;
        if (status === 404) {
          throw new Error(`The key cannot use the model ${model}.`, {
            cause: error,
          });
        }
        const isOutage =
          error instanceof Anthropic.APIError &&
          status !== 401 &&
          status !== 403;
        if (!isOutage) {
          throw new Error(
            "Asking Claude needs a working key. Set ANTHROPIC_API_KEY in the server's environment.",
            { cause: error },
          );
        }
        codeOf(error);
      }
    },
  };
}

function writer(res: ServerResponse): (event: AskEvent) => void {
  res.writeHead(200, {
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-store, no-transform",
    "x-accel-buffering": "no",
  });
  return (event) => {
    if (res.writable) res.write(`${JSON.stringify(event)}\n`);
  };
}

/** The API takes a turn back without the thoughts and calls of a model that was stopped. */
function afterFallback(content: Block[]): Block[] {
  const last = content.findLastIndex((block) => block.type === "fallback");
  return content.filter(
    (block, at) =>
      at >= last || block.type === "text" || block.type === "fallback",
  );
}

/** The page has words for the first two. The log says the rest, without the question. */
function codeOf(error: unknown): AskError {
  if (error instanceof Anthropic.APIError) {
    console.error(
      `Claude did not answer: ${error.status ?? "no connection"} ${error.type ?? ""} ${error.apiMessage ?? ""} (request ${error.requestID ?? "unknown"})`,
    );
    if (error.status === 401 || error.status === 403) return "not_granted";
    if (error.status === 429 || error.status === 529) return "rate_limited";
    return "unavailable";
  }
  console.error("A question failed:", error);
  return "unavailable";
}
