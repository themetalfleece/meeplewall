import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LiveDocument, openLiveConnection } from "./connection.ts";

class FakeSource {
  readonly #listeners = new Map<string, (event: { data?: unknown }) => void>();
  isClosed = false;

  addEventListener(
    type: string,
    listener: (event: { data?: unknown }) => void
  ) {
    this.#listeners.set(type, listener);
  }

  close() {
    this.isClosed = true;
  }

  emit({ type, data }: { type: string; data?: string }) {
    this.#listeners.get(type)?.({ data });
  }
}

class FakeDocument implements LiveDocument {
  visibilityState = "visible";
  readonly #listeners = new Set<() => void>();

  addEventListener(_type: "visibilitychange", listener: () => void) {
    this.#listeners.add(listener);
  }

  removeEventListener(_type: "visibilitychange", listener: () => void) {
    this.#listeners.delete(listener);
  }

  show(state: "visible" | "hidden") {
    this.visibilityState = state;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

describe("openLiveConnection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function connect({ visibility = "visible" } = {}) {
    const sources: FakeSource[] = [];
    const document = new FakeDocument();
    document.visibilityState = visibility;
    const onStatus = vi.fn();
    const onConnected = vi.fn();
    const stop = openLiveConnection({
      url: "/events",
      onStatus,
      onConnected,
      createSource: () => {
        const source = new FakeSource();
        sources.push(source);
        return source;
      },
      document,
    });

    return { sources, document, onStatus, onConnected, stop };
  }

  it("is connected from the first message, and hands on each status", () => {
    const { sources, onStatus, onConnected } = connect();
    expect(onConnected).not.toHaveBeenCalled();

    sources[0]?.emit({ type: "status", data: '{"step":1}' });
    sources[0]?.emit({ type: "status", data: '{"step":2}' });

    expect(onStatus.mock.calls).toEqual([[{ step: 1 }], [{ step: 2 }]]);
    expect(onConnected.mock.calls).toEqual([[{ isConnected: true }]]);
  });

  it("stops for good once the server is done", async () => {
    const { sources, onConnected, document } = connect();
    sources[0]?.emit({ type: "status", data: "{}" });
    sources[0]?.emit({ type: "done", data: "{}" });
    document.show("hidden");
    document.show("visible");
    await vi.advanceTimersByTimeAsync(120_000);

    expect(sources).toHaveLength(1);
    expect(sources[0]?.isClosed).toBe(true);
    expect(onConnected.mock.calls).toEqual([
      [{ isConnected: true }],
      [{ isConnected: false }],
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("opens again after a break, waiting longer each time and starting over once a message arrives", async () => {
    const { sources, onConnected } = connect();
    sources[0]?.emit({ type: "status", data: "{}" });
    sources[0]?.emit({ type: "error" });
    expect(onConnected).toHaveBeenLastCalledWith({ isConnected: false });
    expect(sources[0]?.isClosed).toBe(true);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(sources).toHaveLength(2);
    sources[1]?.emit({ type: "error" });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sources).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sources).toHaveLength(3);

    sources[2]?.emit({ type: "ping", data: "{}" });
    sources[2]?.emit({ type: "error" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sources).toHaveLength(4);
  });

  it("opens again when the stream goes quiet, and when a status cannot be read", async () => {
    const { sources, onStatus } = connect();
    sources[0]?.emit({ type: "ping", data: "{}" });
    await vi.advanceTimersByTimeAsync(39_999);
    expect(sources[0]?.isClosed).toBe(false);
    await vi.advanceTimersByTimeAsync(1_001);
    expect(sources).toHaveLength(2);

    onStatus.mockImplementationOnce(() => {
      throw new Error("another version's status");
    });
    sources[1]?.emit({ type: "status", data: "{}" });
    expect(sources[1]?.isClosed).toBe(true);
  });

  it("holds no stream while the tab is hidden, and opens one as soon as it shows", async () => {
    const { sources, document } = connect({ visibility: "hidden" });
    expect(sources).toHaveLength(0);

    document.show("visible");
    expect(sources).toHaveLength(1);
    document.show("hidden");
    expect(sources[0]?.isClosed).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources).toHaveLength(1);
    document.show("visible");
    expect(sources).toHaveLength(2);
  });

  it("ignores what a closed stream still delivers, and does nothing once stopped", async () => {
    const { sources, onStatus, stop } = connect();
    sources[0]?.emit({ type: "error" });
    sources[0]?.emit({ type: "status", data: "{}" });
    expect(onStatus).not.toHaveBeenCalled();

    stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sources).toHaveLength(1);
  });
});
