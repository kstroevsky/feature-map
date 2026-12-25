import { afterEach, describe, expect, it, vi } from "vitest";
import { fmtDate, fmtWhen } from "./dom";

afterEach(() => vi.unstubAllGlobals());

describe("dates on the page", () => {
  it("are in the page's language, whatever the browser's is", () => {
    vi.stubGlobal("window", { FEATURE_MAP_I18N: { lang: "ru" } });
    expect(fmtDate("2026-12-24T12:00:00Z")).toMatch(/^24 дек\. 2026/);
    expect(fmtWhen("2026-12-24T12:00:00Z")).toMatch(/^24 дек\./);
  });

  it("are in the browser's language when the page has no dictionary", () => {
    vi.stubGlobal("window", {});
    expect(fmtDate("2026-12-24T12:00:00Z")).toBe(
      new Date("2026-12-24T12:00:00Z").toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    );
  });
});
