import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangeHub, type ListenForChanges } from "./change-hub.ts";

type Handlers = Parameters<ListenForChanges<string>>[0];

describe("ChangeHub", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function createHub({ failures = 0 }: { failures?: number } = {}) {
    const opened: Handlers[] = [];
    const close = vi.fn(async () => undefined);
    const onError = vi.fn();
    let left = failures;
    const listen = vi.fn(async (handlers: Handlers) => {
      if (left > 0) {
        left -= 1;
        throw new Error("no database");
      }
      opened.push(handlers);
      return { close };
    });

    return {
      hub: new ChangeHub({ listen, onError }),
      listen,
      opened,
      close,
      onError,
    };
  }

  it("opens one source for every subscriber, and tells each every change until it leaves", async () => {
    const { hub, listen, opened } = createHub();
    const first = vi.fn();
    const second = vi.fn();
    expect(listen).not.toHaveBeenCalled();

    const leave = hub.subscribe(first);
    hub.subscribe(second);
    await vi.advanceTimersByTimeAsync(0);
    opened[0]?.onChange("a");
    leave();
    opened[0]?.onChange("b");

    expect(listen).toHaveBeenCalledTimes(1);
    expect(first.mock.calls).toEqual([[null], ["a"]]);
    expect(second.mock.calls).toEqual([[null], ["a"], ["b"]]);
  });

  it("opens the source again after a loss, and says changes may have been missed", async () => {
    const { hub, listen, opened, onError } = createHub();
    const listener = vi.fn();
    hub.subscribe(listener);
    await vi.advanceTimersByTimeAsync(0);
    listener.mockClear();

    opened[0]?.onLost(new Error("restarted"));
    expect(onError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(listen).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls).toEqual([[null]]);
  });

  it("waits longer after each failure, and never past 30 seconds", async () => {
    const { hub, listen } = createHub({ failures: 8 });
    hub.subscribe(vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(listen).toHaveBeenCalledTimes(1);

    for (const [index, seconds] of [1, 2, 4, 8, 16, 30, 30, 30].entries()) {
      await vi.advanceTimersByTimeAsync(seconds * 1_000 - 1);
      expect(listen).toHaveBeenCalledTimes(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(listen).toHaveBeenCalledTimes(index + 2);
    }
  });

  it("closes its source and tries no more once closed", async () => {
    const { hub, listen, opened, close } = createHub();
    hub.subscribe(vi.fn());
    await vi.advanceTimersByTimeAsync(0);

    await hub.close();
    opened[0]?.onLost(new Error("closed"));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(close).toHaveBeenCalledTimes(1);
    expect(listen).toHaveBeenCalledTimes(1);
  });
});
