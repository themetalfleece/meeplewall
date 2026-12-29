import { createServer, type Socket } from "node:net";
import { requestCollectionSync } from "@meeplewall/collection-sync/request-sync";
import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { blockUsername } from "@meeplewall/db/repositories/blocked-usernames";
import {
  finishCollectionSync,
  getLatestCollectionSync,
  markCollectionSyncStarted,
  recordCollectionSyncProgress,
} from "@meeplewall/db/repositories/collection-syncs";
import { upsertCollection } from "@meeplewall/db/repositories/collections";
import { recordUnknownUsername } from "@meeplewall/db/repositories/not-found-usernames";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { UNAVAILABLE_RETRY_AFTER_SECONDS } from "@/lib/server/unavailable-page";
import { IDLE_SYNC_STATUS } from "@/lib/sync/sync-status";
import { GET, POST } from "./route";

const serverUrl = await resolveTestServerUrl();

/**
 * Runs `run` against a database that takes each connection and never answers the login, so every
 * read runs out of the time to get a connection.
 */
async function withSilentDatabase(run: () => Promise<void>): Promise<void> {
  const accepted = new Set<Socket>();
  const silent = createServer((socket) => {
    accepted.add(socket);
  });
  await new Promise<void>((resolve) => {
    silent.listen(0, "127.0.0.1", resolve);
  });
  const address = silent.address();
  if (address === null || typeof address === "string") {
    throw new Error("The silent server has no port");
  }
  const unreachable = createDatabase({
    connectionString: `postgres://nobody@127.0.0.1:${address.port}/none`,
    bounds: {
      connectMilliseconds: 200,
      queryMilliseconds: 1_000,
      statementMilliseconds: 1_000,
    },
  });
  const previous = globalThis.meeplewallServices;
  globalThis.meeplewallServices = { database: unreachable };

  try {
    await run();
  } finally {
    globalThis.meeplewallServices = previous;
    await closeDatabase(unreachable);
    for (const socket of accepted) {
      socket.destroy();
    }
    await new Promise<void>((resolve) => {
      silent.close(() => resolve());
    });
  }
}

/** Runs `run` against a database whose port refuses every connection: a failure, not a timeout. */
async function withRefusingDatabase(run: () => Promise<void>): Promise<void> {
  const closed = createServer();
  await new Promise<void>((resolve) => {
    closed.listen(0, "127.0.0.1", resolve);
  });
  const address = closed.address();
  if (address === null || typeof address === "string") {
    throw new Error("The server has no port");
  }
  await new Promise<void>((resolve) => {
    closed.close(() => resolve());
  });
  const refusing = createDatabase({
    connectionString: `postgres://nobody@127.0.0.1:${address.port}/none`,
    bounds: {
      connectMilliseconds: 1_000,
      queryMilliseconds: 1_000,
      statementMilliseconds: 1_000,
    },
  });
  const previous = globalThis.meeplewallServices;
  globalThis.meeplewallServices = { database: refusing };

  try {
    await run();
  } finally {
    globalThis.meeplewallServices = previous;
    await closeDatabase(refusing);
  }
}

const VISITOR_IP = "203.0.113.7";

function syncStatus(uId: string): Promise<Response> {
  return GET(new Request(`https://meeplewall.com/api/sync/${uId}`), {
    params: Promise.resolve({ uId }),
  });
}

function startSync({
  uId,
  token = "token",
  ip = VISITOR_IP,
}: {
  uId: string;
  token?: string | null;
  ip?: string;
}): Promise<Response> {
  return POST(
    new Request(`https://meeplewall.com/api/sync/${uId}`, {
      method: "POST",
      headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
      body: token === null ? "{}" : JSON.stringify({ token }),
    }),
    { params: Promise.resolve({ uId }) }
  );
}

const siteverify = vi.fn<typeof fetch>();

/** Makes siteverify answer `body` to every call. */
function siteverifyAnswers(body: unknown) {
  siteverify.mockImplementation(async () => Response.json(body));
}

describe.skipIf(serverUrl === undefined)("GET /api/sync/[uId]", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    globalThis.meeplewallServices = { database: database() };
  });

  afterAll(() => {
    globalThis.meeplewallServices = undefined;
  });

  async function queueSync(username: string) {
    const requested = await requestCollectionSync(database(), {
      username,
      source: "api",
      requester: { verified: true, ipHash: "test-ip-hash" },
    });
    if (requested.kind !== "started") {
      throw new Error(`Expected a new sync, got ${requested.kind}`);
    }
    return requested.sync;
  }

  it("answers idle for a username with no sync", async () => {
    const response = await syncStatus("alice");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ...IDLE_SYNC_STATUS,
      coversPending: 0,
    });
  });

  it("answers checking while the sync waits in the queue", async () => {
    await queueSync("alice");

    const response = await syncStatus("alice");

    expect(await response.json()).toMatchObject({
      state: "checking",
      stored: null,
      expected: null,
    });
  });

  it("answers running with the stored and expected counts once the sync has started", async () => {
    const sync = await queueSync("alice");
    await markCollectionSyncStarted(database(), { syncId: sync.id });
    await database().$client.query(
      "update collection_syncs set expected_count = 120 where id = $1",
      [sync.id]
    );
    await recordCollectionSyncProgress(database(), {
      syncId: sync.id,
      storedCount: 40,
    });

    const response = await syncStatus("alice");

    expect(await response.json()).toMatchObject({
      state: "running",
      finishedAt: null,
      stored: 40,
      expected: 120,
    });
  });

  it("answers failed with its reason", async () => {
    const sync = await queueSync("alice");
    await finishCollectionSync(database(), {
      syncId: sync.id,
      outcome: {
        status: "failed",
        reason: "bgg_unavailable",
        error: "BGG answered 503",
      },
    });

    const body = await (await syncStatus("alice")).json();

    expect(body).toMatchObject({ state: "failed", reason: "bgg_unavailable" });
    expect(JSON.stringify(body)).not.toContain("BGG answered");
  });

  it("answers 400 to a segment that cannot be a BGG username", async () => {
    const response = await syncStatus("%3Cscript%3E");

    expect(response.status).toBe(400);
  });

  it("answers 503 busy with Retry-After, never cached, when the read runs out of the database's time, logging it once", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await withSilentDatabase(async () => {
      const response = await syncStatus("alice");

      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Retry-After")).toBe(
        String(UNAVAILABLE_RETRY_AFTER_SECONDS)
      );
      expect(await response.json()).toEqual({ refusal: "busy" });
    });
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0]?.[0])).toContain(
      `"message":"Reading a sync's status ran out of time"`
    );
    logged.mockRestore();
  });

  it("throws any other failed read as it is", async () => {
    await withRefusingDatabase(async () => {
      await expect(syncStatus("alice")).rejects.toThrow();
    });
  });

  it("answers not_found while BGG's not-found mark for the name is under an hour old", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });

    const response = await syncStatus("Ghost");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ...IDLE_SYNC_STATUS,
      coversPending: 0,
      state: "not_found",
    });
  });
});

describe.skipIf(serverUrl === undefined)("POST /api/sync/[uId]", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    globalThis.meeplewallServices = { database: database() };
    vi.stubEnv("TURNSTILE_SECRET_KEY", "0x-route-test-secret");
    vi.stubEnv("IP_HASH_SECRET", "h".repeat(32));
    vi.stubGlobal("fetch", siteverify);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    siteverifyAnswers({ success: true, action: "sync", hostname: "localhost" });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    siteverify.mockReset();
  });

  afterAll(() => {
    globalThis.meeplewallServices = undefined;
  });

  function latestSync(username: string) {
    return getLatestCollectionSync(database(), { username });
  }

  it("verifies the token and queues a never-synced name, answering 202 checking", async () => {
    const response = await startSync({ uId: "alice" });

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ state: "checking" });
    expect((await latestSync("alice"))?.status).toBe("running");
  });

  it("sends siteverify the token and the visitor's IP", async () => {
    await startSync({ uId: "alice", token: "the-token" });

    const body = new URLSearchParams(
      String(siteverify.mock.calls[0]?.[1]?.body)
    );
    expect(body.get("response")).toBe("the-token");
    expect(body.get("remoteip")).toBe(VISITOR_IP);
  });

  it("joins the sync already queued and answers 200", async () => {
    await startSync({ uId: "alice" });

    const response = await startSync({ uId: "alice" });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: "checking" });
  });

  it("queues nothing for a copy stored within the day, answering 200 with the latest sync", async () => {
    await upsertCollection(database(), {
      username: "alice",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [],
    });

    const response = await startSync({ uId: "alice" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(IDLE_SYNC_STATUS);
    expect(await latestSync("alice")).toBeUndefined();
  });

  it("queues a sync for a copy over a day old", async () => {
    await upsertCollection(database(), {
      username: "alice",
      source: "xmlapi2",
      fetchedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      items: [],
    });

    expect((await startSync({ uId: "alice" })).status).toBe(202);
  });

  it("answers 403 verify_failed and queues nothing when siteverify rejects the token", async () => {
    siteverifyAnswers({
      success: false,
      "error-codes": ["invalid-input-response"],
    });

    const response = await startSync({ uId: "alice" });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ refusal: "verify_failed" });
    expect(await latestSync("alice")).toBeUndefined();
  });

  it("answers 403 verify_failed to a token issued for another action", async () => {
    siteverifyAnswers({ success: true, action: "refresh" });

    expect((await startSync({ uId: "alice" })).status).toBe(403);
  });

  it("answers 403 verify_failed without asking siteverify when no token came", async () => {
    const response = await startSync({ uId: "alice", token: null });

    expect(response.status).toBe(403);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("answers 503 verify_unavailable and queues nothing when siteverify cannot be reached", async () => {
    siteverify.mockRejectedValue(new TypeError("fetch failed"));

    const response = await startSync({ uId: "alice" });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ refusal: "verify_unavailable" });
    expect(await latestSync("alice")).toBeUndefined();
  });

  it("queues nothing in production for a request Cloudflare sent no IP for", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "https://meeplewall.com");
    siteverifyAnswers({
      success: true,
      action: "sync",
      hostname: "meeplewall.com",
    });
    const response = await POST(
      new Request("https://meeplewall.com/api/sync/alice", {
        method: "POST",
        headers: { "x-forwarded-for": VISITOR_IP },
        body: JSON.stringify({ token: "token" }),
      }),
      { params: Promise.resolve({ uId: "alice" }) }
    );

    expect(response.status).toBe(403);
    expect(siteverify).not.toHaveBeenCalled();
    expect(await latestSync("alice")).toBeUndefined();
  });

  it("answers 503 busy with Retry-After once an IP asked for 10 never-synced names within the hour", async () => {
    for (let index = 0; index < 10; index += 1) {
      expect((await startSync({ uId: `name${index}` })).status).toBe(202);
    }

    const response = await startSync({ uId: "one-more" });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ refusal: "busy" });
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await latestSync("one-more")).toBeUndefined();
    expect(
      (await startSync({ uId: "one-more", ip: "198.51.100.1" })).status
    ).toBe(202);
  });

  it("answers 503 busy with Retry-After when the request runs out of the database's time behind another holder", async () => {
    const connectionString = database().$client.options.connectionString;
    if (connectionString === undefined) {
      throw new Error("The test database has no connection string");
    }
    const bounded = createDatabase({
      connectionString,
      bounds: {
        connectMilliseconds: 2_000,
        queryMilliseconds: 1_000,
        statementMilliseconds: 200,
      },
    });
    globalThis.meeplewallServices = { database: bounded };
    // Another holder keeps the sync table locked past the statement bound.
    const holder = await database().$client.connect();
    await holder.query("begin");
    await holder.query("lock table collection_syncs in access exclusive mode");

    try {
      const response = await startSync({ uId: "alice" });

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ refusal: "busy" });
      expect(response.headers.get("Retry-After")).toBe(
        String(UNAVAILABLE_RETRY_AFTER_SECONDS)
      );
    } finally {
      await holder.query("rollback");
      holder.release();
      await closeDatabase(bounded);
    }
    expect(await latestSync("alice")).toBeUndefined();
  });

  it("answers 503 busy with Retry-After when it cannot get a database connection in time", async () => {
    const accepted = new Set<Socket>();
    // A database that takes the connection and never answers the login.
    const silent = createServer((socket) => {
      accepted.add(socket);
    });
    await new Promise<void>((resolve) => {
      silent.listen(0, "127.0.0.1", resolve);
    });
    const address = silent.address();
    if (address === null || typeof address === "string") {
      throw new Error("The silent server has no port");
    }
    const unreachable = createDatabase({
      connectionString: `postgres://nobody@127.0.0.1:${address.port}/none`,
      bounds: {
        connectMilliseconds: 200,
        queryMilliseconds: 1_000,
        statementMilliseconds: 1_000,
      },
    });
    globalThis.meeplewallServices = { database: unreachable };

    try {
      const response = await startSync({ uId: "alice" });

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ refusal: "busy" });
      expect(response.headers.get("Retry-After")).toBe(
        String(UNAVAILABLE_RETRY_AFTER_SECONDS)
      );
    } finally {
      await closeDatabase(unreachable);
      for (const socket of accepted) {
        socket.destroy();
      }
      await new Promise<void>((resolve) => {
        silent.close(() => resolve());
      });
    }
  });

  it("logs a failed request on its own line and throws an error naming no bound value, so no log carries the IP hash", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    // Refuses every IP hash row, which stands in for any failed write.
    await database().$client.query(
      "alter table ip_sync_requests add constraint refuse_ip_hash check (false) not valid"
    );

    try {
      const failure = await startSync({ uId: "alice" }).then(
        () => null,
        (error: unknown) => error
      );

      expect(failure).toBeInstanceOf(Error);
      expect(String(failure)).not.toContain("params");
      expect(String(failure)).not.toContain("alice");
      expect(failure).not.toHaveProperty("cause");
      expect(logged).toHaveBeenCalledTimes(1);
      const line = String(logged.mock.calls[0]?.[0]);
      expect(line).toContain("Requesting a sync failed");
      expect(line).toContain("insert into");
      expect(line).not.toContain("params");
    } finally {
      await database().$client.query(
        "alter table ip_sync_requests drop constraint refuse_ip_hash"
      );
    }
  });

  it("answers 429 with Retry-After when the last sync finished under a minute ago", async () => {
    await startSync({ uId: "alice" });
    const queued = await latestSync("alice");
    if (queued === undefined) {
      throw new Error("No sync was queued");
    }
    await finishCollectionSync(database(), {
      syncId: queued.id,
      outcome: { status: "failed", reason: "fetch_failed", error: "boom" },
    });

    const response = await startSync({ uId: "alice" });

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({
      state: "failed",
      reason: "fetch_failed",
    });
  });

  it("answers 404 without verifying for a name BGG did not know within the hour, or one removed", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });
    await blockUsername(database(), { username: "gone" });

    for (const uId of ["ghost", "gone"]) {
      const response = await startSync({ uId });
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ state: "not_found" });
      expect(await latestSync(uId)).toBeUndefined();
    }
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("answers 400 to a segment that cannot be a BGG username", async () => {
    expect((await startSync({ uId: "%3Cscript%3E" })).status).toBe(400);
  });
});
