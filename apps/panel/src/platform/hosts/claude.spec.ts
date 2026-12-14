import { describe, expect, it, vi } from "vitest";
import { createDevelopmentHost, detectClaudeHost } from "./claude";
import type {
  CollectionSnapshot,
  CommentsPort,
  DatabasePort,
  IdentityPort,
} from "../../ports/page-host";

describe("page host boundary", () => {
  it("detects only a supported native entry point", async () => {
    expect(detectClaudeHost({})).toBeNull();
    expect(detectClaudeHost({ claude: {} })).toBeNull();
    expect(await createDevelopmentHost({}).database()).toBeNull();
    expect(await createDevelopmentHost({}).inference()).toBeNull();
    expect(await createDevelopmentHost({}).comments()).toBeNull();
  });

  it("rejects identity services without the required permission method", async () => {
    const host = detectClaudeHost({
      claude: {
        async use(name: string) {
          return name === "user" ? { id: async () => "viewer" } : null;
        },
      },
    })!;

    expect(await host.identity()).toBeNull();
  });

  it("omits malformed optional methods from adapted services", async () => {
    const host = createDevelopmentHost({
      db: {
        collection: () => ({
          doc: () => ({
            get: "not a function",
            set: async () => undefined,
            delete: async () => undefined,
          }),
          onSnapshot: () => undefined,
        }),
      } as unknown as DatabasePort,
      user: {
        id: async () => "viewer",
        can: async () => false,
        profiles: "not a function",
      } as unknown as IdentityPort,
      comments: {
        anchorFor: async () => null,
        sendToClaude: async () => undefined,
        canSendToClaude: async () => "available",
        openComposer: "not a function",
      } as unknown as CommentsPort,
    });

    expect(
      (await host.database())?.collection("pmFeatures").doc("one").get,
    ).toBeUndefined();
    expect((await host.identity())?.profiles).toBeUndefined();
    expect((await host.comments())?.openComposer).toBeUndefined();
  });

  it("retains the native Claude receiver when requesting services", async () => {
    const claude = {
      async use(name: string) {
        expect(this).toBe(claude);
        return name === "db" ? { collection: () => ({}) } : null;
      },
    };
    const host = detectClaudeHost({ claude })!;
    expect(await host.database()).not.toBeNull();
    expect(await host.identity()).toBeNull();
  });

  it("passes through collection writes, subscriptions, snapshots, and native errors", async () => {
    const snapshot: CollectionSnapshot = {
      docs: [{ id: "f1", exists: true, data: () => ({ priority: "must" }) }],
      metadata: { fromCache: true, hasPendingWrites: true },
    };
    const failure = { code: "unavailable" };
    const set = vi.fn(async () => {});
    const del = vi.fn(async () => {});
    const get = vi.fn(async () => snapshot.docs[0]!);
    const updateFailure = { code: "quota_exceeded" };
    const documentMethods = {
      get,
      set,
      delete: del,
      update(patch: Record<string, unknown>) {
        expect(this).toBe(documentMethods);
        expect(patch).toEqual({ priority: "must" });
        return Promise.reject(updateFailure);
      },
    };
    const unsubscribe = vi.fn();
    const collection = {
      async get() {
        expect(this).toBe(collection);
        return snapshot;
      },
      onSnapshot(
        next: (snapshot: CollectionSnapshot) => void,
        error?: (e: unknown) => void,
      ) {
        next(snapshot);
        error?.(failure);
        return unsubscribe;
      },
      doc(id: string) {
        expect(id).toBe("f1");
        return documentMethods;
      },
    };
    const native: DatabasePort = {
      collection(name) {
        expect(this).toBe(native);
        expect(name).toBe("pmFeatures");
        return collection;
      },
    };
    const host = createDevelopmentHost({ db: native });
    const port = await host.database();
    const next = vi.fn();
    const error = vi.fn();
    expect(port?.collection("pmFeatures").onSnapshot(next, error)).toBe(
      unsubscribe,
    );
    expect(next).toHaveBeenCalledWith(snapshot);
    expect(error).toHaveBeenCalledWith(failure);
    expect(await port?.collection("pmFeatures").get?.()).toBe(snapshot);
    const document = port?.collection("pmFeatures").doc("f1");
    expect(await document?.get?.()).toEqual(snapshot.docs[0]);
    const body = { priority: "should", operationId: "same-on-retry" };
    await document?.set(body);
    await expect(document?.update?.({ priority: "must" })).rejects.toBe(
      updateFailure,
    );
    await document?.delete();
    expect(set).toHaveBeenCalledExactlyOnceWith(body);
    expect(del).toHaveBeenCalledOnce();
  });

  it("keeps update optional for databases with the historical document contract", async () => {
    const host = createDevelopmentHost({
      db: {
        collection: () => ({
          doc: () => ({ set: async () => {}, delete: async () => {} }),
          onSnapshot: () => {},
        }),
      },
    });
    const document = (await host.database())!
      .collection("pmFeatures")
      .doc("f1");
    expect(document.update).toBeUndefined();
  });

  it("uses native service method receivers, including identity and comments", async () => {
    const calls: string[] = [];
    const user = {
      id() {
        expect(this).toBe(user);
        return Promise.resolve("owner");
      },
      can(scope: string) {
        expect(this).toBe(user);
        return Promise.resolve(scope === "data.write");
      },
      isOwner() {
        expect(this).toBe(user);
        return true;
      },
      canEdit() {
        expect(this).toBe(user);
        return Promise.resolve(true);
      },
      profiles(ids: readonly string[]) {
        expect(this).toBe(user);
        return Promise.resolve({ [ids[0]!]: { name: "Owner" } });
      },
    };
    const comments = {
      anchorFor(element: Element) {
        expect(this).toBe(comments);
        return Promise.resolve(element);
      },
      sendToClaude(request: { anchor: unknown; text: string }) {
        expect(this).toBe(comments);
        return Promise.resolve(request);
      },
      canSendToClaude() {
        expect(this).toBe(comments);
        return Promise.resolve("available");
      },
    };
    const sample = vi.fn(
      async (
        _messages: unknown,
        options: { onText: (x: { text: string }) => void },
      ) => {
        options.onText({ text: "streamed" });
        return { text: "completed" };
      },
    );
    const native = {
      async use(name: string) {
        expect(this).toBe(native);
        calls.push(name);
        if (name === "user") return user;
        if (name === "comments") return comments;
        if (name === "sample") return sample;
        return null;
      },
    };
    const host = detectClaudeHost({ claude: native })!;
    const identity = await host.identity();
    expect(await identity?.id()).toBe("owner");
    expect(await identity?.can("data.write")).toBe(true);
    expect(await identity?.isOwner?.()).toBe(true);
    expect(await identity?.canEdit?.()).toBe(true);
    expect(await identity?.profiles?.(["owner"])).toEqual({
      owner: { name: "Owner" },
    });
    const chat = await host.comments();
    const element = {} as Element;
    expect(await chat?.anchorFor(element)).toBe(element);
    expect(await chat?.canSendToClaude()).toBe("available");
    expect(
      await chat?.sendToClaude({ anchor: element, text: "Do it" }),
    ).toEqual({ anchor: element, text: "Do it" });
    const onText = vi.fn();
    expect(
      await (
        await host.inference()
      )?.([{ role: "user", content: "Hi" }], { onText }),
    ).toEqual({ text: "completed" });
    expect(onText).toHaveBeenCalledWith({ text: "streamed" });
    expect(calls).toEqual(["user", "comments", "sample"]);
  });

  it("retains provider errors and disables incomplete optional services", async () => {
    const failure = { code: "revoked" };
    const host = detectClaudeHost({
      claude: {
        async use(name) {
          if (name === "db") throw failure;
          if (name === "comments") return { anchorFor: () => {} };
          return {};
        },
      },
    })!;
    await expect(host.database()).rejects.toBe(failure);
    expect(await host.identity()).toBeNull();
    expect(await host.inference()).toBeNull();
    expect(await host.comments()).toBeNull();
  });
});
