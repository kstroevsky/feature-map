import { afterEach, describe, expect, it, vi } from "vitest";
import type { ViewerItem } from "./types";
import { captionFor } from "./walkthrough-player";

afterEach(() => vi.unstubAllGlobals());

const item = (over: object) =>
  ({ label: "Next", recs: [{ tag: "button" }], ...over }) as ViewerItem;

describe("the caption of a walkthrough step", () => {
  it("is translated with the element's own words in it", () => {
    vi.stubGlobal("window", {
      FeatureMapI18n: { tr: (text: string) => `translated:${text}` },
    });
    expect(captionFor(item({}), "click", null)).toBe("translated:Press “Next”");
    expect(
      captionFor(
        item({ recs: [{ tag: "textarea" }] as ViewerItem["recs"] }),
        null,
        null,
      ),
    ).toBe("translated:Write in “Next”");
    expect(captionFor(item({}), "select", null)).toBe("Next");
  });
});
