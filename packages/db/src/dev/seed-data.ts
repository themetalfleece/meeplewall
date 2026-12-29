import type { CollectionItemInput } from "../repositories/collections.ts";
import type { GameInput, GameLinkInput } from "../repositories/games.ts";
import type { BggTag } from "../schema/bgg-tags.ts";
import { seedPoll } from "./seed-poll.ts";

export const SEED_USERNAME = "seed-user";

// Credits, ranks, polls and box sizes are illustrative, close to what BGG showed when they were
// written. Each is stored as a sync would store it: a measured box, its shape from BGG.
export const SEED_GAMES: GameInput[] = [
  {
    id: 13,
    name: "CATAN",
    year: 1995,
    minPlayers: 3,
    maxPlayers: 4,
    minPlayTime: 60,
    maxPlayTime: 120,
    weight: 2.3,
    categories: ["Economic", "Negotiation"],
    designers: [{ id: 11, name: "Klaus Teuber" }],
    artists: [{ id: 12424, name: "Volkan Baga" }],
    publishers: [
      { id: 37, name: "KOSMOS" },
      { id: 2456, name: "Catan Studio" },
    ],
    averageRating: 7.09,
    ratingCount: 100_000,
    rank: 600,
    bestPlayerCounts: [4],
    bestPlayersSummary: "Best with 4 players",
    playerCountPoll: seedPoll({ maxPlayers: 4, bestAt: [4] }),
    boxWidthMm: 296,
    boxHeightMm: 296,
    boxDepthMm: 72,
    boxSizeSource: "measured",
    families: [],
    packageShape: "box",
    packageShapeSource: "bgg",
  },
  {
    id: 822,
    name: "Carcassonne",
    year: 2000,
    minPlayers: 2,
    maxPlayers: 5,
    minPlayTime: 30,
    maxPlayTime: 45,
    weight: 1.9,
    categories: ["City Building", "Medieval", "Territory Building"],
    designers: [{ id: 398, name: "Klaus-Jürgen Wrede" }],
    artists: [{ id: 11883, name: "Doris Matthäus" }],
    publishers: [{ id: 133, name: "Hans im Glück" }],
    averageRating: 7.41,
    ratingCount: 100_000,
    rank: 220,
    bestPlayerCounts: [2],
    bestPlayersSummary: "Best with 2 players",
    playerCountPoll: seedPoll({ maxPlayers: 5, bestAt: [2] }),
    boxWidthMm: 250,
    boxHeightMm: 250,
    boxDepthMm: 60,
    boxSizeSource: "measured",
    families: [],
    packageShape: "box",
    packageShapeSource: "bgg",
  },
  {
    id: 30549,
    name: "Pandemic",
    year: 2008,
    minPlayers: 2,
    maxPlayers: 4,
    minPlayTime: 45,
    maxPlayTime: 45,
    weight: 2.4,
    categories: ["Medical"],
    designers: [{ id: 378, name: "Matt Leacock" }],
    artists: [
      { id: 11507, name: "Josh Cappel" },
      { id: 12596, name: "Christian Hanisch" },
    ],
    publishers: [{ id: 538, name: "Z-Man Games" }],
    averageRating: 7.52,
    ratingCount: 100_000,
    rank: 140,
    bestPlayerCounts: [4],
    bestPlayersSummary: "Best with 4 players",
    playerCountPoll: seedPoll({ maxPlayers: 4, bestAt: [4] }),
    boxWidthMm: 225,
    boxHeightMm: 300,
    boxDepthMm: 55,
    boxSizeSource: "measured",
    families: [],
    packageShape: "box",
    packageShapeSource: "bgg",
  },
  {
    id: 230802,
    name: "Azul",
    year: 2017,
    minPlayers: 2,
    maxPlayers: 4,
    minPlayTime: 30,
    maxPlayTime: 45,
    weight: 1.8,
    categories: ["Abstract Strategy", "Puzzle"],
    designers: [{ id: 6650, name: "Michael Kiesling" }],
    artists: [{ id: 70960, name: "Chris Quilliams" }],
    publishers: [
      { id: 31688, name: "Next Move Games" },
      { id: 4304, name: "Plan B Games" },
    ],
    averageRating: 7.73,
    ratingCount: 100_000,
    rank: 80,
    bestPlayerCounts: [2],
    bestPlayersSummary: "Best with 2 players",
    playerCountPoll: seedPoll({ maxPlayers: 4, bestAt: [2] }),
    boxWidthMm: 265,
    boxHeightMm: 265,
    boxDepthMm: 75,
    boxSizeSource: "measured",
    families: [],
    packageShape: "box",
    packageShapeSource: "bgg",
  },
];

/** An expansion of CATAN, the first seeded game, which `seed-user` owns. */
export const SEED_EXPANSION: GameInput = {
  id: 926,
  type: "expansion",
  name: "Catan: Cities & Knights",
  year: 1998,
  minPlayers: 3,
  maxPlayers: 4,
  minPlayTime: 90,
  maxPlayTime: 90,
  weight: 2.8,
  categories: ["Economic", "Expansion for Base-game", "Negotiation"],
  designers: [{ id: 11, name: "Klaus Teuber" }],
  artists: [{ id: 12424, name: "Volkan Baga" }],
  publishers: [{ id: 37, name: "KOSMOS" }],
  averageRating: 7.47,
  ratingCount: 30_000,
  rank: null,
  bestPlayerCounts: [4],
  bestPlayersSummary: "Best with 4 players",
  playerCountPoll: seedPoll({ maxPlayers: 4, bestAt: [4] }),
  boxWidthMm: 296,
  boxHeightMm: 296,
  boxDepthMm: 72,
  boxSizeSource: "measured",
  families: [],
  packageShape: "box",
  packageShapeSource: "bgg",
};

/** Each seeded game's links, by game id: CATAN and its expansion name each other. */
export const SEED_LINKS: ReadonlyMap<number, GameLinkInput[]> = new Map([
  [
    13,
    [
      {
        linkedId: 926,
        linkedName: "Catan: Cities & Knights",
        kind: "has_expansion",
      },
    ],
  ],
  [926, [{ linkedId: 13, linkedName: "CATAN", kind: "expansion_for" }]],
]);

/** Each seeded game's mechanics, by game id, with BGG's own ids. */
export const SEED_MECHANICS: ReadonlyMap<number, BggTag[]> = new Map([
  [
    13,
    [
      { id: 2072, name: "Dice Rolling" },
      { id: 2026, name: "Hexagon Grid" },
      { id: 2008, name: "Trading" },
    ],
  ],
  [
    822,
    [
      { id: 2080, name: "Area Majority / Influence" },
      { id: 2002, name: "Tile Placement" },
    ],
  ],
  [
    30549,
    [
      { id: 2023, name: "Cooperative Game" },
      { id: 2040, name: "Hand Management" },
      { id: 2078, name: "Point to Point Movement" },
    ],
  ],
  [
    230802,
    [
      { id: 2048, name: "Pattern Building" },
      { id: 2002, name: "Tile Placement" },
    ],
  ],
  [
    926,
    [
      { id: 2072, name: "Dice Rolling" },
      { id: 2026, name: "Hexagon Grid" },
      { id: 2008, name: "Trading" },
    ],
  ],
]);

export const SEED_COLLECTION: CollectionItemInput[] = SEED_GAMES.map(
  (game, index) => ({
    bggGameId: game.id,
    owned: true,
    wantToPlay: index === 0,
    // One vote of the owner's own; the other games have BGG's average alone.
    userRating: index === 0 ? 8 : null,
    sortIndex: index,
  })
);

/** The seeded expansion's entry, ordered after every base game as a sync orders it. */
export const SEED_EXPANSION_ITEM: CollectionItemInput = {
  bggGameId: 926,
  owned: true,
  userRating: null,
  sortIndex: SEED_GAMES.length,
};

/**
 * The categories the seeded games use, by name, with ids as BGG numbers them. Filled in by hand, so
 * a stored seed tag may differ from BGG's.
 */
export const SEED_CATEGORY_IDS: ReadonlyMap<string, number> = new Map([
  ["Political", 1001],
  ["Card Game", 1002],
  ["Nautical", 1008],
  ["Abstract Strategy", 1009],
  ["Fantasy", 1010],
  ["Transportation", 1011],
  ["Farming", 1013],
  ["Civilization", 1015],
  ["Science Fiction", 1016],
  ["Dice", 1017],
  ["Wargame", 1019],
  ["Exploration", 1020],
  ["Economic", 1021],
  ["Adventure", 1022],
  ["Bluffing", 1023],
  ["Horror", 1024],
  ["Word Game", 1025],
  ["Negotiation", 1026],
  ["Puzzle", 1028],
  ["City Building", 1029],
  ["Party Game", 1030],
  ["Trains", 1034],
  ["Medieval", 1035],
  ["Real-time", 1037],
  ["Deduction", 1039],
  ["Murder / Mystery", 1040],
  ["Children's Game", 1041],
  ["Expansion for Base-game", 1042],
  ["Collectible Components", 1044],
  ["Memory", 1045],
  ["Fighting", 1046],
  ["Miniatures", 1047],
  ["Ancient", 1050],
  ["American West", 1055],
  ["Movies / TV / Radio theme", 1064],
  ["Modern Warfare", 1069],
  ["Renaissance", 1070],
  ["Humor", 1079],
  ["Spies / Secret Agents", 1081],
  ["Mythology", 1082],
  ["Environmental", 1084],
  ["Territory Building", 1086],
  ["Industry / Manufacturing", 1088],
  ["Animals", 1089],
  ["Pirates", 1090],
  ["Novel-based", 1093],
  ["Educational", 1094],
  ["Travel", 1097],
  ["Number", 1098],
  ["Video Game Theme", 1101],
  ["Civil War", 1102],
  ["Space Exploration", 1113],
  ["Religious", 1115],
  ["Comic Book / Strip", 1116],
  ["Medical", 2145],
  ["Zombies", 2481],
  ["Post-Napoleonic", 2710],
  ["Age of Reason", 2726],
]);

/** The categories with their ids. Throws for one `SEED_CATEGORY_IDS` does not number. */
export function seedCategoryTags(categories: readonly string[]): BggTag[] {
  return categories.map((name) => {
    const id = SEED_CATEGORY_IDS.get(name);
    if (id === undefined) {
      throw new Error(`The seed category ${name} has no id`);
    }

    return { id, name };
  });
}
