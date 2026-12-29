import { afterEach, describe, expect, it, vi } from "vitest";
import { REQUEST_DEADLINE_MS, requestDeadline } from "./request-deadline";

describe("requestDeadline", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("aborts once the deadline passes, with or without the caller's own signal", () => {
    const deadline = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(deadline.signal);
    const alone = requestDeadline();
    const combined = requestDeadline(new AbortController().signal);

    deadline.abort();

    expect(timeout).toHaveBeenCalledWith(REQUEST_DEADLINE_MS);
    expect(alone.aborted).toBe(true);
    expect(combined.aborted).toBe(true);
  });

  it("aborts as the caller aborts", () => {
    const caller = new AbortController();
    const signal = requestDeadline(caller.signal);

    caller.abort();

    expect(signal.aborted).toBe(true);
  });

  it("keeps the caller's signal where the browser cannot combine two", () => {
    const { any } = AbortSignal;
    Reflect.set(AbortSignal, "any", undefined);
    try {
      const { signal } = new AbortController();

      expect(requestDeadline(signal)).toBe(signal);
    } finally {
      Reflect.set(AbortSignal, "any", any);
    }
  });
});
