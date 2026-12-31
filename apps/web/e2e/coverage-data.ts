import type { Database } from "@meeplewall/db/database";
import {
  type CollectionItemInput,
  upsertCollection,
} from "@meeplewall/db/repositories/collections";
import {
  type GameInput,
  type GameLinkInput,
  upsertGame,
} from "@meeplewall/db/repositories/games";

// The worst realistic data the coverage suites open pages with: the longest names a layout must
// hold, a game with nothing but a name, one with every list full, and a big collection. Ids are
// clear of the seed's and of the other suites'.

/** A game named by one word with no place to break, as long as real German compounds get. */
export const LONG_NAME_GAME = {
  bggId: 96_000_001,
  name: "Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz",
};

/** A game BGG gives a name and nothing else. */
export const BARE_GAME = { bggId: 96_000_002, name: "Unnamed Prototype" };

/** A game with long credits, a long description, many expansions and seven-digit numbers. */
export const FULL_GAME = {
  bggId: 96_000_003,
  name: "The Extraordinarily Complete Adventures of Every Board Game Ever Published: Deluxe Collector's Anniversary Edition",
};

/** The first of `FULL_GAME`'s expansions, stored here and in the stress collection. */
export const FULL_GAME_EXPANSION = {
  bggId: 96_000_004,
  name: "The Extraordinarily Complete Adventures: Überraschungserweiterungsschachtel",
};

/** An unbroken username as long as the site accepts, 50 characters. */
export const LONG_USERNAME =
  "the_board_gamer_with_the_longest_username_on_bgg_x";

/** A user whose collection was synced and holds nothing. */
export const EMPTY_USERNAME = "empty-shelves";

/** A user with `BIG_COLLECTION_SIZE` owned games. */
export const BIG_USERNAME = "big-collector";

export const BIG_COLLECTION_SIZE = 400;

const BIG_COLLECTION_FIRST_ID = 96_100_000;

const EMPTY_GAME = {
  categories: [],
  designers: [],
  artists: [],
  publishers: [],
} satisfies Partial<GameInput>;

function credits({ count, stem }: { count: number; stem: string }) {
  return Array.from({ length: count }, (_, index) => ({
    id: 96_200_000 + index,
    name: `${stem} ${index + 1}`,
  }));
}

const longNameGame: GameInput = {
  ...EMPTY_GAME,
  id: LONG_NAME_GAME.bggId,
  name: LONG_NAME_GAME.name,
  year: 1999,
  minPlayers: 2,
  maxPlayers: 4,
  boxWidthMm: 300,
  boxHeightMm: 300,
  boxDepthMm: 40,
  boxSizeSource: "measured",
};

const bareGame: GameInput = {
  ...EMPTY_GAME,
  id: BARE_GAME.bggId,
  name: BARE_GAME.name,
};

const fullGame: GameInput = {
  id: FULL_GAME.bggId,
  name: FULL_GAME.name,
  year: 2024,
  description: `${"A paragraph of ordinary length that says how the game is played, by whom and for how long. ".repeat(6)}\n\nhttps://example.com/an/address/with/no/place/to/break/${"rules".repeat(16)}\n\n- one\n- two <b>not markup</b>`,
  minPlayers: 1,
  maxPlayers: 100,
  minPlayTime: 60,
  maxPlayTime: 12_000,
  weight: 4.87,
  averageRating: 8.65,
  ratingCount: 1_234_567,
  rank: 29_999,
  categories: ["Economic", "Educational", "Miniatures"],
  designers: credits({ count: 5, stem: "Wolfeschlegelsteinhausenbergerdorff" }),
  artists: credits({ count: 8, stem: "Þórhildur Sigurðardóttir" }),
  publishers: credits({ count: 40, stem: "International Games Publishing" }),
  bestPlayerCounts: [3, 4, 5, 6],
  bestPlayersSummary: "Best with 3–6, 12 or 24 players",
  boxWidthMm: 200,
  boxHeightMm: 600,
  boxDepthMm: 150,
  boxSizeSource: "estimated",
};

const fullGameExpansion: GameInput = {
  ...EMPTY_GAME,
  id: FULL_GAME_EXPANSION.bggId,
  type: "expansion",
  name: FULL_GAME_EXPANSION.name,
  year: 2025,
};

const FULL_GAME_LINKS: GameLinkInput[] = [
  {
    linkedId: FULL_GAME_EXPANSION.bggId,
    linkedName: FULL_GAME_EXPANSION.name,
    kind: "has_expansion",
  },
  ...Array.from(
    { length: 30 },
    (_, index): GameLinkInput => ({
      linkedId: 96_300_000 + index,
      linkedName: `Deluxe Expansion ${index + 1}${index % 3 === 0 ? " Promo" : ""}`,
      kind: "has_expansion",
    })
  ),
];

const EVERY_SHELF = {
  owned: true,
  previouslyOwned: true,
  forTrade: true,
  wantInTrade: true,
  wantToPlay: true,
  wantToBuy: true,
  wishlist: true,
  preordered: true,
} satisfies Partial<CollectionItemInput>;

function bigCollectionGame(index: number): GameInput {
  return {
    ...EMPTY_GAME,
    id: BIG_COLLECTION_FIRST_ID + index,
    // Every third name wraps on a phone, so the column cannot guess every entry's height.
    name:
      index % 3 === 1
        ? `Shelf Filler ${index + 1}: The Long Road to the Northern Harbour`
        : `Shelf Filler ${index + 1}`,
    year: 1980 + (index % 45),
    boxWidthMm: 150 + (index % 6) * 30,
    boxHeightMm: 200 + (index % 5) * 25,
    boxDepthMm: 30 + (index % 7) * 10,
    boxSizeSource: "measured",
  };
}

/** Stores every game and collection the coverage suites open beyond the development seed's. */
export async function storeCoverageData(database: Database): Promise<void> {
  await upsertGame(database, { game: longNameGame });
  await upsertGame(database, { game: bareGame });
  await upsertGame(database, {
    game: fullGame,
    links: FULL_GAME_LINKS,
    tags: [{ id: 2020, name: "Simultaneous Action Selection" }],
  });
  await upsertGame(database, {
    game: fullGameExpansion,
    links: [
      {
        linkedId: FULL_GAME.bggId,
        linkedName: FULL_GAME.name,
        kind: "expansion_for",
      },
    ],
  });
  await upsertCollection(database, {
    username: LONG_USERNAME,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items: [
      { bggGameId: LONG_NAME_GAME.bggId, owned: true, sortIndex: 0 },
      { bggGameId: BARE_GAME.bggId, wishlist: true, sortIndex: 1 },
      {
        ...EVERY_SHELF,
        bggGameId: FULL_GAME.bggId,
        userRating: 10,
        sortIndex: 2,
      },
      {
        ...EVERY_SHELF,
        bggGameId: FULL_GAME_EXPANSION.bggId,
        sortIndex: 3,
      },
    ],
  });
  await upsertCollection(database, {
    username: EMPTY_USERNAME,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items: [],
  });

  const bigGames = Array.from({ length: BIG_COLLECTION_SIZE }, (_, index) =>
    bigCollectionGame(index)
  );
  for (const game of bigGames) {
    await upsertGame(database, { game });
  }
  await upsertCollection(database, {
    username: BIG_USERNAME,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items: bigGames.map((game, index) => ({
      bggGameId: game.id,
      owned: true,
      sortIndex: index,
    })),
  });
}
