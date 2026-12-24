import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  codeNote,
  codeTitle,
  progressKinds,
  statusText,
  whereBuilt,
} from "./app-code";

const at = "2026-01-02T12:00:00Z";
const commit = "3f2a91c0d4e5f60718293a4b5c6d7e8f90a1b2c3";
const date = () => "2 Jan 2026";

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
const ru = context.window.FeatureMapI18n!.tr;
const en = (text: string) => text;

describe("the overview's line about the code a page was read from", () => {
  it("names the branch, the commit and its date", () => {
    expect(codeNote({ branch: "feat/next", commit, at }, date)).toBe(
      "Read from feat/next at 3f2a91c, 2 Jan 2026",
    );
  });

  it("says so when what was read had not been committed", () => {
    expect(codeNote({ branch: "main", commit, at, changed: true }, date)).toBe(
      "Read from main at 3f2a91c, 2 Jan 2026, with changes not yet committed",
    );
  });

  it("names no branch for a detached checkout", () => {
    expect(codeNote({ branch: "", commit, at }, date)).toBe(
      "Read at 3f2a91c, 2 Jan 2026",
    );
  });

  it("calls a local page what it is, changed or not", () => {
    const page = { branch: "main", commit, at, here: true as const };
    for (const code of [page, { ...page, changed: true as const }])
      expect(codeNote(code, date)).toBe(
        "Local page of this checkout, not the published map",
      );
  });

  it("has no line without a commit", () => {
    expect(codeNote(null, date)).toBeNull();
    expect(codeNote(undefined, date)).toBeNull();
  });

  it("is translated into Russian", () => {
    const dates = ["2 янв. 2026 г.", "Jan 2, 2026"];
    for (const day of dates) {
      const said = (code: Parameters<typeof codeNote>[0]) =>
        ru(codeNote(code, () => day)!);
      expect(said({ branch: "feat/next", commit, at })).toBe(
        `Прочитано из feat/next на 3f2a91c, ${day}`,
      );
      expect(said({ branch: "main", commit, at, changed: true })).toBe(
        `Прочитано из main на 3f2a91c, ${day}, с незакоммиченными изменениями`,
      );
      expect(said({ branch: "", commit, at })).toBe(
        `Прочитано на 3f2a91c, ${day}`,
      );
      expect(said({ branch: "", commit, at, changed: true })).toBe(
        `Прочитано на 3f2a91c, ${day}, с незакоммиченными изменениями`,
      );
      expect(said({ branch: "main", commit, at, here: true })).toBe(
        "Локальная страница этой копии кода, не опубликованная карта",
      );
    }
  });
});

describe("a map of several branches", () => {
  const branch = (name: string, sha: string) => ({
    branch: name,
    commit: sha.repeat(40),
    at,
  });
  const three = [
    branch("feat/next", "a"),
    branch("fix/tempo", "b"),
    branch("spike", "c"),
  ];
  const code = { branch: "main", commit, at };

  it("says how many more were read, and names them in the title", () => {
    const line = (branches: typeof three) =>
      codeNote({ ...code, branches }, date)!;
    expect(line(three)).toBe(
      "Read from main at 3f2a91c, 2 Jan 2026, and 3 other branches",
    );
    expect(line(three.slice(1, 2))).toBe(
      "Read from main at 3f2a91c, 2 Jan 2026, and 1 other branch",
    );
    expect(ru(line(three))).toBe(
      "Прочитано из main на 3f2a91c, 2 Jan 2026, и ещё из 3 веток",
    );
    expect(ru(line(three.slice(1, 2)))).toBe(
      "Прочитано из main на 3f2a91c, 2 Jan 2026, и ещё из 1 ветки",
    );
    expect(codeTitle({ ...code, branches: three.slice(0, 2) }, date)).toBe(
      "feat/next · aaaaaaa · 2 Jan 2026\nfix/tempo · bbbbbbb · 2 Jan 2026",
    );
  });

  it("says where a feature is when the branches differ", () => {
    const only = {
      s: "code",
      v: { s: "in" },
      o: "feat/next",
      on: [
        ["feat/next", "code"],
        ["spike", "mention"],
      ] as Array<[string, string]>,
    };
    expect(whereBuilt(only, "main", en)).toBe(
      "main: not found · feat/next: built · spike: possibly in the code",
    );
    expect(whereBuilt(only, "main", ru)).toBe(
      "main: не найдено · feat/next: сделано · spike: возможно, есть в коде",
    );
    // Found by its words there, which nobody has read.
    const unread = { s: only.s, o: only.o, on: only.on };
    expect(whereBuilt(unread, "main", en)).toContain(
      "feat/next: found in the code",
    );
    expect(
      whereBuilt(
        { s: "partial", v: { s: "partial" }, on: [["feat/next", "ui"]] },
        "main",
        ru,
      ),
    ).toBe("main: сделано частично · feat/next: сделано");
    expect(
      whereBuilt({ s: "removed", on: [["old", "code"]] }, "main", ru),
    ).toBe("main: убрано из приложения · old: найдено в коде");
  });

  it("gives the main line's own state when only a branch has it", () => {
    const only = {
      s: "code",
      o: "a",
      on: [["a", "code"]] as [[string, string]],
    };
    expect(whereBuilt({ ...only, m: "missing" }, "main", en)).toBe(
      "main: not built · a: found in the code",
    );
    expect(whereBuilt({ ...only, m: "mention" }, "main", ru)).toBe(
      "main: возможно, есть в коде · a: найдено в коде",
    );
  });

  it("tells an agent that only a branch has it", () => {
    const label = "In the app's code";
    expect(statusText(label, { s: "code", o: "feat/a" }, "main")).toBe(
      "In the app's code, only on the branch feat/a, not on main",
    );
    expect(statusText(label, { s: "code" }, "main")).toBe(label);
    expect(statusText(label, null, "main")).toBe(label);
  });

  it("changes nothing on a page of one branch", () => {
    const kinds = [{ k: "built" }, { k: "branch" }, { k: "partial" }];
    const shown = (by: Parameters<typeof progressKinds>[1]) =>
      progressKinds(kinds, by).map((x) => x.k);
    expect(shown({ a: { s: "code" } })).toEqual(["built", "partial"]);
    expect(shown({ a: { s: "code" }, b: { s: "code", o: "x" } })).toEqual([
      "built",
      "branch",
      "partial",
    ]);
    expect(codeTitle(code, date)).toBeUndefined();
    expect(whereBuilt({ s: "code" }, "main", en)).toBeNull();
    expect(whereBuilt(null, "main", en)).toBeNull();
  });

  it("has its category in Russian", () => {
    expect(ru("Only on a branch")).toBe("Только в ветке");
    expect(ru("only on a branch")).toBe("только в ветке");
    expect(ru("Another branch of the code has it, the main one does not")).toBe(
      "Есть в другой ветке кода, в основной нет",
    );
  });
});
