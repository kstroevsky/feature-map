import { describe, expect, it } from "vitest";
import type { ServerThread } from "../link";
import { countOpen, placeOf, sortThreads } from "./threads";

const thread = (
  id: string,
  place: string,
  minute: number,
  resolved = false,
): ServerThread => ({
  id,
  place,
  title: place,
  resolved: resolved ? { by: "p", at: "2026-01-01T00:00:00Z" } : null,
  messages: [
    {
      id: `${id}-1`,
      by: "p",
      at: `2026-01-01T10:${String(minute).padStart(2, "0")}:00Z`,
      text: "x",
    },
  ],
});

describe("where a comment belongs", () => {
  it("is the feature, whether its details or its design are open", () => {
    expect(placeOf("#f-sign-in")).toBe("f-sign-in");
    expect(placeOf("#design-sign-in")).toBe("f-sign-in");
  });

  it("is otherwise the tab or the flow that is open", () => {
    expect(placeOf("#decisions")).toBe("decisions");
    expect(placeOf("#design-flow-first-run")).toBe("flow-first-run");
    expect(placeOf("")).toBe("features");
  });
});

describe("the order of comments", () => {
  const threads = [
    thread("old", "f-a", 1),
    thread("done", "f-a", 2, true),
    thread("elsewhere", "roadmap", 3),
    thread("new", "f-a", 4),
  ];

  it("puts those on this place first, the newest on top, and keeps the resolved apart", () => {
    const sorted = sortThreads(threads, "f-a");
    expect(sorted.here.map((one) => one.id)).toEqual(["new", "old"]);
    expect(sorted.elsewhere.map((one) => one.id)).toEqual(["elsewhere"]);
    expect(sorted.resolved.map((one) => one.id)).toEqual(["done"]);
    expect(countOpen(threads)).toBe(3);
  });
});
