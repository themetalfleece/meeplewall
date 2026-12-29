import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveStreams } from "./streams.ts";

interface Status {
  step: number;
}

describe("LiveStreams", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function createStreams({ total = 10, perClient = 10 } = {}) {
    const onError = vi.fn();
    return {
      streams: new LiveStreams({ limits: { total, perClient }, onError }),
      onError,
    };
  }

  /** Opens a stream over a status the test sets, final at step 9, and collects what it sends. */
  function follow(streams: LiveStreams, { clientKey = "visitor" } = {}) {
    const status: Status = { step: 0 };
    const abort = new AbortController();
    const read = vi.fn(async () => ({ ...status }));
    const unsubscribe = vi.fn();
    let change: () => void = () => undefined;
    const response = streams.respond<Status>({
      clientKey,
      signal: abort.signal,
      read,
      isFinal: ({ step }) => step === 9,
      subscribe: (onChange) => {
        change = onChange;
        return unsubscribe;
      },
    });
    const sent = { text: "", isEnded: false };
    if (response?.body) {
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      const pump = async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            sent.isEnded = true;
            return;
          }
          sent.text += value;
        }
      };
      pump().catch(() => undefined);
    }

    return {
      status,
      abort,
      read,
      unsubscribe,
      response,
      sent,
      change: () => change(),
    };
  }

  it("sends the status at once, then only when it changed", async () => {
    const { streams } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stream.sent.text).toBe('event: status\ndata: {"step":0}\n\n');

    stream.status.step = 1;
    stream.change();
    await vi.advanceTimersByTimeAsync(0);
    expect(stream.sent.text).toContain('event: status\ndata: {"step":1}\n\n');
  });

  it("is never held back by a proxy or compressed", () => {
    const { response } = follow(createStreams().streams);

    expect(response?.headers.get("content-type")).toContain(
      "text/event-stream"
    );
    expect(response?.headers.get("cache-control")).toBe(
      "no-store, no-transform"
    );
  });

  it("reads once for a burst of changes, at least a second after the last read", async () => {
    const { streams } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(0);
    for (let index = 0; index < 50; index += 1) {
      stream.change();
    }
    await vi.advanceTimersByTimeAsync(999);
    expect(stream.read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(stream.read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(stream.read).toHaveBeenCalledTimes(2);
  });

  it("finds a change nobody announced at its next heartbeat, and pings when there is none", async () => {
    const { streams } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(stream.sent.text).toContain("event: ping");

    stream.status.step = 3;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(stream.sent.text).toContain('event: status\ndata: {"step":3}');
  });

  it("says it is done and ends once the status is final, leaving nothing running", async () => {
    const { streams } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(1_000);
    stream.status.step = 9;
    stream.change();
    await vi.advanceTimersByTimeAsync(0);

    expect(stream.sent.text).toMatch(/"step":9}\n\nevent: done\ndata: {}\n\n$/);
    expect(stream.sent.isEnded).toBe(true);
    expect(stream.unsubscribe).toHaveBeenCalledTimes(1);
    expect(streams.size).toBe(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends without done after 10 minutes, so the page connects again", async () => {
    const { streams } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(stream.sent.isEnded).toBe(true);
    expect(stream.sent.text).not.toContain("event: done");
  });

  it("reports a failed read and reads again", async () => {
    const { streams, onError } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(1_000);
    stream.read.mockRejectedValueOnce(new Error("timeout"));
    stream.change();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onError).toHaveBeenCalledTimes(1);

    stream.status.step = 2;
    stream.change();
    await vi.advanceTimersByTimeAsync(0);
    expect(stream.sent.text).toContain('"step":2');
  });

  it("refuses past each limit, and takes another once a page has gone", async () => {
    const { streams } = createStreams({ total: 3, perClient: 2 });
    const first = follow(streams);
    follow(streams);
    expect(follow(streams).response).toBeNull();
    expect(follow(streams, { clientKey: "another" }).response).not.toBeNull();
    expect(follow(streams, { clientKey: "a third" }).response).toBeNull();

    first.abort.abort();
    expect(first.unsubscribe).toHaveBeenCalledTimes(1);
    expect(streams.size).toBe(2);
    expect(follow(streams).response).not.toBeNull();
  });

  it("ends every stream and refuses new ones once the process stops", async () => {
    const { streams } = createStreams();
    const stream = follow(streams);
    await vi.advanceTimersByTimeAsync(0);

    streams.closeAll();
    await vi.advanceTimersByTimeAsync(0);

    expect(stream.sent.isEnded).toBe(true);
    expect(follow(streams).response).toBeNull();
  });
});
