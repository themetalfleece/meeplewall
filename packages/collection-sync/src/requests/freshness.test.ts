import { describe, expect, it } from "vitest";
import {
  collectionBuildingRetrySeconds,
  isOlderThan,
  SYNC_THROTTLE_SECONDS,
  secondsUntilNextSync,
} from "./freshness.ts";

const NOW = new Date("2026-10-18T12:00:00.000Z");

function secondsBefore(seconds: number): Date {
  return new Date(NOW.getTime() - seconds * 1_000);
}

describe("isOlderThan", () => {
  it("is false at exactly the maximum age", () => {
    expect(
      isOlderThan({ timestamp: secondsBefore(60), now: NOW, maxAgeSeconds: 60 })
    ).toBe(false);
  });

  it("is true one millisecond past the maximum age", () => {
    const timestamp = new Date(secondsBefore(60).getTime() - 1);

    expect(isOlderThan({ timestamp, now: NOW, maxAgeSeconds: 60 })).toBe(true);
  });

  it("is false for a timestamp in the future", () => {
    expect(
      isOlderThan({ timestamp: secondsBefore(-10), now: NOW, maxAgeSeconds: 0 })
    ).toBe(false);
  });
});

describe("collectionBuildingRetrySeconds", () => {
  it("waits 5 seconds at first, longer as BGG takes longer, and 60 at most", () => {
    const waits = [0, 30, 120, 360, 1_700].map((buildingSeconds) =>
      collectionBuildingRetrySeconds({ buildingSeconds })
    );

    expect(waits).toEqual([5, 5, 20, 60, 60]);
  });
});

describe("secondsUntilNextSync", () => {
  it("waits the whole window right after a sync was queued", () => {
    expect(secondsUntilNextSync({ queuedAt: NOW, now: NOW })).toBe(
      SYNC_THROTTLE_SECONDS
    );
  });

  it("rounds a partial second up", () => {
    expect(
      secondsUntilNextSync({ queuedAt: secondsBefore(10.5), now: NOW })
    ).toBe(SYNC_THROTTLE_SECONDS - 10);
  });

  it("is 0 once the window has passed", () => {
    expect(
      secondsUntilNextSync({
        queuedAt: secondsBefore(SYNC_THROTTLE_SECONDS),
        now: NOW,
      })
    ).toBe(0);
    expect(
      secondsUntilNextSync({ queuedAt: secondsBefore(3_600), now: NOW })
    ).toBe(0);
  });
});
