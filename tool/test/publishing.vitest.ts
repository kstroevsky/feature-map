import { beforeEach, expect, test, vi } from "vitest";
import type { Ctx } from "../../hooks/runtime/project";

const MAP = "https://claude.ai/artifact/map";
const hash = (value: string) => value.repeat(64);
const BUILD = {
  buildId: "b1b1b1b1b1b1b1b1",
  files: { "boards/app.json": hash("1") },
  summary: ["Changed on the design: Export"],
};

type MapState = {
  files: Record<string, string>;
  page: string;
  listError?: any;
  readError?: any;
  listGate?: {
    started: () => void;
    wait: Promise<void>;
  };
};

type SpawnOutcome = "started" | "denied" | "throw" | "empty" | "model-only";

function context(id: string, map = MAP): Ctx {
  const root = `/project-${id}`;
  const cfgDir = `${root}/feature-map`;
  return {
    root,
    mk: { config: "feature-map/config.json", map },
    cfgPath: `${cfgDir}/config.json`,
    cfgDir,
    cfg: { out: "dist" },
    tool: `${root}/tools/feature-bind/bind.mjs`,
    pullDir: `${cfgDir}/.pull`,
    canvases: [],
  } as Ctx;
}

function world(contexts: Ctx[]) {
  const files = new Map<string, string>();
  const maps = new Map<string, MapState>();
  const spawns: any[] = [];
  const prompts: string[] = [];
  const statuses: string[] = [];
  const outcomes: SpawnOutcome[] = [];

  for (const c of contexts) {
    files.set(`${c.cfgDir}/dist/build.json`, JSON.stringify(BUILD));
    maps.set(c.mk.map!, {
      files: {
        "boards/app.json": hash("2"),
        "index.html": hash("9"),
      },
      page: "<html>old build</html>",
    });
  }

  const $ = {
    fs: {
      exists: async (path: string) => files.has(path),
      read: async (path: string) => {
        if (!files.has(path)) throw new Error(`missing file ${path}`);
        return files.get(path)!;
      },
      write: async (path: string, value: string) => {
        files.set(path, value);
      },
      remove: async (path: string) => {
        files.delete(path);
      },
    },
    clock: {
      now: async () => 1_800_000_000_000,
      after: (_delay: number, callback: () => void) => callback(),
    },
    tool: {
      call: async (request: any) => {
        const state = maps.get(String(request.url));
        if (!state) throw new Error(`unknown map ${request.url}`);
        if (request.action === "list") {
          if (state.listGate) {
            state.listGate.started();
            await state.listGate.wait;
          }
          if (state.listError) return state.listError;
          return {
            result: {
              file_list: {
                ver: "v1",
                files: Object.entries(state.files).map(([path, sha256]) => ({
                  path,
                  sha256,
                })),
              },
            },
          };
        }
        if (request.action === "read" && request.path === "index.html") {
          if (state.readError) return state.readError;
          const path = `${request.out_dir}/index.html`;
          files.set(path, state.page);
          return {
            result: {
              file_read: { saved_to: path, sha256: hash("9") },
            },
          };
        }
        throw new Error(
          `unexpected Artifact request ${JSON.stringify(request)}`,
        );
      },
    },
    agent: {
      spawn: async (request: any) => {
        spawns.push(request);
        const outcome = outcomes.shift() || "started";
        if (outcome === "throw") throw new Error("agent host timed out");
        if (outcome === "denied") return { deny: "agent spawning is disabled" };
        if (outcome === "empty") return {};
        if (outcome === "model-only") return { model: "inherit" };
        return { agentId: `agent-${spawns.length}` };
      },
    },
    prompt: {
      submit: async (request: { text: string }) => {
        prompts.push(request.text);
        return { text: request.text };
      },
    },
    ui: { status: (message: string) => statuses.push(message) },
  };

  return {
    $,
    files,
    maps,
    spawns,
    prompts,
    statuses,
    outcomes,
    publishSuccess(c: Ctx) {
      const state = maps.get(c.mk.map!)!;
      state.files["boards/app.json"] = hash("1");
      state.page = `<html>"buildId":"${BUILD.buildId}"</html>`;
    },
  };
}

beforeEach(() => {
  vi.resetModules();
});

test("verification access failures block publication until an explicit retry", async () => {
  const c = context("access");
  const w = world([c]);
  w.maps.get(MAP)!.readError = { deny: "read permission denied" };
  const { ensurePublished } = await import("../../hooks/runtime/publishing");

  const first = await ensurePublished(w.$, c);
  expect(first).toContain("Publishing is paused");
  expect(w.spawns).toHaveLength(0);
  expect(w.prompts).toHaveLength(1);
  expect(w.prompts[0]).toContain("destination could not be verified");

  w.maps.get(MAP)!.readError = undefined;
  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(0);

  await ensurePublished(w.$, c, true);
  expect(w.spawns).toHaveLength(1);
});

test("a confirmed content mismatch gets one automatic retry, then stays blocked", async () => {
  const c = context("retry");
  const w = world([c]);
  const agents = await import("../../hooks/runtime/agents");
  const { confirmPublish, ensurePublished } = await import(
    "../../hooks/runtime/publishing"
  );

  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(1);
  expect(String(w.spawns[0].prompt)).toContain('path: "index.html"');

  expect(
    agents.takeAgentReport(
      { agentId: "agent-1", subagentType: "feature-map:publisher" },
      c,
    )?.tier,
  ).toBe("publisher");
  await confirmPublish(w.$, c, () => {}, "publisher");
  expect(w.spawns).toHaveLength(2);

  agents.takeAgentReport(
    { agentId: "agent-2", subagentType: "feature-map:publisher" },
    c,
  );
  await confirmPublish(w.$, c, () => {}, "publisher");
  expect(w.spawns).toHaveLength(2);
  expect(w.prompts.at(-1)).toContain("could not be confirmed");

  const state = JSON.parse(w.files.get(`${c.pullDir}/publish-blocked.json`)!);
  expect(state.status).toBe("blocked");
  expect(state.attempts).toBe(2);

  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(2);
  await ensurePublished(w.$, c, true);
  expect(w.spawns).toHaveLength(3);
});

test("an uncertain agent spawn is persisted and cannot trigger scheduled duplicates", async () => {
  const c = context("uncertain");
  const w = world([c]);
  w.outcomes.push("throw", "started");
  const { ensurePublished } = await import("../../hooks/runtime/publishing");

  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(1);
  expect(w.prompts[0]).toContain("spawn outcome");
  expect(
    JSON.parse(w.files.get(`${c.pullDir}/publish-blocked.json`)!).status,
  ).toBe("uncertain");

  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(1);

  await ensurePublished(w.$, c, true);
  expect(w.spawns).toHaveLength(2);
});

test("a held map is not published when a person gives up on a publisher that may not have started", async () => {
  const c = { ...context("held"), own: true } as Ctx;
  const w = world([c]);
  w.outcomes.push("throw", "started");
  const map = {
    ...{ kind: "own", root: c.root, dir: c.cfgDir, config: c.cfgPath },
    ...{ unsure: "", notes: [], build: "current", hold: "", edits: "" },
    tool: { file: c.tool, version: "1", known: true, trusted: false },
  };
  w.files.set(`${c.root}/.git`, "");
  Object.assign(w.$, {
    session: { root: async () => c.root },
    plugin: { root: "/plugin" },
    process: {
      run: async () => ({
        exitCode: 0,
        stdout: JSON.stringify(map),
        stderr: "",
      }),
    },
  });
  const { ensurePublished } = await import("../../hooks/runtime/publishing");

  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(1);
  map.hold = "import.app.ref names no branch";
  expect(await ensurePublished(w.$, c, true)).toContain(
    "Not published: import.app.ref",
  );
  expect(w.spawns).toHaveLength(1);
  // Not held any more: the same call publishes.
  map.hold = "";
  await ensurePublished(w.$, c, true);
  expect(w.spawns).toHaveLength(2);
});

test("an explicit spawn denial falls back to the main session and that publication can be verified", async () => {
  const c = context("fallback");
  const w = world([c]);
  w.outcomes.push("denied");
  const { confirmPublish, ensurePublished } = await import(
    "../../hooks/runtime/publishing"
  );

  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(1);
  expect(w.prompts[0]).toContain('Artifact(action: "read"');
  expect(w.prompts[0]).toContain("Do not pass capabilities or force");

  w.publishSuccess(c);
  await confirmPublish(w.$, c, () => {}, "main");

  expect(w.files.has(`${c.pullDir}/publish-blocked.json`)).toBe(false);
  expect(JSON.parse(w.files.get(`${c.pullDir}/published.json`)!).buildId).toBe(
    BUILD.buildId,
  );
});

test("same-map checks are serialized while different projects can publish concurrently", async () => {
  const first = context("parallel-a", "https://claude.ai/artifact/map-a");
  const second = context("parallel-b", "https://claude.ai/artifact/map-b");
  const w = world([first, second]);
  let releaseFirst!: () => void;
  let releaseSecond!: () => void;
  let startFirst!: () => void;
  let startSecond!: () => void;
  const firstStarted = new Promise<void>((resolve) => (startFirst = resolve));
  const secondStarted = new Promise<void>((resolve) => (startSecond = resolve));
  const firstGate = new Promise<void>((resolve) => (releaseFirst = resolve));
  const secondGate = new Promise<void>((resolve) => (releaseSecond = resolve));
  w.maps.get(first.mk.map!)!.listGate = {
    started: startFirst,
    wait: firstGate,
  };
  w.maps.get(second.mk.map!)!.listGate = {
    started: startSecond,
    wait: secondGate,
  };
  const { ensurePublished } = await import("../../hooks/runtime/publishing");

  const firstRun = ensurePublished(w.$, first);
  await firstStarted;
  const sameMapRun = ensurePublished(w.$, first);
  const secondRun = ensurePublished(w.$, second);
  await secondStarted;

  releaseFirst();
  releaseSecond();
  await Promise.all([firstRun, sameMapRun, secondRun]);

  expect(w.spawns).toHaveLength(2);
  expect(w.files.has(`${first.pullDir}/publish-blocked.json`)).toBe(true);
  expect(w.files.has(`${second.pullDir}/publish-blocked.json`)).toBe(true);
});

test("a verified map is checked again after another publisher changes its content", async () => {
  const c = context("external-edit");
  const w = world([c]);
  const agents = await import("../../hooks/runtime/agents");
  const { confirmPublish, ensurePublished } = await import(
    "../../hooks/runtime/publishing"
  );

  await ensurePublished(w.$, c);
  w.publishSuccess(c);
  agents.takeAgentReport({ agentId: "agent-1" }, c);
  await confirmPublish(w.$, c, () => {}, "publisher");
  expect(w.files.has(`${c.pullDir}/published.json`)).toBe(true);

  w.maps.get(MAP)!.page = "<html>external edit</html>";
  w.maps.get(MAP)!.files["boards/app.json"] = hash("3");
  await ensurePublished(w.$, c);

  expect(w.spawns).toHaveLength(2);
});

test("a blocked older build does not suppress publishing the next build", async () => {
  const c = context("new-build");
  const w = world([c]);
  const { ensurePublished } = await import("../../hooks/runtime/publishing");
  w.outcomes.push("denied");
  await ensurePublished(w.$, c);

  const nextBuild = { ...BUILD, buildId: "c2c2c2c2c2c2c2c2" };
  w.files.set(`${c.cfgDir}/dist/build.json`, JSON.stringify(nextBuild));
  await ensurePublished(w.$, c);

  expect(w.spawns).toHaveLength(2);
  const block = JSON.parse(w.files.get(`${c.pullDir}/publish-blocked.json`)!);
  expect(block.buildId).toBe(nextBuild.buildId);
  expect(block.status).toBe("pending");
  expect(block.attempts).toBe(1);
});

test("a spawn acknowledgement without an ID or confirmed status remains uncertain", async () => {
  const c = context("empty-agent-result");
  const w = world([c]);
  w.outcomes.push("empty");
  const { ensurePublished } = await import("../../hooks/runtime/publishing");

  await ensurePublished(w.$, c);
  const block = JSON.parse(w.files.get(`${c.pullDir}/publish-blocked.json`)!);
  expect(block.status).toBe("uncertain");
  await ensurePublished(w.$, c);
  expect(w.spawns).toHaveLength(1);
});

test("the Claude host's model-only spawn acknowledgement keeps report correlation", async () => {
  const c = context("model-only");
  const w = world([c]);
  w.outcomes.push("model-only");
  const { ensurePublished } = await import("../../hooks/runtime/publishing");
  const { takeAgentReport, hasActiveAgent } = await import(
    "../../hooks/runtime/agents"
  );

  await ensurePublished(w.$, c);
  expect(hasActiveAgent(c, "publisher")).toBe(true);
  expect(
    takeAgentReport(
      { agentId: "host-generated-id", subagentType: "feature-map:publisher" },
      c,
    )?.tier,
  ).toBe("publisher");
  expect(hasActiveAgent(c, "publisher")).toBe(false);
});

test("a main-session publish counts toward the bounded retry limit", async () => {
  const c = context("main-session-retry");
  const w = world([c]);
  const agents = await import("../../hooks/runtime/agents");
  const { confirmPublish } = await import("../../hooks/runtime/publishing");

  await confirmPublish(w.$, c, () => {}, "main");
  expect(w.spawns).toHaveLength(1);
  expect(
    JSON.parse(w.files.get(`${c.pullDir}/publish-blocked.json`)!).attempts,
  ).toBe(2);

  agents.takeAgentReport({ agentId: "agent-1" }, c);
  await confirmPublish(w.$, c, () => {}, "publisher");
  expect(w.spawns).toHaveLength(1);
  expect(w.prompts.at(-1)).toContain("could not be confirmed");
});

test("agent reports retain originating project ownership and ignore duplicate IDs", async () => {
  const first = context("ownership-a", "https://claude.ai/artifact/map-a");
  const second = context("ownership-b", "https://claude.ai/artifact/map-b");
  const w = world([first, second]);
  const { spawnAgent, takeAgentReport } = await import(
    "../../hooks/runtime/agents"
  );

  await spawnAgent(w.$, first, "publisher", "first map");
  w.outcomes.push("empty");
  await spawnAgent(w.$, first, "publisher", "second attempt");

  const report = takeAgentReport({ agentId: "agent-1" }, second);
  expect(report?.context).toBe(first);
  expect(takeAgentReport({ agentId: "agent-1" }, first)).toBeNull();
  expect(
    takeAgentReport(
      { agentId: "agent-external", subagentType: "feature-map:publisher" },
      first,
    )?.context,
  ).toBe(first);
});

test("a build that only records a newer sync needs no publish when the map shows its content", async () => {
  const c = context("same-content");
  const w = world([c]);
  const SAME = {
    ...BUILD,
    buildId: "b2b2b2b2b2b2b2b2",
    contentId: "c0c0c0c0c0c0c0c0",
  };
  w.files.set(`${c.cfgDir}/dist/build.json`, JSON.stringify(SAME));
  const state = w.maps.get(c.mk.map!)!;
  state.files["boards/app.json"] = hash("1");
  state.page = `<html>"buildId":"${BUILD.buildId}","contentId":"${SAME.contentId}"</html>`;
  const { alreadyShown, ensurePublished } = await import(
    "../../hooks/runtime/publishing"
  );

  // Nothing recorded as published with this content yet: the map is not taken as in step.
  expect(await alreadyShown(w.$, c)).toBe(false);
  w.files.set(
    `${c.pullDir}/published.json`,
    JSON.stringify({
      buildId: BUILD.buildId,
      contentId: SAME.contentId,
      mapUrl: MAP,
    }),
  );
  expect(await alreadyShown(w.$, c)).toBe(true);
  expect(JSON.parse(w.files.get(`${c.pullDir}/published.json`)!)).toMatchObject(
    {
      buildId: SAME.buildId,
      contentId: SAME.contentId,
    },
  );
  expect(await ensurePublished(w.$, c)).toBe("");
  expect(w.spawns).toHaveLength(0);

  // Someone changed a file on the map since: it no longer shows this content.
  state.files["boards/app.json"] = hash("3");
  expect(await alreadyShown(w.$, c)).toBe(false);
  w.files.set(
    `${c.pullDir}/published.json`,
    JSON.stringify({
      buildId: BUILD.buildId,
      contentId: "d1d1d1d1d1d1d1d1",
      mapUrl: MAP,
    }),
  );
  state.files["boards/app.json"] = hash("1");
  expect(await alreadyShown(w.$, c)).toBe(false);
});
