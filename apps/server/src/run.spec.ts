import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readOptions } from "./options";
import { ownerLink, restoreFile, start, type Running } from "./run";

let dir: string;
let lines: string[];
let running: Running[];
const say = (line: string) => void lines.push(line);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-run-"));
  lines = [];
  running = [];
  fs.mkdirSync(path.join(dir, "map/data"), { recursive: true });
  fs.writeFileSync(path.join(dir, "map/index.html"), "<title>Map</title>");
  fs.writeFileSync(path.join(dir, "map/data/project.js"), "window.PROJECT={}");
  fs.writeFileSync(path.join(dir, "page.js"), "// page host");
});
afterEach(async () => {
  for (const server of running) await server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** A port that is free right now. */
async function freePort(): Promise<number> {
  const probe = http.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
}
let port: number;
async function launch(...more: string[]) {
  port = await freePort();
  return launchAt(port, ...more);
}
async function launchAt(port: number, ...more: string[]) {
  const args = ["--map", `${dir}/map`, "--data", `${dir}/data`, ...more];
  const options = readOptions(["start", ...args, "--port", String(port)]);
  if (options.command !== "start") throw new Error("not a start");
  const server = await start(options, path.join(dir, "page.js"), say);
  running.push(server);
  return server;
}
const linkIn = (text: string) => /https?:\/\/\S+\/join\/\S+/.exec(text)?.[0];

describe("start", () => {
  it("opens the map, and gives the first owner a link", async () => {
    await launch();
    const link = linkIn(lines.join("\n"))!;
    const page = await fetch(link);
    expect(page.status).toBe(200);
    const origin = new URL(link).origin;
    const joined = await fetch(link, {
      method: "POST",
      headers: { origin },
      body: new URLSearchParams({
        name: "Anna",
        password: "correct horse battery",
      }),
      redirect: "manual",
    });
    expect(joined.status).toBe(303);
    await running.pop()!.close();
    lines = [];
    await launch();
    expect(linkIn(lines.join("\n"))).toBeUndefined();
  });

  it("keeps its folder closed to other accounts of the computer", async () => {
    await launch();
    expect(fs.statSync(`${dir}/data`).mode & 0o777).toBe(0o700);
  });

  it("does not run twice on one folder, and frees it when it stops", async () => {
    const first = await launch();
    const folder = `${dir}/data/server.lock`;
    fs.writeFileSync(folder, String(process.ppid));
    await expect(launch()).rejects.toThrow(/already in use/);
    fs.writeFileSync(folder, String(process.pid));
    await first.close();
    expect(fs.existsSync(folder)).toBe(false);
  });

  it("says what is wrong with the map's folder", async () => {
    fs.rmSync(`${dir}/map/index.html`);
    await expect(launch()).rejects.toThrow(/no built map/);
  });

  it("does not keep decisions and people where it serves files", async () => {
    await expect(launch("--data", `${dir}/map/data`)).rejects.toThrow(
      /inside the map/,
    );
  });

  it("frees the folder when the port is taken", async () => {
    await launch();
    await expect(launchAt(port, "--data", `${dir}/other`)).rejects.toThrow(
      /port/,
    );
    expect(fs.existsSync(`${dir}/other/server.lock`)).toBe(false);
  });
});

describe("the other commands", () => {
  it("starts from decisions exported from a map, and saves a copy at the next start", async () => {
    const file = path.join(dir, "export.json");
    fs.writeFileSync(
      file,
      JSON.stringify({ pmFeatures: { a: { priority: "high" } } }),
    );
    restoreFile({ command: "restore", file, data: `${dir}/data` }, say);
    await launch();
    expect(
      fs.readFileSync(`${dir}/data/documents/pmFeatures.json`, "utf8"),
    ).toContain("high");
    expect(fs.readdirSync(`${dir}/data/backups`).length).toBeGreaterThan(0);
  });

  it("gives an owner a new link, but not while the server runs", async () => {
    const options = readOptions([
      "owner-link",
      "--data",
      `${dir}/data`,
      "--url",
      "https://map.example.com",
      "--name",
      "Anna",
    ]);
    if (options.command !== "owner-link") throw new Error("another command");
    ownerLink(options, say);
    expect(linkIn(lines.join("\n"))).toMatch(
      /^https:\/\/map\.example\.com\/join\//,
    );
    fs.writeFileSync(`${dir}/data/server.lock`, String(process.ppid));
    expect(() => ownerLink(options, say)).toThrow(/already in use/);
  });
});
