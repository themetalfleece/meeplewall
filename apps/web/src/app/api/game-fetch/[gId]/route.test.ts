import { createServer, type Socket } from "node:net";
import { GAME_MARK_MAX_AGE_SECONDS } from "@meeplewall/collection-sync/freshness";
import {
  readGameFetchStatus,
  requestGameFetch,
} from "@meeplewall/collection-sync/request-game";
import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { seedDatabase } from "@meeplewall/db/dev/seed";
import { recordGameMarks } from "@meeplewall/db/repositories/not-found-games";
import type { NotFoundGameKind } from "@meeplewall/db/schema/enums";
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
import {
  gameFetchRefusalSchema,
  gameFetchStatusSchema,
} from "@/lib/sync/game-fetch-status";
import { GET, POST } from "./route";

// The status read passes through, watched, so a test can tell a start makes no read after it.
vi.mock("@meeplewall/collection-sync/request-game", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("@meeplewall/collection-sync/request-game")
    >();
  return {
    ...original,
    readGameFetchStatus: vi.fn(original.readGameFetchStatus),
  };
});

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

/** CATAN, which the seed stores. */
const CATAN_ID = 13;

/** An id no test stores, marks or queues unless it says so. */
const NEW_ID = 4242;

/** How many of one IP's fetches may wait at once (`IP_GAME_FETCH_WAITING_CAP`). */
const IP_WAITING_CAP = 5;

function fetchStatus(gId: string): Promise<Response> {
  return GET(new Request(`https://meeplewall.com/api/game-fetch/${gId}`), {
    params: Promise.resolve({ gId }),
  });
}

function startFetch({
  gId = String(NEW_ID),
  token = "the-token",
  ip = VISITOR_IP,
}: {
  gId?: string;
  token?: string | null;
  ip?: string;
} = {}): Promise<Response> {
  return POST(
    new Request(`https://meeplewall.com/api/game-fetch/${gId}`, {
      method: "POST",
      headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
      body: token === null ? "{}" : JSON.stringify({ token }),
    }),
    { params: Promise.resolve({ gId }) }
  );
}

/** The ids `[gId]` must refuse: zero, signs, past 32 bits, words, spaces, an empty id. */
const MALFORMED_IDS = [
  "0",
  "-1",
  "+13",
  "2147483648",
  "99999999999",
  "abc",
  "1.5",
  "%2013",
  "",
];

const siteverify = vi.fn<typeof fetch>();

/** Makes siteverify answer `body` to every call. */
function siteverifyAnswers(body: unknown) {
  siteverify.mockImplementation(async () => Response.json(body));
}

describe.skipIf(serverUrl === undefined)("GET /api/game-fetch/[gId]", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    globalThis.meeplewallServices = { database: database() };
  });

  afterAll(() => {
    globalThis.meeplewallServices = undefined;
  });

  async function readStatus(gId: string) {
    const response = await fetchStatus(gId);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");

    return gameFetchStatusSchema.parse(await response.json());
  }

  function mark({ bggId, kind }: { bggId: number; kind: NotFoundGameKind }) {
    return recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId, kind }],
    });
  }

  it("answers idle, never cached, for an id with nothing stored, marked or queued", async () => {
    expect(await readStatus(String(NEW_ID))).toEqual({ state: "idle" });
  });

  it("answers queued while the game's fetch waits, and running once a worker took it", async () => {
    await requestGameFetch(database(), {
      bggId: NEW_ID,
      requester: { verified: true, ipHash: "test-ip-hash" },
    });

    expect(await readStatus(String(NEW_ID))).toEqual({ state: "queued" });

    await database().$client.query(
      "update graphile_worker._private_jobs set locked_at = now(), locked_by = 'another-worker', attempts = 1"
    );

    expect(await readStatus(String(NEW_ID))).toEqual({ state: "running" });
  });

  it("answers a stored game with its canonical path, whatever slug the request carried", async () => {
    await seedDatabase(database());

    expect(await readStatus(`${CATAN_ID}-old-name`)).toEqual({
      state: "stored",
      path: "/g/13-catan",
    });
  });

  it("answers a stored game over a mark left beside it", async () => {
    await seedDatabase(database());
    await database().$client.query(
      "insert into not_found_games (bgg_id, kind) values ($1, 'unknown')",
      [CATAN_ID]
    );

    expect(await readStatus(String(CATAN_ID))).toEqual({
      state: "stored",
      path: "/g/13-catan",
    });
  });

  it.each(["unknown", "not_board_game"] as const)(
    "answers not_found with the kind of a fresh %s mark",
    async (kind) => {
      await mark({ bggId: NEW_ID, kind });

      expect(await readStatus(String(NEW_ID))).toEqual({
        state: "not_found",
        kind,
      });
    }
  );

  it("answers unavailable with the seconds an unavailable mark has left", async () => {
    await mark({ bggId: NEW_ID, kind: "unavailable" });

    const status = await readStatus(String(NEW_ID));

    expect(status.state).toBe("unavailable");
    if (status.state !== "unavailable") {
      throw new Error("Expected an unavailable status");
    }
    expect(status.retryAfterSeconds).toBeGreaterThan(3500);
    expect(status.retryAfterSeconds).toBeLessThanOrEqual(3600);
  });

  it.each(MALFORMED_IDS)(
    "answers 400 to the id %j, reading nothing",
    async (gId) => {
      const response = await fetchStatus(gId);

      expect(response.status).toBe(400);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  );

  it("answers 503 busy with Retry-After, never cached, when the read runs out of the database's time, logging it once", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await withSilentDatabase(async () => {
      const response = await fetchStatus(String(NEW_ID));

      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Retry-After")).toBe(
        String(UNAVAILABLE_RETRY_AFTER_SECONDS)
      );
      expect(await response.json()).toEqual({ refusal: "busy" });
    });
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0]?.[0])).toContain(
      `"message":"Reading a game fetch's status ran out of time"`
    );
    logged.mockRestore();
  });

  it("throws any other failed read as it is", async () => {
    await withRefusingDatabase(async () => {
      await expect(fetchStatus(String(NEW_ID))).rejects.toThrow();
    });
  });

  it("reads the largest id the pages take", async () => {
    expect(await readStatus("999999999")).toEqual({ state: "idle" });
  });
});

describe.skipIf(serverUrl === undefined)("POST /api/game-fetch/[gId]", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    globalThis.meeplewallServices = { database: database() };
    vi.stubEnv("TURNSTILE_SECRET_KEY", "0x-route-test-secret");
    vi.stubEnv("IP_HASH_SECRET", "h".repeat(32));
    vi.stubEnv("LOG_LEVEL", "info");
    vi.stubGlobal("fetch", siteverify);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    siteverifyAnswers({ success: true, action: "game", hostname: "localhost" });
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

  /** The `thing` jobs in the queue, by key. */
  async function queuedKeys(): Promise<string[]> {
    const result = await database().$client.query<{ key: string }>(
      "select key from graphile_worker.jobs where task_identifier = 'thing' order by key"
    );
    return result.rows.map((row) => row.key);
  }

  async function countedRows(): Promise<number> {
    const result = await database().$client.query<{ count: number }>(
      "select count(*)::int as count from ip_game_requests"
    );
    return result.rows[0]?.count ?? 0;
  }

  /** Every line written to the console, as one string. */
  function loggedText(): string {
    const calls = [
      ...vi.mocked(console.log).mock.calls,
      ...vi.mocked(console.error).mock.calls,
    ];
    return calls.map((call) => call.map(String).join(" ")).join("\n");
  }

  /** The parsed info lines with `message`. */
  function infoLines(message: string): unknown[] {
    return vi
      .mocked(console.log)
      .mock.calls.map((call) => JSON.parse(String(call[0])))
      .filter((line) => line.message === message);
  }

  it("verifies the token for the game action and queues the fetch, answering 202 queued", async () => {
    const response = await startFetch();

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(gameFetchStatusSchema.parse(await response.json())).toEqual({
      state: "queued",
    });
    expect(await queuedKeys()).toEqual([`thing:${NEW_ID}`]);
    expect(await countedRows()).toBe(1);
  });

  it("answers from the request alone, reading nothing after it, whatever the request found", async () => {
    await seedDatabase(database());
    await recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: NEW_ID + 1, kind: "unknown" }],
    });
    vi.mocked(readGameFetchStatus).mockClear();

    expect((await startFetch()).status).toBe(202);
    expect((await startFetch()).status).toBe(200);
    expect((await startFetch({ gId: String(CATAN_ID) })).status).toBe(200);
    expect((await startFetch({ gId: String(NEW_ID + 1) })).status).toBe(404);

    expect(readGameFetchStatus).not.toHaveBeenCalled();
  });

  it("sends siteverify the token and the visitor's IP", async () => {
    await startFetch({ token: "the-token" });

    const body = new URLSearchParams(
      String(siteverify.mock.calls[0]?.[1]?.body)
    );
    expect(body.get("response")).toBe("the-token");
    expect(body.get("remoteip")).toBe(VISITOR_IP);
  });

  it("logs a started fetch at info with the game id, and no line names the IP, its hash or the token", async () => {
    await startFetch({ token: "the-token" });

    expect(infoLines("Game fetch started")).toEqual([
      expect.objectContaining({ level: "info", bggId: NEW_ID }),
    ]);
    const hashes = await database().$client.query<{ ip_hash: string }>(
      "select ip_hash from ip_game_requests"
    );
    const text = loggedText();
    expect(text).not.toContain(VISITOR_IP);
    expect(text).not.toContain(hashes.rows[0]?.ip_hash);
    expect(text).not.toContain("the-token");
  });

  it("joins the fetch already queued for the game, answering 200 queued and queuing nothing more", async () => {
    await startFetch();

    const response = await startFetch();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: "queued" });
    expect(await queuedKeys()).toEqual([`thing:${NEW_ID}`]);
    expect(await countedRows()).toBe(1);
    expect(infoLines("Game fetch started")).toHaveLength(1);
  });

  it("answers 200 with a stored game's canonical path, queuing nothing", async () => {
    await seedDatabase(database());

    const response = await startFetch({ gId: String(CATAN_ID) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      state: "stored",
      path: "/g/13-catan",
    });
    expect(await queuedKeys()).toEqual([]);
  });

  it.each(["unknown", "not_board_game"] as const)(
    "answers 404 not_found with the kind of a fresh %s mark, queuing nothing",
    async (kind) => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: NEW_ID, kind }],
      });

      const response = await startFetch();

      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ state: "not_found", kind });
      expect(await queuedKeys()).toEqual([]);
    }
  );

  it("answers 503 unavailable with the mark's Retry-After for a game BGG could not give within the hour, queuing nothing", async () => {
    await recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: NEW_ID, kind: "unavailable" }],
    });

    const response = await startFetch();

    expect(response.status).toBe(503);
    expect(gameFetchRefusalSchema.parse(await response.json())).toEqual({
      refusal: "unavailable",
    });
    const retryAfter = Number(response.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThan(3500);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    expect(await queuedKeys()).toEqual([]);
    expect(await countedRows()).toBe(0);
  });

  it("answers 503 busy with the cap's Retry-After once an IP has 5 fetches waiting, logs the cap at info, and lets another IP queue", async () => {
    for (let index = 1; index <= IP_WAITING_CAP; index += 1) {
      expect((await startFetch({ gId: String(NEW_ID + index) })).status).toBe(
        202
      );
    }

    const response = await startFetch();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ refusal: "busy" });
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(await queuedKeys()).not.toContain(`thing:${NEW_ID}`);
    expect(infoLines("Game fetch refused by a cap")).toEqual([
      expect.objectContaining({
        level: "info",
        bggId: NEW_ID,
        cap: "ip_waiting",
      }),
    ]);
    expect(loggedText()).not.toContain(VISITOR_IP);
    expect((await startFetch({ ip: "198.51.100.1" })).status).toBe(202);
  });

  it("answers 403 verify_failed and queues nothing when siteverify rejects the token", async () => {
    siteverifyAnswers({
      success: false,
      "error-codes": ["invalid-input-response"],
    });

    const response = await startFetch();

    expect(response.status).toBe(403);
    expect(gameFetchRefusalSchema.parse(await response.json())).toEqual({
      refusal: "verify_failed",
    });
    expect(await queuedKeys()).toEqual([]);
    expect(await countedRows()).toBe(0);
  });

  it.each(["sync", "refresh"])(
    "answers 403 verify_failed to a token issued for the %s action, queuing nothing",
    async (action) => {
      siteverifyAnswers({ success: true, action, hostname: "localhost" });

      expect((await startFetch()).status).toBe(403);
      expect(await queuedKeys()).toEqual([]);
    }
  );

  it("answers 403 verify_failed without asking siteverify when no token came", async () => {
    const response = await startFetch({ token: null });

    expect(response.status).toBe(403);
    expect(siteverify).not.toHaveBeenCalled();
    expect(await queuedKeys()).toEqual([]);
  });

  it("answers 503 verify_unavailable and queues nothing when siteverify cannot be reached", async () => {
    siteverify.mockRejectedValue(new TypeError("fetch failed"));

    const response = await startFetch();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ refusal: "verify_unavailable" });
    expect(await queuedKeys()).toEqual([]);
  });

  it("queues nothing in production for a request Cloudflare sent no IP for", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "https://meeplewall.com");
    siteverifyAnswers({
      success: true,
      action: "game",
      hostname: "meeplewall.com",
    });
    const response = await POST(
      new Request(`https://meeplewall.com/api/game-fetch/${NEW_ID}`, {
        method: "POST",
        headers: { "x-forwarded-for": VISITOR_IP },
        body: JSON.stringify({ token: "token" }),
      }),
      { params: Promise.resolve({ gId: String(NEW_ID) }) }
    );

    expect(response.status).toBe(403);
    expect(siteverify).not.toHaveBeenCalled();
    expect(await queuedKeys()).toEqual([]);
  });

  it.each(MALFORMED_IDS)(
    "answers 400 to the id %j without asking siteverify",
    async (gId) => {
      const response = await startFetch({ gId });

      expect(response.status).toBe(400);
      expect(siteverify).not.toHaveBeenCalled();
      expect(await queuedKeys()).toEqual([]);
    }
  );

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
      const response = await startFetch();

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
    // Refuses every IP hash row, which stands in for any failed write.
    await database().$client.query(
      "alter table ip_game_requests add constraint refuse_ip_hash check (false) not valid"
    );

    try {
      const failure = await startFetch().then(
        () => null,
        (error: unknown) => error
      );

      expect(failure).toBeInstanceOf(Error);
      expect(String(failure)).toBe("Error: Requesting a game fetch failed");
      expect(failure).not.toHaveProperty("cause");
      const errors = vi.mocked(console.error).mock.calls;
      expect(errors).toHaveLength(1);
      const line = String(errors[0]?.[0]);
      expect(line).toContain("Requesting a game fetch failed");
      expect(line).toContain("insert into");
      expect(line).not.toContain("params");
    } finally {
      await database().$client.query(
        "alter table ip_game_requests drop constraint refuse_ip_hash"
      );
    }
    expect(await queuedKeys()).toEqual([]);
  });
});
