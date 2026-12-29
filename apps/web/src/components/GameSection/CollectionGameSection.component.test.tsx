import { isValidElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COLLECTION_QUERY } from "@/lib/collection/collection-state";
import type { CollectionGame } from "@/lib/collection/collections";
import type { GameView } from "@/lib/game/games";

const mocks = vi.hoisted(() => ({
  loadGame: vi.fn(),
  loadGameRelations: vi.fn(),
  loadOwnerExpansions: vi.fn(),
  loadCollectionExpansion: vi.fn(),
  loadCollectionGame: vi.fn(),
  loadCollectionTagIds: vi.fn(),
}));

vi.mock("@/lib/game/games", () => ({
  loadGame: mocks.loadGame,
  loadGameRelations: mocks.loadGameRelations,
}));
vi.mock("@/lib/collection/collections", () => ({
  loadOwnerExpansions: mocks.loadOwnerExpansions,
  loadCollectionExpansion: mocks.loadCollectionExpansion,
  loadCollectionGame: mocks.loadCollectionGame,
  loadCollectionTagIds: mocks.loadCollectionTagIds,
}));
vi.mock("@/components/GameDetail/GameDetail.component", () => ({
  GameDetail: () => null,
}));
vi.mock("@/components/CollectionSplit/GameArrival.component", () => ({
  GameArrival: () => null,
}));
vi.mock("@/components/GameJsonLd/GameJsonLd.component", () => ({
  GameJsonLd: () => null,
}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

const { CollectionGameSection } = await import(
  "./CollectionGameSection.component"
);
const { GameDetail } = await import(
  "@/components/GameDetail/GameDetail.component"
);
const { GameArrival } = await import(
  "@/components/CollectionSplit/GameArrival.component"
);
const { GameJsonLd } = await import(
  "@/components/GameJsonLd/GameJsonLd.component"
);

const GAME: Pick<GameView, "bggId" | "name"> = { bggId: 13, name: "CATAN" };

const OWNED_AND_WISHLISTED: CollectionGame["flags"] = {
  owned: true,
  preordered: false,
  wishlist: true,
  wantToBuy: false,
  wantToPlay: false,
  wantInTrade: false,
  forTrade: false,
  previouslyOwned: false,
};

function routeProps(search: Record<string, string | string[]> = {}) {
  return {
    params: Promise.resolve({ uId: "alice", gId: "13-catan" }),
    searchParams: Promise.resolve(search),
  };
}

/** The elements the section renders, in order. */
function partsOf(element: ReactElement): ReactElement[] {
  const props: unknown = element.props;
  if (typeof props !== "object" || props === null || !("children" in props)) {
    throw new Error("The section rendered no children");
  }

  return [props.children]
    .flat()
    .filter((child): child is ReactElement => isValidElement(child));
}

/** The props the section hands `type`. */
function propsOf({
  element,
  type,
}: {
  element: ReactElement;
  type: unknown;
}): Record<string, unknown> {
  const part = partsOf(element).find((candidate) => candidate.type === type);
  const props: unknown = part?.props;
  if (typeof props !== "object" || props === null) {
    throw new Error("The section rendered no such element");
  }

  return Object.fromEntries(Object.entries(props));
}

/** The props the section hands `GameDetail`. */
function detailProps(element: ReactElement): Record<string, unknown> {
  return propsOf({ element, type: GameDetail });
}

beforeEach(() => {
  mocks.loadGame.mockResolvedValue(GAME);
  mocks.loadGameRelations.mockResolvedValue({});
  mocks.loadOwnerExpansions.mockResolvedValue([]);
  mocks.loadCollectionTagIds.mockResolvedValue([2072]);
  mocks.loadCollectionExpansion.mockResolvedValue(null);
  mocks.loadCollectionGame.mockResolvedValue(null);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("CollectionGameSection", () => {
  it("shows the game within the collection, coral when the collection does not place it", async () => {
    const element = await CollectionGameSection(routeProps());

    expect(detailProps(element)).toMatchObject({ game: GAME, cardShelf: null });
  });

  it("colours the title card by the shelves of the state the game is placed in", async () => {
    mocks.loadCollectionGame.mockResolvedValue({
      flags: OWNED_AND_WISHLISTED,
      query: { ...DEFAULT_COLLECTION_QUERY, shelves: ["wishlist"] },
    });

    const element = await CollectionGameSection(routeProps());

    expect(detailProps(element).cardShelf).toBe("wishlist");
  });

  it("names the title by the game, which labels the pane, and follows it with the game's arrival and its one schema.org block", async () => {
    const element = await CollectionGameSection(routeProps());

    expect(detailProps(element).titleId).toBe("game-title-13");
    expect(partsOf(element).map((part) => part.type)).toEqual([
      GameDetail,
      GameArrival,
      GameJsonLd,
    ]);
    expect(propsOf({ element, type: GameJsonLd })).toEqual({ game: GAME });
    expect(propsOf({ element, type: GameArrival }).bggId).toBe(13);
  });

  it("answers a game the collection cannot show with the not-found page, so no schema.org block", async () => {
    mocks.loadGame.mockResolvedValue(null);

    await expect(CollectionGameSection(routeProps())).rejects.toThrow(
      "not found"
    );
  });
});
