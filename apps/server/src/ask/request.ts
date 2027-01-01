import type Anthropic from "@anthropic-ai/sdk";
import { Refusal } from "../refusal";

export interface Question {
  messages: Anthropic.Beta.Messages.BetaMessageParam[];
  tools: Anthropic.Beta.Messages.BetaTool[];
}

const LIMITS = { messages: 40, tools: 20 };
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const refuse = () =>
  new Refusal("invalid_argument", "This is not a question from the map");

/**
 * Only plain questions and the page's own tools get through: the key must not
 * serve for pictures, paid tools of the API or another model.
 */
export function readQuestion(body: unknown): Question {
  if (!isObject(body)) throw refuse();
  const { messages, tools = [] } = body;
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > LIMITS.messages ||
    !Array.isArray(tools) ||
    tools.length > LIMITS.tools
  ) {
    throw refuse();
  }
  return {
    messages: messages.map((message: unknown) => {
      if (!isObject(message)) throw refuse();
      const { role, content } = message;
      if (role !== "user" && role !== "assistant") throw refuse();
      if (typeof content !== "string" || !content.trim()) throw refuse();
      return { role, content };
    }),
    tools: tools.map((tool: unknown) => {
      if (!isObject(tool)) throw refuse();
      const { name, description, inputSchema } = tool;
      if (typeof name !== "string" || !/^[\w-]{1,64}$/.test(name)) {
        throw refuse();
      }
      if (typeof description !== "string" || !isObject(inputSchema)) {
        throw refuse();
      }
      return {
        name,
        description,
        input_schema: { ...inputSchema, type: "object" as const },
      };
    }),
  };
}

export interface ToolResult {
  id: string;
  content: string;
  isError: boolean;
}

export function readResults(body: unknown): ToolResult[] {
  if (!Array.isArray(body)) throw refuse();
  return body.map((result: unknown) => {
    if (!isObject(result)) throw refuse();
    const { id, content, isError } = result;
    if (typeof id !== "string" || typeof content !== "string") throw refuse();
    return { id, content, isError: isError === true };
  });
}
