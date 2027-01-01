import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "../../../../test/render-markup";
import type { ServerRole, ServerThread } from "../link";
import { Comments } from "./comments";
import { translator } from "./words";

const threads: ServerThread[] = [
  {
    id: "t",
    place: "f-a",
    title: "Sign in",
    resolved: null,
    messages: [
      { id: "1", by: "p-1", at: "2026-01-01T10:00:00Z", text: "<b>Why?</b>" },
      { id: "2", by: "p-2", at: "2026-01-01T11:00:00Z", text: "Because." },
    ],
  },
];

const show = (me: string, role: ServerRole, language = "en") =>
  renderToStaticMarkup(
    <Comments
      threads={threads}
      names={{ "p-1": "Anna", "p-2": "Boris" }}
      me={{ id: me, role }}
      place="f-a"
      title="Sign in"
      language={language}
      t={translator(language)}
      send={async () => {}}
      onClose={() => {}}
    />,
  );

describe("comments", () => {
  it("shows who wrote what, as plain text", () => {
    const html = show("p-9", "viewer");
    expect(html).toContain("Anna");
    expect(html).toContain("Boris");
    expect(html).toContain("&lt;b");
    expect(html).not.toContain("<b>Why");
  });

  it("offers each person only what the server will accept", () => {
    const offers = (me: string, role: ServerRole) => {
      const html = show(me, role);
      return {
        resolve: html.includes("Resolve"),
        remove: html.split("Delete").length - 1,
      };
    };
    expect(offers("p-9", "viewer")).toEqual({ resolve: false, remove: 0 });
    expect(offers("p-1", "viewer")).toEqual({ resolve: true, remove: 1 });
    expect(offers("p-2", "viewer")).toEqual({ resolve: false, remove: 1 });
    expect(offers("p-9", "editor")).toEqual({ resolve: true, remove: 0 });
    expect(offers("p-9", "owner")).toEqual({ resolve: true, remove: 2 });
  });

  it("speaks Russian on a Russian map, with no English left", () => {
    const html = show("p-9", "owner", "ru").replace(
      /Anna|Boris|Sign in|Because\.|&lt;b(?:&gt;|>)Why\?&lt;\/b(?:&gt;|>)/g,
      "",
    );
    expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/[A-Za-z]{2,}/);
    expect(html).toContain("Комментарии");
  });
});
