import type { Database } from "@meeplewall/db/database";
import {
  finishCollectionSync,
  getLatestCollectionSync,
} from "@meeplewall/db/repositories/collection-syncs";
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
import { POST } from "./route";

const serverUrl = await resolveTestServerUrl();

function refresh(uId: string, token = "token"): Promise<Response> {
  return POST(
    new Request(`https://meeplewall.com/api/refresh/${uId}`, {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.7" },
      body: JSON.stringify({ token }),
    }),
    { params: Promise.resolve({ uId }) }
  );
}

const siteverify = vi.fn<typeof fetch>();

/** Makes siteverify answer `body` to every call. */
function siteverifyAnswers(body: unknown) {
  siteverify.mockImplementation(async () => Response.json(body));
}

/** Finishes the user's queued sync, as the sync worker would. */
async function finishQueuedSync({
  database,
  username,
}: {
  database: Database;
  username: string;
}): Promise<void> {
  const queued = await getLatestCollectionSync(database, { username });
  if (queued === undefined) {
    throw new Error("No sync was queued");
  }
  await finishCollectionSync(database, {
    syncId: queued.id,
    outcome: { status: "succeeded" },
  });
}

describe.skipIf(serverUrl === undefined)("POST /api/refresh/[uId]", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    globalThis.meeplewallServices = { database: database() };
    vi.stubEnv("TURNSTILE_SECRET_KEY", "0x-route-test-secret");
    vi.stubEnv("IP_HASH_SECRET", "h".repeat(32));
    vi.stubGlobal("fetch", siteverify);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    siteverifyAnswers({ success: true, action: "refresh" });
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

  it("verifies the refresh token, queues a sync and answers 202 with its checking status", async () => {
    const response = await refresh("alice", "the-token");

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ state: "checking" });
    const body = new URLSearchParams(
      String(siteverify.mock.calls[0]?.[1]?.body)
    );
    expect(body.get("response")).toBe("the-token");
  });

  it("answers 403 verify_failed and queues nothing for a token siteverify rejects or one for another action", async () => {
    siteverifyAnswers({ success: false });
    const rejected = await refresh("alice");
    siteverifyAnswers({ success: true, action: "sync" });
    const otherAction = await refresh("alice");

    expect(rejected.status).toBe(403);
    expect(await rejected.json()).toEqual({ refusal: "verify_failed" });
    expect(otherAction.status).toBe(403);
    expect(
      await getLatestCollectionSync(database(), { username: "alice" })
    ).toBeUndefined();
  });

  it("answers 503 verify_unavailable and queues nothing when siteverify does not answer", async () => {
    siteverify.mockRejectedValue(new TypeError("fetch failed"));

    const response = await refresh("alice");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ refusal: "verify_unavailable" });
    expect(
      await getLatestCollectionSync(database(), { username: "alice" })
    ).toBeUndefined();
  });

  it("joins the sync already running and answers 200", async () => {
    await refresh("alice");

    const response = await refresh("alice");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: "checking" });
  });

  it("answers 429 with Retry-After when a sync finished under a minute ago", async () => {
    await refresh("alice");
    await finishQueuedSync({ database: database(), username: "alice" });

    const response = await refresh("alice");

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({ state: "succeeded" });
  });

  it("answers 400 to a segment that cannot be a BGG username", async () => {
    const response = await refresh("%3Cscript%3E");

    expect(response.status).toBe(400);
  });

  it("answers 404 and queues nothing for a name BGG did not know within the hour", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });

    const response = await refresh("ghost");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ state: "not_found" });
    expect(
      await getLatestCollectionSync(database(), { username: "ghost" })
    ).toBeUndefined();
  });
});
