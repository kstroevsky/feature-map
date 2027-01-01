import type { ServerResponse } from "node:http";
import type { People, Person, Role } from "../data/people";
import { Refusal } from "../refusal";
import { addressOf, readForm, redirect, secure, send, STATUS } from "./http";
import { PAGE_POLICY, pages } from "./pages";
import { arrived, type Visit } from "./visit";

const SESSION_SECONDS = 30 * 24 * 60 * 60;

export function sendPage(
  res: ServerResponse,
  status: number,
  body: string,
): void {
  secure(res, PAGE_POLICY);
  send(res, status, "text/html; charset=utf-8", body);
}

/** Signing in, joining with a link, and the owners' page of people. */
export function createAccess(options: {
  origin: string;
  people: People;
  language: () => string;
}) {
  const { origin, people } = options;
  const isSecure = origin.startsWith("https:");
  const cookieName = isSecure ? "__Host-fm_session" : "fm_session";
  const say = () => pages(options.language());
  const setCookie = (res: ServerResponse, value: string, seconds: number) =>
    res.setHeader(
      "set-cookie",
      `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${isSecure ? "; Secure" : ""}`,
    );

  async function signIn({ req, res, method }: Visit): Promise<void> {
    if (method === "GET") return sendPage(res, 200, say().signIn());
    const field = await readForm(req);
    try {
      const session = await people.signIn(
        field("name"),
        field("password"),
        addressOf(req),
      );
      setCookie(res, session, SESSION_SECONDS);
      redirect(res, "/");
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const page = say().signIn(field("name").slice(0, 100), error.message);
      sendPage(res, STATUS[error.code], page);
    }
  }

  async function join({ req, res, method, parts }: Visit): Promise<void> {
    const link = parts[1] ?? "";
    const person = people.byLink(link);
    if (!person) {
      const text = "This link no longer works. Ask an owner for a new one.";
      return sendPage(
        res,
        410,
        say().message("This link no longer works", text),
      );
    }
    if (method === "GET") return sendPage(res, 200, say().join(person.name));
    const field = await readForm(req);
    try {
      setCookie(
        res,
        await people.join(link, field("password"), field("name")),
        SESSION_SECONDS,
      );
      redirect(res, "/");
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      sendPage(res, STATUS[error.code], say().join(person.name, error.message));
    }
  }

  async function managePeople(
    { req, res, method, session }: Visit,
    asked: Person,
  ): Promise<void> {
    const mustOwn = ({ role }: Person) => {
      if (role === "owner") return;
      throw new Refusal("revoked", "Only owners manage people.");
    };
    mustOwn(asked);
    if (method === "GET") {
      return sendPage(res, 200, say().people(people.list()));
    }
    const sent = await arrived(people, session, readForm(req));
    mustOwn(sent.person);
    const field = sent.body;
    const id = field("id");
    const invite = (name: string, link: string) => {
      const invited = { name, url: `${origin}/join/${link}` };
      sendPage(res, 200, say().people(people.list(), { invited }));
    };
    try {
      switch (field("do")) {
        case "add": {
          const added = people.add(field("name"), field("role") as Role);
          return invite(added.person.name, added.link);
        }
        case "link": {
          const link = people.newLink(id);
          return invite(people.names()[id] ?? "", link);
        }
        case "role":
          people.setRole(id, field("role") as Role);
          break;
        case "remove":
          people.remove(id);
          break;
      }
      redirect(res, "/people");
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const page = say().people(people.list(), { error: error.message });
      sendPage(res, STATUS[error.code], page);
    }
  }

  function signOut({ res, session }: Visit): void {
    people.signOut(session);
    setCookie(res, "", 0);
    redirect(res, "/sign-in");
  }

  return { cookieName, signIn, join, managePeople, signOut };
}
