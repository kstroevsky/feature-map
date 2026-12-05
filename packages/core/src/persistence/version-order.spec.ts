import { describe, expect, it } from "vitest";
import { compareDocumentVersions as compare } from "./version-order";

const session = "current-session";

describe("document version ordering", () => {
  it("keeps empty and historical documents comparable", () => {
    expect(compare(null, undefined, session)).toBe(0);
    expect(compare({}, null, session)).toBe(1);
    expect(compare(null, {}, session)).toBe(-1);
    expect(compare({}, {}, session)).toBe(0);
    expect(
      compare({ at: "invalid" }, { at: "2026-12-01T10:00:00Z" }, session),
    ).toBe(-1);
    expect(compare({ at: "2026-12-01T10:00:00Z" }, {}, session)).toBe(1);
  });

  it("orders same-session writes by their sequence across identical and skewed clocks", () => {
    const first = {
      operationId: "current-session-9",
      at: "2026-12-05T13:00:00Z",
    };
    const second = {
      operationId: "current-session-a",
      at: "2026-12-05T12:00:00Z",
    };
    expect(compare(second, first, session)).toBe(1);
    expect(compare(first, second, session)).toBe(-1);
    expect(compare(second, second, session)).toBe(0);
  });

  it("orders cross-session changes by timestamp then operation id and actor", () => {
    const older = { operationId: "foreign-z", at: "2026-12-04T10:00:00Z" };
    const newer = {
      operationId: "current-session-1",
      at: "2026-12-05T10:00:00Z",
    };
    expect(compare(newer, older, session)).toBe(1);
    expect(compare(older, newer, session)).toBe(-1);
    expect(compare({ operationId: "z" }, { operationId: "a" }, session)).toBe(
      1,
    );
    expect(compare({ by: "bob" }, { by: "anna" }, session)).toBe(1);
    expect(compare({ by: null }, {}, session)).toBe(0);
  });

  it("retains legacy fallback for malformed operation counters", () => {
    const sameTime = "2026-12-05T10:00:00Z";
    expect(
      compare(
        { operationId: "current-session-!", at: sameTime },
        { operationId: "current-session-1", at: sameTime },
        session,
      ),
    ).toBe(-1);
    expect(
      compare(
        { operationId: "current-session-zzzzzzzzzzzzzzzzzz", at: sameTime },
        { operationId: "current-session-1", at: sameTime },
        session,
      ),
    ).toBe(1);
  });
});
