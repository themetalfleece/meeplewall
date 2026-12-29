import type { SessionLock } from "@meeplewall/db/locks";
import type { RunnableWorker } from "@meeplewall/worker-runtime/worker-process";
import { describe, expect, it } from "vitest";
import { LockHoldingWorker } from "./worker.ts";

/** A worker that runs until stopped. */
class FakeWorker implements RunnableWorker {
  isStopping = false;
  #finish: () => void = () => undefined;

  stop(): void {
    this.isStopping = true;
    this.#finish();
  }

  run(): Promise<void> {
    return new Promise((resolve) => {
      this.#finish = resolve;
    });
  }
}

/** A worker whose job in hand finishes only when the test says, stop or not. */
class BusyWorker implements RunnableWorker {
  isStopping = false;
  finished = false;
  #finish: () => void = () => undefined;

  stop(): void {
    this.isStopping = true;
  }

  run(): Promise<void> {
    return new Promise((resolve) => {
      this.#finish = () => {
        this.finished = true;
        resolve();
      };
    });
  }

  finishJob(): void {
    this.#finish();
  }
}

/** A lock whose loss the test triggers. */
function fakeLock(): { lock: SessionLock; lose: (error: Error) => void } {
  let lose: (error: Error) => void = () => undefined;
  const lost = new Promise<never>((_resolve, reject) => {
    lose = reject;
  });
  lost.catch(() => undefined);

  return {
    lock: { lost, acquiredAt: new Date(), release: () => Promise.resolve() },
    lose,
  };
}

describe("LockHoldingWorker", () => {
  it("runs until stopped while the lock is held", async () => {
    const worker = new FakeWorker();
    const { lock } = fakeLock();
    const holding = new LockHoldingWorker({ worker, lock });

    const running = holding.run();
    holding.stop();

    await expect(running).resolves.toBeUndefined();
    expect(holding.isStopping).toBe(true);
  });

  it("stops the worker and rejects once the lock is lost", async () => {
    const worker = new FakeWorker();
    const { lock, lose } = fakeLock();
    const holding = new LockHoldingWorker({ worker, lock });

    const running = holding.run();
    lose(new Error("Lost the advisory lock"));

    await expect(running).rejects.toThrow("Lost the advisory lock");
    expect(worker.isStopping).toBe(true);
  });

  it("waits for the job in hand to finish before it rejects on a lost lock", async () => {
    const worker = new BusyWorker();
    const { lock, lose } = fakeLock();
    const holding = new LockHoldingWorker({
      worker,
      lock,
      stopGraceMilliseconds: 60_000,
    });
    const running = holding.run();
    let settled = false;
    running
      .catch(() => undefined)
      .finally(() => {
        settled = true;
      });

    lose(new Error("Lost the advisory lock"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settled).toBe(false);
    expect(worker.isStopping).toBe(true);

    worker.finishJob();
    await expect(running).rejects.toThrow("Lost the advisory lock");
    expect(worker.finished).toBe(true);
  });

  it("rejects once the grace period passes when the job in hand does not finish", async () => {
    const worker = new BusyWorker();
    const { lock, lose } = fakeLock();
    const holding = new LockHoldingWorker({
      worker,
      lock,
      stopGraceMilliseconds: 20,
    });

    const running = holding.run();
    lose(new Error("Lost the advisory lock"));

    await expect(running).rejects.toThrow("Lost the advisory lock");
    expect(worker.finished).toBe(false);
  });

  it("aborts the stop signal when asked to stop, and not before", async () => {
    const worker = new FakeWorker();
    const { lock } = fakeLock();
    const stopping = new AbortController();
    const holding = new LockHoldingWorker({ worker, lock, stopping });

    const running = holding.run();
    expect(stopping.signal.aborted).toBe(false);
    holding.stop();

    await expect(running).resolves.toBeUndefined();
    expect(stopping.signal.aborted).toBe(true);
  });

  it("aborts the stop signal once the lock is lost", async () => {
    const worker = new FakeWorker();
    const { lock, lose } = fakeLock();
    const stopping = new AbortController();
    const holding = new LockHoldingWorker({ worker, lock, stopping });

    const running = holding.run();
    lose(new Error("Lost the advisory lock"));

    await expect(running).rejects.toThrow("Lost the advisory lock");
    expect(stopping.signal.aborted).toBe(true);
  });
});
