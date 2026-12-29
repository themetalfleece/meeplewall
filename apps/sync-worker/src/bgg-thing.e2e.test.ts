import { setTimeout as sleep } from "node:timers/promises";
import { crossCheckBoxSize } from "@meeplewall/boardgamegeek/box-dimensions";
import { createPoliteHttpClient } from "@meeplewall/boardgamegeek/http";
import {
  type BggThingClient,
  createBggThingClient,
} from "@meeplewall/boardgamegeek/thing";
import { beforeAll, describe, expect, it } from "vitest";

// Live XMLAPI2 needs a registered application's token, which this app owns. Only
// `pnpm test:live` runs this suite: vitest.live.config.ts loads BGG_API_TOKEN from this app's
// .env.local (or the shell), and the suite skips when it is unset rather than passing without
// a request. BGG is never burst: that config runs one file at a time, the suite first waits
// out any request another suite just sent, and its own requests share one throttle, 30 seconds
// apart.
// This suite makes two `thing` requests: one for a base game and one of the expansions in the
// recorded fixtures, which checks the parser against what BGG serves today, and one for an
// accessory and an id BGG has not handed out, which checks what the game marks rest on.

const USER_AGENT = "meeplewall e2e tests (+https://meeplewall.com)";
const LIVE_BGG_TOKEN = process.env.BGG_API_TOKEN ?? "";
const PAUSE_BEFORE_SUITE_MILLISECONDS = 30_000;

/** The suite's one throttle, built after the pause. */
async function createLiveHttp() {
  await sleep(PAUSE_BEFORE_SUITE_MILLISECONDS);

  return createPoliteHttpClient({
    userAgent: USER_AGENT,
    requestsPerSecond: 1 / 30,
  });
}

const CODENAMES = 178900;
const ARMADA = 316382;
const SEVEN_WONDERS_SECOND_EDITION = 316377;
/** "Codenames: Character Meeples", an accessory Codenames' recorded links name. */
const CODENAMES_CHARACTER_MEEPLES = 221005;
/** Far past the newest id BGG has handed out. */
const UNKNOWN_ID = 999_999_999;

describe.skipIf(LIVE_BGG_TOKEN === "")("BGG thing against live XMLAPI2", () => {
  let client: BggThingClient;

  // Built only here: the suite body runs even when skipped.
  beforeAll(async () => {
    client = createBggThingClient({
      http: await createLiveHttp(),
      token: LIVE_BGG_TOKEN,
    });
  }, 40_000);

  it("reads a base game and an expansion in one request", {
    timeout: 120_000,
  }, async () => {
    const { things, rejected } = await client.fetchThings({
      bggIds: [CODENAMES, ARMADA],
    });

    expect(rejected).toEqual([]);
    const codenames = things.find((thing) => thing.bggId === CODENAMES);
    const armada = things.find((thing) => thing.bggId === ARMADA);
    expect(codenames).toMatchObject({
      type: "boardgame",
      name: "Codenames",
      designers: [{ id: 789, name: "Vlaada Chvátil" }],
      rank: expect.any(Number),
      bestPlayersSummary: expect.stringMatching(/^Best with /),
      playerCountPoll: { totalVotes: expect.any(Number) },
    });
    expect(codenames?.publishers.length).toBeGreaterThan(1);
    expect(
      crossCheckBoxSize({
        versions: codenames?.versions ?? [],
        title: "Codenames",
      })
    ).toMatchObject({ source: "bgg-median" });
    expect(armada).toMatchObject({ type: "boardgameexpansion", rank: null });
    expect(armada?.relations).toContainEqual({
      id: SEVEN_WONDERS_SECOND_EDITION,
      name: "7 Wonders (Second Edition)",
      kind: "expansion_for",
    });
  });

  it("leaves out an id BGG does not know, and lists an accessory as another kind of thing", {
    timeout: 120_000,
  }, async () => {
    const result = await client.fetchThings({
      bggIds: [CODENAMES_CHARACTER_MEEPLES, UNKNOWN_ID],
    });

    expect(result).toEqual({
      things: [],
      rejected: [],
      others: [
        { bggId: CODENAMES_CHARACTER_MEEPLES, type: "boardgameaccessory" },
      ],
    });
  });
});
