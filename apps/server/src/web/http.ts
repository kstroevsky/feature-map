import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal, type RefusalCode } from "../refusal";

export const STATUS: Record<RefusalCode, number> = {
  invalid_argument: 400,
  revoked: 403,
  quota_exceeded: 413,
  unavailable: 503,
};

/** What every answer says to the browser. */
export function protect(res: ServerResponse, origin: string): void {
  // A site on the same domain would get these with the person's cookie.
  res.setHeader("cross-origin-resource-policy", "same-origin");
  res.setHeader("x-content-type-options", "nosniff");
  if (origin.startsWith("https:")) {
    res.setHeader("strict-transport-security", "max-age=2592000");
  }
}

/** Only the map itself may show its files in a frame, and nobody the map. */
export function secure(res: ServerResponse, policy: string): void {
  res.setHeader("content-security-policy", policy);
  // Not "no-referrer": with it browsers send forms with `Origin: null`.
  res.setHeader("referrer-policy", "same-origin");
}

export function send(
  res: ServerResponse,
  status: number,
  type: string,
  body: string | Buffer,
): void {
  if (!res.hasHeader("cache-control")) {
    res.setHeader("cache-control", "no-store");
  }
  res.writeHead(status, {
    "content-type": type,
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
): void {
  send(res, status, "application/json; charset=utf-8", JSON.stringify(body));
}

export function redirect(res: ServerResponse, to: string): void {
  res.writeHead(303, { location: to, "cache-control": "no-store" });
  res.end();
}

/** Reads on past the limit, so that the browser hears the answer, but keeps nothing. */
export async function readBody(
  req: IncomingMessage,
  limit: number,
): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
    else if (size > limit * 20) break;
  }
  if (size > limit) {
    throw new Refusal("quota_exceeded", "The request is too big");
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readJsonBody(
  req: IncomingMessage,
  limit = 1024 * 1024,
): Promise<unknown> {
  const text = await readBody(req, limit);
  try {
    return JSON.parse(text);
  } catch {
    throw new Refusal("invalid_argument", "The request is not valid JSON");
  }
}

/** The fields of a JSON request, whatever was sent. */
export async function readFields(
  req: IncomingMessage,
): Promise<Record<string, unknown>> {
  const body = await readJsonBody(req);
  return typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : {};
}

export async function readForm(
  req: IncomingMessage,
): Promise<(name: string) => string> {
  const form = new URLSearchParams(await readBody(req, 16 * 1024));
  return (name) => form.get(name) ?? "";
}

export function readCookie(req: IncomingMessage, name: string): string {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return "";
}

/**
 * Where a request comes from, as the proxy in front says: the last address is the
 * one it added itself. Empty when a proxy on this computer says nothing.
 */
export function addressOf(req: IncomingMessage): string {
  const told = String(req.headers["x-forwarded-for"] ?? "");
  const last = told.split(",").at(-1)!.trim() || req.socket.remoteAddress || "";
  if (/^(::1|(::ffff:)?127\.)/.test(last)) return "";
  // One home or office has a whole /64 of IPv6 addresses.
  const isV6 = last.includes(":") && !last.includes(".");
  return isV6 ? last.split(":").slice(0, 4).join(":") : last.slice(0, 60);
}
