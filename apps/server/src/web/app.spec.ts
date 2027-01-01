import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Comments } from "../data/comments";
import { DocumentStore } from "../data/documents";
import { People, type Role } from "../data/people";
import { createApp, type App } from "./app";

const PASSWORD = "correct horse battery";
let dir: string;
let server: http.Server;
let app: App;
let origin: string;
let people: People;
let documents: DocumentStore;
let comments: Comments;
let asked: unknown[];

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-app-"));
  const map = path.join(dir, "map");
  fs.mkdirSync(path.join(map, "data"), { recursive: true });
  fs.mkdirSync(path.join(map, "app"));
  fs.writeFileSync(
    path.join(map, "index.html"),
    '<title>Map</title><script src="data/project.js"></script><script src="app/fm-panel.js"></script>',
  );
  fs.writeFileSync(
    path.join(map, "data/project.js"),
    'window.PROJECT = {"name":"Acme & Co","url":"https://claude.ai/artifact/x"};\n',
  );
  fs.writeFileSync(path.join(map, "app/fm-panel.js"), "// panel");
  fs.writeFileSync(path.join(dir, "secret.txt"), "outside the map");
  fs.symlinkSync(path.join(dir, "secret.txt"), path.join(map, "link.txt"));
  const pageScript = path.join(dir, "page.js");
  fs.writeFileSync(pageScript, "// page host");

  people = new People(dir, { passwordCost: 2 ** 10 });
  documents = new DocumentStore(dir);
  comments = new Comments(dir);
  server = http.createServer((req, res) => void app.handle(req, res));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  asked = [];
  app = createApp({
    origin,
    map,
    pageScript,
    documents,
    comments,
    people,
    asker: {
      ask: async (who, question, res) => {
        asked.push([who.name, question]);
        res.end();
      },
      results: () => {},
      stop: (id) => asked.push(["stopped", id]),
    },
  });
});
afterEach(async () => {
  app.close();
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  fs.rmSync(dir, { recursive: true, force: true });
});

interface Ask {
  cookie?: string;
  method?: string;
  json?: unknown;
  form?: Record<string, string>;
  origin?: string | null;
}
function call(url: string, ask: Ask = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: "text/html" };
  if (ask.cookie) headers.cookie = ask.cookie;
  if (ask.origin !== null) headers.origin = ask.origin ?? origin;
  let body: string | undefined;
  if (ask.json !== undefined) {
    body = JSON.stringify(ask.json);
    headers["content-type"] = "application/json";
  } else if (ask.form) {
    body = new URLSearchParams(ask.form).toString();
    headers["content-type"] = "application/x-www-form-urlencoded";
  }
  return fetch(origin + url, {
    method: ask.method ?? (body === undefined ? "GET" : "POST"),
    headers,
    redirect: "manual",
    ...(body === undefined ? {} : { body }),
  });
}
/** A request whose body arrives in two parts, and what happens in between. */
async function slowly(
  method: string,
  url: string,
  cookie: string,
  between: () => void,
): Promise<number | undefined> {
  const request = http.request(origin + url, {
    method,
    headers: { origin, cookie },
  });
  const answered = new Promise<number | undefined>((done) =>
    request.once("response", (response) => {
      response.resume();
      done(response.statusCode);
    }),
  );
  request.write('{"note":');
  await new Promise((done) => setTimeout(done, 50));
  between();
  request.end('"late"}');
  return answered;
}
const cookieOf = (response: Response) =>
  (response.headers.get("set-cookie") ?? "").split(";")[0]!;

async function person(name: string, role: Role) {
  const added = people.add(name, role);
  const session = await people.join(added.link, PASSWORD);
  return { id: added.person.id, cookie: `fm_session=${session}` };
}

describe("signing in", () => {
  it("shows nothing of the map to someone who is not signed in", async () => {
    await person("Anna", "owner");
    const page = await call("/");
    expect(page.status).toBe(303);
    expect(page.headers.get("location")).toBe("/sign-in");
    for (const url of [
      "/data/project.js",
      "/_server/page.js",
      "/api/me",
      "/api/live",
      "/api/export",
      "/people",
    ]) {
      const response = await call(url);
      expect([303, 401]).toContain(response.status);
      expect(await response.text()).not.toMatch(/PROJECT|Anna|page host/);
    }
  });

  it("opens the map after the right password, with a cookie scripts cannot read", async () => {
    await person("Anna", "owner");
    const wrong = await call("/sign-in", {
      form: { name: "Anna", password: "wrong" },
    });
    expect(wrong.status).toBe(400);
    expect(await wrong.text()).toContain("not right");
    const right = await call("/sign-in", {
      form: { name: "Anna", password: PASSWORD },
    });
    expect(right.status).toBe(303);
    expect(right.headers.get("set-cookie")).toMatch(
      /HttpOnly.*SameSite=Lax|SameSite=Lax.*HttpOnly/,
    );
    const map = await call("/", { cookie: cookieOf(right) });
    expect(map.status).toBe(200);
    expect(await map.text()).toContain("<title>Map</title>");
  });

  it("joins with a link: opening it uses nothing up, choosing a password does", async () => {
    const { link } = people.add("Anna", "owner");
    for (let i = 0; i < 2; i++) {
      const form = await call(`/join/${link}`);
      expect(form.status).toBe(200);
      // Not "no-referrer": with it browsers send forms with `Origin: null`.
      expect(form.headers.get("referrer-policy")).toBe("same-origin");
      expect(await form.text()).toContain("Anna");
    }
    const joined = await call(`/join/${link}`, {
      form: { password: PASSWORD },
    });
    expect(joined.status).toBe(303);
    expect((await call("/", { cookie: cookieOf(joined) })).status).toBe(200);
    expect(await (await call(`/join/${link}`)).text()).toContain(
      "no longer works",
    );
  });

  it("tells people apart by the address that the proxy in front gives", async () => {
    await person("Anna", "owner");
    const from = (address: string, password: string) =>
      fetch(`${origin}/sign-in`, {
        method: "POST",
        redirect: "manual",
        headers: { origin, "x-forwarded-for": `203.0.113.9, ${address}` },
        body: new URLSearchParams({ name: "Anna", password }),
      }).then((response) => response.status);
    for (let i = 0; i < 10; i++) await from("192.0.2.1", "guess");
    expect(await from("192.0.2.1", PASSWORD)).toBe(400);
    expect(await from("192.0.2.2", PASSWORD)).toBe(303);
  });

  it("asks the first owner for their name too", async () => {
    const link = people.firstOwnerLink()!;
    expect(await (await call(`/join/${link}`)).text()).toContain('name="name"');
    const wrong = await call(`/join/${link}`, { form: { password: PASSWORD } });
    expect(wrong.status).toBe(400);
    await call(`/join/${link}`, { form: { name: "Anna", password: PASSWORD } });
    expect(people.list()).toMatchObject([{ name: "Anna", role: "owner" }]);
  });

  it("speaks the language of the map", async () => {
    fs.writeFileSync(
      path.join(dir, "map/data/project.js"),
      'window.PROJECT = {"name":"Acme","language":"ru"};',
    );
    expect(await (await call("/sign-in")).text()).toMatch(/lang="ru"[^]*Войти/);
    const wrong = await call("/sign-in", {
      form: { name: "A", password: "b" },
    });
    expect(await wrong.text()).toContain("Имя или пароль не подходят");
  });

  it("signs out on the server, not only in the browser", async () => {
    const { cookie } = await person("Anna", "owner");
    await call("/sign-out", { cookie, form: {} });
    expect((await call("/", { cookie })).status).toBe(303);
  });
});

describe("requests from elsewhere", () => {
  it("refuses a change that another site sends with the person's cookie", async () => {
    const { cookie } = await person("Anna", "owner");
    for (const from of ["https://evil.example", "null", null]) {
      const change = await call("/api/db/pmFeatures/a", {
        cookie,
        method: "PUT",
        json: {},
        origin: from,
      });
      expect(change.status).toBe(403);
      const form = await call("/sign-in", {
        form: { name: "Anna", password: PASSWORD },
        origin: from,
      });
      expect(form.status).toBe(403);
    }
    expect(documents.get("pmFeatures", "a")).toBeNull();
  });

  it("forbids showing the map inside another page", async () => {
    const { cookie } = await person("Anna", "owner");
    for (const url of ["/", "/sign-in", "/people"]) {
      const response = await call(url, { cookie });
      expect(response.headers.get("content-security-policy")).toContain(
        "frame-ancestors 'none'",
      );
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
});

describe("the map's files", () => {
  it("adds the connection to this server, and links that lead here", async () => {
    const { cookie } = await person("Anna", "viewer");
    const html = await (await call("/index.html", { cookie })).text();
    expect(html.indexOf("/_server/page.js")).toBeGreaterThan(
      html.indexOf("fm-panel.js"),
    );
    const script = await (await call("/data/project.js", { cookie })).text();
    const window = {} as { PROJECT: { name: string; url: string } };
    new Function("window", script)(window);
    expect(window.PROJECT).toMatchObject({
      name: "Acme & Co",
      url: `${origin}/`,
    });
  });

  it("runs no script of a picture that is opened by itself", async () => {
    const { cookie } = await person("Vera", "viewer");
    fs.writeFileSync(path.join(dir, "map/logo.svg"), "<svg/>");
    const svg = await call("/logo.svg", { cookie });
    expect(svg.headers.get("content-security-policy")).toContain("sandbox");
    const page = await call("/", { cookie });
    expect(page.headers.get("content-security-policy")).not.toContain(
      "sandbox",
    );
  });

  it("lets no other site load them, not even one on the same domain", async () => {
    const { cookie } = await person("Vera", "viewer");
    for (const url of ["/data/project.js", "/", "/api/me", "/sign-in"]) {
      const { headers } = await call(url, { cookie });
      expect(headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("strict-transport-security")).toBeNull();
    }
  });

  it("serves a rebuilt map at once, and an unchanged file only once", async () => {
    const { cookie } = await person("Anna", "viewer");
    const first = await call("/app/fm-panel.js", { cookie });
    const etag = first.headers.get("etag")!;
    const again = await fetch(`${origin}/app/fm-panel.js`, {
      headers: { cookie, "if-none-match": etag },
    });
    expect(again.status).toBe(304);
    fs.writeFileSync(path.join(dir, "map/app/fm-panel.js"), "// new panel");
    const after = await call("/app/fm-panel.js", { cookie });
    expect(await after.text()).toBe("// new panel");
  });

  it("gives out nothing outside the map's folder", async () => {
    const { cookie } = await person("Anna", "owner");
    for (const url of [
      "/link.txt",
      "/%2e%2e/secret.txt",
      "/..%2fsecret.txt",
      "/data/..%5c..%5csecret.txt",
      "/%00",
      "/%zz",
      "/data",
    ]) {
      const response = await call(url, { cookie });
      expect([400, 404]).toContain(response.status);
      expect(await response.text()).not.toContain("outside");
    }
  });
});

describe("decisions", () => {
  it("saves, merges and removes for an editor, in their name", async () => {
    const { id, cookie } = await person("Boris", "editor");
    const url = `/api/db/pmFeatures/${encodeURIComponent("вход/1")}`;
    const put = await call(url, {
      cookie,
      method: "PUT",
      json: { priority: "high", by: "anna" },
    });
    expect(await put.json()).toEqual({ at: expect.any(Number) });
    await call(url, { cookie, method: "PATCH", json: { note: "x" } });
    expect(documents.get("pmFeatures", "вход/1")).toEqual({
      priority: "high",
      note: "x",
      by: id,
    });
    expect(await (await call(url, { cookie })).json()).toMatchObject({
      value: { note: "x" },
    });
    await call(url, { cookie, method: "DELETE" });
    expect(await (await call(url, { cookie })).json()).toEqual({ value: null });
  });

  it("turns a viewer's change away with the code the page knows", async () => {
    const { cookie } = await person("Vera", "viewer");
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const response = await call("/api/db/pmFeatures/a", {
        cookie,
        method,
        ...(method === "DELETE" ? {} : { json: {} }),
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "revoked" });
    }
  });

  it("saves nothing from someone who lost access while their request was arriving", async () => {
    await person("Anna", "owner");
    const boris = await person("Boris", "editor");
    const late = await slowly("PUT", "/api/db/pmFeatures/a", boris.cookie, () =>
      people.setRole(boris.id, "viewer"),
    );
    expect(late).toBe(403);
    expect(documents.get("pmFeatures", "a")).toBeNull();
  });

  it("removes a decision only when asked to, not for a kind of request it does not know", async () => {
    const boris = await person("Boris", "editor");
    documents.set("pmFeatures", "a", { note: "kept" }, boris.id);
    const answer = await call("/api/db/pmFeatures/a", {
      cookie: boris.cookie,
      method: "POST",
      json: {},
    });
    expect(answer.ok).toBe(false);
    expect(documents.get("pmFeatures", "a")).toMatchObject({ note: "kept" });
  });

  it("answers broken and oversized requests without saving anything", async () => {
    const { cookie } = await person("Boris", "editor");
    const headers = { cookie, origin, "content-type": "application/json" };
    const put = (body: string) =>
      fetch(`${origin}/api/db/pmFeatures/a`, { method: "PUT", headers, body });
    const broken = await put("{");
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({ code: "invalid_argument" });
    const big = await put(JSON.stringify({ note: "x".repeat(2_000_000) }));
    expect(big.status).toBe(413);
    expect(await big.json()).toMatchObject({ code: "quota_exceeded" });
    expect(documents.get("pmFeatures", "a")).toBeNull();
  });

  it("exports what `fold --pm` reads, for editors", async () => {
    const { cookie } = await person("Boris", "editor");
    documents.set("pmFeatures", "a", { priority: "high" }, "p");
    const file = await call("/api/export", { cookie });
    expect(file.headers.get("content-disposition")).toContain("pm-export.json");
    expect(await file.json()).toMatchObject({
      pmFeatures: { a: { priority: "high" } },
    });
    const { cookie: viewer } = await person("Vera", "viewer");
    expect((await call("/api/export", { cookie: viewer })).status).toBe(403);
  });
});

/** Reads server-sent events as they come. */
async function listen(cookie: string) {
  const stop = new AbortController();
  const response = await fetch(`${origin}/api/live`, {
    headers: { cookie },
    signal: stop.signal,
  });
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let text = "";
  return {
    status: response.status,
    stop: () => stop.abort(),
    async next(): Promise<{ id: number; event: string; data: unknown } | null> {
      for (;;) {
        const end = text.indexOf("\n\n");
        if (end >= 0) {
          const block = text.slice(0, end);
          text = text.slice(end + 2);
          const field = (name: string) =>
            block
              .split("\n")
              .find((line) => line.startsWith(`${name}: `))
              ?.slice(name.length + 2);
          const data = field("data");
          if (!data) continue;
          return {
            id: Number(field("id")),
            event: field("event") ?? "",
            data: JSON.parse(data),
          };
        }
        const { done, value } = await reader.read();
        if (done) return null;
        text += value;
      }
    },
  };
}

describe("asking Claude", () => {
  it("is for editors and owners", async () => {
    const boris = await person("Boris", "editor");
    const vera = await person("Vera", "viewer");
    const ask = (cookie: string) => call("/api/ask", { cookie, json: ["?"] });
    expect((await ask(vera.cookie)).status).toBe(403);
    expect((await ask(boris.cookie)).status).toBe(200);
    expect(asked.at(-1)).toEqual(["Boris", ["?"]]);
  });

  it("does not ask for someone who lost access while the question was arriving", async () => {
    await person("Anna", "owner");
    const boris = await person("Boris", "editor");
    const late = await slowly("POST", "/api/ask", boris.cookie, () =>
      people.setRole(boris.id, "viewer"),
    );
    expect(late).toBe(403);
    expect(asked).not.toContainEqual(["Boris", expect.anything()]);
  });

  it("stops the questions of someone who loses access", async () => {
    await person("Anna", "owner");
    const boris = await person("Boris", "editor");
    people.remove(boris.id);
    expect(asked.at(-1)).toEqual(["stopped", boris.id]);
  });
});

describe("live changes", () => {
  it("starts with everything and then tells each person what others change", async () => {
    const anna = await person("Anna", "owner");
    const vera = await person("Vera", "viewer");
    documents.set("pmFeatures", "a", { priority: "high" }, anna.id);
    const live = await listen(vera.cookie);
    expect(await live.next()).toMatchObject({
      event: "state",
      data: {
        me: { id: vera.id, name: "Vera", role: "viewer", canAsk: false },
        documents: { pmFeatures: { a: { priority: "high" } } },
        comments: [],
        names: { [anna.id]: "Anna" },
      },
    });
    await call("/api/db/pmFeatures/a", {
      cookie: anna.cookie,
      method: "PATCH",
      json: { note: "x" },
    });
    expect(await live.next()).toEqual({
      id: expect.any(Number),
      event: "change",
      data: {
        collection: "pmFeatures",
        id: "a",
        value: { priority: "high", note: "x", by: anna.id },
      },
    });
    live.stop();
  });

  it("numbers each change, so that the writer knows when it has come back", async () => {
    const anna = await person("Anna", "owner");
    const live = await listen(anna.cookie);
    const start = (await live.next())!.id;
    const saved = await call("/api/db/pmFeatures/a", {
      cookie: anna.cookie,
      method: "PUT",
      json: {},
    });
    const { at } = (await saved.json()) as { at: number };
    expect(at).toBe(start + 1);
    expect((await live.next())!.id).toBe(at);
    live.stop();
  });

  it("ends at once for someone who is removed or whose role changes", async () => {
    await person("Anna", "owner");
    const boris = await person("Boris", "editor");
    const live = await listen(boris.cookie);
    await live.next();
    people.setRole(boris.id, "viewer");
    expect(await live.next()).toBeNull();
    const again = await listen(boris.cookie);
    expect(await again.next()).toMatchObject({
      data: { me: { role: "viewer" } },
    });
    people.remove(boris.id);
    expect(await again.next()).toBeNull();
    expect((await call("/api/live", { cookie: boris.cookie })).status).toBe(
      401,
    );
  });

  it("only says that it is there when a program asks for no more", async () => {
    const { cookie } = await person("Vera", "viewer");
    const head = await call("/api/live", { cookie, method: "HEAD" });
    expect(head.status).toBe(404);
  });

  it("ends when the person signs out", async () => {
    const { cookie } = await person("Anna", "owner");
    const live = await listen(cookie);
    await live.next();
    await call("/sign-out", { cookie, form: {} });
    expect(await live.next()).toBeNull();
  });
});

describe("comments", () => {
  it("lets a viewer ask and an editor answer, and shows both at once", async () => {
    const vera = await person("Vera", "viewer");
    const boris = await person("Boris", "editor");
    const live = await listen(boris.cookie);
    await live.next();
    const started = await call("/api/comments", {
      cookie: vera.cookie,
      json: { place: "f-a", title: "A", text: "Is it built?" },
    });
    expect(started.status).toBe(200);
    const { id } = (await started.json()) as { id: string };
    expect(await live.next()).toMatchObject({
      event: "thread",
      data: { id, thread: { place: "f-a", messages: [{ by: vera.id }] } },
    });
    await call(`/api/comments/${id}/answers`, {
      cookie: boris.cookie,
      json: { text: "Yes" },
    });
    await call(`/api/comments/${id}`, {
      cookie: boris.cookie,
      method: "PATCH",
      json: { resolved: true },
    });
    const [thread] = comments.all();
    expect(thread).toMatchObject({ resolved: { by: boris.id } });
    const own = await call(
      `/api/comments/${id}/answers/${thread!.messages[0]!.id}`,
      { cookie: boris.cookie, method: "DELETE" },
    );
    expect(own.status).toBe(403);
    live.stop();
  });
});

describe("the people page", () => {
  it("is for owners only", async () => {
    const { cookie } = await person("Boris", "editor");
    expect((await call("/people", { cookie })).status).toBe(403);
    const add = await call("/people", {
      cookie,
      form: { do: "add", name: "Eve", role: "owner" },
    });
    expect(add.status).toBe(403);
    expect(people.list()).toHaveLength(1);
  });

  it("adds a person and shows their link once", async () => {
    const { cookie } = await person("Anna", "owner");
    const added = await call("/people", {
      cookie,
      form: { do: "add", name: "<b>Boris</b>", role: "editor" },
    });
    const html = await added.text();
    expect(html).toContain("&lt;b&gt;Boris&lt;/b&gt;");
    expect(html).not.toContain("<b>Boris");
    const link = new RegExp(`${origin}/join/([\\w-]+)`).exec(html)![1]!;
    expect(people.byLink(link)?.role).toBe("editor");
    expect(await (await call("/people", { cookie })).text()).not.toContain(
      "/join/",
    );
  });

  it("changes a role, gives a new link, removes, and says why it cannot", async () => {
    const anna = await person("Anna", "owner");
    const { id } = await person("Boris", "editor");
    const act = (form: Record<string, string>) =>
      call("/people", { cookie: anna.cookie, form });
    await act({ do: "role", id, role: "viewer" });
    expect(people.list()[1]?.role).toBe("viewer");
    expect(await (await act({ do: "link", id })).text()).toContain("/join/");
    await act({ do: "remove", id });
    expect(people.list()).toHaveLength(1);
    const last = await act({ do: "remove", id: anna.id });
    expect(last.status).toBe(400);
    expect(await last.text()).toContain("needs an owner");
  });
});
