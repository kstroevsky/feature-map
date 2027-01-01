import { describe, expect, it, vi } from "vitest";
import { resolveWriteAccess } from "../capabilities";
import type { ServerLink, ServerState } from "./link";
import { createServerPorts } from "./ports";

function fakeLink(role: "owner" | "editor" | "viewer", canAsk = true) {
  const state: ServerState = {
    me: { id: "p-1", name: "Anna", role, canAsk },
    names: { "p-1": "Anna", "p-2": "Boris" },
    documents: {},
    comments: [],
  };
  let give: (docs: Record<string, Record<string, unknown>>) => void = () => {};
  const link = {
    state: () => state,
    write: vi.fn(async () => {}),
    request: vi.fn(),
    watch: vi.fn((_name, next) => {
      give = next;
      return () => {};
    }),
  };
  return {
    link: link as unknown as ServerLink,
    write: link.write,
    request: link.request,
    give: (docs: Record<string, Record<string, unknown>>) => give(docs),
  };
}
const ndjson = (...events: unknown[]) =>
  new Response(events.map((event) => JSON.stringify(event) + "\n").join(""));

describe("the page's ports on a server", () => {
  it("gives each role the access that it has on the server", async () => {
    const access = async (role: "owner" | "editor" | "viewer") =>
      (await resolveWriteAccess(createServerPorts(fakeLink(role).link).user))
        ?.canWrite;
    expect(await access("owner")).toBe(true);
    expect(await access("editor")).toBe(true);
    expect(await access("viewer")).toBe(false);
  });

  it("reads, writes and follows documents", async () => {
    const { link, write, request, give } = fakeLink("editor");
    const { db } = createServerPorts(link);
    const doc = db.collection("pmFeatures").doc("вход/1");
    await doc.set({ note: "x" });
    await doc.update!({ note: "y" });
    await doc.delete();
    const url = `/api/db/pmFeatures/${encodeURIComponent("вход/1")}`;
    expect(write.mock.calls).toEqual([
      ["PUT", url, { note: "x" }],
      ["PATCH", url, { note: "y" }],
      ["DELETE", url],
    ]);
    request.mockResolvedValueOnce({ value: null });
    expect((await doc.get!()).exists).toBe(false);

    const next = vi.fn();
    db.collection("pmFeatures").onSnapshot(next);
    const saved = { a: { note: "x" } };
    give(saved);
    const snapshot = next.mock.calls[0]![0];
    expect(snapshot.metadata).toEqual({
      fromCache: false,
      hasPendingWrites: false,
    });
    const data = snapshot.docs[0].data();
    data.note = "changed by the page";
    expect(saved.a.note).toBe("x");
  });

  it("knows people's names", async () => {
    const { user } = createServerPorts(fakeLink("viewer").link);
    expect(await user.id()).toBe("p-1");
    expect(await user.profiles!(["p-2", "p-9"])).toEqual({
      "p-2": { name: "Boris" },
    });
  });

  it("offers asking only where the server allows it", () => {
    expect(createServerPorts(fakeLink("viewer", false).link).sample).toBeNull();
  });

  it("asks Claude, runs the page's tools here, and gives the answer as it grows", async () => {
    const { link } = fakeLink("editor");
    const sent: unknown[] = [];
    const { sample } = createServerPorts(link, async (url, init) => {
      sent.push([url, JSON.parse(String(init?.body))]);
      if (url !== "/api/ask") return new Response(null, { status: 204 });
      return ndjson(
        { type: "start", id: "q1" },
        { type: "text", text: "Yes, " },
        {
          type: "tools",
          calls: [
            { id: "t1", name: "get_feature", input: { id: "a" } },
            { id: "t2", name: "broken", input: {} },
            { id: "t3", name: "unknown", input: {} },
          ],
        },
        { type: "text", text: "it is." },
        { type: "done" },
      );
    });
    const texts: string[] = [];
    const tool = { description: "d", inputSchema: { type: "object" } };
    const result = await sample!([{ role: "user", content: "Built?" }], {
      onText: ({ text }) => texts.push(text),
      tools: [
        {
          ...tool,
          name: "get_feature",
          execute: async (input?: Record<string, unknown>) => ({
            found: input?.id,
          }),
        },
        {
          ...tool,
          name: "broken",
          execute: () => {
            throw new Error("No such feature");
          },
        },
      ],
    });
    expect(result.text).toBe("Yes, it is.");
    expect(texts).toEqual(["Yes, ", "Yes, it is."]);
    expect(sent[0]).toEqual([
      "/api/ask",
      {
        messages: [{ role: "user", content: "Built?" }],
        tools: [
          { ...tool, name: "get_feature" },
          { ...tool, name: "broken" },
        ],
      },
    ]);
    expect(sent[1]).toEqual([
      "/api/ask/q1/results",
      [
        { id: "t1", content: '{"found":"a"}' },
        { id: "t2", content: "No such feature", isError: true },
        { id: "t3", content: "There is no such tool.", isError: true },
      ],
    ]);
  });

  it("fails with the codes the page has words for, and keeps what was said", async () => {
    const { link } = fakeLink("editor");
    const answers = [
      ndjson(
        { type: "start", id: "q" },
        { type: "text", text: "Half" },
        { type: "error", code: "rate_limited" },
      ),
      ndjson({ type: "start", id: "q" }, { type: "text", text: "Cut" }),
      new Response('{"code":"revoked"}', { status: 403 }),
    ];
    const { sample } = createServerPorts(link, async () => answers.shift()!);
    const ask = () => sample!([{ role: "user", content: "?" }]);
    await expect(ask()).rejects.toMatchObject({
      code: "rate_limited",
      text: "Half",
    });
    await expect(ask()).rejects.toMatchObject({
      code: "unavailable",
      text: "Cut",
    });
    await expect(ask()).rejects.toMatchObject({ code: "not_granted" });
    await expect(sample!([], { json: {} })).rejects.toMatchObject({
      code: "unsupported",
    });
  });
});
