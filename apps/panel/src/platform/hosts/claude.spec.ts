import { describe, expect, it, vi } from "vitest";
import { createDevelopmentHost, detectClaudeHost } from "./claude";
import type {
  AgentTaskPort,
  CollectionSnapshot,
  DatabasePort,
  IdentityPort,
} from "../../ports/page-host";

describe("page host boundary", () => {
  it("detects only a supported native entry point", async () => {
    expect(detectClaudeHost({})).toBeNull();
    expect(detectClaudeHost({ claude: {} })).toBeNull();
    expect(await createDevelopmentHost({}).database()).toBeNull();
    expect(await createDevelopmentHost({}).inference()).toBeNull();
    expect(await createDevelopmentHost({}).agentTasks()).toBeNull();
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
    });

    expect(
      (await host.database())?.collection("pmFeatures").doc("one").get,
    ).toBeUndefined();
    expect((await host.identity())?.profiles).toBeUndefined();
  });

  it("validates development task services and preserves their receivers", async () => {
    const element = {} as Element;
    const service: AgentTaskPort = {
      label: "Local agent",
      description: "Records tasks locally.",
      availability() {
        expect(this).toBe(service);
        return Promise.resolve(null);
      },
      submit(request) {
        expect(this).toBe(service);
        return Promise.resolve({ id: request.id });
      },
    };
    const host = createDevelopmentHost({ agentTasks: service });
    const port = await host.agentTasks();

    expect(port?.label).toBe("Local agent");
    expect(await port?.availability()).toBeNull();
    expect(
      await port?.submit({
        id: "task-1",
        source: element,
        instruction: "Check this",
        text: "Check this",
        featureIds: ["feature-1"],
        context: {},
      }),
    ).toEqual({ id: "task-1" });

    const malformed = {
      label: "Broken agent",
      description: "Incomplete service.",
      availability: async () => ({ state: "available" as const }),
      submit: "not a function",
    } as unknown as AgentTaskPort;
    expect(
      await createDevelopmentHost({ agentTasks: malformed }).agentTasks(),
    ).toBeNull();
  });

  it("does not infer a Claude task destination for a development host", async () => {
    const comments = {
      anchorFor: async () => ({ id: "local-anchor" }),
      sendToClaude: async () => undefined,
      canSendToClaude: async () => "available",
    };

    expect(await createDevelopmentHost({ comments }).agentTasks()).toBeNull();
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

  it("retries comment discovery after a transient provider failure", async () => {
    const failure = new Error("Temporary comments failure");
    let attempts = 0;
    const comments = {
      anchorFor: async () => ({ id: "anchor" }),
      sendToClaude: async () => undefined,
      canSendToClaude: async () => "available",
    };
    const host = detectClaudeHost({
      claude: {
        async use(name: string) {
          if (name !== "comments") return null;
          attempts += 1;
          if (attempts === 1) throw failure;
          return comments;
        },
      },
    })!;

    await expect(host.comments()).rejects.toBe(failure);
    expect(await host.comments()).not.toBeNull();
    expect(attempts).toBe(2);
  });

  it("includes feature context in Claude handoffs while retaining the task ID", async () => {
    const sendToClaude = vi.fn(
      async (request: { anchor: unknown; text: string }) => {
        expect(request.anchor).toEqual({ id: "anchor" });
      },
    );
    const host = detectClaudeHost({
      claude: {
        use: async (name: string) =>
          name === "comments"
            ? {
                anchorFor: async () => ({ id: "anchor" }),
                sendToClaude,
                canSendToClaude: async () => "available",
              }
            : null,
      },
    })!;
    const port = (await host.agentTasks())!;
    const request = {
      id: "task-987",
      source: {} as Element,
      instruction: "Implement export",
      text: "Feature: Export\n\nImplement export",
      featureIds: ["f1"],
      context: {
        notes: [{ id: "n1", text: "Export should include metadata" }],
        productContext: "CSV and JSON exports must preserve feature IDs.",
      },
    };
    await expect(port.submit(request)).resolves.toEqual({ id: request.id });
    const text = sendToClaude.mock.calls[0]![0].text;
    expect(text).toContain("Implement export");
    expect(text).toContain("Export should include metadata");
    expect(text).toContain("CSV and JSON exports");
    expect(text.endsWith("Feature Map task ID: task-987")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(4000);

    await port.submit({ ...request, text: "x".repeat(3900) });
    const longText = sendToClaude.mock.calls[1]![0].text;
    expect(longText.endsWith("Feature Map task ID: task-987")).toBe(true);
    expect(longText.length).toBeLessThanOrEqual(4000);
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

  it("keeps native receivers and separates comment anchoring from task submission", async () => {
    const calls: string[] = [];
    const sourceElement = {} as Element;
    const anchor = { id: "native-anchor" };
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
        expect(element).toBe(sourceElement);
        return Promise.resolve(anchor);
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
        options: {
          onText?: (x: { text: string }) => void;
          json?: unknown;
          tools?: unknown;
          modelTier?: "default" | "complex" | "quick" | "inherit";
          signal?: AbortSignal;
        },
      ) => {
        options.onText?.({ text: "streamed" });
        return { text: "completed", json: { feature: "f1" } };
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
    const tasks = await host.agentTasks();
    expect(tasks?.label).toBe("Claude");
    expect(await tasks?.availability()).toBeNull();
    expect(
      await tasks?.submit({
        id: "task-1",
        source: sourceElement,
        instruction: "Do it",
        text: "Do it",
        featureIds: ["feature-1"],
        context: {},
      }),
    ).toEqual({ id: "task-1" });
    const onText = vi.fn();
    const messages = [{ role: "user", content: "Hi" }];
    const inferenceOptions = {
      onText,
      json: { type: "object" },
      tools: [{ name: "get_feature" }],
      modelTier: "quick" as const,
      signal: new AbortController().signal,
    };
    expect(
      await (
        await host.inference()
      )?.(messages, inferenceOptions),
    ).toEqual({ text: "completed", json: { feature: "f1" } });
    expect(onText).toHaveBeenCalledWith({ text: "streamed" });
    expect(sample).toHaveBeenCalledWith(messages, inferenceOptions);
    expect(calls).toEqual(["user", "comments", "sample"]);
  });

  it.each([
    {
      nativeStatus: "available",
      expected: null,
    },
    {
      nativeStatus: "no_session",
      expected: "No Claude session. Open Claude Code on this project.",
    },
    {
      nativeStatus: "writers_only",
      expected: "Only page editors can send tasks.",
    },
    {
      nativeStatus: "off",
      expected: "Task handoff is disabled here.",
    },
    {
      nativeStatus: "unknown_status",
      expected: "Task handoff is unavailable in this view.",
    },
  ])(
    "maps Claude availability status $nativeStatus",
    async ({ nativeStatus, expected }) => {
      const comments = {
        anchorFor: async () => null,
        sendToClaude: async () => undefined,
        canSendToClaude() {
          expect(this).toBe(comments);
          return Promise.resolve(nativeStatus);
        },
      };
      const host = detectClaudeHost({
        claude: {
          async use(name) {
            return name === "comments" ? comments : null;
          },
        },
      })!;

      expect(await (await host.agentTasks())?.availability()).toBe(expected);
    },
  );

  it.each([
    ["consent_required", "authorization_required"],
    ["claude_unavailable", "temporarily_unavailable"],
    ["forbidden", "permission_denied"],
  ])(
    "normalizes Claude submission error %s",
    async (nativeCode, expectedCode) => {
      const failure = Object.assign(new Error("Native submission failure"), {
        code: nativeCode,
      });
      const comments = {
        anchorFor: async () => ({ id: "anchor" }),
        sendToClaude() {
          expect(this).toBe(comments);
          return Promise.reject(failure);
        },
        canSendToClaude: async () => "available",
      };
      const host = detectClaudeHost({
        claude: {
          async use(name) {
            return name === "comments" ? comments : null;
          },
        },
      })!;
      const tasks = await host.agentTasks();

      await expect(
        tasks?.submit({
          id: "task-1",
          source: {} as Element,
          instruction: "Do it",
          text: "Do it",
          featureIds: ["feature-1"],
          context: {},
        }),
      ).rejects.toMatchObject({
        message: "Native submission failure",
        code: expectedCode,
        originalCode: nativeCode,
        cause: failure,
      });
    },
  );

  it("normalizes failures while creating the native comment anchor", async () => {
    const failure = Object.assign(new Error("Anchor creation failed"), {
      code: "consent_required",
    });
    const comments = {
      anchorFor: () => Promise.reject(failure),
      sendToClaude: async () => undefined,
      canSendToClaude: async () => "available",
    };
    const host = detectClaudeHost({
      claude: {
        async use(name) {
          return name === "comments" ? comments : null;
        },
      },
    })!;

    await expect(
      (await host.agentTasks())?.submit({
        id: "task-1",
        source: {} as Element,
        instruction: "Do it",
        text: "Do it",
        featureIds: ["feature-1"],
        context: {},
      }),
    ).rejects.toMatchObject({
      message: "Anchor creation failed",
      code: "authorization_required",
      cause: failure,
    });
  });

  it("passes through unknown task errors and retains incomplete optional services", async () => {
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
    expect(await host.agentTasks()).toBeNull();

    const malformedComments = {
      anchorFor: async () => null,
      sendToClaude: "not a function",
      canSendToClaude: async () => "available",
    };
    const malformedHost = detectClaudeHost({
      claude: {
        async use(name) {
          return name === "comments" ? malformedComments : null;
        },
      },
    })!;
    expect(await malformedHost.agentTasks()).toBeNull();

    const unknownFailure = Object.assign(new Error("Unknown native failure"), {
      code: "custom_failure",
    });
    const comments = {
      anchorFor: async () => ({ id: "anchor" }),
      sendToClaude: async () => Promise.reject(unknownFailure),
      canSendToClaude: async () => "available",
    };
    const taskHost = detectClaudeHost({
      claude: {
        async use(name) {
          return name === "comments" ? comments : null;
        },
      },
    })!;
    await expect(
      (await taskHost.agentTasks())?.submit({
        id: "task-1",
        source: {} as Element,
        instruction: "Do it",
        text: "Do it",
        featureIds: ["feature-1"],
        context: {},
      }),
    ).rejects.toBe(unknownFailure);
  });

  it("passes through inherited error-code properties", async () => {
    const failure = Object.assign(new Error("Unknown native failure"), {
      code: "toString",
    });
    const comments = {
      anchorFor: async () => ({ id: "anchor" }),
      sendToClaude: async () => Promise.reject(failure),
      canSendToClaude: async () => "available",
    };
    const host = detectClaudeHost({
      claude: {
        async use(name) {
          return name === "comments" ? comments : null;
        },
      },
    })!;

    await expect(
      (await host.agentTasks())?.submit({
        id: "task-1",
        source: {} as Element,
        instruction: "Do it",
        text: "Do it",
        featureIds: ["feature-1"],
        context: {},
      }),
    ).rejects.toBe(failure);
  });
});
