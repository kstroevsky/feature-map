import { describe, expect, it } from "vitest";
import { featureIdsFromReference } from "./feature-reference";

describe("featureIdsFromReference", () => {
  it("extracts IDs while preserving order and repeated references", () => {
    expect(
      featureIdsFromReference("export:2 audit-log export:1~compact"),
    ).toEqual(["export", "audit-log", "export"]);
  });

  it("handles variant and step suffixes in either supported order", () => {
    expect(featureIdsFromReference("export~compact:1 settings:2~wide")).toEqual(
      ["export", "settings"],
    );
  });

  it("ignores empty references and malformed empty tokens", () => {
    expect(featureIdsFromReference(undefined)).toEqual([]);
    expect(featureIdsFromReference("  :1  ~compact   ")).toEqual([]);
  });
});
