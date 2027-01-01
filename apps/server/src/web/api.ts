import type { Person } from "../data/people";
import { Refusal } from "../refusal";
import { readFields, readJsonBody, sendJson } from "./http";
import type { Live } from "./live";
import { arrived, Missing, type AppOptions, type Visit } from "./visit";

const QUESTION_BYTES = 400 * 1024;

/** What the page asks for: decisions, comments, live changes, and Claude. */
export function createApi(options: AppOptions, live: Live) {
  const { documents, comments, people, asker } = options;
  const canAsk = (person: Person) => asker !== null && person.role !== "viewer";
  const me = (person: Person) => ({
    id: person.id,
    name: person.name,
    role: person.role,
    canAsk: canAsk(person),
  });
  const mayDecide = (person: Person) => {
    if (person.role === "viewer") {
      throw new Refusal("revoked", "Viewers cannot change decisions");
    }
  };

  async function database(
    { req, res, method, parts, session }: Visit,
    asked: Person,
  ): Promise<void> {
    const [, , collection = "", id = ""] = parts;
    if (method === "GET") {
      return sendJson(res, 200, { value: documents.get(collection, id) });
    }
    mayDecide(asked);
    if (method === "DELETE") {
      documents.remove(collection, id);
    } else {
      const sent = await arrived(people, session, readJsonBody(req));
      mayDecide(sent.person);
      if (method === "PUT") {
        documents.set(collection, id, sent.body, sent.person.id);
      } else if (method === "PATCH") {
        documents.update(collection, id, sent.body, sent.person.id);
      } else {
        throw new Missing();
      }
    }
    sendJson(res, 200, { at: live.last });
  }

  async function discuss(
    { req, res, method, parts, session }: Visit,
    asked: Person,
  ): Promise<void> {
    const [, , id, answers, message] = parts;
    if (method === "DELETE" && id !== undefined && message) {
      comments.remove(asked, id, message);
      res.writeHead(204).end();
      return;
    }
    const { body, person } = await arrived(people, session, readFields(req));
    if (method === "POST" && id === undefined) {
      const { place, title, text } = body;
      return sendJson(res, 200, {
        id: comments.start(person, { place, title, text }).id,
      });
    }
    if (id === undefined) throw new Missing();
    if (method === "POST" && answers) {
      comments.reply(person, id, body.text);
    } else if (method === "PATCH" && !answers) {
      comments.resolve(person, id, body.resolved === true);
    } else {
      throw new Missing();
    }
    res.writeHead(204).end();
  }

  async function api(visit: Visit, person: Person): Promise<void> {
    const { req, res, method, parts, session } = visit;
    const what = parts[1];
    if (what === "db" && parts.length === 4) return database(visit, person);
    if (what === "comments") return discuss(visit, person);
    if (what === "ask" && method === "POST" && asker) {
      const mayAsk = (one: Person) => {
        if (!canAsk(one)) throw new Refusal("revoked", "Viewers cannot ask");
      };
      mayAsk(person);
      const body = readJsonBody(
        req,
        parts.length === 2 ? QUESTION_BYTES : undefined,
      );
      const sent = await arrived(people, session, body);
      mayAsk(sent.person);
      if (parts.length === 2) return asker.ask(sent.person, sent.body, res);
      asker.results(sent.person, parts[2] ?? "", sent.body);
      res.writeHead(204).end();
      return;
    }
    if (method !== "GET") throw new Missing();
    switch (what) {
      case "me":
        return sendJson(res, 200, me(person));
      case "live":
        // Never answered otherwise: there is no end to wait for.
        if (req.method === "HEAD") throw new Missing();
        return live.add(res, person, session, {
          me: me(person),
          names: people.names(),
          documents: documents.all(),
          comments: comments.all(),
        });
      case "export":
        mayDecide(person);
        res.setHeader(
          "content-disposition",
          'attachment; filename="pm-export.json"',
        );
        return sendJson(res, 200, documents.all());
    }
    throw new Missing();
  }

  return api;
}
