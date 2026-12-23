import { describe, expect, it } from "vitest";
import { designStanding } from "./design-standing";

const canvases = [
  {
    id: "app",
    boards: [
      { file: "Built", standing: { k: "done" as const } },
      { file: "Idea", standing: { k: "discuss" as const } },
      { file: "Old", standing: { k: "refused" as const } },
      { file: "Plain" },
    ],
  },
];
const on = (...boards: string[]) =>
  boards.map((board) => ({ canvas: "app", board }));

describe("designStanding", () => {
  it("takes the best standing of the boards that draw a feature", () => {
    expect(designStanding(on("Idea", "Built", "Old"), canvases)).toBe("done");
    expect(designStanding(on("Old", "Idea"), canvases)).toBe("discuss");
    expect(designStanding(on("Old"), canvases)).toBe("refused");
  });

  it("says nothing when a board has no mark or nothing is bound", () => {
    expect(designStanding(on("Idea", "Plain"), canvases)).toBeNull();
    expect(designStanding(on("Idea", "Gone"), canvases)).toBeNull();
    expect(designStanding([], canvases)).toBeNull();
  });
});
