import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { buildServer } from "./build-server.mjs";

describe("the built server", () => {
  it("is two files that run anywhere with Node, the same at each build", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fmap-server-"));
    try {
      const [a, b] = ["a", "b"].map((name) => path.join(tmp, name));
      await buildServer({ out: a });
      await buildServer({ out: b });
      expect(fs.readdirSync(a).sort()).toEqual(["page.js", "server.mjs"]);
      for (const file of ["page.js", "server.mjs"]) {
        expect(fs.readFileSync(path.join(a, file), "utf8")).toBe(
          fs.readFileSync(path.join(b, file), "utf8"),
        );
      }

      const help = execFileSync(
        process.execPath,
        [path.join(a, "server.mjs"), "--help"],
        { cwd: tmp, encoding: "utf8" },
      );
      expect(help).toContain("node server.mjs start");

      const page = fs.readFileSync(path.join(a, "page.js"), "utf8");
      expect(() => new vm.Script(page)).not.toThrow();
      expect(page).not.toMatch(/window\.claude|process\.env/);
      expect(Buffer.byteLength(page)).toBeLessThan(40_000);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);
});
