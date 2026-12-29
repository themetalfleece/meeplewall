import { describe, expect, it } from "vitest";
import {
  FrameTimeProbe,
  median,
  PROBE_MEASURED_FRAMES,
  PROBE_SKIPPED_FRAMES,
  SLOW_FRAME_MS,
} from "./FrameTimeProbe.js";

function feed({
  probe,
  frameMs,
  count,
}: {
  probe: FrameTimeProbe;
  frameMs: number;
  count: number;
}): Array<"fast" | "slow" | null> {
  return Array.from({ length: count }, () => probe.record(frameMs));
}

describe("median", () => {
  it("takes the middle of an odd count", () => {
    expect(median([30, 10, 20])).toBe(20);
  });

  it("takes the mean of the middle two of an even count", () => {
    expect(median([40, 10, 30, 20])).toBe(25);
  });

  it("takes the only value", () => {
    expect(median([7])).toBe(7);
  });

  it("does not reorder what it was given", () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe("FrameTimeProbe", () => {
  it("wants frames until it has skipped 10 and measured 60, then reports once", () => {
    const probe = new FrameTimeProbe();
    const results = feed({
      probe,
      frameMs: 16,
      count: PROBE_SKIPPED_FRAMES + PROBE_MEASURED_FRAMES - 1,
    });
    expect(results.every((result) => result === null)).toBe(true);
    expect(probe.wantsFrames).toBe(true);

    expect(probe.record(16)).toBe("fast");
    expect(probe.wantsFrames).toBe(false);
    expect(probe.record(500)).toBeNull();
    expect(probe.verdict).toBe("fast");
  });

  it("ignores the skipped frames, however slow the shaders made them", () => {
    const probe = new FrameTimeProbe();
    feed({ probe, frameMs: 2_000, count: PROBE_SKIPPED_FRAMES });
    const results = feed({ probe, frameMs: 16, count: PROBE_MEASURED_FRAMES });
    expect(results.at(-1)).toBe("fast");
  });

  it("calls a median just over 50 ms slow", () => {
    const probe = new FrameTimeProbe();
    feed({ probe, frameMs: 16, count: PROBE_SKIPPED_FRAMES });
    const results = feed({
      probe,
      frameMs: SLOW_FRAME_MS + 1,
      count: PROBE_MEASURED_FRAMES,
    });
    expect(results.at(-1)).toBe("slow");
  });

  it("calls a median of exactly 50 ms fast", () => {
    const probe = new FrameTimeProbe();
    feed({ probe, frameMs: 16, count: PROBE_SKIPPED_FRAMES });
    const results = feed({
      probe,
      frameMs: SLOW_FRAME_MS,
      count: PROBE_MEASURED_FRAMES,
    });
    expect(results.at(-1)).toBe("fast");
  });

  it("judges by the median, so a few long frames do not make a device slow", () => {
    const probe = new FrameTimeProbe();
    feed({ probe, frameMs: 16, count: PROBE_SKIPPED_FRAMES });
    feed({ probe, frameMs: 400, count: 29 });
    const results = feed({ probe, frameMs: 16, count: 31 });
    expect(results.at(-1)).toBe("fast");
  });
});
