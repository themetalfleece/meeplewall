import { setTimeout as sleep } from "node:timers/promises";
import {
  type BggCollectionClient,
  createBggCollectionClient,
} from "@meeplewall/boardgamegeek/collection";
import {
  BggStillBuildingError,
  createPoliteHttpClient,
} from "@meeplewall/boardgamegeek/http";
import { beforeAll, describe, expect, it } from "vitest";

// Live XMLAPI2 needs a registered application's token, which this app owns. Only
// `pnpm test:live` runs this suite: vitest.live.config.ts loads BGG_API_TOKEN from this app's
// .env.local (or the shell), and the suite skips when it is unset rather than passing without
// a request. BGG is never burst: that config runs one file at a time, the suite first waits
// out any request another suite just sent, and its own requests share one throttle, 30 seconds
// apart.
// This suite makes three collection requests, plus any asked again while BGG answers 202: base
// games and expansions for a known user, and one request for an unknown user, who gets no
// expansion request.

const USER_AGENT = "meeplewall e2e tests (+https://meeplewall.com)";
const LIVE_BGG_TOKEN = process.env.BGG_API_TOKEN ?? "";
const PAUSE_BEFORE_SUITE_MILLISECONDS = 30_000;

// The client throws on BGG's 202 and the sync's job asks again later; this suite asks again
// itself, every 30 seconds for about two minutes, like the job does.
const BUILDING_RETRY_MILLISECONDS = 30_000;
const MAX_BUILDING_ATTEMPTS = 5;

/** Fetches a collection, asking again while BGG is still building it. */
async function fetchWhenBuilt(client: BggCollectionClient, username: string) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await client.fetchCollection({ username });
    } catch (error) {
      if (
        !(error instanceof BggStillBuildingError) ||
        attempt >= MAX_BUILDING_ATTEMPTS
      ) {
        throw error;
      }
      await sleep(BUILDING_RETRY_MILLISECONDS);
    }
  }
}

/** The suite's one throttle, built after the pause. */
async function createLiveHttp() {
  await sleep(PAUSE_BEFORE_SUITE_MILLISECONDS);

  return createPoliteHttpClient({
    userAgent: USER_AGENT,
    requestsPerSecond: 1 / 30,
  });
}

describe.skipIf(LIVE_BGG_TOKEN === "")(
  "BGG collection against live XMLAPI2",
  () => {
    let client: BggCollectionClient;

    // Built only here: the suite body runs even when skipped.
    beforeAll(async () => {
      client = createBggCollectionClient({
        http: await createLiveHttp(),
        token: LIVE_BGG_TOKEN,
      });
    }, 40_000);

    // Two requests, each of which may wait about two minutes while BGG builds its half.
    it("lists the games themetalfleece owns", {
      timeout: 400_000,
    }, async () => {
      const items = await fetchWhenBuilt(client, "themetalfleece");

      expect(items?.length).toBeGreaterThan(10);
      expect(items?.some((item) => item.bggId === 363289 && item.owned)).toBe(
        true
      );
    });

    it("returns null for a user BGG does not know", {
      timeout: 240_000,
    }, async () => {
      expect(await fetchWhenBuilt(client, "no-such-user-3f9a1c")).toBeNull();
    });
  }
);
