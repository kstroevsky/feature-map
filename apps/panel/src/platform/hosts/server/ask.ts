import type {
  InferenceOptions,
  InferencePort,
  InferenceTool,
} from "../../../ports/page-host";
import type { Fetch } from "./link";

interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

type AskEvent =
  | { type: "start"; id: string }
  | { type: "text"; text: string }
  | { type: "tools"; calls: ToolCall[] }
  | { type: "done" }
  | { type: "error"; code: string };

const post = (body: unknown, signal?: AbortSignal): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
  ...(signal ? { signal } : {}),
});

async function runTool(tools: readonly InferenceTool[], call: ToolCall) {
  const tool = tools.find((one) => one.name === call.name);
  try {
    if (!tool) throw new Error("There is no such tool.");
    const found = await tool.execute(call.input);
    const content = typeof found === "string" ? found : JSON.stringify(found);
    return { id: call.id, content: content ?? "null" };
  } catch (error) {
    const content = error instanceof Error ? error.message : String(error);
    return { id: call.id, content, isError: true };
  }
}

async function* readLines(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const lines = (rest + decoder.decode(value, { stream: true })).split(
        "\n",
      );
      rest = lines.pop()!;
      for (const line of lines) if (line) yield JSON.parse(line) as AskEvent;
    }
  } finally {
    // Leaving early tells the server to stop asking.
    void reader.cancel().catch(() => {});
  }
}

/** Claude through the server's key. The page's tools run here, on the map that is open. */
export function createServerInference(fetch: Fetch): InferencePort {
  return async (messages, options: InferenceOptions = {}) => {
    if (options.json) throw { code: "unsupported" };
    const tools = (options.tools ?? []) as readonly InferenceTool[];
    let text = "";
    let id = "";
    const fail = (code: string) => ({ code, text });
    try {
      const question = {
        messages,
        tools: tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      };
      const answer = await fetch("/api/ask", post(question, options.signal));
      if (answer.status === 401 || answer.status === 403) {
        throw fail("not_granted");
      }
      if (!answer.ok || !answer.body) throw fail("unavailable");
      for await (const event of readLines(answer.body)) {
        if (event.type === "start") {
          id = event.id;
        } else if (event.type === "text") {
          text += event.text;
          options.onText?.({ text });
        } else if (event.type === "tools") {
          const results = await Promise.all(
            event.calls.map((call) => runTool(tools, call)),
          );
          await fetch(`/api/ask/${id}/results`, post(results, options.signal));
        } else if (event.type === "error") {
          throw fail(event.code);
        } else {
          return { text };
        }
      }
    } catch (error) {
      if (typeof (error as { code?: unknown } | null)?.code === "string") {
        throw error;
      }
    }
    throw fail("unavailable");
  };
}
