// @vitest-environment jsdom
import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GAME_READ_HEADER,
  type GameReadState,
} from "@/lib/game/game-read-header";
import type { GameView } from "@/lib/game/games";
import { READ_GRACE_MS } from "@/lib/server/read-grace";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  isMarkedAfterFailedRead: vi.fn(),
  loadGame: vi.fn(),
  loadGameRelations: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/game/games", () => ({
  loadGame: mocks.loadGame,
  loadGameRelations: mocks.loadGameRelations,
}));
vi.mock("@/lib/game/marked-game", () => ({
  isMarkedAfterFailedRead: mocks.isMarkedAfterFailedRead,
}));
vi.mock("@/components/GameDetail/GameDetail.component", () => ({
  GameDetail: () => null,
}));
vi.mock("@/components/GameFetch/GameFetch.component", () => ({
  GameFetch: () => null,
}));
vi.mock("@/components/GameFetch/GameArrival.component", () => ({
  GameArrival: () => null,
}));
vi.mock("@/components/GameJsonLd/GameJsonLd.component", () => ({
  GameJsonLd: () => null,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

const { GameSection } = await import("./GameSection.component");
const { GameFetch } = await import(
  "@/components/GameFetch/GameFetch.component"
);
const { GameArrival } = await import(
  "@/components/GameFetch/GameArrival.component"
);
const { GameDetail } = await import(
  "@/components/GameDetail/GameDetail.component"
);
const { GameJsonLd } = await import(
  "@/components/GameJsonLd/GameJsonLd.component"
);

const GAME: Pick<GameView, "bggId" | "name"> = { bggId: 13, name: "CATAN" };
const RELATIONS = { expansions: [] };

function withGameRead(gameRead: GameReadState | null): void {
  const headers = new Headers();
  if (gameRead !== null) {
    headers.set(GAME_READ_HEADER, gameRead);
  }
  mocks.headers.mockResolvedValue(headers);
}

async function sectionFor(gId: string): Promise<ReactElement> {
  const element: unknown = await GameSection({
    params: Promise.resolve({ gId }),
  });
  if (!isValidElement(element)) {
    throw new Error("The section rendered no element");
  }

  return element;
}

/** The elements a stored game's section renders, in order. */
function partsOf(element: ReactElement): ReactElement[] {
  if (!isValidElement<{ children: ReactNode }>(element)) {
    throw new Error("The section rendered no element");
  }

  return Children.toArray(element.props.children).filter(isValidElement);
}

beforeEach(() => {
  mocks.loadGame.mockResolvedValue(GAME);
  mocks.loadGameRelations.mockResolvedValue(RELATIONS);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("GameSection", () => {
  it("shows a stored game with its relations, reading both together when the proxy found it stored, beside the arrival that focuses its title and its schema.org block", async () => {
    withGameRead("stored");
    let settleGame: (value: unknown) => void = () => undefined;
    mocks.loadGame.mockReturnValue(
      new Promise((resolve) => {
        settleGame = resolve;
      })
    );

    const section = sectionFor("13-catan");
    await vi.waitFor(() => {
      expect(mocks.loadGame).toHaveBeenCalledWith({ bggId: 13 });
    });

    expect(mocks.loadGameRelations).toHaveBeenCalledWith({ bggId: 13 });
    settleGame(GAME);
    const parts = partsOf(await section);
    const [detail, arrival, jsonLd] = parts;
    expect(parts).toHaveLength(3);
    expect(detail?.type).toBe(GameDetail);
    expect(detail?.props).toMatchObject({ game: GAME, relations: RELATIONS });
    expect(arrival?.type).toBe(GameArrival);
    expect(arrival?.props).toEqual({ bggId: 13 });
    expect(jsonLd?.type).toBe(GameJsonLd);
    expect(jsonLd?.props).toEqual({ game: GAME });
  });

  it("shows the waiting state for a game the proxy found missing, reading neither the game nor its relations", async () => {
    withGameRead("missing");

    const element = await sectionFor("99999999");

    expect(element.type).toBe(GameFetch);
    expect(element.props).toEqual({ bggId: 99_999_999 });
    expect(mocks.loadGame).not.toHaveBeenCalled();
    expect(mocks.loadGameRelations).not.toHaveBeenCalled();
  });

  const untold: (GameReadState | null)[] = ["unread", null];

  it.each(untold)(
    "reads the game itself when the proxy's read is %s, and shows the waiting state without reading relations when it finds none",
    async (gameRead) => {
      withGameRead(gameRead);
      mocks.loadGame.mockResolvedValue(null);

      const element = await sectionFor("99999999");

      expect(element.type).toBe(GameFetch);
      expect(mocks.loadGame).toHaveBeenCalledWith({ bggId: 99_999_999 });
      expect(mocks.loadGameRelations).not.toHaveBeenCalled();
    }
  );

  it("reads the relations only once its own read finds the game, when the proxy's read failed", async () => {
    withGameRead("unread");
    let settleGame: (value: unknown) => void = () => undefined;
    mocks.loadGame.mockReturnValue(
      new Promise((resolve) => {
        settleGame = resolve;
      })
    );

    const section = sectionFor("13");
    await vi.waitFor(() => {
      expect(mocks.loadGame).toHaveBeenCalledWith({ bggId: 13 });
    });

    expect(mocks.loadGameRelations).not.toHaveBeenCalled();
    settleGame(GAME);
    const [detail] = partsOf(await section);
    expect(detail?.type).toBe(GameDetail);
    expect(mocks.loadGameRelations).toHaveBeenCalledWith({ bggId: 13 });
  });

  it("shows a cached game after a database that did not answer the proxy, and gives up on an uncached one within a second", async () => {
    withGameRead("unanswered");
    const [detail] = partsOf(await sectionFor("13"));
    expect(detail?.type).toBe(GameDetail);

    vi.useFakeTimers();
    try {
      mocks.loadGame.mockReturnValue(new Promise(() => undefined));
      const failure = sectionFor("13").catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(READ_GRACE_MS);

      expect(await failure).toBeInstanceOf(Error);
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers a marked id its own read cannot find with the not-found page when the proxy's read failed", async () => {
    withGameRead("unread");
    mocks.loadGame.mockResolvedValue(null);
    mocks.isMarkedAfterFailedRead.mockResolvedValueOnce(true);

    await expect(sectionFor("99999999")).rejects.toThrow("not found");
    expect(mocks.isMarkedAfterFailedRead).toHaveBeenCalledWith({
      bggId: 99_999_999,
      gameRead: "unread",
    });
  });

  it("answers a malformed id with the not-found page, reading nothing", async () => {
    withGameRead("missing");

    await expect(sectionFor("catan")).rejects.toThrow("not found");
    expect(mocks.loadGame).not.toHaveBeenCalled();
  });
});
