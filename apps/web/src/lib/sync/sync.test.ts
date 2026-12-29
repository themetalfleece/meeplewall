import { COLLECTION_DATA_VERSION } from "@meeplewall/collection-sync/data-version";
import type { CollectionSync } from "@meeplewall/db/schema/collection-syncs";
import { describe, expect, it } from "vitest";
import { needsSync, toSyncStatus } from "./sync";
import { IDLE_SYNC_STATUS, syncStatusSchema } from "./sync-status";

const NOW = new Date("2026-10-18T12:00:00.000Z");
const SYNC: CollectionSync = {
  id: "00000000-0000-4000-8000-000000000001",
  userId: "00000000-0000-4000-8000-000000000002",
  status: "running",
  source: "api",
  priority: 0,
  failureReason: null,
  error: null,
  queuedAt: new Date(NOW.getTime() - 1_000),
  startedAt: NOW,
  finishedAt: null,
  bggBuildingSince: null,
  fetchedItems: null,
  awaitedBatchKeys: [],
  expectedCount: null,
  storedCount: 0,
};

function hoursBefore(hours: number): Date {
  return new Date(NOW.getTime() - hours * 3_600_000);
}

/** A stored copy fetched `hours` ago by this version of the data. */
function copyFrom(hours: number) {
  return {
    fetchedAt: hoursBefore(hours),
    dataVersion: COLLECTION_DATA_VERSION,
  };
}

describe("needsSync", () => {
  it("syncs a user with no stored collection", () => {
    expect(needsSync({ copy: undefined, now: NOW })).toBe(true);
  });

  it("keeps a collection fetched within the day", () => {
    expect(needsSync({ copy: copyFrom(23), now: NOW })).toBe(false);
  });

  it("syncs a collection older than a day", () => {
    expect(needsSync({ copy: copyFrom(25), now: NOW })).toBe(true);
  });

  it("syncs a collection an earlier version of the data wrote, within the day too", () => {
    const copy = { ...copyFrom(1), dataVersion: COLLECTION_DATA_VERSION - 1 };

    expect(needsSync({ copy, now: NOW })).toBe(true);
  });
});

describe("toSyncStatus", () => {
  const later = new Date(NOW.getTime() + 5 * 60_000);

  it("is idle for a user that never synced", () => {
    expect(toSyncStatus({ sync: undefined })).toEqual(IDLE_SYNC_STATUS);
  });

  it("reports a started sync as running, with its start time and progress", () => {
    expect(
      toSyncStatus({ sync: { ...SYNC, storedCount: 20, expectedCount: 120 } })
    ).toEqual({
      ...IDLE_SYNC_STATUS,
      state: "running",
      startedAt: "2026-10-18T12:00:00.000Z",
      stored: 20,
      expected: 120,
    });
  });

  it("says BGG is building the collection until BGG gives it", () => {
    const building = { ...SYNC, bggBuildingSince: NOW };

    expect(toSyncStatus({ sync: building }).isBggBuilding).toBe(true);
    expect(
      toSyncStatus({ sync: { ...building, expectedCount: 120 } }).isBggBuilding
    ).toBe(false);
    expect(
      toSyncStatus({ sync: { ...building, status: "failed" } }).isBggBuilding
    ).toBe(false);
  });

  it("reports a sync still waiting in the queue as checking since it was queued", () => {
    expect(toSyncStatus({ sync: { ...SYNC, startedAt: null } })).toEqual({
      ...IDLE_SYNC_STATUS,
      state: "checking",
      startedAt: "2026-10-18T11:59:59.000Z",
    });
  });

  it("reports a failed sync with its reason and without its error text", () => {
    const status = toSyncStatus({
      sync: {
        ...SYNC,
        status: "failed",
        failureReason: "bgg_unavailable",
        error:
          "BGG answered 401 for https://boardgamegeek.com/xmlapi2/collection",
        finishedAt: new Date("2026-10-18T12:01:00.000Z"),
      },
    });

    expect(status).toEqual({
      ...IDLE_SYNC_STATUS,
      state: "failed",
      startedAt: "2026-10-18T12:00:00.000Z",
      finishedAt: "2026-10-18T12:01:00.000Z",
      reason: "bgg_unavailable",
    });
    expect(JSON.stringify(status)).not.toContain("401");
  });

  it("reports a failure with no recorded reason as could not be fetched", () => {
    expect(
      toSyncStatus({ sync: { ...SYNC, status: "failed", failureReason: null } })
        .reason
    ).toBe("fetch_failed");
  });

  it("reports a finished sync without progress or a reason", () => {
    expect(
      toSyncStatus({
        sync: {
          ...SYNC,
          status: "succeeded",
          storedCount: 5,
          finishedAt: later,
        },
      })
    ).toEqual({
      ...IDLE_SYNC_STATUS,
      state: "succeeded",
      startedAt: "2026-10-18T12:00:00.000Z",
      finishedAt: later.toISOString(),
    });
  });

  it("produces what the schema accepts", () => {
    const status = toSyncStatus({
      sync: { ...SYNC, status: "succeeded", finishedAt: later },
    });

    expect(syncStatusSchema.parse(status)).toMatchObject({
      state: "succeeded",
    });
  });
});
