import type { CatalogGroup } from "yagram";

/** What each table of the database holds. */
export const TABLE_GROUPS: CatalogGroup[] = [
  {
    title: "Games",
    descriptions: {
      bgg_games: "One row for each game: its facts, its box and its cover.",
      bgg_game_links:
        "Which game is an expansion or a new edition of which, or combines with it.",
      bgg_tags: "The names of categories, mechanics and the like.",
      bgg_game_tags: "Which game has which tag.",
      image_assets: "The finished covers: where each is stored, and its size.",
      not_found_games:
        "Numbers BoardGameGeek has no board game for, or could not give.",
    },
  },
  {
    title: "Collections",
    descriptions: {
      bgg_users: "The people whose collections were opened here.",
      user_collections: "When each collection was last fetched.",
      collection_items:
        "Which games are in a collection, on which shelves, and the owner's rating.",
      collection_syncs: "A log of each fetch and how it ended.",
      not_found_usernames: "Names BoardGameGeek doesn't know, for an hour.",
      blocked_usernames: "Names removed on request, never fetched again.",
    },
  },
  {
    title: "Limits and upkeep",
    descriptions: {
      ip_sync_requests:
        "Which new names each connection asked for in the last hour or two, so they can be counted. The address is scrambled.",
      ip_game_requests:
        "The same for single games. Each stays at least until its fetch is done.",
      box_estimate_runs:
        "Which way of estimating box sizes was last applied to all games.",
      box_size_revalidations:
        "Games whose box size changed and whose page is still to be redrawn.",
    },
  },
];
