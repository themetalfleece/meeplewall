import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BggTimeoutError,
  createPoliteHttpClient,
  RequestThrottle,
  retryDelayMilliseconds,
} from "./http.ts";

describe("createPoliteHttpClient", () => {
  it("throws naming the user agent when it is blank", () => {
    expect(() =>
      createPoliteHttpClient({ userAgent: "  ", requestsPerSecond: 1 })
    ).toThrow(/userAgent/);
  });

  it.each([0, -1, Number.NaN, 11])(
    "throws naming requestsPerSecond when it is %s",
    (requestsPerSecond) => {
      expect(() =>
        createPoliteHttpClient({ userAgent: "tests", requestsPerSecond })
      ).toThrow(/requestsPerSecond/);
    }
  );
});

describe("retryDelayMilliseconds", () => {
  it("doubles from one second", () => {
    expect(
      [1, 2, 3, 4].map((attempt) =>
        retryDelayMilliseconds({ attempt, retryAfter: null })
      )
    ).toEqual([1000, 2000, 4000, 8000]);
  });

  it("caps the backoff at 30 seconds", () => {
    expect(retryDelayMilliseconds({ attempt: 10, retryAfter: null })).toBe(
      30_000
    );
  });

  it("honours Retry-After in seconds", () => {
    expect(retryDelayMilliseconds({ attempt: 1, retryAfter: "7" })).toBe(7000);
  });

  it("caps Retry-After at 30 seconds", () => {
    expect(retryDelayMilliseconds({ attempt: 1, retryAfter: "600" })).toBe(
      30_000
    );
  });

  it.each(["", "Wed, 21 Oct 2026 07:28:00 GMT"])(
    "falls back to the backoff for a Retry-After of %j",
    (retryAfter) => {
      expect(retryDelayMilliseconds({ attempt: 2, retryAfter })).toBe(2000);
    }
  );
});

describe("RequestThrottle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("spaces queued requests by the interval", async () => {
    const throttle = new RequestThrottle({ requestsPerSecond: 4 });
    const startedAt: number[] = [];
    const start = Date.now();
    const requests = [1, 2, 3].map(async () => {
      await throttle.waitForSlot();
      startedAt.push(Date.now() - start);
    });

    await vi.runAllTimersAsync();
    await Promise.all(requests);

    expect(startedAt).toEqual([0, 250, 500]);
  });

  it("lets a request through at once after an idle gap", async () => {
    const throttle = new RequestThrottle({ requestsPerSecond: 1 });

    await throttle.waitForSlot();
    vi.advanceTimersByTime(5000);

    const before = Date.now();
    await throttle.waitForSlot();

    expect(Date.now() - before).toBe(0);
  });
});

/** What fetch rejects with when its `AbortSignal.timeout` fires. */
function timedOut(): DOMException {
  return new DOMException(
    "The operation was aborted due to timeout",
    "TimeoutError"
  );
}

describe("PoliteHttpClient.get", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function getUnderFakeTimers(): Promise<Response> {
    const client = createPoliteHttpClient({
      userAgent: "meeplewall tests",
      requestsPerSecond: 10,
    });
    const response = client.get({ url: "https://bgg.test/x", headers: {} });
    await vi.runAllTimersAsync();

    return response;
  }

  it("backs off and retries a 429 or a 503 until BGG answers", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const response = await getUnderFakeTimers();

    expect(response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("gives each request a deadline, and retries one that misses it like a 503", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(timedOut())
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const response = await getUnderFakeTimers();

    expect(response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("throws a timeout error once every attempt missed the deadline", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => Promise.reject(timedOut()));

    const client = createPoliteHttpClient({
      userAgent: "meeplewall tests",
      requestsPerSecond: 10,
    });
    const failure = expect(
      client.get({ url: "https://bgg.test/x", headers: {} })
    ).rejects.toBeInstanceOf(BggTimeoutError);
    await vi.runAllTimersAsync();

    await failure;
    expect(fetchSpy).toHaveBeenCalledTimes(5);
  });

  it("gives up after five attempts and returns BGG's last answer", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() =>
        Promise.resolve(new Response("", { status: 503 }))
      );

    const response = await getUnderFakeTimers();

    expect(response.status).toBe(503);
    expect(fetchSpy).toHaveBeenCalledTimes(5);
  });
});
