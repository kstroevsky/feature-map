import { describe, expect, it } from "vitest";
import {
  compareKeys,
  matchesRow,
  sorted,
  type Facet,
  type FilterState,
  type SearchRow,
} from "./feature-filter";

const feature: SearchRow = {
  id: "f-1",
  kind: "feature",
  name: "Fast sessions",
  desc: "Edit notes",
  area: "Studio",
  src: "Canvas 2",
  pnote: "Pending",
  boardIds: ["board-a", "board-b"],
};
const facets: Facet<SearchRow>[] = [
  { k: "phase", get: () => ["now"] },
  { k: "ready", get: () => ["unverified", "open"] },
  { k: "area", get: (row) => [row.area] },
];
const filters: FilterState = {
  includeSuggestions: false,
  selected: { phase: [], ready: [], area: [] },
  source: "",
  onlyIds: null,
  query: "",
  note: "PM note",
};

describe("core filtering, matching the legacy panel", () => {
  it("searches the original concatenation of fields and PM notes, matching all words", () => {
    for (const word of [
      "fast",
      "sessions",
      "edit",
      "studio",
      "canvas",
      "pending",
      "pm",
      "f-1",
    ]) {
      expect(matchesRow(feature, facets, { ...filters, query: word })).toBe(
        true,
      );
    }
    expect(
      matchesRow(feature, facets, { ...filters, query: "fast   edit\tPM" }),
    ).toBe(false);
    expect(
      matchesRow(feature, facets, { ...filters, query: "fast   edit\tpm" }),
    ).toBe(true);
    expect(matchesRow(feature, facets, { ...filters, query: "slow" })).toBe(
      false,
    );
    expect(matchesRow(feature, facets, { ...filters, query: "  \t " })).toBe(
      true,
    );
    expect(
      matchesRow(feature, facets, { ...filters, query: "note", note: "" }),
    ).toBe(true);
    expect(
      matchesRow(feature, facets, {
        ...filters,
        query: "from PM",
        note: "from PM",
      }),
    ).toBe(false);
  });

  it("applies facets across groups with OR matching inside each facet, including skip", () => {
    const selected = {
      phase: ["now", "later"],
      ready: ["open"],
      area: ["Other"],
    };
    expect(matchesRow(feature, facets, { ...filters, selected })).toBe(false);
    expect(matchesRow(feature, facets, { ...filters, selected }, "area")).toBe(
      true,
    );
    expect(
      matchesRow(
        feature,
        facets,
        { ...filters, selected: { ...selected, ready: ["closed"] } },
        "area",
      ),
    ).toBe(false);
    expect(
      matchesRow(feature, facets, {
        ...filters,
        selected: { phase: [], ready: [], area: ["Studio"] },
      }),
    ).toBe(true);
    expect(matchesRow(feature, facets, { ...filters, selected: {} })).toBe(
      true,
    );
  });

  it("keeps suggestion, board and selected-id filters independent", () => {
    expect(matchesRow({ ...feature, kind: "add" }, facets, filters)).toBe(
      false,
    );
    expect(
      matchesRow({ ...feature, kind: "add" }, facets, {
        ...filters,
        includeSuggestions: true,
      }),
    ).toBe(true);
    expect(
      matchesRow(feature, facets, {
        ...filters,
        source: "board-b",
        onlyIds: ["f-1"],
      }),
    ).toBe(true);
    expect(matchesRow(feature, facets, { ...filters, source: "unknown" })).toBe(
      false,
    );
    expect(matchesRow(feature, facets, { ...filters, onlyIds: [] })).toBe(
      false,
    );
    expect(matchesRow(feature, facets, { ...filters, onlyIds: ["f-2"] })).toBe(
      false,
    );
    expect(matchesRow(feature, facets, filters)).toBe(true);
  });
});

describe("core legacy multi-key sorting", () => {
  it("compares lexicographically with original key and prefix semantics", () => {
    expect(compareKeys([1, "a"], [1, "b"])).toBe(-1);
    expect(compareKeys([1, "c"], [1, "b"])).toBe(1);
    expect(compareKeys([1, "a"], [1, "a"])).toBe(0);
    expect(compareKeys([1], [1, "extra"])).toBe(0);
  });

  it("sorts ascending and descending without changing input and keeps equal keys stable", () => {
    const rows = [
      { id: "c", phase: 2, pos: 2 },
      { id: "a", phase: 1, pos: 1 },
      { id: "b", phase: 1, pos: 1 },
      { id: "d", phase: 1, pos: 2 },
    ];
    const key = (row: (typeof rows)[number]) => [row.phase, row.pos];
    expect(sorted(rows, key, 1).map((row) => row.id)).toEqual([
      "a",
      "b",
      "d",
      "c",
    ]);
    expect(sorted(rows, key, -1).map((row) => row.id)).toEqual([
      "c",
      "d",
      "a",
      "b",
    ]);
    expect(sorted(rows, key, 1).map((row) => row.id)).toEqual([
      "a",
      "b",
      "d",
      "c",
    ]);
    expect(sorted([], key, 1)).toEqual([]);
    expect(rows.map((row) => row.id)).toEqual(["c", "a", "b", "d"]);
  });
});
