import type { SessionLock } from "@meeplewall/db/locks";
import type { RunnableWorker } from "@meeplewall/worker-runtime/worker-process";

/** How long a worker that lost its lock gets to finish the job in hand before the process exits. */
export const STOP_GRACE_MILLISECONDS = 30_000;

/**
 * Runs `worker` while `lock` is held. Losing the lock, which happens only when its connection
 * drops, stops the worker, waits up to `stopGraceMilliseconds` for the job in hand, then rejects
 * `run`, so the process exits and the deploy restarts it behind the lock again: two sync workers
 * never take BGG jobs at once, and the pool is not closed under a running job. Either way of
 * stopping aborts `stopping`, so a long job can end early within the grace period.
 */
export class LockHoldingWorker implements RunnableWorker {
  readonly #worker: RunnableWorker;
  readonly #lock: SessionLock;
  readonly #stopGraceMilliseconds: number;
  readonly #stopping: AbortController | undefined;

  constructor({
    worker,
    lock,
    stopping,
    stopGraceMilliseconds = STOP_GRACE_MILLISECONDS,
  }: {
    worker: RunnableWorker;
    lock: SessionLock;
    /** Aborted when the worker is asked to stop or loses its lock. */
    stopping?: AbortController | undefined;
    stopGraceMilliseconds?: number;
  }) {
    this.#worker = worker;
    this.#lock = lock;
    this.#stopping = stopping;
    this.#stopGraceMilliseconds = stopGraceMilliseconds;
  }

  get isStopping(): boolean {
    return this.#worker.isStopping;
  }

  stop(): void {
    this.#stopping?.abort();
    this.#worker.stop();
  }

  async run(): Promise<void> {
    const running = this.#worker.run();
    try {
      await Promise.race([running, this.#lock.lost]);
    } catch (error) {
      this.#stopping?.abort();
      this.#worker.stop();
      await this.#settleWithin(running);
      throw error;
    }
  }

  /** Waits for `running` to settle, or the grace period to pass, whichever is first. */
  async #settleWithin(running: Promise<void>): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const graceOver = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.#stopGraceMilliseconds);
    });
    try {
      await Promise.race([running.catch(() => undefined), graceOver]);
    } finally {
      clearTimeout(timer);
    }
  }
}
