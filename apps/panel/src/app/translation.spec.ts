// The page in Russian: whole sentences are translated, and the project's own words in them stay as they are written.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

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

describe("the page in Russian", () => {
  it.each([
    [
      "Drawn, not clickable · from the feature list",
      "Нарисовано, но не кликабельно · из списка функций",
    ],
    ["Not drawn · not phased", "Не нарисовано · без этапа"],
    ["Not phased · No phase yet", "Без этапа · этап ещё не назначен"],
    ["Drawn on ", "Нарисовано на "],
    ["Since your last visit: ", "С вашего прошлого визита: "],
    ["Loading the design…", "Загрузка дизайна…"],
    ["Element 1 of 3", "Элемент 1 из 3"],
    ["3 of 12 match", "3 из 12 подходят"],
    [
      "Also needs 2 features with no phase yet",
      "Также нужны 2 функции без этапа",
    ],
    ["No features yet.", "Функций пока нет."],
    ["Show all 7", "Показать все 7"],
    [
      "The design did not load here; open it on the design.",
      "Дизайн здесь не загрузился; откройте его в просмотре дизайна.",
    ],
    [
      "No design board is bound to this way.",
      "К этому варианту не привязан ни один макет.",
    ],
    [
      "Every bound element this screen shows is outlined. Press Play to walk through 2 steps.",
      "Обведены все привязанные элементы, которые видны на этом экране. Нажмите «Проиграть шаги», чтобы пройти 2 шага.",
    ],
    [" of 4 ready to build", " из 4 готово к разработке"],
    [" of 8 designed and decided", " из 8 нарисованы и решены"],
    ["Decided by Anna · 2 Dec", "Решено: Anna · 2 Dec"],
    [
      "Undo: Move 2 features to #1 in “Your queue” (⌘Z)",
      "Отменить: Переставить на место 1 в «Ваша очередь»: 2 функции (⌘Z)",
    ],
    ["Next feature (])", "Следующая функция (])"],
  ])("says all of %s", (english, russian) => {
    expect(tr(english)).toBe(russian);
  });

  it.each([
    ["Details: Works from Home", "Подробности: Works from Home"],
    [
      "Show Step of the way on the design: 1 element",
      "Показать в дизайне: Step of the way (1 элемент)",
    ],
    ["Your call on Out of Office", "Ваше решение: Out of Office"],
    ["Decision on Show the price?", "Решение: Show the price?"],
    ["Priority for Not now", "Приоритет для Not now"],
    ["Status of Not now", "Статус: Not now"],
    [
      "Bound on the same board · with Works from Home, Next",
      "Привязаны к одному макету · вместе с: Works from Home, Next",
    ],
    ["Out of Office needs Sign in", "Out of Office зависит от Sign in"],
    [
      "How people move through Next Step, step by step across screens. Each step names its screen and the features it uses; steps on a bound design play as one walkthrough, and the rest show where the design is missing. ",
      "Как люди пользуются продуктом Next Step: шаг за шагом, от экрана к экрану. У каждого шага указаны экран и функции; шаги с привязанным дизайном проигрываются одним проходом, а остальные показывают, где дизайна не хватает. ",
    ],
    ["Write in “Step”", "Написать в «Step»"],
    ["− button “Show the price”", "− кнопка «Show the price»"],
    ["Remove from “Not now”", "Убрать из «Not now»"],
    [
      "“Pay now” is gone from Main.html; the closest element now is button “Pay” (82% alike).",
      "«Pay now» больше нет в Main.html; ближайший элемент теперь — кнопка «Pay» (сходство 82%).",
    ],
    [
      "Boards updated: Main.html, Next.html (new).",
      "Обновлены макеты: Main.html, Next.html (новый).",
    ],
  ])("keeps the project's words in %s", (english, russian) => {
    expect(tr(english)).toBe(russian);
  });

  it.each([
    "Works from Home",
    "Out of Office",
    "Confirmed Orders",
    "Show the price",
    "Not now",
    "Costs $1 or $&",
  ])("leaves the name %s as it is", (name) => {
    expect(tr(name)).toBe(name);
    expect(tr(`Details: ${name}`)).toBe(`Подробности: ${name}`);
  });
});
