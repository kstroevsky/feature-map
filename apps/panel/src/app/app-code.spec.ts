import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { codeNote } from "./app-code";

const at = "2026-01-02T12:00:00Z";
const commit = "3f2a91c0d4e5f60718293a4b5c6d7e8f90a1b2c3";
const date = () => "2 Jan 2026";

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
    const dates = ["2 янв. 2026 г.", "Jan 2, 2026"];
    for (const day of dates) {
      const said = (code: Parameters<typeof codeNote>[0]) =>
        tr(codeNote(code, () => day)!);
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
