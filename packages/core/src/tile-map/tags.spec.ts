import { describe, expect, it } from "vitest";
import { STEP_TAG_HEIGHT, stepTags } from "./tags";

const map = { width: 1000, height: 600 };

describe("stepTags", () => {
  it("writes a name above its step when there is room", () => {
    expect(stepTags([{ at: { x: 300, y: 300 }, width: 100 }], map)).toEqual([
      { x: 250, y: 253 },
    ]);
  });

  it("writes it below at the top edge of the map and keeps it inside at the sides", () => {
    const [tag] = stepTags([{ at: { x: 20, y: 20 }, width: 100 }], map);
    expect(tag).toEqual({ x: 0, y: 44 });
  });

  it("does not cover another step number or another name", () => {
    const stops = [300, 345, 390].map((x) => ({
      at: { x, y: 300 },
      width: 120,
    }));
    const tags = stepTags(stops, map).map((tag) => tag!);
    tags.forEach((tag, i) => {
      for (const { at } of stops) {
        const clear =
          tag.x + 120 <= at.x - 18 ||
          tag.x >= at.x + 18 ||
          tag.y + STEP_TAG_HEIGHT <= at.y - 18 ||
          tag.y >= at.y + 18;
        expect(clear).toBe(true);
      }
      tags.slice(i + 1).forEach((other) => {
        expect(
          Math.abs(tag.x - other.x) >= 120 ||
            Math.abs(tag.y - other.y) >= STEP_TAG_HEIGHT,
        ).toBe(true);
      });
    });
  });

  it("leaves a crowded step of a long path without a name", () => {
    const stops = Array.from({ length: 12 }, (_, i) => ({
      at: { x: 300 + (i % 4) * 40, y: 300 + Math.floor(i / 4) * 40 },
      width: 200,
    }));
    expect(stepTags(stops, map)).toContain(null);
  });
});
