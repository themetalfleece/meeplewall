import { describe, expect, it } from "vitest";
import {
  IDLE_SYNC_STATUS,
  isSyncActive,
  syncStatusSchema,
} from "./sync-status";

describe("syncStatusSchema", () => {
  it("accepts a finished sync", () => {
    expect(
      syncStatusSchema.parse({
        state: "succeeded",
        startedAt: "2026-10-18T10:00:00.000Z",
        finishedAt: "2026-10-18T10:01:00.000Z",
        stored: null,
        expected: null,
        isBggBuilding: false,
        reason: null,
      })
    ).toMatchObject({ state: "succeeded" });
  });

  it("rejects an unknown state", () => {
    expect(
      syncStatusSchema.safeParse({ ...IDLE_SYNC_STATUS, state: "paused" })
        .success
    ).toBe(false);
  });

  it("accepts a running sync's progress and a failure's reason", () => {
    expect(
      syncStatusSchema.parse({
        ...IDLE_SYNC_STATUS,
        state: "running",
        stored: 3,
        expected: 10,
        isBggBuilding: false,
      })
    ).toMatchObject({ stored: 3, expected: 10 });
    expect(
      syncStatusSchema.parse({
        ...IDLE_SYNC_STATUS,
        state: "failed",
        reason: "bgg_unavailable",
      }).reason
    ).toBe("bgg_unavailable");
  });

  it("rejects an unknown failure reason", () => {
    expect(
      syncStatusSchema.safeParse({ ...IDLE_SYNC_STATUS, reason: "gremlins" })
        .success
    ).toBe(false);
  });
});

describe("isSyncActive", () => {
  it("is true while a sync waits or runs, and not otherwise", () => {
    expect(isSyncActive({ state: "checking" })).toBe(true);
    expect(isSyncActive({ state: "running" })).toBe(true);
    for (const state of ["idle", "succeeded", "failed", "not_found"] as const) {
      expect(isSyncActive({ state })).toBe(false);
    }
  });
});
