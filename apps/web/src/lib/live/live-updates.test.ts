import { GAME_MARK_MAX_AGE_SECONDS } from "@meeplewall/collection-sync/freshness";
import { requestGameFetch } from "@meeplewall/collection-sync/request-game";
import { notifyGameChanges } from "@meeplewall/db/changes";
import { createDatabase } from "@meeplewall/db/database";
import {
  finishCollectionSync,
  markCollectionSyncStarted,
  startCollectionSync,
} from "@meeplewall/db/repositories/collection-syncs";
import { upsertCollection } from "@meeplewall/db/repositories/collections";
import { upsertGame } from "@meeplewall/db/repositories/games";
import { saveImageAssets } from "@meeplewall/db/repositories/image-assets";
import { recordGameMarks } from "@meeplewall/db/repositories/not-found-games";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as coverEvents } from "@/app/api/cover/[gId]/events/route";
import { GET as gameFetchEvents } from "@/app/api/game-fetch/[gId]/events/route";
import { GET as syncEvents } from "@/app/api/sync/[uId]/events/route";
import { closeLiveUpdates, closeLiveUpdatesOnStop } from "./live-updates";

const serverUrl = await resolveTestServerUrl();

/** Sent with every request, so all of them count against one address. */
const HEADERS = { "x-forwarded-for": "203.0.113.7" };

function eventsRequest(init: RequestInit = {}): Request {
  return new Request("https://meeplewall.com/events", {
    headers: HEADERS,
    ...init,
  });
}

/** Collects what a stream sends until it ends. */
function follow(response: Response) {
  const sent = { text: "", isEnded: false };
  const reader = response.body
    ?.pipeThrough(new TextDecoderStream())
    .getReader();
  async function pump() {
    for (;;) {
      const chunk = await reader?.read();
      if (chunk === undefined || chunk.done) {
        sent.isEnded = true;
        return;
      }
      sent.text += chunk.value;
    }
  }
  pump().catch(() => undefined);

  return sent;
}

describe.skipIf(serverUrl === undefined)("the event routes", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    const { connectionString } = database().$client.options;
    if (connectionString === undefined) {
      throw new Error("The test pool has no connection string");
    }
    vi.stubEnv("DATABASE_URL", connectionString);
    globalThis.meeplewallServices = { database: database() };
  });

  afterEach(async () => {
    await closeLiveUpdates();
    globalThis.meeplewallLiveUpdates = undefined;
    globalThis.meeplewallServices = undefined;
    vi.unstubAllEnvs();
  });

  function openSync(uId = "Alice", init: RequestInit = {}) {
    return syncEvents(eventsRequest(init), {
      params: Promise.resolve({ uId }),
    });
  }

  async function storeCover(bggGameId: number) {
    await saveImageAssets(database(), {
      bggGameId,
      sourceUrl: "cover.jpg",
      images: [
        {
          kind: "cover",
          storageKey: "covers/1.webp",
          contentType: "image/webp",
          width: 600,
          height: 600,
          byteSize: 1,
          sideColor: null,
          edgeColor: null,
        },
      ],
    });
    await notifyGameChanges(database(), { bggIds: [bggGameId] });
  }

  it("streams a collection's sync, then its covers, and is done once nothing is left", async () => {
    const { sync } = await startCollectionSync(database(), {
      username: "alice",
      source: "api",
      priority: 0,
    });
    const sent = follow(await openSync());
    await expect.poll(() => sent.text).toContain('"state":"checking"');

    await markCollectionSyncStarted(database(), { syncId: sync.id });
    await expect
      .poll(() => sent.text, { timeout: 5_000 })
      .toContain('"state":"running"');

    await upsertGame(database(), {
      game: { id: 13, name: "CATAN", imageUrlRaw: "cover.jpg" },
    });
    await upsertCollection(database(), {
      username: "alice",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [{ bggGameId: 13, owned: true, sortIndex: 0 }],
    });
    await finishCollectionSync(database(), {
      syncId: sync.id,
      outcome: { status: "succeeded" },
    });
    await expect
      .poll(() => sent.text, { timeout: 5_000 })
      .toContain('"coversPending":1');
    expect(sent.text).not.toContain("event: done");

    await storeCover(13);
    await expect.poll(() => sent.isEnded, { timeout: 5_000 }).toBe(true);
    expect(sent.text).toMatch(/"coversPending":0}\n\nevent: done\n/);
  });

  it("streams when one game's cover is there", async () => {
    await upsertGame(database(), {
      game: { id: 13, name: "CATAN", imageUrlRaw: "cover.jpg" },
    });
    const sent = follow(
      await coverEvents(eventsRequest(), {
        params: Promise.resolve({ gId: "13" }),
      })
    );
    await expect.poll(() => sent.text).toContain('{"pending":true}');

    await storeCover(13);

    await expect.poll(() => sent.isEnded, { timeout: 5_000 }).toBe(true);
    expect(sent.text).toContain('{"pending":false}');
  });

  it("ends a game fetch's stream at once when the game is stored", async () => {
    await upsertGame(database(), { game: { id: 13, name: "CATAN" } });

    const sent = follow(
      await gameFetchEvents(eventsRequest(), {
        params: Promise.resolve({ gId: "13" }),
      })
    );

    await expect.poll(() => sent.isEnded).toBe(true);
    expect(sent.text).toContain('{"state":"stored","path":"/g/13-catan"}');
  });

  it("ends a game fetch's stream when its job completes just after the change was announced", async () => {
    await requestGameFetch(database(), {
      bggId: 13,
      requester: { verified: true, ipHash: "hash" },
    });
    await database().$client.query(
      "update graphile_worker._private_jobs set locked_at = now(), locked_by = 'worker', attempts = 1"
    );
    const sent = follow(
      await gameFetchEvents(eventsRequest(), {
        params: Promise.resolve({ gId: "13" }),
      })
    );
    await expect.poll(() => sent.text).toContain('"state":"running"');

    await recordGameMarks(database(), {
      marks: [{ bggId: 13, kind: "unknown" }],
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
    await notifyGameChanges(database(), { bggIds: [13] });
    await expect
      .poll(() => sent.text, { timeout: 5_000 })
      .toContain("event: ping");
    await database().$client.query("delete from graphile_worker._private_jobs");

    await expect.poll(() => sent.isEnded, { timeout: 8_000 }).toBe(true);
    expect(sent.text).toContain('"state":"not_found"');
  }, 15_000);

  it("answers 400 to a name or an id that cannot be one", async () => {
    const params = Promise.resolve({ gId: "x", uId: "%3Cscript%3E" });

    expect((await syncEvents(eventsRequest(), { params })).status).toBe(400);
    expect((await coverEvents(eventsRequest(), { params })).status).toBe(400);
    expect((await gameFetchEvents(eventsRequest(), { params })).status).toBe(
      400
    );
  });

  it("refuses one address past 20 streams with 503 busy and Retry-After, and opens none for HEAD", async () => {
    await startCollectionSync(database(), {
      username: "alice",
      source: "api",
      priority: 0,
    });
    expect((await openSync("alice", { method: "HEAD" })).body).toBeNull();
    for (let index = 0; index < 20; index += 1) {
      expect((await openSync()).status).toBe(200);
    }

    const refused = await openSync();
    expect(refused.status).toBe(503);
    expect(refused.headers.get("Retry-After")).toBe("30");
    expect(await refused.json()).toEqual({ refusal: "busy" });
    const other = await openSync("alice", {
      headers: { "x-forwarded-for": "203.0.113.8" },
    });
    expect(other.status).toBe(200);
  });

  it("ends every stream when the process stops, without saying done", async () => {
    await startCollectionSync(database(), {
      username: "alice",
      source: "api",
      priority: 0,
    });
    const sent = follow(await openSync());
    await expect.poll(() => sent.text).toContain('"state":"checking"');

    const once = vi.spyOn(process, "once").mockReturnValue(process);
    closeLiveUpdatesOnStop();
    const stop = once.mock.calls.find(([signal]) => signal === "SIGTERM")?.[1];
    once.mockRestore();
    expect(sent.isEnded).toBe(false);
    stop?.();

    await expect.poll(() => sent.isEnded).toBe(true);
    expect(sent.text).not.toContain("event: done");
    expect((await openSync()).status).toBe(503);
  });

  it("opens no stream once the process stops, even when none was open before", async () => {
    await closeLiveUpdates();

    expect((await openSync()).status).toBe(503);
  });

  it("logs a database that cannot be reached once, not once for each stream", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const unreachable = createDatabase({
      connectionString: "postgres://nobody@127.0.0.1:1/none",
      bounds: {
        connectMilliseconds: 200,
        queryMilliseconds: 200,
        statementMilliseconds: 200,
      },
    });
    globalThis.meeplewallServices = { database: unreachable };

    const streams = [follow(await openSync()), follow(await openSync())];
    await expect
      .poll(() => streams.every(({ text }) => text.includes("event: ping")))
      .toBe(true);

    const lines = logged.mock.calls.filter((call) =>
      String(call[0]).includes("Reading a status for a stream failed")
    );
    expect(lines).toHaveLength(1);
    logged.mockRestore();
    await unreachable.$client.end();
  });
});
