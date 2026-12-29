import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { BoardTableBody } from "./board-table";

describe("BoardTableBody", () => {
  it("renders the existing board table cells, counts and navigation affordances", () => {
    const markup = renderToStaticMarkup(
      <table>
        <tbody>
          <BoardTableBody
            onSelectBoard={() => {}}
            t={(text) => text}
            rows={[
              {
                id: "primary",
                title: "Account",
                tier: "official",
                primaryTier: true,
                subtitle: "account.html",
                files: [],
                use: "Account settings",
                note: "Draft",
                screens: "S1 S2",
                featureCount: 3,
                boundCount: 2,
                walkthroughCount: 1,
                externalUrl: "https://example.test/account",
              },
              {
                id: "other",
                title: "Unbound",
                tier: "",
                primaryTier: false,
                subtitle: "",
                files: [],
                use: "",
                note: "",
                screens: "—",
                featureCount: 0,
                boundCount: 0,
                walkthroughCount: 0,
                externalUrl: "",
              },
            ]}
          />
        </tbody>
      </table>,
    );

    expect(markup).toContain('<span class="tier t1">official</span>');
    expect(markup).toContain(
      'aria-label="Show the 3 features drawn on Account"',
    );
    expect(markup).toContain("2 bound");
    expect(markup).toContain("1 walkthrough");
    expect(markup).toContain("Not bound");
    expect(markup).toContain(
      'aria-label="Show the 3 features drawn on Account"',
    );
    expect(markup).toContain('rel="noopener"');
    expect(markup).toContain("account.html");
    expect(markup).toContain('data-i18n-skip=""');
    expect(markup.match(/<tr/g)).toHaveLength(2);
  });

  it("escapes user-supplied project strings", () => {
    const markup = renderToStaticMarkup(
      <table>
        <tbody>
          <BoardTableBody
            onSelectBoard={() => {}}
            t={(text) => text}
            rows={[
              {
                id: "unsafe",
                title: "<img src=x onerror=alert(1)>",
                tier: "",
                primaryTier: false,
                subtitle: "",
                files: [],
                use: "",
                note: "",
                screens: "—",
                featureCount: 0,
                boundCount: 0,
                walkthroughCount: 0,
                externalUrl: "",
              },
            ]}
          />
        </tbody>
      </table>,
    );
    expect(markup).toContain("&lt;img");
    expect(markup).not.toContain("<img");
  });
});
