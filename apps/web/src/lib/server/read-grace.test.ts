import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { READ_GRACE_MS, withinReadGrace } from "./read-grace";

function hung(): Promise<never> {
  return new Promise(() => undefined);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("withinReadGrace", () => {
  it("gives a read that hangs after an unanswered proxy read the grace alone, then rejects", async () => {
    const settled = vi.fn();
    const read = withinReadGrace({ gameRead: "unanswered", read: hung });
    read.catch(settled);

    await vi.advanceTimersByTimeAsync(READ_GRACE_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(read).rejects.toThrow("The database did not answer");
    expect(READ_GRACE_MS).toBe(1000);
  });

  it("answers a cached game after an unanswered proxy read, leaving no timer", async () => {
    await expect(
      withinReadGrace({
        gameRead: "unanswered",
        read: () => Promise.resolve("CATAN"),
      })
    ).resolves.toBe("CATAN");
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["stored", "unread"] as const)(
    "sets no limit of its own when the proxy's read is %s",
    async (gameRead) => {
      const settled = vi.fn();
      const read = withinReadGrace({ gameRead, read: hung });
      read.then(settled, settled);

      await vi.advanceTimersByTimeAsync(READ_GRACE_MS * 20);

      expect(settled).not.toHaveBeenCalled();
    }
  );
});
