import type { MockInstance } from "vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readCollectionFixture,
  readExpansionCollectionFixture,
} from "../fixtures/fixtures.ts";
import {
  BggResponseError,
  BggStillBuildingError,
  createPoliteHttpClient,
} from "../transport/http.ts";
import type { BggCollectionClient } from "./collection.ts";
import { createBggCollectionClient } from "./collection.ts";

const USER_AGENT = "meeplewall tests";
const TOKEN = "test-token";

function xml(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/xml" },
  });
}

function stubResponses(...responses: Response[]): MockInstance<typeof fetch> {
  const spy = vi.spyOn(globalThis, "fetch");
  for (const response of responses) {
    spy.mockResolvedValueOnce(response);
  }

  return spy;
}

function createClient(): BggCollectionClient {
  return createBggCollectionClient({
    http: createPoliteHttpClient({
      userAgent: USER_AGENT,
      requestsPerSecond: 10,
    }),
    token: TOKEN,
  });
}

/** BGG's answer for a collection, or one half of it, with nothing in it. */
const EMPTY_COLLECTION =
  '<items totalitems="0" termsofuse="https://boardgamegeek.com"></items>';

/** An entry with every status flag clear and no rating. */
const NO_STATUS = {
  owned: false,
  previouslyOwned: false,
  forTrade: false,
  wantInTrade: false,
  wantToPlay: false,
  wantToBuy: false,
  wishlist: false,
  wishlistPriority: null,
  preordered: false,
  userRating: null,
};

/** A `<status>` element's flag attributes, every one `0` unless overridden. */
function statusAttributes(overrides: Record<string, string>): string {
  const flags = {
    own: "0",
    prevowned: "0",
    fortrade: "0",
    want: "0",
    wanttoplay: "0",
    wanttobuy: "0",
    wishlist: "0",
    preordered: "0",
    ...overrides,
  };

  return Object.entries(flags)
    .map(([name, value]) => `${name}="${value}"`)
    .join(" ");
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("createBggCollectionClient", () => {
  it("throws naming the token when it is blank", () => {
    expect(() =>
      createBggCollectionClient({
        http: createPoliteHttpClient({
          userAgent: USER_AGENT,
          requestsPerSecond: 1,
        }),
        token: " ",
      })
    ).toThrow(/token/);
  });

  it("reports the XMLAPI2 transport", () => {
    expect(createClient().transport).toBe("xmlapi2");
  });
});

describe("fetchCollection", () => {
  it("returns every game with a status flag, its flags and the user rating", async () => {
    stubResponses(xml(readCollectionFixture()), xml(EMPTY_COLLECTION));

    const items = await createClient().fetchCollection({
      username: "themetalfleece",
    });

    expect(items).toEqual([
      { ...NO_STATUS, bggId: 363289, owned: true, userRating: 8.5 },
      { ...NO_STATUS, bggId: 178900, wantToPlay: true },
      {
        ...NO_STATUS,
        bggId: 40832,
        previouslyOwned: true,
        wishlist: true,
        wishlistPriority: 3,
      },
      {
        ...NO_STATUS,
        bggId: 324937,
        owned: true,
        forTrade: true,
        wantToPlay: true,
        userRating: 7,
      },
    ]);
  });

  it("drops entries with no status flag", async () => {
    stubResponses(xml(readCollectionFixture()), xml(EMPTY_COLLECTION));

    const items = await createClient().fetchCollection({
      username: "themetalfleece",
    });

    expect(items?.map((item) => item.bggId)).not.toContain(423432);
  });

  it("merges the flags of a game listed once per copy", async () => {
    stubResponses(xml(readCollectionFixture()), xml(EMPTY_COLLECTION));

    const items = await createClient().fetchCollection({
      username: "themetalfleece",
    });

    expect(items?.filter((item) => item.bggId === 324937)).toEqual([
      expect.objectContaining({
        owned: true,
        forTrade: true,
        wantToPlay: true,
        userRating: 7,
      }),
    ]);
  });

  it("ignores a wishlist priority on a game that is not wishlisted", async () => {
    stubResponses(
      xml(
        `<items totalitems="1"><item objectid="5"><status ${statusAttributes({ own: "1" })} wishlistpriority="2" /></item></items>`
      ),
      xml(EMPTY_COLLECTION)
    );

    const items = await createClient().fetchCollection({ username: "alice" });

    expect(items).toEqual([{ ...NO_STATUS, bggId: 5, owned: true }]);
  });

  it("asks for base games, then expansions, with stats, the bearer token and user agent", async () => {
    const fetchSpy = stubResponses(
      xml(readCollectionFixture()),
      xml(EMPTY_COLLECTION)
    );

    await createClient().fetchCollection({ username: "the metal fleece" });

    expect(fetchSpy.mock.calls.map(([input]) => input)).toEqual([
      "https://boardgamegeek.com/xmlapi2/collection?username=the+metal+fleece&subtype=boardgame&excludesubtype=boardgameexpansion&stats=1",
      "https://boardgamegeek.com/xmlapi2/collection?username=the+metal+fleece&subtype=boardgameexpansion&stats=1",
    ]);
    for (const [, init] of fetchSpy.mock.calls) {
      expect(init?.headers).toEqual({
        Accept: "application/xml",
        Authorization: `Bearer ${TOKEN}`,
        "User-Agent": USER_AGENT,
      });
    }
  });

  it("returns the expansions after the base games, each with its own flags and rating, dropping one with no flag", async () => {
    stubResponses(
      xml(readCollectionFixture()),
      xml(readExpansionCollectionFixture())
    );

    const items = await createClient().fetchCollection({
      username: "themetalfleece",
    });

    expect(items?.slice(4)).toEqual([
      { ...NO_STATUS, bggId: 316382, owned: true },
      { ...NO_STATUS, bggId: 465851, wishlist: true, wishlistPriority: 3 },
      { ...NO_STATUS, bggId: 395698, owned: true, userRating: 8 },
    ]);
  });

  it("merges a game both requests list into one entry", async () => {
    stubResponses(
      xml(
        `<items totalitems="1"><item objectid="5"><status ${statusAttributes({ own: "1" })} /></item></items>`
      ),
      xml(
        `<items totalitems="1"><item objectid="5"><status ${statusAttributes({ wishlist: "1" })} wishlistpriority="2" /></item></items>`
      )
    );

    const items = await createClient().fetchCollection({ username: "alice" });

    expect(items).toEqual([
      {
        ...NO_STATUS,
        bggId: 5,
        owned: true,
        wishlist: true,
        wishlistPriority: 2,
      },
    ]);
  });

  it("returns an empty list for an empty collection", async () => {
    stubResponses(xml(EMPTY_COLLECTION), xml(EMPTY_COLLECTION));

    expect(await createClient().fetchCollection({ username: "empty" })).toEqual(
      []
    );
  });

  it("returns null when BGG reports an invalid username, without asking for expansions", async () => {
    const fetchSpy = stubResponses(
      xml(
        "<errors><error><message>Invalid username specified</message></error></errors>"
      )
    );

    expect(
      await createClient().fetchCollection({ username: "ghost" })
    ).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("returns null when the expansion request reports an invalid username", async () => {
    stubResponses(
      xml(readCollectionFixture()),
      xml(
        "<errors><error><message>Invalid username specified</message></error></errors>"
      )
    );

    expect(
      await createClient().fetchCollection({ username: "ghost" })
    ).toBeNull();
  });

  it("throws when the expansion request fails", async () => {
    stubResponses(xml(readCollectionFixture()), xml("", 500));

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toMatchObject({ name: "BggHttpError", status: 500 });
  });

  it("throws any other BGG error message", async () => {
    stubResponses(
      xml(
        "<errors><error><message>Rate limit exceeded</message></error></errors>"
      )
    );

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toThrow(/Rate limit exceeded/);
  });

  it("asks for the expansions too while BGG is still building the base games, then throws BggStillBuildingError", async () => {
    const fetchSpy = stubResponses(
      xml("<message>Your request has been accepted</message>", 202),
      xml("<message>Your request has been accepted</message>", 202)
    );

    const failure = createClient().fetchCollection({ username: "alice" });

    await expect(failure).rejects.toThrow(BggStillBuildingError);
    await expect(failure).rejects.toMatchObject({ status: 202 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0]?.[0]).toContain("subtype=boardgame&");
    expect(fetchSpy.mock.calls[1]?.[0]).toContain("subtype=boardgameexpansion");
  });

  it("still throws BggStillBuildingError, without a retry, when asking for the expansions early fails", async () => {
    const fetchSpy = stubResponses(
      xml("<message>Your request has been accepted</message>", 202),
      xml("", 503)
    );

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toThrow(BggStillBuildingError);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    fetchSpy.mockReset();
    fetchSpy
      .mockResolvedValueOnce(
        xml("<message>Your request has been accepted</message>", 202)
      )
      .mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toThrow(BggStillBuildingError);
  });

  it("throws BggStillBuildingError when the expansion request is still being built", async () => {
    const fetchSpy = stubResponses(
      xml(readCollectionFixture()),
      xml("<message>Your request has been accepted</message>", 202)
    );

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toThrow(BggStillBuildingError);
    expect(fetchSpy.mock.calls[1]?.[0]).toContain("subtype=boardgameexpansion");
  });

  it("throws BggHttpError on an unauthorised token", async () => {
    stubResponses(xml("", 401));

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toMatchObject({
      name: "BggHttpError",
      status: 401,
    });
  });

  it("throws BggResponseError when the body is not XML", async () => {
    stubResponses(xml('<items><item objectid="1">'));

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toThrow(BggResponseError);
  });

  it("throws BggResponseError when an item is missing its status", async () => {
    stubResponses(
      xml('<items totalitems="1"><item objectid="5"></item></items>')
    );

    await expect(
      createClient().fetchCollection({ username: "alice" })
    ).rejects.toThrow(BggResponseError);
  });
});
