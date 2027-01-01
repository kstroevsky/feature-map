import { describe, expect, it } from "vitest";
import { readOptions } from "./options";

const read = (...args: string[]) => readOptions(args);

describe("readOptions", () => {
  it("starts on this computer only, unless told otherwise", () => {
    expect(read("start", "--map", "dist", "--data", "data")).toEqual({
      command: "start",
      map: "dist",
      data: "data",
      host: "127.0.0.1",
      port: 4400,
      origin: "http://localhost:4400",
      askClaude: false,
      model: undefined,
      askPerDay: undefined,
    });
  });

  it("takes the public address, and the port behind a proxy", () => {
    expect(
      read(
        "start",
        "--map=dist",
        "--data=data",
        "--url=https://map.example.com/",
        "--port=8080",
        "--host=0.0.0.0",
      ),
    ).toMatchObject({
      origin: "https://map.example.com",
      port: 8080,
      host: "0.0.0.0",
    });
  });

  it("refuses to send passwords over a network unprotected", () => {
    const start = ["start", "--map", "d", "--data", "d"];
    expect(() => read(...start, "--url", "http://map.example.com")).toThrow(
      /https/,
    );
    expect(() => read(...start, "--host", "0.0.0.0")).toThrow(/--url/);
    read(...start, "--url", "http://127.0.0.1:4400");
    read(...start, "--url", "http://localhost:9000");
  });

  it("says what is missing or unknown", () => {
    expect(() => read("start", "--data", "d")).toThrow(/--map/);
    expect(() => read("start", "--map", "d")).toThrow(/--data/);
    expect(() => read("restore", "--data", "d")).toThrow(/file/);
    expect(() =>
      read("start", "--map", "d", "--data", "d", "--prot=1"),
    ).toThrow(/--prot/);
    expect(() =>
      read("start", "--map", "d", "--data", "d", "--port", "70000"),
    ).toThrow(/port/);
    expect(() =>
      read("start", "--map", "d", "--data", "d", "--url", "map.example.com"),
    ).toThrow(/address/);
    expect(() =>
      read("start", "--map", "d", "--data", "d", "--url", "https://a.b/map"),
    ).toThrow(/folder/);
    expect(() => read("launch")).toThrow(/launch/);
  });

  it("knows the other commands", () => {
    expect(read("restore", "copy.json", "--data", "d")).toEqual({
      command: "restore",
      file: "copy.json",
      data: "d",
    });
    expect(
      read("owner-link", "--data", "d", "--url", "https://a.b"),
    ).toMatchObject({
      command: "owner-link",
      data: "d",
      origin: "https://a.b",
    });
    expect(read()).toEqual({ command: "help" });
    expect(read("--help")).toEqual({ command: "help" });
  });
});
