import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { createServer } from "vite";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { findChrome, launch } from "../cdp.mjs";

const chrome = findChrome();
const modes = ["offline", "read-only", "concurrent-modification", "sample"];

async function until(read, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

function pageState(page) {
  return page.eval(`(() => {
    const panel = window.FeatureMapPanel;
    return {
      hostMode: window.__featureMapDevHost?.mode ?? null,
      userId: panel?.pm?.uid ?? null,
      connected: Boolean(panel?.pm?.db),
      hostAvailable: typeof window.FMHost?.detect === "function",
      injectedWithoutGlobal: window.claude === undefined,
      canWrite: panel?.pm?.canWrite,
      comments: Boolean(panel?.pm?.comments),
      commentComposer: typeof panel?.pm?.comments?.openComposer === "function",
      agentTasks: Boolean(panel?.pm?.agentTasks),
      agentTaskLabel: panel?.pm?.agentTasks?.label ?? null,
      inference: Boolean(panel?.pm?.sample),
      loaded: Object.keys(panel?.pm?.loaded || {}).length,
      taskCollectionLoaded: Boolean(panel?.pm?.loaded?.task),
      collectionCount: window.FMState?.PM_COLLECTION_KINDS?.length ?? 0,
      sync: document.getElementById("sync")?.dataset.s,
      rendered: document.body.textContent.includes("Edit profile")
        || document.body.textContent.includes("Explore feature map")
    };
  })()`);
}

test(
  "served development fixtures connect the real panel to the simulated host",
  { skip: !chrome, timeout: 90000 },
  async () => {
    const page = await launch(chrome);
    const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
    const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;

    try {
      for (const mode of modes) {
        const fixture = developmentFixture(mode);
        let server;
        try {
          process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
          if (fixture.hostMode)
            process.env.FEATURE_MAP_DEV_HOST_MODE = fixture.hostMode;
          else delete process.env.FEATURE_MAP_DEV_HOST_MODE;
          server = await createServer({
            configFile: path.resolve("apps/panel/vite.config.ts"),
            logLevel: "silent",
            server: { host: "127.0.0.1", port: 0 },
          });
          await server.listen();
          const port = server.httpServer.address().port;
          await page.goto(`http://127.0.0.1:${port}/legacy/index.html#table`);
          page.errors.length = 0;

          const expectedSync = {
            offline: "stale",
            "read-only": "readonly",
            "concurrent-modification": "live",
            sample: "local",
          }[mode];
          const state = await until(async () => {
            const current = await pageState(page);
            return current.sync === expectedSync && current.rendered
              ? current
              : null;
          });
          assert.ok(state, `${mode} panel never reached ${expectedSync}`);
          assert.equal(state.hostMode, fixture.hostMode, mode);
          assert.equal(state.hostAvailable, true, mode);
          assert.equal(state.injectedWithoutGlobal, true, mode);
          assert.equal(state.connected, Boolean(fixture.hostMode), mode);

          if (mode === "sample") {
            assert.deepEqual(page.errors, [], "ordinary preview page errors");
            continue;
          }
          assert.equal(state.userId, "dev-user", mode);
          assert.equal(state.canWrite, mode !== "read-only", mode);
          assert.equal(state.comments, true, mode);
          assert.equal(state.commentComposer, true, mode);
          assert.equal(state.agentTasks, true, mode);
          assert.equal(state.agentTaskLabel, "the local task log", mode);
          assert.equal(state.inference, true, mode);
          assert.equal(
            state.loaded,
            mode === "offline" ? 0 : state.collectionCount,
            mode,
          );
          assert.equal(
            state.taskCollectionLoaded,
            mode !== "offline",
            `${mode} loads pmTasks collection`,
          );

          if (mode === "concurrent-modification") {
            const task = await page.eval(`(async () => {
              const panel = window.FeatureMapPanel;
              const result = await panel.pm.agentTasks.submit({
                id: "dev-smoke-task",
                source: document.body,
                instruction: "Verify the local task handoff",
                text: "Verify the local task handoff",
                featureIds: ["profile-edit"],
                context: { feature: { id: "profile-edit", name: "Edit profile" } }
              });
              return {
                result,
                recorded: window.__featureMapDevHost.sentTasks.length,
                recordedTask: window.__featureMapDevHost.sentTasks[0],
                comments: window.__featureMapDevHost.sentComments.length
              };
            })()`);
            assert.equal(task.recorded, 1);
            assert.equal(task.comments, 1);
            assert.deepEqual(task.result, { id: "dev-smoke-task" });
            assert.equal(task.recordedTask.id, "dev-smoke-task");
            assert.equal(task.recordedTask.status, "submitted");
            assert.equal(
              task.recordedTask.text,
              "Verify the local task handoff",
            );
            assert.equal(task.recordedTask.anchor.kind, "local-preview-anchor");

            await page.eval(`(() => {
              document.querySelector('tr.fr[data-id="profile-edit"] .fname')?.click();
            })()`);
            assert.ok(
              await until(() =>
                page.eval(
                  '!!document.querySelector("#drawer [data-fkey=\\"dt:work\\"]")',
                ),
              ),
              "opening Edit profile exposes the Workspace tab in dev host preview",
            );
            await page.eval(`(() => {
              document.querySelector('#drawer [data-fkey="dt:work"]').click();
            })()`);
            assert.ok(
              await until(() =>
                page.eval(
                  '!!document.querySelector(\'#drawer section[aria-labelledby="ws-hand"] [data-fkey="ws-send"]:not(:disabled)\')',
                ),
              ),
              "local task log handoff is enabled in concurrent-modification mode",
            );
            await page.eval(`(() => {
              const input = document.querySelector('[data-fkey="ws:hand:profile-edit"]');
              const setter = Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                "value",
              ).set;
              setter.call(input, "Persist a local dev host task");
              input.dispatchEvent(new Event("input", { bubbles: true }));
              document.querySelector('[data-fkey="ws-send"]').click();
            })()`);
            const persistedTask = await until(() =>
              page.eval(`(() => {
                const tasks = Object.values(window.__featureMapDevHost.documents.pmTasks || {});
                const saved = tasks.find((entry) => entry.instruction === "Persist a local dev host task");
                if (!saved || saved.status !== "accepted") return null;
                return {
                  id: saved.id,
                  status: saved.status,
                  assignee: saved.assignee,
                  sentIds: window.__featureMapDevHost.sentTasks.map((entry) => entry.id),
                };
              })()`),
            );
            assert.ok(
              persistedTask,
              "UI task handoff persists an accepted pmTasks record through the dev host",
            );
            assert.equal(persistedTask.assignee, "the local task log");
            assert.ok(
              persistedTask.sentIds.includes(persistedTask.id),
              "mock-host preserves the controller-generated task ID",
            );
            await page.eval(
              'document.querySelector("#drawer [data-fkey=\\"dr-close\\"]")?.click()',
            );

            await page.eval(`window.__featureMapDevHost.push("pmFeatures", {
              "profile-edit": {
                priority: "should", by: "teammate",
                at: "2025-01-01T00:00:00.000Z", operationId: "teammate-1"
              }
            })`);
            assert.ok(
              await until(() =>
                page.eval(
                  `window.FeatureMapPanel.pm.feat["profile-edit"]?.by === "teammate" && document.querySelector('select[aria-label="Priority for Edit profile"]')?.value === "should"`,
                ),
              ),
              "remote change reaches the rendered priority control",
            );
            await page.eval(`(() => {
              const control = document.querySelector('select[aria-label="Priority for Edit profile"]');
              control.value = "must";
              control.dispatchEvent(new Event("change", { bubbles: true }));
            })()`);
            assert.ok(
              await until(() =>
                page.eval(`
              window.FeatureMapPanel.pm.feat["profile-edit"]?.priority === "must"
              && window.__featureMapDevHost.writes.some(write =>
                write.kind === "update" && write.name === "pmFeatures"
                && write.id === "profile-edit" && write.value.priority === "must")
            `),
              ),
              "user's priority change reaches the panel and host",
            );
          }
          assert.deepEqual(page.errors, [], `${mode} page errors`);
          page.errors.length = 0;
        } finally {
          if (server) await server.close();
          fixture.dispose();
        }
      }
    } finally {
      if (originalConfig === undefined)
        delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
      if (originalMode === undefined)
        delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
      await page.close();
    }
  },
);

test(
  "a late detected host cannot replace the injected preview host",
  { skip: !chrome, timeout: 30000 },
  async () => {
    const fixture = developmentFixture("concurrent-modification");
    const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
    const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;
    const page = await launch(chrome);
    let server;

    try {
      process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
      process.env.FEATURE_MAP_DEV_HOST_MODE = fixture.hostMode;
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => {
          let resolveDatabase;
          const pendingDatabase = new Promise((resolve) => { resolveDatabase = resolve; });
          window.__nativeDatabase = {
            collection() {
              return {
                onSnapshot() { return () => {}; },
                doc() { return { set: async () => {}, delete: async () => {} }; },
              };
            },
          };
          window.__releaseNativeDatabase = () => resolveDatabase(window.__nativeDatabase);
          window.claude = {
            use(name) {
              if (name === "db") return pendingDatabase;
              if (name === "user") return Promise.resolve({
                id: async () => "native-user",
                can: async () => true,
                isOwner: async () => true,
                canEdit: async () => true,
              });
              return Promise.resolve(null);
            },
          };
        })();`,
      });
      server = await createServer({
        configFile: path.resolve("apps/panel/vite.config.ts"),
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const port = server.httpServer.address().port;
      await page.goto(`http://127.0.0.1:${port}/legacy/index.html#table`);

      assert.ok(
        await until(() =>
          page.eval(`window.FeatureMapPanel?.pm?.uid === "dev-user"
          && Boolean(window.FeatureMapPanel.pm.db)`),
        ),
        "the injected host connects while native database acquisition is pending",
      );
      await page.eval(`(() => {
        window.__injectedDatabase = window.FeatureMapPanel.pm.db;
        window.__releaseNativeDatabase();
      })()`);
      await page.eval("new Promise((resolve) => setTimeout(resolve, 150))");

      assert.equal(
        await page.eval("window.FeatureMapPanel.pm.uid"),
        "dev-user",
      );
      assert.equal(
        await page.eval(
          "window.FeatureMapPanel.pm.db === window.__injectedDatabase",
        ),
        true,
      );
      assert.deepEqual(page.errors, []);
    } finally {
      if (server) await server.close();
      await page.close();
      fixture.dispose();
      if (originalConfig === undefined)
        delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
      if (originalMode === undefined)
        delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
    }
  },
);

test(
  "replacing a host drains writes, clears old state, and releases subscriptions",
  { skip: !chrome, timeout: 30000 },
  async () => {
    const fixture = developmentFixture("sample");
    const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
    const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;
    const page = await launch(chrome);
    let server;

    try {
      process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
      delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => {
          const nativeSetTimeout = window.setTimeout.bind(window);
          window.__connectionTimeoutCallbacks = [];
          window.setTimeout = (callback, delay, ...args) => {
            if (delay === 10000) {
              window.__connectionTimeoutCallbacks.push(() => callback(...args));
              return nativeSetTimeout(() => {}, 60000);
            }
            return nativeSetTimeout(callback, delay, ...args);
          };
          let subscribed = 0;
          let unsubscribed = 0;
          let writeStarted = 0;
          const writeResolvers = [];
          const subscriptions = [];
          const database = {
            collection(name) {
              return {
                onSnapshot(next) {
                  subscribed += 1;
                  subscriptions.push({ name, next });
                  return () => { unsubscribed += 1; };
                },
                doc() {
                  return {
                    set() {
                      writeStarted += 1;
                      return new Promise((resolve) => writeResolvers.push(resolve));
                    },
                    delete: async () => {},
                  };
                },
              };
            },
          };
          const user = {
            id: async () => "native-user",
            can: async () => true,
            isOwner: async () => true,
            canEdit: async () => true,
            profiles: async () => ({ "native-user": { name: "Native User" } }),
          };
          window.__nativeHostCounts = () => ({ subscribed, unsubscribed, writeStarted });
          window.__emitNativeSnapshots = () => {
            subscriptions.forEach(({ name, next }) => {
              const docs = name === "pmFeatures"
                ? [{ id: "native-feature", exists: true, data: () => ({ title: "Native feature", by: "native-user" }) }]
                : [];
              next({ docs, metadata: { fromCache: false, hasPendingWrites: false } });
            });
          };
          window.__resolveNativeWrite = (index) => writeResolvers[index]();
          window.claude = {
            use(name) {
              if (name === "db") return Promise.resolve(database);
              if (name === "user") return Promise.resolve(user);
              return Promise.resolve(null);
            },
          };
        })();`,
      });
      server = await createServer({
        configFile: path.resolve("apps/panel/vite.config.ts"),
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const port = server.httpServer.address().port;
      await page.goto(`http://127.0.0.1:${port}/legacy/index.html#table`);

      assert.ok(
        await until(() =>
          page.eval(`window.FeatureMapPanel?.pm?.uid === "native-user"
            && window.__nativeHostCounts?.().subscribed === window.FMState.PM_COLLECTION_KINDS.length`),
        ),
        "the native host establishes its collection subscriptions",
      );

      await page.eval("window.__emitNativeSnapshots()");
      assert.ok(
        await until(() =>
          page.eval(`Object.keys(window.FeatureMapPanel.pm.loaded).length === window.FMState.PM_COLLECTION_KINDS.length
            && window.FeatureMapPanel.pm.feat["native-feature"]?.title === "Native feature"
            && window.FeatureMapPanel.pm.names["native-user"] === "Native User"`),
        ),
        "the native host loads records and profile metadata",
      );

      await page.eval(`window.FeatureMapPanel.writeForTest(
        "feat", "native-feature", { note: "pending old-host write" }, false,
      )`);
      await page.eval(`window.FeatureMapPanel.writeForTest(
        "feat", "native-feature", { rationale: "queued old-host write" }, false,
      )`);
      assert.ok(
        await until(() =>
          page.eval(`window.__nativeHostCounts().writeStarted === 1
            && window.FeatureMapPanel.pm.pending === 2`),
        ),
        "the old host has one in-flight write and one queued write before replacement",
      );

      await page.eval(`(() => {
        const db = {
          collection() {
            return {
              onSnapshot() { window.__replacementSubscriptions += 1; return () => {}; },
              doc() { return { set: async () => {}, delete: async () => {} }; },
            };
          },
        };
        window.__replacementSubscriptions = 0;
        window.__replacementConnected = false;
        window.FeatureMapPanel.connectWith(db, {
          id: async () => "dev-user",
          can: async () => true,
          isOwner: async () => true,
          canEdit: async () => true,
        }).then(() => { window.__replacementConnected = true; });
      })()`);

      assert.ok(
        await until(() =>
          page.eval(`window.FeatureMapPanel.pm.db === null
            && window.FeatureMapPanel.pm.canWrite === false
            && window.FeatureMapPanel.pm.pending === 2`),
        ),
        "the old connection is disabled while its write settles",
      );
      assert.equal(
        await page.eval("window.__replacementSubscriptions"),
        0,
        "the replacement host waits for the old write",
      );
      assert.equal(
        await page.eval(
          'window.FeatureMapPanel.pm.feat["native-feature"]?.title',
        ),
        "Native feature",
        "the previous snapshot remains available until the write settles",
      );

      await page.eval("window.__resolveNativeWrite(0)");

      assert.ok(
        await until(() =>
          page.eval(`window.__nativeHostCounts().writeStarted === 2
            && window.FeatureMapPanel.pm.pending === 1`),
        ),
        "the queued old-host write is allowed to start and finish its own request",
      );
      assert.equal(
        await page.eval("window.__replacementSubscriptions"),
        0,
        "the replacement host continues waiting for the queued write",
      );

      await page.eval("window.__resolveNativeWrite(1)");

      assert.ok(
        await until(() =>
          page.eval(`window.__replacementConnected
            && window.FeatureMapPanel?.pm?.uid === "dev-user"
            && window.FeatureMapPanel.pm.pending === 0`),
        ),
        "the replacement host connects after the old write settles",
      );
      assert.deepEqual(
        await page.eval(`({
          features: window.FeatureMapPanel.pm.feat,
          loaded: window.FeatureMapPanel.pm.loaded,
          names: window.FeatureMapPanel.pm.names,
        })`),
        { features: {}, loaded: {}, names: {} },
        "records, load flags, and profile names do not leak across hosts",
      );
      const expectedCollectionCount = await page.eval(
        "window.FMState.PM_COLLECTION_KINDS.length",
      );
      assert.equal(
        await page.eval("window.__replacementSubscriptions"),
        expectedCollectionCount,
        "the replacement host establishes its own collection subscriptions",
      );
      assert.deepEqual(await page.eval("window.__nativeHostCounts()"), {
        subscribed: expectedCollectionCount,
        unsubscribed: expectedCollectionCount,
        writeStarted: 2,
      });
      assert.equal(
        await page.eval("document.getElementById('sync')?.dataset.s"),
        "connecting",
        "the replacement host remains in its initial loading state",
      );
      await page.eval("window.__connectionTimeoutCallbacks[0]()");
      assert.equal(
        await page.eval("document.getElementById('sync')?.dataset.s"),
        "connecting",
        "an obsolete host timeout cannot change the replacement sync state",
      );
      assert.deepEqual(page.errors, []);
    } finally {
      if (server) await server.close();
      await page.close();
      fixture.dispose();
      if (originalConfig === undefined)
        delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
      if (originalMode === undefined)
        delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
    }
  },
);

test(
  "host bootstrap failures settle into safe sync states",
  { skip: !chrome, timeout: 30000 },
  async () => {
    const fixture = developmentFixture("sample");
    const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
    const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;
    const page = await launch(chrome);
    let server;

    try {
      process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
      delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => {
          const nativeSetTimeout = window.setTimeout.bind(window);
          window.setTimeout = (callback, delay, ...args) =>
            nativeSetTimeout(callback, delay === 10000 ? 75 : delay, ...args);
          Object.defineProperty(window, "claude", {
          configurable: true,
          get() {
            const failure = new URL(location.href).searchParams.get("hostFailure");
            const permissionCases = {
              "permission-owner": { can: true, isOwner: true, canEdit: false },
              "permission-editor": { can: true, isOwner: false, canEdit: true },
              "permission-no-role": { can: true, isOwner: false, canEdit: false },
              "permission-null-editor": { can: null, isOwner: false, canEdit: true },
              "permission-null-owner": { can: null, isOwner: true, canEdit: false },
              "permission-null-viewer": { can: null, isOwner: false, canEdit: false },
              "permission-false-editor": { can: false, isOwner: false, canEdit: true },
              "permission-error-editor": { canError: true, isOwner: false, canEdit: true },
              "permission-missing-can": { missingCan: true, isOwner: true, canEdit: true },
            };
            const permission = permissionCases[failure];
            if (failure === "detect") throw new Error("host detection failed");
            return {
              use(name) {
                if ((permission || failure === "optional-failures") && name === "db")
                  return Promise.resolve({
                    collection() {
                      const snapshot = {
                        docs: [],
                        metadata: {
                          fromCache: false,
                          hasPendingWrites: false,
                        },
                      };
                      return {
                        get: async () => snapshot,
                        onSnapshot(next) {
                          next(snapshot);
                          return () => {};
                        },
                        doc() {
                          return { set: async () => {}, delete: async () => {} };
                        },
                      };
                    },
                  });
                if (permission && name === "user")
                  return Promise.resolve({
                    id: async () => "permission-user",
                    ...(permission.missingCan
                      ? {}
                      : {
                          can: async () => {
                            if (permission.canError) {
                              throw new Error("permission lookup failed");
                            }
                            return permission.can;
                          },
                        }),
                    isOwner: async () => permission.isOwner,
                    canEdit: async () => permission.canEdit,
                  });
                if (failure === "optional-failures" && name === "user")
                  return Promise.resolve({
                    id: async () => "optional-failure-user",
                    can: async () => true,
                    isOwner: async () => true,
                  });
                if (
                  failure === "optional-failures" &&
                  (name === "sample" || name === "comments")
                ) {
                  return Promise.reject(
                    new Error(name + " service unavailable"),
                  );
                }
                if (failure === "missing-profiles" && name === "db")
                  return Promise.resolve({
                    collection(collectionName) {
                      return {
                        onSnapshot(next) {
                          next({
                            docs: collectionName === "pmFeatures"
                              ? [{
                                  id: "profileless",
                                  exists: true,
                                  data: () => ({
                                    title: "Profileless feature",
                                    by: "profileless-user",
                                  }),
                                }]
                              : [],
                            metadata: {
                              fromCache: false,
                              hasPendingWrites: false,
                            },
                          });
                          return () => {};
                        },
                        doc() {
                          return { set: async () => {}, delete: async () => {} };
                        },
                      };
                    },
                  });
                if (failure === "missing-profiles" && name === "user")
                  return Promise.resolve({
                    id: async () => "profileless-user",
                    can: async () => true,
                    isOwner: async () => true,
                  });
                if (failure === "service" && name === "db")
                  return Promise.reject(new Error("database service unavailable"));
                if (failure === "missing" && name === "db")
                  return Promise.resolve(null);
                if (failure === "database-pending" && name === "db")
                  return new Promise(() => {});
                if (failure === "database" && name === "db")
                  return Promise.resolve({ collection: () => ({}) });
                if (name === "sample")
                  return Promise.resolve(async () => ({ text: "optional sample" }));
                if (name === "comments")
                  return Promise.resolve({
                    anchorFor: async () => null,
                    sendToClaude: async () => {},
                    canSendToClaude: async () => "available",
                  });
                return Promise.resolve(null);
              },
            };
          },
          });
        })();`,
      });
      server = await createServer({
        configFile: path.resolve("apps/panel/vite.config.ts"),
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const port = server.httpServer.address().port;

      for (const [failure, expectedSync] of [
        ["detect", "local"],
        ["service", "local"],
        ["missing", "local"],
        ["missing-profiles", "live"],
        ["optional-failures", "live"],
        ["permission-owner", "live"],
        ["permission-editor", "live"],
        ["permission-no-role", "readonly"],
        ["permission-null-editor", "live"],
        ["permission-null-owner", "readonly"],
        ["permission-null-viewer", "readonly"],
        ["permission-false-editor", "readonly"],
        ["permission-error-editor", "readonly"],
        ["permission-missing-can", "readonly"],
        ["database-pending", "stale"],
        ["database", "stale"],
      ]) {
        page.errors.length = 0;
        await page.goto(
          `http://127.0.0.1:${port}/legacy/index.html?hostFailure=${failure}#table`,
        );
        assert.ok(
          await until(() =>
            page.eval(`document.getElementById("sync")?.dataset.s === "${expectedSync}"
              && window.FeatureMapPanel?.state?.rendered`),
          ),
          `${failure} failure should settle into ${expectedSync} mode`,
        );
        if (failure !== "detect" && failure !== "optional-failures") {
          assert.ok(
            await until(() =>
              page.eval(`typeof window.FeatureMapPanel?.pm?.sample === "function"
                && typeof window.FeatureMapPanel?.pm?.agentTasks?.submit === "function"`),
            ),
            `${failure} database failure should not disable independent AI and agent-task capabilities`,
          );
        }
        if (failure === "missing-profiles") {
          assert.equal(
            await page.eval("window.FeatureMapPanel.pm.uid"),
            "profileless-user",
          );
          assert.equal(
            await page.eval("window.FeatureMapPanel.pm.canWrite"),
            true,
          );
          assert.equal(
            await page.eval(
              'window.FeatureMapPanel.pm.feat["profileless"]?.title',
            ),
            "Profileless feature",
          );
        }
        const expectedWriteAccess = {
          "permission-owner": true,
          "permission-editor": true,
          "permission-no-role": false,
          "permission-null-editor": true,
          "permission-null-owner": false,
          "permission-null-viewer": false,
          "permission-false-editor": false,
          "permission-error-editor": false,
          "permission-missing-can": false,
        };
        if (Object.hasOwn(expectedWriteAccess, failure)) {
          assert.equal(
            await page.eval("window.FeatureMapPanel.pm.canWrite"),
            expectedWriteAccess[failure],
            `${failure} permission result`,
          );
        }
        if (failure === "optional-failures") {
          assert.equal(
            await page.eval("window.FeatureMapPanel.pm.db !== null"),
            true,
          );
          assert.equal(
            await page.eval("window.FeatureMapPanel.pm.sample === null"),
            true,
          );
          assert.equal(
            await page.eval("window.FeatureMapPanel.pm.agentTasks === null"),
            true,
          );
        }
        assert.deepEqual(page.errors, [], `${failure} failure page errors`);
      }
    } finally {
      if (server) await server.close();
      await page.close();
      fixture.dispose();
      if (originalConfig === undefined)
        delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
      if (originalMode === undefined)
        delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
    }
  },
);
