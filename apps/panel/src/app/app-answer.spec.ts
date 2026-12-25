import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { answerStanding, earlierAnswer } from "./app-answer";

const HERE = "Nothing has changed in the cited code since someone looked.";
const carried = (commit: string) =>
  `Read at ${commit}, on other code; the cited code is the same here.`;
const WHY = {
  around: "The line is still there, but the code around it changed.",
  unprinted: "The place it points to cannot be compared.",
  gone: "The cited line is gone.",
  file: "The cited file changed or is gone.",
  stronger: "The app check now finds it in the code.",
  uncited: "It cites no code, and it was read elsewhere.",
  disagree: "Two answers disagree about this code.",
} as const;
const labelOf = (state: string) => "label of " + state;

describe("what the drawer says behind an answer", () => {
  it("says whether the cited code is the same", () => {
    expect(answerStanding({ s: "in", st: "here" })).toBe(HERE);
    expect(answerStanding({ s: "in", st: "carried", c: "3f2a91c" })).toBe(
      carried("3f2a91c"),
    );
  });

  it("says nothing about an answer that does not record its code", () => {
    expect(answerStanding({ s: "in" })).toBeNull();
    expect(answerStanding(undefined)).toBeNull();
    // Recorded outside git and read inside: there is no commit to name.
    expect(answerStanding({ s: "in", st: "carried" })).toBeNull();
  });

  it("gives an answer to check again with its label, note and reason", () => {
    expect(
      earlierAnswer(
        {
          s: "partial",
          w: "around",
          n: "Only CSV",
          by: "claude",
          at: "2026-12-20",
        },
        labelOf,
      ),
    ).toEqual({
      label: "label of partial",
      by: "claude · 2026-12-20",
      note: "Only CSV",
      why: WHY.around,
    });
  });

  it("names every reason, and leaves out what was not said", () => {
    for (const [w, why] of Object.entries(WHY))
      expect(earlierAnswer({ s: "in", w }, labelOf)).toEqual({
        label: "label of in",
        by: "",
        note: "",
        why,
      });
    expect(earlierAnswer(undefined, labelOf)).toBeNull();
  });

  it("is translated into Russian, with any commit", () => {
    const read = (file: string) =>
      fs.readFileSync(path.resolve("tool/panel/i18n", file), "utf8");
    const context = {
      window: { FEATURE_MAP_I18N: JSON.parse(read("ru.json")) } as {
        FEATURE_MAP_I18N: unknown;
        FeatureMapI18n?: { tr: (text: string) => string };
      },
      document: { documentElement: { lang: "en" } },
    };
    vm.runInNewContext(read("translate.js"), context);
    const tr = context.window.FeatureMapI18n!.tr;
    const table: Array<[string, string]> = [
      [
        HERE,
        "С тех пор как код читали, в указанных местах ничего не изменилось.",
      ],
      ...["3f2a91c", "0000000"].map((c): [string, string] => [
        carried(c),
        `Прочитано на ${c}, в другом коде; указанные места здесь такие же.`,
      ]),
      ["Earlier answer, to check again", "Прежний ответ, проверьте снова"],
      [WHY.around, "Строка на месте, но код вокруг неё изменился."],
      [WHY.unprinted, "Место, на которое указывает ответ, не с чем сравнить."],
      [WHY.gone, "Указанной строки больше нет."],
      [WHY.file, "Указанный файл изменился или удалён."],
      [WHY.stronger, "Теперь проверка приложения находит это в коде."],
      [WHY.uncited, "Ответ не указывает на код, а читали его в другом месте."],
      [WHY.disagree, "Два ответа об этом коде расходятся."],
    ];
    for (const [english, russian] of table) expect(tr(english)).toBe(russian);
  });
});
