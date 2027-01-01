import { expect, it } from "vitest";
import { PM_COLLECTIONS } from "../../panel/src/state/pm-database";
import { COLLECTIONS } from "../src/data/documents";

it("keeps every kind of decision that the panel saves", () => {
  expect([...COLLECTIONS].sort()).toEqual(Object.values(PM_COLLECTIONS).sort());
});
