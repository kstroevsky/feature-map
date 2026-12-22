import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { createServer } from "vite";
import { developmentFixture } from "../../packages/fixtures/development.mjs";

const source = fs.readFileSync(
  path.resolve("apps/panel/dev/mock-host.js"),
  "utf8",
);

function connect(mode) {
  let connection;
  const window = {
    __FEATURE_MAP_DEV_HOST_MODE__: mode,
    FeatureMapPanel: {
      connectWith(db, user) {
        connection = { db, user };
      },
    },
  };
  runInNewContext(source, { window, queueMicrotask });
  return { ...connection, host: window.__featureMapDevHost };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("development-only Artifact host simulation", () => {
  it.each(["offline", "read-only"])(
    "reproduces %s snapshots and write failures",
    async (mode) => {
      const { db, user, host } = connect(mode);
      expect(await user.id()).toBe("dev-user");
      expect(await user.can("data.write")).toBe(mode !== "read-only");
      const observed = [];
      const errors = [];
      const unsubscribe = db.collection("pmFeatures").onSnapshot(
        (snapshot) => observed.push(snapshot),
        (error) => errors.push(error.code),
      );
      await settle();
      expect(observed).toHaveLength(1);
      expect(observed[0].metadata.fromCache).toBe(mode === "offline");
      expect(errors).toEqual(mode === "offline" ? ["unavailable"] : []);
      await expect(
        db
          .collection("pmFeatures")
          .doc("profile-edit")
          .set({ priority: "high" }),
      ).rejects.toMatchObject({
        code: mode === "read-only" ? "revoked" : "unavailable",
      });
      expect(host.writes).toHaveLength(1);
      expect(
        (await db.collection("pmFeatures").doc("profile-edit").get()).exists,
      ).toBe(false);
      host.push("pmFeatures", { "profile-edit": { priority: "low" } }, true);
      await settle();
      expect(observed[1].metadata.fromCache).toBe(true);
      expect(observed[1].docs[0].data().priority).toBe("low");
      unsubscribe();
      host.push("pmFeatures", {});
      await settle();
      expect(observed).toHaveLength(2);
    },
  );

  it("supports successful writes, deletions and simulated teammate edits", async () => {
    const { db, user, host } = connect("concurrent-modification");
    expect(await user.can("data.write")).toBe(true);
    const observed = [];
    db.collection("pmFeatures").onSnapshot((snapshot) =>
      observed.push(snapshot),
    );
    await settle();
    await db
      .collection("pmFeatures")
      .doc("profile-edit")
      .set({ priority: "high", by: "dev-user" });
    await settle();
    expect(observed.at(-1).docs[0].data()).toMatchObject({ priority: "high" });
    host.push("pmFeatures", {
      "profile-edit": { priority: "low", by: "teammate" },
    });
    await settle();
    expect(observed.at(-1).docs[0].data()).toMatchObject({
      by: "teammate",
      priority: "low",
    });
    await db.collection("pmFeatures").doc("profile-edit").delete();
    await settle();
    expect(observed.at(-1).docs).toHaveLength(0);
    expect(host.writes.map(({ kind }) => kind)).toEqual(["set", "delete"]);
  });

  it("injects the mock only into a selected fixture's development preview", async () => {
    const fixture = developmentFixture("read-only");
    const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
    const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;
    let server;
    try {
      process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
      process.env.FEATURE_MAP_DEV_HOST_MODE = fixture.hostMode;
      server = await createServer({
        configFile: path.resolve("apps/panel/vite.config.ts"),
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      const html = await (await fetch(`${base}/legacy/index.html`)).text();
      expect(html).toContain(
        'window.__FEATURE_MAP_DEV_HOST_MODE__ = "read-only"',
      );
      expect(html).toContain("window.__featureMapDevHost = {");
      expect(html.search(/window\.FeatureMapPanel\s*=/)).toBeLessThan(
        html.indexOf("window.__FEATURE_MAP_DEV_HOST_MODE__"),
      );
      const board = await (
        await fetch(`${base}/legacy/boards/sample.json`)
      ).json();
      expect(board.boards).toHaveLength(1);
      expect(board.boards[0].html).not.toContain(
        "__FEATURE_MAP_DEV_HOST_MODE__",
      );
    } finally {
      if (server) await server.close();
      if (originalConfig === undefined)
        delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
      if (originalMode === undefined)
        delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
      fixture.dispose();
    }
  }, 20000);
});
