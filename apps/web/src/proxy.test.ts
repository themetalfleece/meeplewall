import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const {
  readCollectionGamePlace,
  findUser,
  getGameNameOrMark,
  isUsernameUnavailable,
} = vi.hoisted(() => ({
  readCollectionGamePlace: vi.fn(),
  findUser: vi.fn(),
  getGameNameOrMark: vi.fn(),
  isUsernameUnavailable: vi.fn(),
}));

vi.mock("@meeplewall/db/repositories/collections", () => ({
  readCollectionGamePlace,
}));
vi.mock("@meeplewall/db/repositories/not-found-games", () => ({
  getGameNameOrMark,
}));
vi.mock("@meeplewall/db/repositories/users", () => ({ findUser }));
vi.mock("@meeplewall/collection-sync/request-sync", () => ({
  isUsernameUnavailable,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));

const { proxy } = await import("./proxy");
const { NOT_FOUND_PATH } = await import("./lib/server/not-found-rewrite");
const { GAME_READ_HEADER } = await import("./lib/game/game-read-header");
const { GAME_MARK_MAX_AGE_SECONDS } = await import(
  "@meeplewall/collection-sync/freshness"
);
const { UNAVAILABLE_RETRY_AFTER_SECONDS } = await import(
  "./lib/server/unavailable-page"
);

async function respond(
  path: string,
  { userAgent, gameRead }: { userAgent?: string; gameRead?: string } = {}
): Promise<Response> {
  const headers = new Headers();
  if (userAgent !== undefined) {
    headers.set("user-agent", userAgent);
  }
  if (gameRead !== undefined) {
    headers.set(GAME_READ_HEADER, gameRead);
  }

  return proxy(new NextRequest(`https://meeplewall.com${path}`, { headers }));
}

const GPTBOT =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)";
const GOOGLEBOT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const NOT_FOUND_URL = `https://meeplewall.com${NOT_FOUND_PATH}`;

function expectNotFound(response: Response): void {
  expect(response.headers.get("x-middleware-rewrite")).toBe(NOT_FOUND_URL);
  expect(response.headers.get("Location")).toBeNull();
}

async function expectUnavailable(response: Response): Promise<void> {
  expect(response.status).toBe(503);
  expect(response.headers.get("Retry-After")).toBe(
    String(UNAVAILABLE_RETRY_AFTER_SECONDS)
  );
  expect(response.headers.get("x-middleware-next")).toBeNull();
  expect(await response.text()).toContain(
    '<meta name="robots" content="noindex">'
  );
}

function expectPassedThrough(response: Response): void {
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  expect(response.headers.get("Location")).toBeNull();
}

/**
 * The game read the page receives in `GAME_READ_HEADER`, or null when the request reaches it
 * without one. Next applies the request headers a proxy response overrides to the request the
 * page sees, and drops every header that override leaves out.
 */
function gameReadOf(response: Response): string | null {
  const overridden =
    response.headers.get("x-middleware-override-headers")?.split(",") ?? [];
  if (!overridden.includes(GAME_READ_HEADER)) {
    return null;
  }

  return response.headers.get(`x-middleware-request-${GAME_READ_HEADER}`);
}

const STORED = { state: "stored", name: "CATAN" };
const NOT_STORED = { state: "not_stored" };

function marked(kind: "unknown" | "not_board_game" | "unavailable") {
  return { state: "marked", kind };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("proxy", () => {
  it("permanently redirects a missing slug to the canonical URL", async () => {
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/g/13");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/g/13-catan"
    );
  });

  it("permanently redirects a wrong slug and keeps the query", async () => {
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/u/alice/g/13-settlers?ref=share");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/u/alice/g/13-catan?ref=share"
    );
  });

  it("lets a correct slug through to the page", async () => {
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/g/13-catan");

    expectPassedThrough(response);
  });

  it("lets a game not stored here through to its own page as missing, keeping the address as typed", async () => {
    getGameNameOrMark.mockResolvedValue(NOT_STORED);

    for (const path of ["/g/99999999?ref=share", "/g/99999999-anything"]) {
      const response = await respond(path);

      expectPassedThrough(response);
      expect(gameReadOf(response)).toBe("missing");
    }
    expect(getGameNameOrMark).toHaveBeenCalledWith("database", {
      bggId: 99999999,
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
  });

  it.each(["unknown", "not_board_game"] satisfies (
    | "unknown"
    | "not_board_game"
  )[])(
    "answers a game with a fresh %s mark with the 404 page",
    async (kind) => {
      getGameNameOrMark.mockResolvedValue(marked(kind));

      expectNotFound(await respond("/g/99999999"));
    }
  );

  it("lets a game BGG could not give within the hour through as missing, for its page to say so", async () => {
    getGameNameOrMark.mockResolvedValue(marked("unavailable"));

    const response = await respond("/g/99999999");

    expectPassedThrough(response);
    expect(gameReadOf(response)).toBe("missing");
  });

  it("tells the page a stored game is stored, on its own and within a collection", async () => {
    getGameNameOrMark.mockResolvedValue(STORED);
    readCollectionGamePlace.mockResolvedValue("holds_game");

    for (const path of ["/g/13-catan", "/u/alice/g/13-catan"]) {
      const response = await respond(path);

      expectPassedThrough(response);
      expect(gameReadOf(response)).toBe("stored");
    }
  });

  it("tells a game's own page that the database did not answer when its read ran out the bound", async () => {
    getGameNameOrMark.mockRejectedValue(
      new Error("timeout exceeded when trying to connect")
    );

    const response = await respond("/g/13-catan");

    expectPassedThrough(response);
    expect(gameReadOf(response)).toBe("unanswered");
  });

  it("overwrites the game read a client sends with the proxy's own, and removes it where there is no game", async () => {
    getGameNameOrMark.mockResolvedValue(NOT_STORED);
    expect(
      gameReadOf(await respond("/g/99999999", { gameRead: "stored" }))
    ).toBe("missing");

    getGameNameOrMark.mockResolvedValue(STORED);
    expect(
      gameReadOf(await respond("/g/13-catan", { gameRead: "missing" }))
    ).toBe("stored");

    getGameNameOrMark.mockRejectedValue(new Error("Database down"));
    expect(
      gameReadOf(await respond("/g/13-catan", { gameRead: "stored" }))
    ).toBe("unread");

    const collection = await respond("/u/alice", { gameRead: "missing" });
    expectPassedThrough(collection);
    expect(
      collection.headers.get("x-middleware-override-headers")?.split(",")
    ).not.toContain(GAME_READ_HEADER);
    expect(
      collection.headers.get(`x-middleware-request-${GAME_READ_HEADER}`)
    ).toBeNull();

    const notFound = await respond("/g/foo", { gameRead: "missing" });
    expectNotFound(notFound);
    expect(gameReadOf(notFound)).toBeNull();
  });

  it.each([
    "/g/foo",
    "/g/0",
    "/g/012-catan",
    "/g/%31%33",
    "/u/alice/g/notanid",
  ])(
    "answers the malformed game id in %j with the 404 page, reading nothing",
    async (path) => {
      isUsernameUnavailable.mockResolvedValue(false);

      expectNotFound(await respond(path));
      expect(isUsernameUnavailable).not.toHaveBeenCalled();
      expect(getGameNameOrMark).not.toHaveBeenCalled();
      expect(readCollectionGamePlace).not.toHaveBeenCalled();
      expect(findUser).not.toHaveBeenCalled();
    }
  );

  it.each([
    "/u/someone@example.com",
    "/u/someone%40example.com?shelf=wishlist",
    "/u/bad%2",
    "/u/someone@example.com/g/13-catan",
  ])(
    "answers the malformed username in %j with the 404 page, reading nothing",
    async (path) => {
      isUsernameUnavailable.mockResolvedValue(false);

      expectNotFound(await respond(path));
      expect(isUsernameUnavailable).not.toHaveBeenCalled();
      expect(getGameNameOrMark).not.toHaveBeenCalled();
      expect(readCollectionGamePlace).not.toHaveBeenCalled();
      expect(findUser).not.toHaveBeenCalled();
    }
  );

  it("answers a reload of an unknown user's collection with the 404 page", async () => {
    isUsernameUnavailable.mockResolvedValue(true);

    const response = await respond("/u/ghost?shelf=wishlist");

    expect(isUsernameUnavailable).toHaveBeenCalledWith("database", {
      username: "ghost",
    });
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      `https://meeplewall.com${NOT_FOUND_PATH}`
    );
  });

  it("answers a game in an unknown user's collection with the 404 page", async () => {
    isUsernameUnavailable.mockResolvedValue(true);

    const response = await respond("/u/ghost/g/13-catan");

    expect(getGameNameOrMark).not.toHaveBeenCalled();
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      `https://meeplewall.com${NOT_FOUND_PATH}`
    );
  });

  it("temporarily redirects a game the stored collection lacks to the game's own page, in one hop", async () => {
    readCollectionGamePlace.mockResolvedValue("lacks_game");
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/u/alice/g/13-settlers?shelf=wishlist");

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/g/13-catan"
    );
  });

  it("keeps a game the collection holds within it, fixing only its slug", async () => {
    readCollectionGamePlace.mockResolvedValue("holds_game");
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/u/alice/g/13-settlers?shelf=wishlist");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/u/alice/g/13-catan?shelf=wishlist"
    );
  });

  it("sends any game under a username with no stored user to the game's own page, by its slug when stored and its id when not", async () => {
    readCollectionGamePlace.mockResolvedValue("no_user");

    getGameNameOrMark.mockResolvedValue(STORED);
    const stored = await respond("/u/never-stored/g/13-catan?shelf=owned");
    expect(stored.status).toBe(307);
    expect(stored.headers.get("Location")).toBe(
      "https://meeplewall.com/g/13-catan"
    );

    getGameNameOrMark.mockResolvedValue(NOT_STORED);
    const unstored = await respond("/u/never-stored/g/99999999-nope");
    expect(unstored.status).toBe(307);
    expect(unstored.headers.get("Location")).toBe(
      "https://meeplewall.com/g/99999999"
    );
  });

  it("sends a game not stored here under a collection not stored to the end to the game's own page, by its id", async () => {
    readCollectionGamePlace.mockResolvedValue("not_stored_to_end");
    getGameNameOrMark.mockResolvedValue(NOT_STORED);

    const response = await respond("/u/alice/g/99999999?shelf=owned");

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/g/99999999"
    );
  });

  it("keeps a stored game under a collection not stored to the end within it, fixing only its slug", async () => {
    readCollectionGamePlace.mockResolvedValue("not_stored_to_end");
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/u/alice/g/13?shelf=owned");
    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/u/alice/g/13-catan?shelf=owned"
    );

    expectPassedThrough(await respond("/u/alice/g/13-catan"));
  });

  it("answers a game not stored here under a collection segment that is no username with the 404 page", async () => {
    getGameNameOrMark.mockResolvedValue(NOT_STORED);

    expectNotFound(await respond("/u/bad%2/g/99999999"));
    expect(readCollectionGamePlace).not.toHaveBeenCalled();
  });

  it("lets a known user's collection through to the page", async () => {
    isUsernameUnavailable.mockResolvedValue(false);

    const response = await respond("/u/alice");

    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("answers 503 on a collection and a game in it when the unknown-user check fails", async () => {
    isUsernameUnavailable.mockRejectedValue(new Error("Database down"));
    getGameNameOrMark.mockResolvedValue(STORED);

    await expectUnavailable(await respond("/u/alice"));
    await expectUnavailable(await respond("/u/alice/g/13-catan"));
  });

  it("answers 503 on a game in a collection when the collection's check fails", async () => {
    readCollectionGamePlace.mockRejectedValue(new Error("Database down"));
    getGameNameOrMark.mockResolvedValue(STORED);

    await expectUnavailable(await respond("/u/alice/g/13-catan"));
  });

  it("answers 503 on a game in a collection when the game's name cannot be read, never a 404", async () => {
    getGameNameOrMark.mockRejectedValue(new Error("Database down"));
    readCollectionGamePlace.mockResolvedValue("holds_game");

    await expectUnavailable(await respond("/u/alice/g/13-catan"));
  });

  it("sends a game the collection lacks to its own page by its bare id when its name cannot be read", async () => {
    getGameNameOrMark.mockRejectedValue(new Error("Database down"));
    readCollectionGamePlace.mockResolvedValue("lacks_game");

    const response = await respond("/u/alice/g/13-catan?shelf=owned");

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/g/13"
    );
  });

  it("answers 503 on a collection and a game in it when the stored spelling cannot be read", async () => {
    findUser.mockRejectedValue(new Error("Database down"));
    getGameNameOrMark.mockResolvedValue(STORED);

    await expectUnavailable(await respond("/u/alice"));
    await expectUnavailable(await respond("/u/alice/g/13-catan"));
  });

  it("lets a game's own page through to a request with no user agent when its name cannot be read, never a 404 or a 503", async () => {
    getGameNameOrMark.mockRejectedValue(new Error("Database down"));

    expectPassedThrough(await respond("/g/13-catan"));
    expectPassedThrough(await respond("/g/13"));
  });

  it.each([
    { name: "Googlebot", userAgent: GOOGLEBOT },
    { name: "GPTBot", userAgent: GPTBOT },
    {
      name: "ClaudeBot",
      userAgent:
        "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    },
    {
      name: "Bingbot",
      userAgent:
        "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    },
  ])(
    "answers 503 on a game's own page to $name when its name cannot be read, a crawler that waits for the whole page",
    async ({ userAgent }) => {
      getGameNameOrMark.mockRejectedValue(new Error("Database down"));

      await expectUnavailable(await respond("/g/13-catan", { userAgent }));
    }
  );

  it("lets a game's own page through to a browser when its name cannot be read", async () => {
    getGameNameOrMark.mockRejectedValue(new Error("Database down"));

    expectPassedThrough(
      await respond("/g/13-catan", {
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      })
    );
  });

  it("lets a stored game's own page through to GPTBot when its name reads", async () => {
    getGameNameOrMark.mockResolvedValue(STORED);

    expectPassedThrough(await respond("/g/13-catan", { userAgent: GPTBOT }));
  });

  it("temporarily redirects a collection spelt in another case to the stored spelling, keeping the query", async () => {
    findUser.mockResolvedValue({ bggUsername: "Alice" });

    const response = await respond("/u/alice?shelf=wishlist");

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/u/Alice?shelf=wishlist"
    );
  });

  it("fixes a game's username spelling and its slug in one temporary hop", async () => {
    findUser.mockResolvedValue({ bggUsername: "Alice" });
    getGameNameOrMark.mockResolvedValue(STORED);

    const response = await respond("/u/ALICE/g/13?sort=year");

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(
      "https://meeplewall.com/u/Alice/g/13-catan?sort=year"
    );
  });

  it("lets the stored spelling and a user not stored yet through to the page", async () => {
    findUser.mockResolvedValue({ bggUsername: "Alice" });
    expectPassedThrough(await respond("/u/Alice"));

    findUser.mockResolvedValue(undefined);
    expectPassedThrough(await respond("/u/newcomer"));
  });

  describe("in order", () => {
    it("answers an unknown user's game with the 404 page before reading the game", async () => {
      isUsernameUnavailable.mockResolvedValue(true);
      readCollectionGamePlace.mockResolvedValue("lacks_game");
      getGameNameOrMark.mockResolvedValue(NOT_STORED);

      expectNotFound(await respond("/u/ghost/g/99999999"));
      expect(readCollectionGamePlace).not.toHaveBeenCalled();
      expect(getGameNameOrMark).not.toHaveBeenCalled();
    });

    it("sends an unstored game a fully stored collection lacks to its own page, by id, before any 404", async () => {
      readCollectionGamePlace.mockResolvedValue("lacks_game");
      getGameNameOrMark.mockResolvedValue(NOT_STORED);

      const response = await respond("/u/alice/g/99999999-nope?shelf=owned");

      expect(response.status).toBe(307);
      expect(response.headers.get("Location")).toBe(
        "https://meeplewall.com/g/99999999"
      );
    });

    it("sends a game a collection cannot show to its own page before any 404 its mark would give", async () => {
      readCollectionGamePlace.mockResolvedValue("lacks_game");
      getGameNameOrMark.mockResolvedValue(marked("unknown"));

      const response = await respond("/u/alice/g/99999999");

      expect(response.status).toBe(307);
      expect(response.headers.get("Location")).toBe(
        "https://meeplewall.com/g/99999999"
      );
    });

    it("sends a game the collection lacks to its own page before fixing the username's spelling", async () => {
      findUser.mockResolvedValue({ bggUsername: "Alice" });
      readCollectionGamePlace.mockResolvedValue("lacks_game");
      getGameNameOrMark.mockResolvedValue(STORED);

      const response = await respond("/u/alice/g/13");

      expect(response.status).toBe(307);
      expect(response.headers.get("Location")).toBe(
        "https://meeplewall.com/g/13-catan"
      );
    });

    it("sends a game the collection lacks to its own page even when the spelling cannot be read", async () => {
      findUser.mockRejectedValue(new Error("Database down"));
      readCollectionGamePlace.mockResolvedValue("lacks_game");
      getGameNameOrMark.mockResolvedValue(STORED);

      const response = await respond("/u/alice/g/13");

      expect(response.status).toBe(307);
      expect(response.headers.get("Location")).toBe(
        "https://meeplewall.com/g/13-catan"
      );
    });

    it("reads the collection, the game and the spelling together, once the username is known to be available", async () => {
      let settleUser: (value: unknown) => void = () => undefined;
      let settleGame: (value: unknown) => void = () => undefined;
      findUser.mockReturnValue(
        new Promise((resolve) => {
          settleUser = resolve;
        })
      );
      getGameNameOrMark.mockReturnValue(
        new Promise((resolve) => {
          settleGame = resolve;
        })
      );
      readCollectionGamePlace.mockResolvedValue("holds_game");

      const answered = respond("/u/alice/g/13-catan");
      await vi.waitFor(() => {
        expect(findUser).toHaveBeenCalled();
        expect(getGameNameOrMark).toHaveBeenCalled();
        expect(readCollectionGamePlace).toHaveBeenCalled();
      });

      expect(
        isUsernameUnavailable.mock.invocationCallOrder[0] ??
          Number.POSITIVE_INFINITY
      ).toBeLessThan(
        findUser.mock.invocationCallOrder[0] ?? Number.NEGATIVE_INFINITY
      );
      settleUser({ bggUsername: "alice" });
      settleGame(STORED);
      expectPassedThrough(await answered);
    });
  });
});
