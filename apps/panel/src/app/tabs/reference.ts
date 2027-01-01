// Reference: below what the project wrote itself, the map explains its own words and says what it was made from.
import { codeNote } from "../app-code";
import { byId, el, fmtDate, plural, T } from "../dom";
import type { AppFeatureRow } from "../globals";
import {
  APPD,
  CURRENT,
  FBD,
  feats,
  hasFB,
  pageCode,
  phCls,
  PHASES,
  phShort,
  progressOf,
  progressShown,
  PROJECT,
  STATUS,
} from "../project-data";
import { effPhase } from "../selectors";

type Row = [term: Node | string, meaning: string, count?: number | null];

/** A mark or a missing phase that no feature has needs no explaining. */
const used = (rows: Row[]) => rows.filter((row) => row[2]);

const part = (title: string, rows: Row[]) =>
  rows.length
    ? el("section", { class: "prose-sec" }, [
        el("h2", { text: T(title) }),
        el(
          "div",
          { class: "card srcs" },
          rows.map(([term, meaning, count]) =>
            el("div", null, [
              el("b", null, [term]),
              ...(meaning || count != null
                ? [
                    el("span", {
                      text: [
                        meaning && T(meaning),
                        count == null
                          ? ""
                          : T(plural(count, "feature")).replace(" ", "\u00a0"),
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    }),
                  ]
                : []),
            ]),
          ),
        ),
      ])
    : null;

const count = (is: (r: AppFeatureRow) => boolean) => feats.filter(is).length;

/** A kind of mark as it stands beside features everywhere else. */
const mark = (cls: string, title: string) =>
  el("span", { class: "st " + cls, text: T(title) });

export function renderReference(): void {
  const code = codeNote(pageCode(), fmtDate);
  const canvases = ((hasFB && FBD?.canvases) || []) as Array<{
    title: string;
    boards: unknown[];
  }>;
  const view = byId("v-map")!;
  view.ariaLabel = T("How to read this map");
  view.replaceChildren(
    ...[
      part(
        "Phases",
        PHASES.filter(
          (p) => p.k !== "-" || count((r) => effPhase(r) === "-"),
        ).map((p) => [
          el("span", null, [
            el("span", { class: phCls(p.k), text: T(phShort(p.k)) }),
            p.k === CURRENT ? " · " + T("now") : "",
          ]),
          p.s || (p.t === phShort(p.k) ? "" : p.t),
          count((r) => effPhase(r) === p.k),
        ]),
      ),
      part(
        "In the app",
        used(
          (APPD ? progressShown() : []).map((x) => [
            mark("in-" + x.k, x.t),
            x.s,
            count((r) => progressOf(r) === x.k),
          ]),
        ),
      ),
      part(
        "Design",
        used(
          STATUS.map((x) => [
            mark(x.k, x.t),
            x.s || "",
            count((r) => r.status === x.k),
          ]),
        ),
      ),
      part(
        "Rules",
        (PROJECT.rules || []).map((rule) => [rule, ""]),
      ),
      part("Made from", [
        [T("Feature list"), PROJECT.summary || "", feats.length],
        ...canvases.map(
          (c): Row => [c.title, plural(c.boards.length, "board")],
        ),
        ...(code ? [[T("Code"), code] as Row] : []),
      ]),
    ].filter((x): x is HTMLElement => !!x),
  );
}
