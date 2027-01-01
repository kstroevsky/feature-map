import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lockFolder, readJson, writeFileAtomic } from "./files";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-server-files-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("writeFileAtomic", () => {
  it("replaces the file whole, for its owner only, and leaves nothing behind", () => {
    const file = path.join(dir, "a.json");
    writeFileAtomic(file, "one");
    writeFileAtomic(file, "two");
    expect(fs.readFileSync(file, "utf8")).toBe("two");
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(dir)).toEqual(["a.json"]);
  });
});

describe("readJson", () => {
  it("gives the fallback for a missing file", () => {
    expect(readJson(path.join(dir, "none.json"), { a: 1 })).toEqual({ a: 1 });
  });

  it("stops at a broken file instead of starting empty over it", () => {
    const file = path.join(dir, "broken.json");
    fs.writeFileSync(file, '{"pm');
    expect(() => readJson(file, {})).toThrow(/broken\.json/);
  });
});

describe("lockFolder", () => {
  it("lets one server at a time use a folder", () => {
    const release = lockFolder(dir, { pid: 1, isRunning: () => true });
    expect(() => lockFolder(dir, { pid: 2, isRunning: () => true })).toThrow(
      /already in use/,
    );
    release();
    lockFolder(dir, { pid: 2, isRunning: () => true })();
  });

  it("takes over from a server that is gone, also when a container gives the same number again", () => {
    lockFolder(dir, { pid: 7, isRunning: () => true });
    lockFolder(dir, { pid: 8, isRunning: (pid) => pid !== 7 });
    lockFolder(dir, { pid: 8, isRunning: () => true });
  });

  it("does not remove a lock that another server has taken since", () => {
    const release = lockFolder(dir, { pid: 7, isRunning: () => true });
    lockFolder(dir, { pid: 8, isRunning: () => false });
    release();
    expect(() => lockFolder(dir, { pid: 9, isRunning: () => true })).toThrow(
      /already in use/,
    );
  });
});
