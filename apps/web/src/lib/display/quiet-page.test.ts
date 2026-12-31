// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_AFTER_INPUT_MS, whenPageIsQuiet } from "./quiet-page";

/** Long enough for the frame and the task that a start waits for at least. */
const FRAME_AND_TASK_MS = 40;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("whenPageIsQuiet", () => {
  it("starts once, after the next paint, while the visitor does nothing", () => {
    const start = vi.fn();
    whenPageIsQuiet(start);

    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FRAME_AND_TASK_MS);
    expect(start).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10 * QUIET_AFTER_INPUT_MS);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each(["pointerdown", "keydown", "input", "scroll"])(
    "waits until the visitor has rested after a %s, each one anew",
    (type) => {
      const start = vi.fn();
      whenPageIsQuiet(start);
      window.dispatchEvent(new Event(type));

      vi.advanceTimersByTime(QUIET_AFTER_INPUT_MS - 100);
      window.dispatchEvent(new Event(type));
      vi.advanceTimersByTime(QUIET_AFTER_INPUT_MS - 100);
      expect(start).not.toHaveBeenCalled();

      vi.advanceTimersByTime(100 + FRAME_AND_TASK_MS);
      expect(start).toHaveBeenCalledTimes(1);
    }
  );

  it("waits for the browser's idle moment where it tells of one", () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (run: () => void) => idle.push(run));
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const start = vi.fn();
    whenPageIsQuiet(start);

    vi.advanceTimersByTime(FRAME_AND_TASK_MS);
    expect(start).not.toHaveBeenCalled();
    idle[0]?.();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("never starts once called off", () => {
    const start = vi.fn();
    const cancel = whenPageIsQuiet(start);
    cancel();

    vi.advanceTimersByTime(10 * QUIET_AFTER_INPUT_MS);
    expect(start).not.toHaveBeenCalled();
  });
});
