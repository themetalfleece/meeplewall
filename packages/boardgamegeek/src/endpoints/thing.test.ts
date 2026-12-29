import type { MockInstance } from "vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_GAME_IDS, readThingFixture } from "../fixtures/fixtures.ts";
import {
  BggHttpError,
  BggResponseError,
  createPoliteHttpClient,
  type PoliteHttpClient,
} from "../transport/http.ts";
import { createBggCollectionClient } from "./collection.ts";
import type { BggThing, BggThingClient } from "./thing.ts";
import {
  bestPlayerCounts,
  createBggThingClient,
  THING_BATCH_SIZE,
} from "./thing.ts";

const USER_AGENT = "meeplewall tests";
const TOKEN = "test-token";

/** The accessory "Codenames: Character Meeples", which Codenames' links name. */
const ACCESSORY_ID = 221005;

const EXPANSION_IDS = {
  armada: 316382,
  flamecraftPromos: 447867,
  godzillaPromos: 472115,
  mindbugPromos: 395698,
  elDoradoPromo: 350883,
} as const;

function xml(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/xml" },
  });
}

function emptyItems(): Response {
  return xml(
    '<?xml version="1.0" encoding="utf-8"?><items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse"></items>'
  );
}

function stubResponses(...responses: Response[]): MockInstance<typeof fetch> {
  const spy = vi.spyOn(globalThis, "fetch");
  for (const response of responses) {
    spy.mockResolvedValueOnce(response);
  }

  return spy;
}

function requestedUrls(spy: MockInstance<typeof fetch>): URL[] {
  return spy.mock.calls.map(([input]) => {
    if (input instanceof Request) {
      return new URL(input.url);
    }

    return new URL(input);
  });
}

function requestedIds(spy: MockInstance<typeof fetch>): number[][] {
  return requestedUrls(spy).map((url) =>
    (url.searchParams.get("id") ?? "").split(",").map(Number)
  );
}

function createHttp(requestsPerSecond = 10): PoliteHttpClient {
  return createPoliteHttpClient({ userAgent: USER_AGENT, requestsPerSecond });
}

function createClient(): BggThingClient {
  return createBggThingClient({ http: createHttp(), token: TOKEN });
}

async function fetchFixture({
  fixture,
  bggId,
}: {
  fixture: "games" | "expansions";
  bggId: number;
}): Promise<BggThing> {
  stubResponses(xml(readThingFixture(fixture)));
  const { things } = await createClient().fetchThings({ bggIds: [bggId] });
  const thing = things.find((candidate) => candidate.bggId === bggId);
  if (thing === undefined) {
    throw new Error(`The ${fixture} fixture has no game ${bggId}`);
  }

  return thing;
}

function ids(count: number): number[] {
  return [...Array(count).keys()].map((index) => 1000 + index);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("createBggThingClient", () => {
  it("throws naming the token when it is blank", () => {
    expect(() =>
      createBggThingClient({ http: createHttp(), token: " " })
    ).toThrow(/token/);
  });
});

describe("fetchThings", () => {
  it("asks XMLAPI2 thing for the ids with versions and stats, with the bearer token", async () => {
    const spy = stubResponses(xml(readThingFixture("games")));

    await createClient().fetchThings({
      bggIds: [FIXTURE_GAME_IDS.codenames, FIXTURE_GAME_IDS.celts],
    });

    expect(requestedUrls(spy).map(String)).toEqual([
      "https://boardgamegeek.com/xmlapi2/thing?id=178900,40832&versions=1&stats=1",
    ]);
    expect(spy.mock.calls[0]?.[1]?.headers).toEqual({
      Accept: "application/xml",
      Authorization: `Bearer ${TOKEN}`,
      "User-Agent": USER_AGENT,
    });
  });

  it("parses a whole game: facts, credits, stats, the poll and its editions", async () => {
    const wizWar = await fetchFixture({
      fixture: "games",
      bggId: FIXTURE_GAME_IDS.wizWar,
    });

    expect(wizWar).toEqual({
      bggId: 324937,
      type: "boardgame",
      name: "Wiz-War (9th Edition)",
      yearPublished: 2023,
      description: expect.stringMatching(
        /^In this stand-in description, rival magicians .* the labyrinth has its winner\.$/s
      ),
      players: { min: 2, max: 6 },
      playTime: { min: 60, max: 60 },
      imageUrl:
        "https://cf.geekdo-images.com/bMcEMM5qurvnJxcosswjWg__original/img/Qpbm-L1d7fSMkfZaTX-5bLdchcg=/0x0/filters:format(jpeg)/pic5799068.jpg",
      thumbnailUrl:
        "https://cf.geekdo-images.com/bMcEMM5qurvnJxcosswjWg__small/img/Tjj681UWYL-zhdmd6KaUSvguHQY=/fit-in/200x150/filters:strip_icc()/pic5799068.jpg",
      designers: [{ id: 222, name: "Tom Jolly" }],
      artists: [{ id: 616, name: "Phil Foglio" }],
      publishers: [{ id: 19, name: "Steve Jackson Games" }],
      categories: [
        { id: 1010, name: "Fantasy" },
        { id: 1046, name: "Fighting" },
      ],
      mechanics: [
        { id: 2676, name: "Grid Movement" },
        { id: 2961, name: "Map Deformation" },
        { id: 2011, name: "Modular Board" },
        { id: 2685, name: "Player Elimination" },
      ],
      families: [
        { id: 77906, name: "Misc: DIZED Tutorial" },
        { id: 113560, name: "Theme: Wizards" },
      ],
      relations: [
        { id: 589, name: "Wiz-War", kind: "reimplements" },
        { id: 104710, name: "Wiz-War (Eighth Edition)", kind: "reimplements" },
      ],
      averageRating: 6.85877,
      ratingCount: 154,
      weight: 2,
      rank: 11405,
      bestPlayersSummary: "Best with 4 players",
      bestPlayerCounts: [4],
      playerCountPoll: {
        totalVotes: 3,
        results: [
          { players: "1", best: 0, recommended: 0, notRecommended: 2 },
          { players: "2", best: 0, recommended: 0, notRecommended: 2 },
          { players: "3", best: 0, recommended: 2, notRecommended: 0 },
          { players: "4", best: 2, recommended: 1, notRecommended: 0 },
          { players: "5", best: 0, recommended: 2, notRecommended: 1 },
          { players: "6", best: 0, recommended: 0, notRecommended: 1 },
          { players: "6+", best: 0, recommended: 0, notRecommended: 1 },
        ],
      },
      versions: [
        {
          versionId: expect.any(Number),
          name: expect.any(String),
          yearPublished: expect.any(Number),
          dimensions: null,
        },
      ],
    });
  });

  it("keeps BGG's best-with wording, en dash included, and the board game rank only", async () => {
    stubResponses(xml(readThingFixture("games")));

    const { things } = await createClient().fetchThings({
      bggIds: Object.values(FIXTURE_GAME_IDS),
    });

    expect(
      things.map(({ bggId, rank, bestPlayersSummary, bestPlayerCounts }) => ({
        bggId,
        rank,
        bestPlayersSummary,
        bestPlayerCounts,
      }))
    ).toEqual([
      {
        bggId: 178900,
        rank: 162,
        bestPlayersSummary: "Best with 6, 8 players",
        bestPlayerCounts: [6, 8],
      },
      {
        bggId: 324937,
        rank: 11405,
        bestPlayersSummary: "Best with 4 players",
        bestPlayerCounts: [4],
      },
      {
        bggId: 363289,
        rank: null,
        bestPlayersSummary: "Best with 2–4 players",
        bestPlayerCounts: [2, 3, 4],
      },
      {
        bggId: 40832,
        rank: 3203,
        bestPlayersSummary: "Best with 3 players",
        bestPlayerCounts: [3],
      },
      {
        bggId: 423432,
        rank: 3914,
        bestPlayersSummary: "Best with 4 players",
        bestPlayerCounts: [4],
      },
    ]);
  });

  it("decodes the entities BGG leaves escaped in names", async () => {
    const fantasyRealms = await fetchFixture({
      fixture: "games",
      bggId: FIXTURE_GAME_IDS.fantasyRealmsDeluxe,
    });

    expect(fantasyRealms.publishers.map((publisher) => publisher.name)).toEqual(
      ["WizKids (I)", "Broadway Toys LTD", "Don't Panic Games"]
    );
  });

  it("names each edition by its printed title and reads unknown dimensions as null", async () => {
    const fantasyRealms = await fetchFixture({
      fixture: "games",
      bggId: FIXTURE_GAME_IDS.fantasyRealmsDeluxe,
    });

    expect(fantasyRealms.versions).toEqual([
      {
        versionId: 779100,
        name: "幻想國度豪華版 (Chinese edition)",
        yearPublished: 2025,
        dimensions: null,
      },
      {
        versionId: 615654,
        name: "Fantasy Realms: Deluxe Edition (English edition)",
        yearPublished: 2022,
        dimensions: { length: 1.5, width: 6.5, depth: 9 },
      },
      {
        versionId: 742651,
        name: "Fantasy Realms: Deluxe Edition (French edition)",
        yearPublished: 2024,
        dimensions: { length: 8.66142, width: 5.90551, depth: 1.5748 },
      },
    ]);
  });

  it("reads a game's families, a container family included, in BGG's order", async () => {
    const skullQueen = await fetchFixture({
      fixture: "games",
      bggId: FIXTURE_GAME_IDS.skullQueen,
    });

    expect(skullQueen.families).toEqual([
      { id: 76458, name: "Digital Implementations: BrettspielWelt" },
      { id: 74823, name: "Theme: Pirates" },
      { id: 900001, name: "Containers: Tins" },
    ]);
  });

  it("decodes the entities BGG leaves escaped in family names", async () => {
    const codenames = await fetchFixture({
      fixture: "games",
      bggId: FIXTURE_GAME_IDS.codenames,
    });

    expect(codenames.families).toContainEqual({
      id: 118687,
      name: "Versions & Editions: Bigger Versions of Regular-Size Games",
    });
  });

  it("reads each relation's direction and skips compilations and accessories", async () => {
    const codenames = await fetchFixture({
      fixture: "games",
      bggId: FIXTURE_GAME_IDS.codenames,
    });
    const ofKind = (kind: string) =>
      codenames.relations.filter((relation) => relation.kind === kind);

    expect(ofKind("has_expansion")).toHaveLength(41);
    expect(ofKind("integrates_with")).toHaveLength(8);
    expect(ofKind("reimplemented_by")).toEqual([
      {
        id: 450782,
        name: "Codenames: Back to Hogwarts",
        kind: "reimplemented_by",
      },
      {
        id: 301628,
        name: "Codenames: Blizzard Edition",
        kind: "reimplemented_by",
      },
    ]);
    expect(codenames.relations).toHaveLength(41 + 8 + 2);
  });

  it("reads an expansion's base games and its reimplementation, unranked", async () => {
    const armada = await fetchFixture({
      fixture: "expansions",
      bggId: EXPANSION_IDS.armada,
    });

    expect(armada).toMatchObject({
      type: "boardgameexpansion",
      rank: null,
      relations: [
        {
          id: 316377,
          name: "7 Wonders (Second Edition)",
          kind: "expansion_for",
        },
        { id: 247315, name: "7 Wonders: Armada", kind: "reimplements" },
      ],
    });
  });

  it("stores no best player count when nobody voted, and keeps the empty poll", async () => {
    const promos = await fetchFixture({
      fixture: "expansions",
      bggId: EXPANSION_IDS.flamecraftPromos,
    });

    expect(promos).toMatchObject({
      bestPlayersSummary: null,
      bestPlayerCounts: null,
      playerCountPoll: { totalVotes: 0 },
      relations: [{ id: 336986, name: "Flamecraft", kind: "expansion_for" }],
    });
  });

  it("finds no best count when Best never beats the other answers, beside BGG's own summary", async () => {
    const promo = await fetchFixture({
      fixture: "expansions",
      bggId: EXPANSION_IDS.elDoradoPromo,
    });

    expect(promo).toMatchObject({
      bestPlayersSummary: "Best with 3 players",
      bestPlayerCounts: [],
    });
  });

  it("reads a zero play time and weight as unknown", async () => {
    const promos = await fetchFixture({
      fixture: "expansions",
      bggId: EXPANSION_IDS.godzillaPromos,
    });

    expect(promos).toMatchObject({
      playTime: { min: null, max: null },
      weight: null,
      designers: [],
      versions: [],
    });
  });

  it("leaves out an id BGG does not know", async () => {
    stubResponses(xml(readThingFixture("expansions")));

    const result = await createClient().fetchThings({
      bggIds: [...Object.values(EXPANSION_IDS), 999_999_999],
    });

    expect(result.things.map((thing) => thing.bggId)).toEqual(
      Object.values(EXPANSION_IDS)
    );
    expect(result.rejected).toEqual([]);
  });

  it("lists an id BGG answers as another kind of thing among the others, not as a game or a fault", async () => {
    stubResponses(xml(readThingFixture("others")));

    const result = await createClient().fetchThings({ bggIds: [ACCESSORY_ID] });

    expect(result).toEqual({
      things: [],
      rejected: [],
      others: [{ bggId: ACCESSORY_ID, type: "boardgameaccessory" }],
    });
  });

  it("lists no game's nested editions among the others", async () => {
    stubResponses(xml(readThingFixture("games")));

    const result = await createClient().fetchThings({
      bggIds: Object.values(FIXTURE_GAME_IDS),
    });

    expect(result.things).toHaveLength(5);
    expect(
      result.things.find((thing) => thing.bggId === FIXTURE_GAME_IDS.codenames)
        ?.versions.length
    ).toBeGreaterThan(0);
    expect(result.others).toEqual([]);
  });

  it("reads the games and the other kinds of thing of one answer apart", async () => {
    const accessory = readThingFixture("others").replace(
      /^.*?<items[^>]*>|<\/items>\s*$/gs,
      ""
    );
    stubResponses(
      xml(readThingFixture("games").replace("</items>", `${accessory}</items>`))
    );

    const result = await createClient().fetchThings({
      bggIds: [...Object.values(FIXTURE_GAME_IDS), ACCESSORY_ID],
    });

    expect(result.things.map((thing) => thing.bggId)).toEqual([
      178900, 324937, 363289, 40832, 423432,
    ]);
    expect(result.rejected).toEqual([]);
    expect(result.others).toEqual([
      { bggId: ACCESSORY_ID, type: "boardgameaccessory" },
    ]);
  });

  it("lists an item of another type among the others even when it is not shaped as a game", async () => {
    stubResponses(
      xml(
        readThingFixture("others").replace(
          '<name type="primary" sortindex="1" value="Codenames: Character Meeples" />',
          ""
        )
      )
    );

    const result = await createClient().fetchThings({ bggIds: [ACCESSORY_ID] });

    expect(result).toEqual({
      things: [],
      rejected: [],
      others: [{ bggId: ACCESSORY_ID, type: "boardgameaccessory" }],
    });
  });

  it("drops a malformed item with its id and keeps the rest of the batch", async () => {
    const withoutWizWarName = readThingFixture("games").replace(
      '<name type="primary" sortindex="1" value="Wiz-War (9th Edition)" />',
      ""
    );
    stubResponses(xml(withoutWizWarName));

    const result = await createClient().fetchThings({
      bggIds: Object.values(FIXTURE_GAME_IDS),
    });

    expect(result.things.map((thing) => thing.bggId)).toEqual([
      178900, 363289, 40832, 423432,
    ]);
    expect(result.rejected).toEqual([
      { bggId: 324937, reason: expect.stringContaining("name") },
    ]);
  });

  it("skips an edition it cannot read and keeps the game and its other editions", async () => {
    stubResponses(
      xml(
        readThingFixture("games").replace(
          '<link type="boardgameversion" id="363289" value="Fantasy Realms: Deluxe Edition" inbound="true"/>\n<name type="primary" sortindex="1" value="English edition" />',
          ""
        )
      )
    );

    const result = await createClient().fetchThings({
      bggIds: [FIXTURE_GAME_IDS.fantasyRealmsDeluxe],
    });
    const fantasyRealms = result.things.find(
      (thing) => thing.bggId === FIXTURE_GAME_IDS.fantasyRealmsDeluxe
    );

    expect(result.rejected).toEqual([]);
    expect(fantasyRealms?.versions.map((version) => version.versionId)).toEqual(
      [779100, 742651]
    );
  });

  it("reports a null id for an item whose id cannot be read", async () => {
    stubResponses(
      xml(
        readThingFixture("expansions").replace(
          '<item type="boardgameexpansion" id="316382">',
          '<item type="boardgameexpansion" id="none">'
        )
      )
    );

    const result = await createClient().fetchThings({
      bggIds: Object.values(EXPANSION_IDS),
    });

    expect(result.things).toHaveLength(4);
    expect(result.rejected).toEqual([
      { bggId: null, reason: expect.any(String) },
    ]);
  });

  it("makes no request for no ids", async () => {
    const spy = stubResponses();

    expect(await createClient().fetchThings({ bggIds: [] })).toEqual({
      things: [],
      rejected: [],
      others: [],
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it("asks for 20 ids in one request", async () => {
    const spy = stubResponses(emptyItems());

    await createClient().fetchThings({ bggIds: ids(THING_BATCH_SIZE) });

    expect(requestedIds(spy)).toEqual([ids(20)]);
  });

  it("splits 21 ids into a request of 20 and one of 1", async () => {
    const spy = stubResponses(emptyItems(), emptyItems());

    await createClient().fetchThings({ bggIds: ids(21) });

    expect(requestedIds(spy)).toEqual([ids(20), [1020]]);
  });

  it("asks for each id once, in batches in the order given", async () => {
    const spy = stubResponses(emptyItems(), emptyItems(), emptyItems());

    await createClient().fetchThings({ bggIds: [...ids(45), ...ids(10)] });

    expect(requestedIds(spy)).toEqual([
      ids(45).slice(0, 20),
      ids(45).slice(20, 40),
      ids(45).slice(40),
    ]);
  });

  it("joins the games of every batch", async () => {
    stubResponses(
      xml(readThingFixture("games")),
      xml(readThingFixture("expansions"))
    );

    const result = await createClient().fetchThings({ bggIds: ids(25) });

    expect(result.things).toHaveLength(10);
  });

  it("throws BggHttpError on BGG's 400 for too many ids", async () => {
    stubResponses(
      new Response(readThingFixture("too-many-ids"), { status: 400 })
    );

    await expect(
      createClient().fetchThings({ bggIds: [1] })
    ).rejects.toMatchObject({ name: "BggHttpError", status: 400 });
  });

  it("retries on 429 and then reads the answer", async () => {
    vi.useFakeTimers();
    const spy = stubResponses(
      new Response("", { status: 429 }),
      xml(readThingFixture("expansions"))
    );

    const result = createClient().fetchThings({
      bggIds: [EXPANSION_IDS.armada],
    });
    await vi.runAllTimersAsync();

    expect((await result).things).toHaveLength(5);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("stops the whole fetch when a later batch fails", async () => {
    stubResponses(emptyItems(), new Response("", { status: 500 }));

    await expect(
      createClient().fetchThings({ bggIds: ids(21) })
    ).rejects.toBeInstanceOf(BggHttpError);
  });

  it("throws BggResponseError for a body that is not a thing answer", async () => {
    stubResponses(
      xml(
        "<errors><error><message>Rate limit exceeded.</message></error></errors>"
      )
    );

    await expect(
      createClient().fetchThings({ bggIds: [1] })
    ).rejects.toBeInstanceOf(BggResponseError);
  });

  it.each([[[0]], [[-3]], [[1.5]]])(
    "throws RangeError for the ids %j",
    async (bggIds) => {
      const spy = stubResponses();

      await expect(createClient().fetchThings({ bggIds })).rejects.toThrow(
        RangeError
      );
      expect(spy).not.toHaveBeenCalled();
    }
  );

  it("shares one throttle with the collection client", async () => {
    vi.useFakeTimers();
    const http = createHttp(0.2);
    const startedAt: number[] = [];
    const start = Date.now();
    vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      startedAt.push(Date.now() - start);

      return Promise.resolve(emptyItems());
    });
    const collection = createBggCollectionClient({ http, token: TOKEN });
    const thing = createBggThingClient({ http, token: TOKEN });

    const both = Promise.all([
      collection.fetchCollection({ username: "someone" }),
      thing.fetchThings({ bggIds: [1] }),
    ]);
    await vi.runAllTimersAsync();
    await both;

    // Two collection requests, base games then expansions, and one `thing` request.
    expect(startedAt).toEqual([0, 5000, 10000]);
  });
});

describe("bestPlayerCounts", () => {
  it("is null without a poll", () => {
    expect(bestPlayerCounts(null)).toBeNull();
  });

  it("is null when nobody voted", () => {
    expect(
      bestPlayerCounts({
        totalVotes: 0,
        results: [{ players: "2", best: 0, recommended: 0, notRecommended: 0 }],
      })
    ).toBeNull();
  });

  it("keeps each count whose Best votes beat both other answers", () => {
    expect(
      bestPlayerCounts({
        totalVotes: 10,
        results: [
          { players: "1", best: 5, recommended: 1, notRecommended: 1 },
          { players: "2", best: 2, recommended: 3, notRecommended: 0 },
          { players: "3", best: 2, recommended: 0, notRecommended: 3 },
          { players: "4", best: 4, recommended: 1, notRecommended: 2 },
        ],
      })
    ).toEqual([1, 4]);
  });

  it("leaves out a tie with Recommended or Not Recommended", () => {
    expect(
      bestPlayerCounts({
        totalVotes: 4,
        results: [
          { players: "2", best: 2, recommended: 2, notRecommended: 0 },
          { players: "3", best: 2, recommended: 0, notRecommended: 2 },
        ],
      })
    ).toEqual([]);
  });

  it("ignores a count written N+", () => {
    expect(
      bestPlayerCounts({
        totalVotes: 5,
        results: [
          { players: "4+", best: 5, recommended: 0, notRecommended: 0 },
        ],
      })
    ).toEqual([]);
  });
});
