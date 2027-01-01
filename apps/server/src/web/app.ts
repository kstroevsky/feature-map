import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal } from "../refusal";
import { createAccess, sendPage } from "./access";
import { createApi } from "./api";
import {
  protect,
  readCookie,
  redirect,
  secure,
  send,
  sendJson,
  STATUS,
} from "./http";
import { Live } from "./live";
import { MapFiles } from "./map-files";
import { pages } from "./pages";
import { Missing, type AppOptions, type Visit } from "./visit";

export interface App {
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
  close(): void;
}

export function createApp(options: AppOptions): App {
  const { origin, documents, comments, people } = options;
  const files = new MapFiles(options.map, origin);
  const live = new Live((session) => people.bySession(session) !== null);
  const access = createAccess({
    origin,
    people,
    language: () => files.language(),
  });
  const api = createApi(options, live);
  const say = () => pages(files.language());

  const stop = [
    documents.onChange((change) => live.tell("change", change)),
    comments.onChange((id, thread) => live.tell("thread", { id, thread })),
    people.onAccessChange((person) => {
      // The browser connects again and hears what it may do now.
      live.endPerson(person);
      options.asker?.stop(person);
      live.tell("names", people.names());
    }),
  ];

  function mapFile({ req, res, path }: Visit): void {
    const file =
      path === "/_server/page.js"
        ? {
            type: "text/javascript; charset=utf-8",
            etag: "",
            body: () => fs.readFileSync(options.pageScript),
          }
        : files.find(path);
    if (!file) throw new Missing();
    const isMap = path === "/" || path === "/index.html";
    // A picture can hold scripts, which run when it is opened by itself.
    const sandbox = file.type === "image/svg+xml" ? "; sandbox" : "";
    secure(res, `frame-ancestors ${isMap ? "'none'" : "'self'"}${sandbox}`);
    // Kept by the browser, but asked about each time: a new build shows at once.
    res.setHeader("cache-control", "private, no-cache");
    if (file.etag) {
      res.setHeader("etag", file.etag);
      if (req.headers["if-none-match"] === file.etag) {
        res.writeHead(304).end();
        return;
      }
    }
    send(res, 200, file.type, file.body());
  }

  async function route(visit: Visit): Promise<void> {
    const { req, res, method, parts, path, session } = visit;
    if (method !== "GET" && req.headers.origin !== origin) throw new Foreign();
    const first = parts[0] ?? "";
    const isForm = method === "GET" || method === "POST";
    if (first === "sign-in" && isForm) return access.signIn(visit);
    if (first === "join" && isForm) return access.join(visit);
    const person = session ? people.bySession(session) : null;
    if (!person) {
      const isPage = ["/", "/index.html", "/people"].includes(path);
      if (method === "GET" && isPage) return redirect(res, "/sign-in");
      return sendJson(res, 401, { code: "signed_out" });
    }
    if (first === "api") return api(visit, person);
    if (first === "people" && isForm) return access.managePeople(visit, person);
    if (first === "sign-out" && method === "POST") {
      access.signOut(visit);
      return live.endSession(session);
    }
    if (method !== "GET") throw new Missing();
    mapFile(visit);
  }

  function fail(req: IncomingMessage, res: ServerResponse, error: unknown) {
    // The browser left before it got an answer.
    if (res.destroyed) return;
    const known = error instanceof Refusal || error instanceof Foreign;
    if (!known) console.error("A request failed:", error);
    if (res.headersSent) return res.destroy();
    const code = error instanceof Refusal ? error.code : "unavailable";
    const status = error instanceof Missing ? 404 : STATUS[code];
    if (error instanceof Foreign) {
      const text =
        "This request did not come from the map. Open {origin} and try again.";
      const page = say().message("This did not work", text, { origin });
      return sendPage(res, 403, page);
    }
    if (req.url?.startsWith("/api/")) {
      const message = known ? (error as Error).message : "";
      return sendJson(res, known ? status : 500, { code, message });
    }
    if (error instanceof Missing) {
      return sendPage(
        res,
        404,
        say().message("Not found", "There is no such page."),
      );
    }
    const text = known
      ? (error as Error).message
      : "Something went wrong on the server. Try again.";
    sendPage(
      res,
      known ? status : 500,
      say().message("This did not work", text),
    );
  }

  return {
    async handle(req, res) {
      try {
        protect(res, origin);
        const path = (req.url ?? "/").split("?")[0]!;
        await route({
          req,
          res,
          path,
          method: req.method === "HEAD" ? "GET" : (req.method ?? "GET"),
          parts: path.split("/").slice(1).map(decode),
          session: readCookie(req, access.cookieName),
        });
      } catch (error) {
        fail(req, res, error);
      }
    },
    close() {
      for (const end of stop) end();
      live.close();
    },
  };
}

/** A change that another site asked for, with this person's cookie. */
class Foreign extends Error {}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    throw new Missing();
  }
}
