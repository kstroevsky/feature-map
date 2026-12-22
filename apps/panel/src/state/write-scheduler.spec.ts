import { describe, expect, it } from "vitest";
import { createDocumentWriteScheduler } from "./write-scheduler";

describe("document write scheduler", () => {
  it("serializes writes for the same document in enqueue order", async () => {
    const scheduler = createDocumentWriteScheduler();
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstWrite = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = scheduler.enqueue("feat/a", async () => {
      events.push("first:start");
      await firstWrite;
      events.push("first:end");
      return "first";
    });
    const second = scheduler.enqueue("feat/a", async () => {
      events.push("second");
      return "second";
    });

    await Promise.resolve();
    expect(events).toEqual(["first:start"]);

    releaseFirst();
    await expect(Promise.all([first, second])).resolves.toEqual([
      "first",
      "second",
    ]);
    expect(events).toEqual(["first:start", "first:end", "second"]);
  });

  it("allows different documents to progress independently", async () => {
    const scheduler = createDocumentWriteScheduler();
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstWrite = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = scheduler.enqueue("feat/a", async () => {
      events.push("a:start");
      await firstWrite;
      events.push("a:end");
    });
    const second = scheduler.enqueue("feat/b", async () => {
      events.push("b");
    });

    await second;
    expect(events).toEqual(["a:start", "b"]);

    releaseFirst();
    await first;
    expect(events).toEqual(["a:start", "b", "a:end"]);
  });

  it("starts a new queue after a settled write failure", async () => {
    const scheduler = createDocumentWriteScheduler();
    const failure = new Error("write failed");

    await expect(
      scheduler.enqueue("feat/a", async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);

    await expect(
      scheduler.enqueue("feat/a", async () => "saved"),
    ).resolves.toBe("saved");
  });

  it("runs queued writes after a preceding write rejects", async () => {
    const scheduler = createDocumentWriteScheduler();
    const failure = new Error("write failed");
    let rejectFirst!: (error: Error) => void;
    const firstWrite = new Promise<void>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const events: string[] = [];

    const first = scheduler.enqueue("feat/a", async () => {
      events.push("first:start");
      await firstWrite;
    });
    const second = scheduler.enqueue("feat/a", async () => {
      events.push("second");
      return "saved";
    });

    await Promise.resolve();
    rejectFirst(failure);

    await expect(first).rejects.toBe(failure);
    await expect(second).resolves.toBe("saved");
    expect(events).toEqual(["first:start", "second"]);
  });

  it("supports synchronous no-op results", async () => {
    const scheduler = createDocumentWriteScheduler();

    await expect(scheduler.enqueue("feat/a", () => false)).resolves.toBe(false);
  });
});
