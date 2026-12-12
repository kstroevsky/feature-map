import { describe, expect, it, vi } from "vitest";
import { createDocumentOperationClock } from "./document-operation-clock";

describe("document operation clock", () => {
  it("creates a 128-bit hexadecimal session ID with Web Crypto", () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      bytes.forEach((_byte, index) => {
        bytes[index] = index;
      });
      return bytes;
    });
    const clock = createDocumentOperationClock({
      crypto: { getRandomValues },
    });

    expect(clock.sessionId).toBe("000102030405060708090a0b0c0d0e0f");
    expect(getRandomValues).toHaveBeenCalledOnce();
  });

  it("uses the timestamp and random fallback when Web Crypto is unavailable", () => {
    const clock = createDocumentOperationClock({
      crypto: null,
      now: () => 12345,
      random: () => 0.5,
    });

    expect(clock.sessionId).toBe("9ix-i");
  });

  it("falls back when Web Crypto throws", () => {
    const clock = createDocumentOperationClock({
      crypto: {
        getRandomValues() {
          throw new Error("unavailable");
        },
      },
      now: () => 42,
      random: () => 0.25,
    });

    expect(clock.sessionId).toBe("16-9");
  });

  it("keeps the operation ID format and monotonically increasing base-36 sequence", () => {
    const clock = createDocumentOperationClock({
      crypto: null,
      now: () => 1,
      random: () => 0.5,
    });

    expect(clock.currentSequence()).toBe(0);
    expect(clock.nextOperation()).toEqual({
      operationId: `${clock.sessionId}-1`,
      sequence: 1,
    });

    let last = clock.nextOperation();
    for (let index = 3; index <= 36; index += 1) {
      last = clock.nextOperation();
    }

    expect(last).toEqual({
      operationId: `${clock.sessionId}-10`,
      sequence: 36,
    });
    expect(clock.currentSequence()).toBe(36);
  });

  it("keeps session counters independent between clock instances", () => {
    let instance = 0;
    const crypto = {
      getRandomValues(bytes: Uint8Array) {
        bytes.fill(instance);
        instance += 1;
        return bytes;
      },
    };
    const first = createDocumentOperationClock({ crypto });
    const second = createDocumentOperationClock({ crypto });

    expect(first.sessionId).not.toBe(second.sessionId);
    expect(first.nextOperation().sequence).toBe(1);
    expect(first.currentSequence()).toBe(1);
    expect(second.currentSequence()).toBe(0);
    expect(second.nextOperation().sequence).toBe(1);
  });

  it("recognizes versions from its own session only", () => {
    const clock = createDocumentOperationClock({
      crypto: null,
      now: () => 1,
      random: () => 0.5,
    });
    const first = clock.nextOperation();
    const second = clock.nextOperation();

    expect(
      clock.sameSessionVersion(
        { operationId: first.operationId },
        { operationId: second.operationId },
      ),
    ).toBe(true);
    expect(
      clock.sameSessionVersion(
        { operationId: first.operationId },
        { operationId: "another-session-1" },
      ),
    ).toBe(false);
    expect(
      clock.sameSessionVersion({ operationId: first.operationId }, undefined),
    ).toBe(false);
    expect(
      clock.sameSessionVersion(
        { operationId: `${clock.sessionId}-` },
        { operationId: first.operationId },
      ),
    ).toBe(true);
    expect(
      clock.sameSessionVersion(
        { operationId: 1 },
        { operationId: first.operationId },
      ),
    ).toBe(false);
  });

  it("does not change the read revision while asynchronous work is pending", async () => {
    const clock = createDocumentOperationClock({
      crypto: null,
      now: () => 1,
      random: () => 0.5,
    });
    const readRevision = clock.currentSequence();

    await Promise.resolve();

    expect(clock.currentSequence()).toBe(readRevision);
    expect(clock.nextOperation().sequence).toBe(readRevision + 1);
  });
});
