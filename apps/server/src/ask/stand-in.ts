import http from "node:http";
import type { AddressInfo } from "node:net";

/** One answer of the stand-in: the blocks it streams, or an error. */
export type Turn =
  | { stop: string; content: Array<Record<string, unknown>> }
  | { status: number; type: string }
  | { model: string }
  | "silence";

export interface Sent {
  key: string | undefined;
  beta: string | undefined;
  body: Record<string, unknown> & {
    messages: Array<{ role: string; content: unknown }>;
  };
}

/** Speaks the Claude API's streaming format, for tests: nothing is asked or billed. */
export async function startStandIn(turns: Turn[]) {
  const sent: Sent[] = [];
  const server = http.createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    sent.push({
      key: req.headers.authorization?.replace("Bearer ", ""),
      beta: req.headers["anthropic-beta"] as string | undefined,
      body: (text ? JSON.parse(text) : {}) as Sent["body"],
    });
    const turn = turns.shift() ?? { status: 500, type: "api_error" };
    if (turn === "silence") return;
    if ("status" in turn) {
      res.writeHead(turn.status, { "content-type": "application/json" });
      const error = { type: turn.type, message: turn.type };
      res.end(JSON.stringify({ type: "error", error }));
      return;
    }
    if ("model" in turn) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ type: "model", id: turn.model }));
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const say = (type: string, data: object) =>
      res.write(
        `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`,
      );
    say("message_start", {
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "stand-in",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    });
    turn.content.forEach((block, index) => {
      if (block.type === "text") {
        say("content_block_start", {
          index,
          content_block: { type: "text", text: "" },
        });
        for (const part of String(block.text).split(/(?<= )/)) {
          say("content_block_delta", {
            index,
            delta: { type: "text_delta", text: part },
          });
        }
      } else if (block.type === "tool_use") {
        say("content_block_start", {
          index,
          content_block: { ...block, input: {} },
        });
        say("content_block_delta", {
          index,
          delta: {
            type: "input_json_delta",
            partial_json: JSON.stringify(block.input),
          },
        });
      } else {
        say("content_block_start", { index, content_block: block });
      }
      say("content_block_stop", { index });
    });
    say("message_delta", {
      delta: { stop_reason: turn.stop, stop_sequence: null },
      usage: { output_tokens: 1 },
    });
    say("message_stop", {});
    res.end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    sent,
    close: () => {
      server.closeAllConnections();
      return new Promise((done) => server.close(done));
    },
  };
}
