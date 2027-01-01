import type { Person } from "../data/people";
import { Refusal } from "../refusal";
import { readFields, readJsonBody, sendJson } from "./http";
import type { Live } from "./live";
import { Missing, type AppOptions, type Visit } from "./visit";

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
    { req, res, method, parts }: Visit,
    person: Person,
  ): Promise<void> {
    const [, , collection = "", id = ""] = parts;
    if (method === "GET") {
      return sendJson(res, 200, { value: documents.get(collection, id) });
    }
    mayDecide(person);
    if (method === "PUT") {
      documents.set(collection, id, await readJsonBody(req), person.id);
    } else if (method === "PATCH") {
      documents.update(collection, id, await readJsonBody(req), person.id);
    } else {
      documents.remove(collection, id);
    }
    sendJson(res, 200, { at: live.last });
  }

  async function discuss(
    { req, res, method, parts }: Visit,
    person: Person,
  ): Promise<void> {
    const [, , id, answers, message] = parts;
    if (method === "POST" && id === undefined) {
      const { place, title, text } = await readFields(req);
      return sendJson(res, 200, {
        id: comments.start(person, { place, title, text }).id,
      });
    }
    if (id === undefined) throw new Missing();
    if (method === "POST" && answers) {
      comments.reply(person, id, (await readFields(req)).text);
    } else if (method === "PATCH" && !answers) {
      comments.resolve(person, id, (await readFields(req)).resolved === true);
    } else if (method === "DELETE" && message) {
      comments.remove(person, id, message);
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
      if (!canAsk(person)) throw new Refusal("revoked", "Viewers cannot ask");
      if (parts.length === 2) return asker.ask(person, req, res);
      asker.results(person, parts[2] ?? "", await readJsonBody(req));
      res.writeHead(204).end();
      return;
    }
    if (method !== "GET") throw new Missing();
    switch (what) {
      case "me":
        return sendJson(res, 200, me(person));
      case "live":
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
