import type { ServerResponse } from "node:http";
import { afterEach, expect, it } from "vitest";
import type { Person } from "../data/people";
import { Live } from "./live";

const MB = 1024 * 1024;
const vera: Person = { id: "v", name: "Vera", role: "viewer", joined: true };
let live: Live;
afterEach(() => live.close());

/** A connection on which nothing arrives: all that is written waits. */
function stuck() {
  const res = {
    writableLength: 0,
    destroyed: false,
    writeHead: () => {},
    on: () => {},
    write: (text: string) => void (res.writableLength += text.length),
    end: () => {},
    destroy: () => void (res.destroyed = true),
  };
  return res;
}

it("gives a slow connection the time to read a big map, but not endless changes", () => {
  live = new Live(() => true);
  const res = stuck();
  const state = { text: "x".repeat(20 * MB) };
  live.add(res as unknown as ServerResponse, vera, "s", state);
  live.tell("change", { text: "small" });
  expect(res.destroyed).toBe(false);
  for (let i = 0; i < 10; i++) live.tell("change", { text: "x".repeat(MB) });
  expect(res.destroyed).toBe(true);
});

it("keeps one person from holding connections without end", () => {
  live = new Live(() => true);
  const add = (who: Person) => {
    const res = stuck();
    live.add(res as unknown as ServerResponse, who, "s", {});
    return res;
  };
  const first = add(vera);
  for (let i = 1; i < 50; i++) add(vera);
  expect(() => add(vera)).toThrow(/too many/i);
  add({ ...vera, id: "b" });
  expect(first.destroyed).toBe(false);
});
