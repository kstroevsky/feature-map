import { describe, expect, it } from "vitest";
import { createWriteRetrier } from "./write-retry";

describe("Artifact write retry policy", () => {
  it("retries unavailable writes with exponential backoff", async () => {
    const delays: number[] = [];
    let attempts = 0;
    const retry = createWriteRetrier(
      () => true,
      async (milliseconds) => {
        delays.push(milliseconds);
      },
    );

    const result = await retry(async () => {
      attempts += 1;
      if (attempts < 4) throw { code: "unavailable" };
      return "saved";
    });

    expect(result).toBe("saved");
    expect(attempts).toBe(4);
    expect(delays).toEqual([250, 500, 1000]);
  });

  it("preserves the final unavailable error after the retry limit", async () => {
    const failure = { code: "unavailable" };
    const delays: number[] = [];
    let attempts = 0;
    const retry = createWriteRetrier(
      () => true,
      async (milliseconds) => {
        delays.push(milliseconds);
      },
    );

    await expect(
      retry(async () => {
        attempts += 1;
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(attempts).toBe(4);
    expect(delays).toEqual([250, 500, 1000]);
  });

  it("does not retry non-transient failures", async () => {
    const failure = { code: "quota_exceeded" };
    const delays: number[] = [];
    let attempts = 0;
    const retry = createWriteRetrier(
      () => true,
      async (milliseconds) => {
        delays.push(milliseconds);
      },
    );

    await expect(
      retry(async () => {
        attempts += 1;
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(attempts).toBe(1);
    expect(delays).toEqual([]);
  });

  it("does not start a write after permission has been revoked", async () => {
    let attempts = 0;
    const retry = createWriteRetrier(() => false);

    await expect(
      retry(async () => {
        attempts += 1;
        return "saved";
      }),
    ).rejects.toMatchObject({ code: "revoked" });

    expect(attempts).toBe(0);
  });

  it("does not wait or retry when permission is revoked by a failed write", async () => {
    let canWrite = true;
    let attempts = 0;
    const delays: number[] = [];
    const retry = createWriteRetrier(
      () => canWrite,
      async (milliseconds) => {
        delays.push(milliseconds);
      },
    );

    await expect(
      retry(async () => {
        attempts += 1;
        canWrite = false;
        throw { code: "unavailable" };
      }),
    ).rejects.toMatchObject({ code: "revoked" });

    expect(attempts).toBe(1);
    expect(delays).toEqual([]);
  });

  it("stops when write permission is revoked during backoff", async () => {
    let canWrite = true;
    let attempts = 0;
    const retry = createWriteRetrier(
      () => canWrite,
      async () => {
        canWrite = false;
      },
    );

    await expect(
      retry(async () => {
        attempts += 1;
        throw { code: "unavailable" };
      }),
    ).rejects.toMatchObject({ code: "revoked" });

    expect(attempts).toBe(1);
  });
});
