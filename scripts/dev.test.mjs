import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";
import { resolveConfig } from "./dev.mjs";
import { developmentFixture } from "../packages/fixtures/development.mjs";
import { previewFile } from "../apps/panel/dev/legacy-preview.mjs";
import { build } from "../tool/lib/build.mjs";
import { servedData } from "../tool/test/helpers/page-data.mjs";

describe("development preview", () => {
  it("changes the build fingerprint when a source feature changes", () => {
    const fixture = developmentFixture();
    const out = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-change-test-"),
    );
    try {
      const config = JSON.parse(fs.readFileSync(fixture.configFile, "utf8"));
      config.__dir = path.dirname(fixture.configFile);
      config.__file = fixture.configFile;
      config.page = path.resolve("tool/panel/panel.html");
      const first = build(config, { out: path.join(out, "first"), dry: true });
      const featureFile = path.join(config.__dir, config.features.file);
      const features = JSON.parse(fs.readFileSync(featureFile, "utf8"));
      features[0].name = "Changed during development";
      fs.writeFileSync(featureFile, JSON.stringify(features));
      const second = build(config, {
        out: path.join(out, "second"),
        dry: true,
      });
      expect(second.buildId).not.toBe(first.buildId);
      expect(fs.readFileSync(second.page)).not.toEqual(
        fs.readFileSync(first.page),
      );
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
      fixture.dispose();
    }
  });

  it("resolves project roots, feature-map folders and explicit configuration files", () => {
    const fixture = developmentFixture();
    try {
      expect(resolveConfig(fixture.configFile)).toBe(fixture.configFile);
      expect(resolveConfig(path.dirname(fixture.configFile))).toBe(
        fixture.configFile,
      );
      expect(
        resolveConfig(path.dirname(path.dirname(fixture.configFile))),
      ).toBe(fixture.configFile);
    } finally {
      fixture.dispose();
    }
  });

  it("builds reproducible previews without altering the project documents", () => {
    const fixture = developmentFixture();
    const out = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-preview-test-"),
    );
    try {
      const directory = path.dirname(fixture.configFile);
      const config = JSON.parse(fs.readFileSync(fixture.configFile, "utf8"));
      config.__dir = directory;
      config.__file = fixture.configFile;
      config.page = path.resolve("tool/panel/panel.html");
      const before = fs.readFileSync(
        path.join(directory, "product/features.json"),
      );
      const first = build(config, { out: path.join(out, "first"), dry: true });
      const second = build(config, {
        out: path.join(out, "second"),
        dry: true,
      });
      expect(first.buildId).toMatch(/^[a-f0-9]{16}$/);
      expect(second.buildId).toBe(first.buildId);
      expect(fs.readFileSync(second.page)).toEqual(fs.readFileSync(first.page));
      const filesOf = (folder) =>
        JSON.parse(fs.readFileSync(path.join(folder, "build.json"), "utf8"))
          .files;
      expect(filesOf(path.join(out, "second"))).toEqual(
        filesOf(path.join(out, "first")),
      );
      expect(
        fs.readFileSync(path.join(directory, "product/features.json")),
      ).toEqual(before);
      expect(fs.readFileSync(first.page, "utf8")).toContain("Sample product");
      expect(fs.existsSync(path.join(out, "first/boards/sample.json"))).toBe(
        true,
      );
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
      fixture.dispose();
    }
  });

  it("serves actual legacy data alongside the React shell without writing project files", async () => {
    const fixture = developmentFixture();
    const original = process.env.FEATURE_MAP_DEV_CONFIG;
    const projectDir = path.dirname(fixture.configFile);
    const featureFile = path.join(projectDir, "product/features.json");
    const watched = [
      fixture.configFile,
      featureFile,
      path.join(projectDir, "product/project.json"),
    ];
    const before = watched.map((file) => fs.readFileSync(file));
    let server;
    try {
      process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
      server = await createServer({
        configFile: path.resolve("apps/panel/vite.config.ts"),
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      const legacy = await fetch(`${base}/legacy/index.html`);
      const page = await legacy.text();
      expect(legacy.status).toBe(200);
      expect(page).toContain("<title>Sample product Feature Map</title>");
      const served = await servedData(page, async (file) =>
        (await fetch(`${base}/legacy/${file}`)).text(),
      );
      expect(served.FEATURE_BIND.buildId).toMatch(/^[0-9a-f]{16}$/);
      // The panel's code is served beside the page, under the name the page links.
      const panelScript = /<script src="(app\/fm-panel\.[0-9a-f]+\.js)">/.exec(
        page,
      )?.[1];
      expect(panelScript).toBeTruthy();
      const panelCode = await fetch(`${base}/legacy/${panelScript}`);
      expect(panelCode.status).toBe(200);
      expect(await panelCode.text()).toMatch(/window\.FeatureMapPanel\s*=/);
      const board = await fetch(`${base}/legacy/boards/sample.json`);
      expect(board.status).toBe(200);
      expect((await board.json()).boards[0].html).toContain(
        "Explore feature map",
      );
      expect((await fetch(`${base}/`)).status).toBe(200);
      expect((await fetch(`${base}/legacy/missing.json`)).status).toBe(404);
      watched.forEach((file, i) =>
        expect(fs.readFileSync(file)).toEqual(before[i]),
      );

      const features = JSON.parse(fs.readFileSync(featureFile, "utf8"));
      features.push({
        name: "Live preview update",
        area: "Planning",
        phase: "later",
        status: "planned",
      });
      fs.writeFileSync(featureFile, JSON.stringify(features));
      let updated = false;
      for (let retry = 0; retry < 40; retry++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const fresh = await servedData(
          await (await fetch(`${base}/legacy/index.html`)).text(),
          async (file) => (await fetch(`${base}/legacy/${file}`)).text(),
        );
        if (
          fresh.FEATURE_ROWS.some((row) => row.id === "live-preview-update")
        ) {
          updated = true;
          break;
        }
      }
      expect(updated).toBe(true);
    } finally {
      if (server) await server.close();
      if (original === undefined) delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = original;
      fixture.dispose();
    }
  }, 20000);

  it("keeps preview files within the built directory, including linked assets", () => {
    const dir = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-preview-files-"),
    );
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-preview-outside-"),
    );
    try {
      const safe = path.join(dir, "safe.json");
      fs.writeFileSync(safe, "{}");
      fs.writeFileSync(path.join(outside, "secret.txt"), "private");
      fs.symlinkSync(
        path.join(outside, "secret.txt"),
        path.join(dir, "linked.json"),
      );
      expect(previewFile(dir, "/safe.json")).toBe(fs.realpathSync(safe));
      expect(previewFile(dir, "/linked.json")).toBeNull();
      expect(previewFile(dir, "/../missing.json")).toBeNull();
      expect(previewFile(dir, "/nonexistent.json")).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("serves both conflicting designs with their actual feature bindings", async () => {
    const fixture = developmentFixture("conflicting-designs");
    const original = process.env.FEATURE_MAP_DEV_CONFIG;
    let server;
    try {
      process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
      server = await createServer({
        configFile: path.resolve("apps/panel/vite.config.ts"),
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      const [pageResponse, boardsResponse] = await Promise.all([
        fetch(`${base}/legacy/index.html`),
        fetch(`${base}/legacy/boards/sample.json`),
      ]);
      expect(pageResponse.status).toBe(200);
      expect(boardsResponse.status).toBe(200);
      const page = await pageResponse.text();
      const data = (
        await servedData(page, async (file) =>
          (await fetch(`${base}/legacy/${file}`)).text(),
        )
      ).FEATURE_BIND;
      expect(data.bindings["report-export"].map(({ board }) => board)).toEqual([
        "Summary.html",
        "Archive.html",
      ]);
      const payload = await boardsResponse.json();
      expect(payload.boards.map(({ file }) => file)).toEqual([
        "Summary.html",
        "Archive.html",
      ]);
      expect(
        payload.boards.every(({ html }) =>
          html.includes('data-feature="report-export"'),
        ),
      ).toBe(true);
      expect(
        payload.boards.every(({ html }) =>
          html.includes('data-feature="breadcrumbs"'),
        ),
      ).toBe(true);
    } finally {
      if (server) await server.close();
      if (original === undefined) delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = original;
      fixture.dispose();
    }
  }, 20000);

  it("isolates caches and project data for concurrent previews", async () => {
    const first = developmentFixture();
    const second = developmentFixture();
    const original = process.env.FEATURE_MAP_DEV_CONFIG;
    const servers = [];
    try {
      const fixtureName = path.join(
        path.dirname(second.configFile),
        "product/project.json",
      );
      const project = JSON.parse(fs.readFileSync(fixtureName, "utf8"));
      project.name = "Other preview";
      fs.writeFileSync(fixtureName, JSON.stringify(project));
      for (const fixture of [first, second]) {
        process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
        const server = await createServer({
          configFile: path.resolve("apps/panel/vite.config.ts"),
          logLevel: "silent",
          server: { host: "127.0.0.1", port: 0 },
        });
        servers.push(server);
      }
      expect(servers[0].config.cacheDir).not.toBe(servers[1].config.cacheDir);
      await Promise.all(servers.map((server) => server.listen()));
      const previews = await Promise.all(
        servers.map(async (server) => {
          const port = server.httpServer.address().port;
          const base = `http://127.0.0.1:${port}`;
          const [root, entry, legacy] = await Promise.all([
            fetch(`${base}/`),
            fetch(`${base}/src/entries/development.tsx`),
            fetch(`${base}/legacy/index.html`),
          ]);
          expect(root.status).toBe(200);
          expect(entry.status).toBe(200);
          expect(legacy.status).toBe(200);
          return {
            entry: await entry.text(),
            legacy: await legacy.text(),
          };
        }),
      );
      expect(previews[0].entry).toContain("createRoot");
      expect(previews[1].entry).toContain("createRoot");
      expect(previews[0].legacy).toContain(
        "<title>Sample product Feature Map</title>",
      );
      expect(previews[1].legacy).toContain(
        "<title>Other preview Feature Map</title>",
      );
    } finally {
      try {
        await Promise.all(servers.map((server) => server.close()));
      } finally {
        if (original === undefined) delete process.env.FEATURE_MAP_DEV_CONFIG;
        else process.env.FEATURE_MAP_DEV_CONFIG = original;
        first.dispose();
        second.dispose();
      }
    }
  }, 20000);
});
