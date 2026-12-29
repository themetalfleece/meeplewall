import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IDLE_SYNC_STATUS, type SyncStatus } from "@/lib/sync/sync-status";
import {
  buttonStartKind,
  describeProgress,
  describeStartResult,
  describeSync,
  finishedAfterPage,
  hasSyncStopped,
  isRetryLabel,
  refreshGapMs,
  requestSyncStart,
  startSync,
  syncButtonLabel,
  syncStatusQueryKey,
} from "./SyncWatcher.data";

const CHECKING: SyncStatus = {
  ...IDLE_SYNC_STATUS,
  state: "checking",
  startedAt: "2026-10-18T10:00:00.000Z",
};
const RUNNING: SyncStatus = {
  ...CHECKING,
  state: "running",
  stored: 40,
  expected: 120,
};
const BUILDING: SyncStatus = {
  ...RUNNING,
  stored: 0,
  expected: null,
  isBggBuilding: true,
};
const SUCCEEDED: SyncStatus = {
  ...CHECKING,
  state: "succeeded",
  finishedAt: "2026-10-18T10:02:00.000Z",
};
const FAILED: SyncStatus = {
  ...SUCCEEDED,
  state: "failed",
  reason: "fetch_failed",
};
const NOT_FOUND: SyncStatus = { ...IDLE_SYNC_STATUS, state: "not_found" };
const FETCHED_AT = "2026-10-18T10:02:00.000Z";

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), init);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("requestSyncStart", () => {
  it("posts the token to the sync route and returns the accepted status", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(CHECKING, { status: 202 }));

    expect(
      await requestSyncStart({ username: "a b", kind: "sync", token: "t" })
    ).toEqual({ kind: "accepted", status: CHECKING });
    expect(fetchSpy).toHaveBeenCalledWith("/api/sync/a%20b", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "t" }),
      signal: expect.any(AbortSignal),
    });
  });

  it("posts a refresh to the refresh route", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(CHECKING, { status: 202 }));

    await requestSyncStart({ username: "alice", kind: "refresh", token: "t" });

    expect(fetchSpy.mock.calls[0]?.[0]).toBe("/api/refresh/alice");
  });

  it("reports a throttled request with its Retry-After, or a minute without one", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      json(FAILED, { status: 429, headers: { "Retry-After": "42" } })
    );
    expect(
      await requestSyncStart({ username: "alice", kind: "refresh", token: "t" })
    ).toEqual({ kind: "throttled", status: FAILED, retryAfterSeconds: 42 });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      json(FAILED, { status: 429 })
    );
    expect(
      await requestSyncStart({ username: "alice", kind: "refresh", token: "t" })
    ).toMatchObject({ retryAfterSeconds: 60 });
  });

  it("reports an unknown username from the 404's not_found status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json(NOT_FOUND, { status: 404 })
    );

    expect(
      await requestSyncStart({ username: "ghost", kind: "sync", token: "t" })
    ).toEqual({ kind: "not_found", status: NOT_FOUND });
  });

  it.each([
    [503, "busy"],
    [403, "verify_failed"],
    [503, "verify_unavailable"],
  ] as const)("reports a %i %s refusal", async (status, refusal) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ refusal }, { status })
    );

    expect(
      await requestSyncStart({ username: "alice", kind: "sync", token: "t" })
    ).toEqual({ kind: "refused", refusal });
  });

  it("rejects any other failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}, { status: 503 }));

    await expect(
      requestSyncStart({ username: "alice", kind: "sync", token: "t" })
    ).rejects.toThrow("Starting a sync answered 503");
  });
});

describe("startSync", () => {
  it("gets a token for the request's action and sends it", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(CHECKING, { status: 202 }));
    const getToken = vi.fn(async () => "fresh-token");

    expect(
      await startSync({ username: "alice", kind: "refresh", getToken })
    ).toEqual({ kind: "accepted", status: CHECKING });
    expect(getToken).toHaveBeenCalledWith("refresh");
    expect(fetchSpy.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ token: "fresh-token" })
    );
  });

  it("reports a failed check as verify_failed and sends nothing", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    expect(
      await startSync({
        username: "alice",
        kind: "sync",
        getToken: () => Promise.reject(new Error("the script did not load")),
      })
    ).toEqual({ kind: "refused", refusal: "verify_failed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects offline, where the script cannot load, rather than blame the check", async () => {
    vi.stubGlobal("navigator", { onLine: false });

    await expect(
      startSync({
        username: "alice",
        kind: "refresh",
        getToken: () => Promise.reject(new Error("the script did not load")),
      })
    ).rejects.toThrow("the script did not load");
  });
});

describe("syncStatusQueryKey", () => {
  it("keys each user apart", () => {
    expect(syncStatusQueryKey("alice")).not.toEqual(syncStatusQueryKey("bob"));
  });
});

describe("refreshGapMs", () => {
  it("is 3 seconds up to 300 games, and a second more for each further 100", () => {
    expect(refreshGapMs(0)).toBe(3_000);
    expect(refreshGapMs(300)).toBe(3_000);
    expect(refreshGapMs(2_000)).toBe(20_000);
  });
});

describe("describeSync", () => {
  it("says it is checking while the sync waits in the queue", () => {
    expect(
      describeSync({ status: CHECKING, fetchedAt: null, isReaderClock: false })
    ).toBe("Checking BoardGameGeek for this collection.");
    expect(
      describeSync({
        status: CHECKING,
        fetchedAt: FETCHED_AT,
        isReaderClock: false,
      })
    ).toBe("Checking. Updated 18 Oct 2026, 10:02 UTC.");
  });

  it("counts the games stored so far while it syncs, and says when the copy was last updated", () => {
    expect(
      describeSync({ status: RUNNING, fetchedAt: null, isReaderClock: false })
    ).toBe("Syncing from BoardGameGeek.");
    expect(
      describeSync({
        status: RUNNING,
        fetchedAt: FETCHED_AT,
        isReaderClock: false,
      })
    ).toBe("Syncing. Updated 18 Oct 2026, 10:02 UTC.");
  });

  it("says it is syncing before the collection's size is known", () => {
    expect(
      describeSync({
        status: { ...RUNNING, expected: null },
        fetchedAt: null,
        isReaderClock: false,
      })
    ).toBe("Syncing from BoardGameGeek.");
  });

  it("says BGG is preparing the collection while nothing is stored, and stays short over a stored copy", () => {
    expect(
      describeSync({ status: BUILDING, fetchedAt: null, isReaderClock: false })
    ).toBe(
      "BoardGameGeek is preparing this collection. A large one can take several minutes."
    );
    expect(
      describeSync({
        status: BUILDING,
        fetchedAt: FETCHED_AT,
        isReaderClock: false,
      })
    ).toBe("Syncing. Updated 18 Oct 2026, 10:02 UTC.");
  });

  it("says BGG is unavailable over a stored copy, with when it was updated", () => {
    expect(
      describeSync({
        status: FAILED,
        fetchedAt: FETCHED_AT,
        isReaderClock: false,
      })
    ).toBe(
      "BoardGameGeek is unavailable. Showing the copy from 18 Oct 2026, 10:02 UTC."
    );
  });

  it("says the collection could not be fetched when no copy exists", () => {
    expect(
      describeSync({ status: FAILED, fetchedAt: null, isReaderClock: false })
    ).toBe("This collection could not be fetched from BoardGameGeek.");
    expect(
      describeSync({
        status: { ...FAILED, reason: "bgg_unavailable" },
        fetchedAt: null,
        isReaderClock: false,
      })
    ).toBe(
      "BoardGameGeek is unavailable, so this collection could not be fetched."
    );
  });

  it("says no BGG user has the name", () => {
    expect(
      describeSync({ status: NOT_FOUND, fetchedAt: null, isReaderClock: false })
    ).toBe("No BGG user has that name.");
  });

  it("shows when the stored collection was fetched, in UTC where the reader's clock is not known", () => {
    expect(
      describeSync({
        status: SUCCEEDED,
        fetchedAt: FETCHED_AT,
        isReaderClock: false,
      })
    ).toBe("Updated 18 Oct 2026, 10:02 UTC.");
  });

  it("shows it on the reader's own clock once that is known", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    try {
      expect(
        describeSync({
          status: SUCCEEDED,
          fetchedAt: FETCHED_AT,
          isReaderClock: true,
        })
      ).toBe("Updated 18 Oct 2026, 19:02.");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("says so when nothing was ever fetched", () => {
    expect(
      describeSync({
        status: IDLE_SYNC_STATUS,
        fetchedAt: null,
        isReaderClock: false,
      })
    ).toBe("This collection has not been fetched yet.");
  });
});

describe("hasSyncStopped", () => {
  const FAILED_FIRST = {
    status: FAILED,
    fetchedAt: null,
    isBusy: false,
    isAskDue: false,
    hasStartedNothing: false,
  };

  it("says a first sync that failed, an unknown name and a request that started nothing leave nothing on its way", () => {
    expect(hasSyncStopped(FAILED_FIRST)).toBe(true);
    expect(hasSyncStopped({ ...FAILED_FIRST, status: NOT_FOUND })).toBe(true);
    expect(
      hasSyncStopped({
        ...FAILED_FIRST,
        status: IDLE_SYNC_STATUS,
        hasStartedNothing: true,
      })
    ).toBe(true);
  });

  it.each([
    { when: "a copy is stored", change: { fetchedAt: FETCHED_AT } },
    { when: "a request is out or a sync runs", change: { isBusy: true } },
    { when: "the visit is about to ask", change: { isAskDue: true } },
    {
      when: "nothing was asked yet",
      change: { status: IDLE_SYNC_STATUS },
    },
  ])("still waits while $when", ({ change }) => {
    expect(hasSyncStopped({ ...FAILED_FIRST, ...change })).toBe(false);
  });
});

describe("describeProgress", () => {
  it("counts the games a running sync has stored", () => {
    expect(describeProgress({ status: RUNNING, fetchedAt: null })).toBe(
      "40 of 120 games."
    );
    expect(
      describeProgress({
        status: { ...RUNNING, stored: 0, expected: 1 },
        fetchedAt: null,
      })
    ).toBe("0 of 1 game.");
    expect(
      describeProgress({
        status: { ...RUNNING, stored: 1040, expected: 1284 },
        fetchedAt: FETCHED_AT,
      })
    ).toBe("1,040 of 1,284 games.");
  });

  it("is null before the size is known and when no sync runs", () => {
    for (const status of [
      { ...RUNNING, expected: null },
      SUCCEEDED,
      CHECKING,
    ]) {
      expect(describeProgress({ status, fetchedAt: FETCHED_AT })).toBeNull();
    }
  });

  it("says BGG is preparing the list over a stored copy, and leaves it to the status line without one", () => {
    expect(describeProgress({ status: BUILDING, fetchedAt: FETCHED_AT })).toBe(
      "BoardGameGeek is preparing the list."
    );
    expect(describeProgress({ status: BUILDING, fetchedAt: null })).toBeNull();
  });
});

describe("describeStartResult", () => {
  const THROTTLED = {
    kind: "throttled",
    status: SUCCEEDED,
    retryAfterSeconds: 42,
  } as const;

  it("says when refresh is available again", () => {
    expect(
      describeStartResult({ result: THROTTLED, startKind: "refresh" })
    ).toBe("Refresh is available again in 42 seconds.");
    expect(
      describeStartResult({
        result: { ...THROTTLED, retryAfterSeconds: 1 },
        startKind: "refresh",
      })
    ).toBe("Refresh is available again in 1 second.");
  });

  it("says a visit's sync ran under a minute ago", () => {
    expect(describeStartResult({ result: THROTTLED, startKind: "sync" })).toBe(
      "A sync for this collection ran under a minute ago. Try again in 42 seconds."
    );
  });

  it("says busy, try again in a few minutes", () => {
    expect(
      describeStartResult({
        result: { kind: "refused", refusal: "busy" },
        startKind: "sync",
      })
    ).toBe("Busy, try again in a few minutes.");
  });

  it("explains a failed and an unavailable bot check", () => {
    expect(
      describeStartResult({
        result: { kind: "refused", refusal: "verify_failed" },
        startKind: "refresh",
      })
    ).toBe("The bot check did not pass, so no sync started.");
    expect(
      describeStartResult({
        result: { kind: "refused", refusal: "verify_unavailable" },
        startKind: "refresh",
      })
    ).toBe(
      "The bot check is unavailable right now, so no sync started. Try again shortly."
    );
  });

  it("adds nothing after a request that was taken, or before any", () => {
    expect(
      describeStartResult({
        result: { kind: "accepted", status: CHECKING },
        startKind: "sync",
      })
    ).toBeNull();
    expect(
      describeStartResult({ result: undefined, startKind: undefined })
    ).toBeNull();
  });
});

describe("finishedAfterPage", () => {
  it("is true for a finished sync newer than the page's copy, or for a page with none", () => {
    const result = { kind: "accepted", status: SUCCEEDED } as const;
    expect(
      finishedAfterPage({ result, fetchedAt: "2026-10-18T10:01:00.000Z" })
    ).toBe(true);
    expect(finishedAfterPage({ result, fetchedAt: null })).toBe(true);
  });

  it("is false for the page's own copy, a running sync and a throttle", () => {
    expect(
      finishedAfterPage({
        result: { kind: "accepted", status: SUCCEEDED },
        fetchedAt: FETCHED_AT,
      })
    ).toBe(false);
    expect(
      finishedAfterPage({
        result: { kind: "accepted", status: RUNNING },
        fetchedAt: null,
      })
    ).toBe(false);
    expect(
      finishedAfterPage({
        result: {
          kind: "throttled",
          status: SUCCEEDED,
          retryAfterSeconds: 42,
        },
        fetchedAt: null,
      })
    ).toBe(false);
  });
});

describe("syncButtonLabel", () => {
  it("holds the button's room with the label it shows while busy", () => {
    const css = readFileSync(
      join(import.meta.dirname, "SyncWatcher.module.css"),
      "utf8"
    );
    const held = [...css.matchAll(/content: "([^"]+)";/g)].map(
      ([, label]) => label
    );

    expect(held).toEqual([
      syncButtonLabel({ status: RUNNING, result: undefined, isBusy: true }),
    ]);
  });

  it("offers to verify and try again after a failed bot check", () => {
    expect(
      syncButtonLabel({
        status: SUCCEEDED,
        result: { kind: "refused", refusal: "verify_failed" },
        isBusy: false,
      })
    ).toBe("Verify and try again");
  });

  it("offers to try again after a refusal or a failed sync", () => {
    expect(
      syncButtonLabel({
        status: IDLE_SYNC_STATUS,
        result: { kind: "refused", refusal: "busy" },
        isBusy: false,
      })
    ).toBe("Try again");
    expect(
      syncButtonLabel({ status: FAILED, result: undefined, isBusy: false })
    ).toBe("Try again");
  });

  it("says it is refreshing while busy, and offers a refresh otherwise", () => {
    expect(
      syncButtonLabel({ status: RUNNING, result: undefined, isBusy: true })
    ).toBe("Refreshing from BGG");
    expect(
      syncButtonLabel({ status: SUCCEEDED, result: undefined, isBusy: false })
    ).toBe("Refresh from BGG");
  });
});

describe("isRetryLabel", () => {
  it("is true for a label that offers another try, which a phone shows in words", () => {
    expect(["Try again", "Verify and try again"].every(isRetryLabel)).toBe(
      true
    );
    expect(["Refresh from BGG", "Refreshing from BGG"].some(isRetryLabel)).toBe(
      false
    );
  });
});

describe("buttonStartKind", () => {
  it("asks the sync route while no copy is stored, and the refresh route over one", () => {
    expect(buttonStartKind(null)).toBe("sync");
    expect(buttonStartKind(FETCHED_AT)).toBe("refresh");
  });
});
