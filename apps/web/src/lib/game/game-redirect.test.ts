import { afterEach, describe, expect, it, vi } from "vitest";

const { readCollectionGamePlace, getGameNameOrMark, logError } = vi.hoisted(
  () => ({
    readCollectionGamePlace: vi.fn(),
    getGameNameOrMark: vi.fn(),
    logError: vi.fn(),
  })
);

vi.mock("@meeplewall/db/repositories/collections", () => ({
  readCollectionGamePlace,
}));
vi.mock("@meeplewall/db/repositories/not-found-games", () => ({
  getGameNameOrMark,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));
vi.mock("@/lib/errors/logger", () => ({ logError }));

const { GAME_MARK_MAX_AGE_SECONDS } = await import(
  "@meeplewall/collection-sync/freshness"
);
const { canonicalGamePath, checkGamePath, parseGamePath } = await import(
  "./game-redirect"
);

const STORED = { state: "stored", name: "CATAN" };
const NOT_STORED = { state: "not_stored" };

function marked(kind: "unknown" | "not_board_game" | "unavailable") {
  return { state: "marked", kind };
}

/** Checks the game `pathname` names, which must be a well-formed one. */
async function check(pathname: string) {
  const path = parseGamePath(pathname);
  if (path.kind !== "game") {
    throw new Error(`${pathname} names no well-formed game`);
  }

  return checkGamePath(path);
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("canonicalGamePath", () => {
  it("adds a missing slug", () => {
    expect(canonicalGamePath({ pathname: "/g/13", name: "CATAN" })).toBe(
      "/g/13-catan"
    );
  });

  it("replaces a stale slug", () => {
    expect(
      canonicalGamePath({ pathname: "/g/13-the-settlers", name: "CATAN" })
    ).toBe("/g/13-catan");
  });

  it("keeps the collection prefix as requested", () => {
    expect(
      canonicalGamePath({ pathname: "/u/first%20last/g/13", name: "CATAN" })
    ).toBe("/u/first%20last/g/13-catan");
  });

  it("leaves a collection whose username is a number alone", () => {
    expect(canonicalGamePath({ pathname: "/u/123", name: "CATAN" })).toBeNull();
  });

  it("is null for a path that is already canonical", () => {
    expect(
      canonicalGamePath({ pathname: "/g/13-catan", name: "CATAN" })
    ).toBeNull();
    expect(
      canonicalGamePath({ pathname: "/u/alice/g/13-catan", name: "CATAN" })
    ).toBeNull();
  });

  it("drops a slug when the name leaves nothing behind", () => {
    expect(canonicalGamePath({ pathname: "/g/13-catan", name: "カタン" })).toBe(
      "/g/13"
    );
    expect(canonicalGamePath({ pathname: "/g/13", name: "カタン" })).toBeNull();
  });

  it.each(["/g/0", "/g/abc", "/g/012-catan"])(
    "is null for the invalid id in %j",
    (pathname) => {
      expect(canonicalGamePath({ pathname, name: "CATAN" })).toBeNull();
    }
  );
});

describe("parseGamePath", () => {
  it("reads a game's own page and a game in a collection, decoding the username", () => {
    expect(parseGamePath("/g/13-catan")).toEqual({
      kind: "game",
      bggId: 13,
      collection: null,
    });
    expect(parseGamePath("/u/first%20last/g/13")).toEqual({
      kind: "game",
      bggId: 13,
      collection: { username: "first last" },
    });
  });

  it("keeps a collection segment that is no username as a collection with none", () => {
    expect(parseGamePath("/u/bad%2/g/13")).toEqual({
      kind: "game",
      bggId: 13,
      collection: { username: null },
    });
  });

  it.each(["/g/0", "/g/abc", "/g/012-catan", "/u/alice/g/catan"])(
    "is malformed for the id in %j",
    (pathname) => {
      expect(parseGamePath(pathname)).toEqual({ kind: "malformed" });
    }
  );

  it.each(["/u/alice", "/u/123", "/about"])(
    "names no game for %j",
    (pathname) => {
      expect(parseGamePath(pathname)).toEqual({ kind: "no_game" });
    }
  );
});

describe("checkGamePath on a game's own page", () => {
  it("names a stored game with its name, reading no collection, with every mark's lifetime", async () => {
    getGameNameOrMark.mockResolvedValue(STORED);

    expect(await check("/g/13-settlers")).toEqual({
      kind: "stored",
      name: "CATAN",
    });
    expect(getGameNameOrMark).toHaveBeenCalledWith("database", {
      bggId: 13,
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
    expect(readCollectionGamePlace).not.toHaveBeenCalled();
  });

  it("is missing for a game not stored here, which the page waits for", async () => {
    getGameNameOrMark.mockResolvedValue(NOT_STORED);

    expect(await check("/g/99999999")).toEqual({ kind: "missing" });
  });

  it.each(["unknown", "not_board_game"] satisfies (
    | "unknown"
    | "not_board_game"
  )[])("is not found for a game with a fresh %s mark", async (kind) => {
    getGameNameOrMark.mockResolvedValue(marked(kind));

    expect(await check("/g/99999999")).toEqual({ kind: "not_found" });
  });

  it("is missing for a game BGG could not give within the hour, whose page says so", async () => {
    getGameNameOrMark.mockResolvedValue(marked("unavailable"));

    expect(await check("/g/99999999")).toEqual({ kind: "missing" });
  });

  it.each([
    new Error("timeout exceeded when trying to connect"),
    new Error("Failed query", { cause: new Error("Query read timeout") }),
  ])(
    "tells a read that ran out one of the database's bounds from one that failed at once: %s",
    async (error) => {
      getGameNameOrMark.mockRejectedValue(error);

      expect(await check("/g/13")).toEqual({ kind: "failed", isTimeout: true });
    }
  );

  it("logs a failed read and answers it as failed, never as missing", async () => {
    const error = new Error("connection refused");
    getGameNameOrMark.mockRejectedValue(error);

    expect(await check("/g/13")).toEqual({
      kind: "failed",
      isTimeout: false,
    });
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ error, fields: { bggId: 13 } })
    );
  });
});

describe("checkGamePath in a collection", () => {
  it("reads the collection and the game together", async () => {
    let settleName: (value: unknown) => void = () => undefined;
    getGameNameOrMark.mockReturnValue(
      new Promise((resolve) => {
        settleName = resolve;
      })
    );
    readCollectionGamePlace.mockResolvedValue("holds_game");

    const checked = check("/u/alice/g/13");
    await Promise.resolve();

    expect(readCollectionGamePlace).toHaveBeenCalledWith("database", {
      username: "alice",
      bggGameId: 13,
    });
    settleName(STORED);
    expect(await checked).toEqual({ kind: "stored", name: "CATAN" });
  });

  it("keeps a stored game the collection holds within it", async () => {
    readCollectionGamePlace.mockResolvedValue("holds_game");
    getGameNameOrMark.mockResolvedValue(STORED);

    expect(await check("/u/alice/g/13-catan")).toEqual({
      kind: "stored",
      name: "CATAN",
    });
  });

  it("keeps a stored game within a collection not stored to the end, which may still add it", async () => {
    readCollectionGamePlace.mockResolvedValue("not_stored_to_end");
    getGameNameOrMark.mockResolvedValue(STORED);

    expect(await check("/u/alice/g/13-catan")).toEqual({
      kind: "stored",
      name: "CATAN",
    });
  });

  it.each(["lacks_game", "no_user"])(
    "names the game's own page, under its current slug, for a stored game where the place is %s",
    async (place) => {
      readCollectionGamePlace.mockResolvedValue(place);
      getGameNameOrMark.mockResolvedValue(STORED);

      expect(await check("/u/first%20last/g/13-settlers")).toEqual({
        kind: "uncollected",
        pathname: "/g/13-catan",
      });
    }
  );

  it.each([
    { place: "lacks_game", name: NOT_STORED },
    { place: "no_user", name: NOT_STORED },
    { place: "not_stored_to_end", name: NOT_STORED },
    { place: "lacks_game", name: marked("unknown") },
    { place: "not_stored_to_end", name: marked("unavailable") },
    { place: "no_user", name: marked("not_board_game") },
  ])(
    "names the game's own page by its id alone for a game not stored here where the place is $place and the read $name.state",
    async ({ place, name }) => {
      readCollectionGamePlace.mockResolvedValue(place);
      getGameNameOrMark.mockResolvedValue(name);

      expect(await check("/u/alice/g/99999999-nope")).toEqual({
        kind: "uncollected",
        pathname: "/g/99999999",
      });
    }
  );

  it("reads no collection for a username that does not parse, keeping a stored game and answering any other 404", async () => {
    getGameNameOrMark.mockResolvedValueOnce(STORED);
    expect(await check("/u/bad%2/g/13")).toEqual({
      kind: "stored",
      name: "CATAN",
    });

    getGameNameOrMark.mockResolvedValueOnce(NOT_STORED);
    expect(await check("/u/bad%2/g/99999999")).toEqual({ kind: "not_found" });

    getGameNameOrMark.mockResolvedValueOnce(marked("unknown"));
    expect(await check("/u/bad%2/g/99999999")).toEqual({ kind: "not_found" });
    expect(readCollectionGamePlace).not.toHaveBeenCalled();
  });

  it("logs a failed collection read and answers it as failed, whatever the game", async () => {
    const error = new Error("connection refused");
    readCollectionGamePlace.mockRejectedValue(error);
    getGameNameOrMark.mockResolvedValue(NOT_STORED);

    expect(await check("/u/alice/g/13")).toEqual({
      kind: "failed",
      isTimeout: false,
    });
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({
        error,
        fields: { username: "alice", bggId: 13 },
      })
    );
  });

  it.each(["holds_game", "not_stored_to_end"])(
    "answers a failed name read as failed where the place is %s, never as missing",
    async (place) => {
      getGameNameOrMark.mockRejectedValue(new Error("connection refused"));
      readCollectionGamePlace.mockResolvedValue(place);

      expect(await check("/u/alice/g/13")).toEqual({
        kind: "failed",
        isTimeout: false,
      });
    }
  );

  it.each(["lacks_game", "no_user"])(
    "names the game's own page by its bare id where the place is %s and the name cannot be read",
    async (place) => {
      getGameNameOrMark.mockRejectedValue(new Error("connection refused"));
      readCollectionGamePlace.mockResolvedValue(place);

      expect(await check("/u/alice/g/13-catan")).toEqual({
        kind: "uncollected",
        pathname: "/g/13",
      });
    }
  );
});
