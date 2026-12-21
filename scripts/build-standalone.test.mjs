import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { buildStandalone, parseCliArgs } from "./build-standalone.mjs";

function createVmStorage() {
  const map = new Map();
  return {
    map,
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

describe("standalone web build (Phase 10 §15.2)", () => {
  it("builds deterministic read-only and local-storage standalone web bundles without Claude references", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fmap-standalone-"));
    try {
      const roOut = path.join(tmp, "ro");
      const ro = await buildStandalone({
        fixture: "sample",
        out: roOut,
        mode: "read-only",
      });
      expect(fs.existsSync(ro.page)).toBe(true);
      expect(fs.existsSync(ro.standalone)).toBe(true);
      expect(ro.hostScript).toBeNull();

      const localA = await buildStandalone({
        fixture: "sample",
        out: path.join(tmp, "local-a"),
        mode: "local",
        projectKey: "sample-standalone",
        userName: 'Alice </script><script>alert("xss")</script>',
      });
      const localB = await buildStandalone({
        fixture: "sample",
        out: path.join(tmp, "local-b"),
        mode: "local",
        projectKey: "sample-standalone",
        userName: 'Alice </script><script>alert("xss")</script>',
      });

      expect(localA.hostScript).toBeTruthy();
      const hostCode = fs.readFileSync(localA.hostScript, "utf8");
      expect(hostCode).not.toMatch(/\bclaude\b/);
      expect(hostCode).toBe(fs.readFileSync(localB.hostScript, "utf8"));

      const htmlA = fs.readFileSync(localA.page, "utf8");
      const htmlB = fs.readFileSync(localB.page, "utf8");
      expect(htmlA).toBe(htmlB);
      expect(htmlA).toContain("app/fm-standalone-host.js");
      expect(htmlA).not.toContain('</script><script>alert("xss")');
      expect(htmlA).toContain("\\u003c/script>");

      // Single-file HTML embeds the standalone host inline as well.
      const singleA = fs.readFileSync(localA.standalone, "utf8");
      const singleB = fs.readFileSync(localB.standalone, "utf8");
      expect(singleA).toBe(singleB);
      expect(singleA).toContain("FeatureMapStandaloneHost");

      const manifest = JSON.parse(
        fs.readFileSync(path.join(localA.out, "build.json"), "utf8"),
      );
      expect(manifest.files["app/fm-standalone-host.js"]).toMatch(
        /^[a-f0-9]{64}$/,
      );
      expect(manifest.standalone).toEqual({
        mode: "local",
        projectKey: "sample-standalone",
        file: path.basename(localA.standalone),
      });

      // Execute the compiled classic standalone host bundle in a clean VM without window.claude.
      const storage = createVmStorage();
      let connected = null;
      const win = {
        localStorage: storage,
        __FEATURE_MAP_STANDALONE__: {
          mode: "local",
          projectKey: "vm-standalone",
          userName: "PM",
        },
        FeatureMapPanel: {
          connectWith(db, user) {
            connected = { db, user };
            return Promise.resolve();
          },
        },
      };
      vm.runInNewContext(hostCode, {
        window: win,
        globalThis: win,
        localStorage: storage,
        queueMicrotask,
      });
      await win.FeatureMapStandaloneHost.ready;
      expect(connected).toBeTruthy();
      await connected.db
        .collection("pmFeatures")
        .doc("export")
        .set({ priority: "must" });
      expect(
        storage.getItem("fmap-standalone-db:vm-standalone:pmFeatures"),
      ).toContain('"priority":"must"');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("embeds read-only seeded PM documents and validates arguments strictly", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fmap-standalone-seed-"));
    try {
      const seedFile = path.join(tmp, "seed.json");
      fs.writeFileSync(
        seedFile,
        JSON.stringify({
          pmFeatures: {
            export: { priority: "must", note: "Seeded note" },
          },
        }),
      );
      const seeded = await buildStandalone({
        fixture: "sample",
        out: path.join(tmp, "seeded"),
        mode: "read-only",
        seedPmFile: seedFile,
      });
      expect(seeded.hostScript).toBeTruthy();
      const html = fs.readFileSync(seeded.page, "utf8");
      expect(html).toContain('"mode":"read-only"');
      expect(html).toContain('"Seeded note"');

      await expect(
        buildStandalone({
          fixture: "sample",
          out: path.join(tmp, "bad"),
          mode: "cloud",
        }),
      ).rejects.toThrow(/Invalid standalone mode/);
      await expect(buildStandalone({ fixture: "sample" })).rejects.toThrow(
        /requires an explicit output directory/,
      );
      await expect(
        buildStandalone({
          fixture: "sample",
          configFile: "nonexistent.json",
          out: path.join(tmp, "both"),
        }),
      ).rejects.toThrow(/cannot be used together/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("exposes a runnable CLI entrypoint supporting --fixture, --out, and --mode", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fmap-standalone-cli-"));
    try {
      const outDir = path.join(tmp, "web");
      const stdout = execFileSync(
        process.execPath,
        [
          path.resolve("scripts/build-standalone.mjs"),
          "--fixture",
          "sample",
          "--out",
          outDir,
          "--mode",
          "local",
        ],
        { encoding: "utf8" },
      );
      const parsed = JSON.parse(stdout);
      expect(parsed.mode).toBe("local");
      expect(parsed.out).toBe(outDir);
      expect(fs.existsSync(parsed.page)).toBe(true);
      expect(fs.existsSync(parsed.standalone)).toBe(true);

      // Distinct modes & seeds produce distinct buildId/contentId, and read-only also records manifest.standalone.
      const roOut = path.join(tmp, "ro");
      const ro = await buildStandalone({
        fixture: "sample",
        out: roOut,
        mode: "read-only",
      });
      expect(ro.buildId).not.toBe(parsed.buildId);
      const roManifest = JSON.parse(
        fs.readFileSync(path.join(roOut, "build.json"), "utf8"),
      );
      expect(roManifest.standalone).toMatchObject({ mode: "read-only" });

      // Invalid CLI flags exit cleanly with exit code 1 and no raw stack trace.
      const bad = spawnSync(
        process.execPath,
        [path.resolve("scripts/build-standalone.mjs"), "--unknown"],
        { encoding: "utf8" },
      );
      expect(bad.status).toBe(1);
      expect(bad.stderr).toContain("Unknown option: --unknown");
      expect(bad.stderr).not.toContain("at parseCliArgs");

      expect(() =>
        parseCliArgs(["--mode", "local", "--mode", "read-only"]),
      ).toThrow(/Duplicate option: --mode/);
      expect(
        parseCliArgs(["--", "--fixture", "sample", "--out", outDir]),
      ).toEqual({ fixture: "sample", out: outDir });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports layout-1 project.js projects and appends standalone host after fm-panel.js even when reference HTML mentions </body>", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fmap-standalone-l1-"));
    try {
      const projDir = path.join(tmp, "proj");
      fs.mkdirSync(projDir, { recursive: true });
      fs.writeFileSync(
        path.join(projDir, "project.js"),
        'window.PROJECT = { name: "Legacy App", storeKey: "legacy-app" };\n',
      );
      fs.writeFileSync(
        path.join(projDir, "features.js"),
        'window.FEATURE_ROWS = [{ id: "f1", name: "Login", area: "Auth", phase: "1", status: "drawn" }];\n',
      );
      fs.writeFileSync(
        path.join(projDir, "pm-data.js"),
        "window.PM_DATA = { boards: [], decisions: [], conflicts: [], suggestions: [], flows: [] };\n",
      );
      fs.writeFileSync(
        path.join(projDir, "reference.html"),
        '<section class="view" id="v-product"><script>var decoy = "</body>";</script></section>\n',
      );
      const cfgFile = path.join(projDir, "config.json");
      fs.writeFileSync(
        cfgFile,
        JSON.stringify({
          layout: 1,
          project: "project.js",
          features: { file: "features.js", global: "FEATURE_ROWS" },
          pmData: "pm-data.js",
          reference: "reference.html",
          canvases: [],
          out: "dist",
        }),
      );

      const outDir = path.join(tmp, "out");
      const res = await buildStandalone({
        configFile: cfgFile,
        out: outDir,
        mode: "local",
      });
      const html = fs.readFileSync(res.page, "utf8");
      expect(html.indexOf("app/fm-standalone-host.js")).toBeGreaterThan(
        html.indexOf("fm-panel.js"),
      );
      const manifest = JSON.parse(
        fs.readFileSync(path.join(outDir, "build.json"), "utf8"),
      );
      expect(manifest.standalone.projectKey).toBe("legacy-app");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
