import { notFound } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { READ_GRACE_MS } from "@/lib/server/read-grace";
import type { GameReadState } from "./game-read-header";

const { io, isMarkedAfterFailedRead, loadGame, logError } = vi.hoisted(() => ({
  io: vi.fn(),
  isMarkedAfterFailedRead: vi.fn(),
  loadGame: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("next/cache", () => ({ io }));
vi.mock("./games", () => ({ loadGame }));
vi.mock("@/lib/errors/logger", () => ({ logError }));
vi.mock("./marked-game", () => ({ isMarkedAfterFailedRead }));

const { collectionGameMetadata, gameMetadata } = await import(
  "./game-metadata"
);
const { parseCollectionQuery } = await import(
  "@/lib/collection/collection-state"
);

afterEach(() => {
  vi.resetAllMocks();
});

describe("gameMetadata", () => {
  it("titles a game page and points its canonical URL at the slugged /g", async () => {
    loadGame.mockResolvedValue({
      name: "CATAN",
      description: "Trade and build.",
    });

    expect(await gameMetadata({ segment: "13", gameRead: "stored" })).toEqual({
      title: "CATAN",
      description: "Trade and build.",
      alternates: { canonical: "/g/13-catan" },
      openGraph: {
        title: "CATAN",
        description: "Trade and build.",
        url: "/g/13-catan",
        siteName: "Meeplewall",
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title: "CATAN",
        description: "Trade and build.",
      },
    });
  });

  it("names the collection in the title but keeps the canonical URL at /g", async () => {
    loadGame.mockResolvedValue({ name: "CATAN", description: null });

    const metadata = await collectionGameMetadata({
      segment: "13-the-settlers",
      username: "alice",
      query: parseCollectionQuery(new URLSearchParams()),
    });

    expect(metadata.title).toBe("CATAN in alice's collection");
    expect(metadata.alternates?.canonical).toBe("/g/13-catan");
    expect(metadata.description).toBe("CATAN on BoardGameGeek, as a 3D box.");
  });

  it("gives a game beside a collection og:url at the canonical /g, the site name and both cards", async () => {
    loadGame.mockResolvedValue({ name: "CATAN", description: null });

    const metadata = await collectionGameMetadata({
      segment: "13-catan",
      username: "alice",
      query: parseCollectionQuery(new URLSearchParams()),
    });

    expect(metadata.openGraph).toEqual({
      title: "CATAN in alice's collection",
      description: "CATAN on BoardGameGeek, as a 3D box.",
      url: "/g/13-catan",
      siteName: "Meeplewall",
      type: "website",
    });
    expect(metadata.twitter).toEqual({
      card: "summary_large_image",
      title: "CATAN in alice's collection",
      description: "CATAN on BoardGameGeek, as a 3D box.",
    });
  });

  it("shortens a long description", async () => {
    loadGame.mockResolvedValue({
      name: "Long",
      description: "word ".repeat(100),
    });

    const { description } = await gameMetadata({
      segment: "13",
      gameRead: "stored",
    });

    expect(description?.length).toBeLessThanOrEqual(200);
    expect(description?.endsWith("…")).toBe(true);
  });

  it("describes the game on one line, without its line breaks or list markers", async () => {
    loadGame.mockResolvedValue({
      name: "CATAN",
      description:
        "Trade and build.\nSettle.\n\nContents:\n• 19 tiles\n1. Roll",
    });

    const { description } = await gameMetadata({
      segment: "13",
      gameRead: "stored",
    });

    expect(description).toBe(
      "Trade and build. Settle. Contents: 19 tiles Roll"
    );
  });

  it("falls back to its own line for a description of blank lines", async () => {
    loadGame.mockResolvedValue({ name: "CATAN", description: " \n\n " });

    const { description } = await gameMetadata({
      segment: "13",
      gameRead: "stored",
    });

    expect(description).toBe("CATAN on BoardGameGeek, as a 3D box.");
  });

  it.each(["0", "abc"])(
    "marks an invalid id %j as not found without a read, leaving the noindex to Next's not-found tag",
    async (segment) => {
      expect(await gameMetadata({ segment, gameRead: "stored" })).toEqual({
        title: "Game not found",
      });
      expect(loadGame).not.toHaveBeenCalled();
    }
  );

  const WAITING_METADATA = {
    title: "Fetching a game",
    robots: { index: false },
    openGraph: { title: "Fetching a game", type: "website", images: [] },
    twitter: { images: [] },
  };

  it("gives a game the proxy found missing the waiting page's metadata, without a read: one noindex, no canonical and no social image", async () => {
    expect(
      await gameMetadata({ segment: "99999999", gameRead: "missing" })
    ).toEqual(WAITING_METADATA);
    expect(loadGame).not.toHaveBeenCalled();
  });

  it.each(["stored", "unread"] satisfies GameReadState[])(
    "gives a game its own read cannot find the waiting page's metadata when the proxy's read is %s",
    async (gameRead) => {
      loadGame.mockResolvedValue(null);
      isMarkedAfterFailedRead.mockResolvedValue(false);

      expect(await gameMetadata({ segment: "404", gameRead })).toEqual(
        WAITING_METADATA
      );
      expect(loadGame).toHaveBeenCalledWith({ bggId: 404 });
    }
  );

  it("titles a marked game its own read cannot find as not found after a failed proxy read, leaving the noindex to Next's not-found tag", async () => {
    loadGame.mockResolvedValue(null);
    isMarkedAfterFailedRead.mockResolvedValue(true);

    expect(await gameMetadata({ segment: "404", gameRead: "unread" })).toEqual({
      title: "Game not found",
    });
    expect(isMarkedAfterFailedRead).toHaveBeenCalledWith({
      bggId: 404,
      gameRead: "unread",
    });
  });

  it("reads the game itself when the proxy's read failed, and gives it its own metadata", async () => {
    loadGame.mockResolvedValue({ name: "CATAN", description: null });

    const metadata = await gameMetadata({ segment: "13", gameRead: "unread" });

    expect(metadata.title).toBe("CATAN");
    expect(metadata).not.toHaveProperty("robots");
  });
});

describe("a game whose read fails", () => {
  it("gives up on its own read a second after a database that did not answer the proxy", async () => {
    vi.useFakeTimers();
    try {
      loadGame.mockReturnValue(new Promise(() => undefined));
      const metadata = gameMetadata({
        segment: "13-catan",
        gameRead: "unanswered",
      });

      await vi.advanceTimersByTimeAsync(READ_GRACE_MS);

      expect(await metadata).toEqual({ robots: { index: false } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("gets the site's metadata with one noindex on its own page, and the failure is logged", async () => {
    const failure = new Error("Database down");
    loadGame.mockRejectedValue(failure);

    expect(
      await gameMetadata({ segment: "13-catan", gameRead: "stored" })
    ).toEqual({ robots: { index: false } });
    expect(logError).toHaveBeenCalledWith({
      message: "Reading a game for its page's metadata failed",
      error: failure,
      fields: { bggId: 13 },
    });
  });

  it("marks the failed read as request-time before its log line takes the time", async () => {
    let settleIo: () => void = () => undefined;
    io.mockReturnValue(
      new Promise<void>((resolve) => {
        settleIo = resolve;
      })
    );
    loadGame.mockRejectedValue(new Error("Database down"));

    const metadata = gameMetadata({ segment: "13-catan", gameRead: "stored" });
    await vi.waitFor(() => {
      expect(io).toHaveBeenCalled();
    });

    expect(logError).not.toHaveBeenCalled();
    settleIo();
    await metadata;
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it("gets the site's metadata with one noindex beside a collection, narrowed or not", async () => {
    loadGame.mockRejectedValue(new Error("Database down"));

    for (const query of ["", "q=cat"]) {
      expect(
        await collectionGameMetadata({
          segment: "13-catan",
          username: "alice",
          query: parseCollectionQuery(new URLSearchParams(query)),
        })
      ).toEqual({ robots: { index: false } });
    }
  });

  it("lets Next's own errors through, logging nothing", async () => {
    loadGame.mockImplementation(() => notFound());

    await expect(
      gameMetadata({ segment: "13-catan", gameRead: "stored" })
    ).rejects.toThrow();
    expect(logError).not.toHaveBeenCalled();
  });
});

describe("collectionGameMetadata", () => {
  it.each(["q=catan", "players=4", "weight=1.5-3", "rating=6.5"])(
    "marks a game open beside a collection narrowed by %s as noindex",
    async (query) => {
      loadGame.mockResolvedValue({ name: "CATAN", description: null });

      const metadata = await collectionGameMetadata({
        segment: "13",
        username: "alice",
        query: parseCollectionQuery(new URLSearchParams(query)),
      });

      expect(metadata.robots).toEqual({ index: false });
      expect(metadata.alternates?.canonical).toBe("/g/13-catan");
    }
  );

  it("adds no second noindex to a game the page cannot show beside a narrowed collection", async () => {
    loadGame.mockResolvedValue(null);

    expect(
      await collectionGameMetadata({
        segment: "404",
        username: "alice",
        query: parseCollectionQuery(new URLSearchParams("q=catan")),
      })
    ).toEqual({ title: "Game not found" });
  });

  it("leaves a game indexable beside a collection only sorted, shelved or viewed", async () => {
    loadGame.mockResolvedValue({ name: "CATAN", description: null });

    const metadata = await collectionGameMetadata({
      segment: "13",
      username: "alice",
      query: parseCollectionQuery(
        new URLSearchParams("shelf=wishlist&sort=year&view=grid")
      ),
    });

    expect(metadata.title).toBe("CATAN in alice's collection");
    expect(metadata).not.toHaveProperty("robots");
  });
});
