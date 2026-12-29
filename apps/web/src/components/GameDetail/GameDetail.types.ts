import type { CollectionShelf } from "@meeplewall/db/shelves";
import type { CollectionQuery } from "@/lib/collection/collection-state";
import type { OwnerExpansion } from "@/lib/collection/collections";
import type { DescriptionBlock } from "@/lib/game/description";
import type { GameRelations, RelatedGame } from "@/lib/game/game-relations";
import type { GameView } from "@/lib/game/games";

/**
 * Which expansions the page lists: every one BGG names, on the game's own page, or the owner's,
 * on the game's page within their collection.
 */
export type GameExpansions =
  | { source: "bgg" }
  | {
      source: "owner";
      username: string;
      /** The collection's state the game was opened in, kept on every link within it. */
      query: CollectionQuery;
      items: OwnerExpansion[];
      /**
       * For an expansion in the collection, the base games it is for that the owner has; its
       * "Expansion for" links open those within the collection. Empty otherwise.
       */
      baseGameIds: number[];
      /** The tags its base games have, which the collection can be filtered by. */
      tagIds: number[];
    };

export interface GameDetailProps {
  game: GameView;
  relations: GameRelations;
  expansions: GameExpansions;
  /**
   * The shelf that colours the game's title card in the collection it was opened from
   * (`cardShelfOf`); null for coral, as on the game's own page.
   */
  cardShelf: CollectionShelf | null;
  /**
   * The title's id in a collection's pane, which names the pane and lets focus move to the title
   * when a game opens; none on the game's own page.
   */
  titleId?: string | undefined;
}

export interface GameFact {
  label: string;
  value: string;
}

/** One of BGG's categories or mechanics of the game. */
export interface GameTag {
  name: string;
  /** The tag it filters the collection by, or null for plain text. */
  tagId: number | null;
}

export interface TagButtonProps {
  name: string;
  tagId: number;
}

/** One line of credits: its label and every name, of which the first few show at first. */
export interface CreditRow {
  label: string;
  names: string[];
  visibleCount: number;
}

export interface GameCreditsProps {
  rows: CreditRow[];
}

export interface CreditNamesProps {
  names: string[];
  /** How many names show before the rest collapse behind "and N more". */
  visibleCount: number;
}

/** The collection a game page was opened from, for links that stay inside it. */
export interface CollectionContext {
  username: string;
  query: CollectionQuery;
  /** The base games the owner has, which open within the collection. */
  baseGameIds: number[];
}

export interface ExpansionForProps {
  baseGames: RelatedGame[];
  /** Null on the game's own page, where every base game links to its own page or BGG. */
  collection: CollectionContext | null;
}

export interface RelatedGameLinkProps {
  game: RelatedGame;
  /** Overrides where a stored game links, such as its page within a collection. */
  href?: string | undefined;
}

export interface RelatedGameListProps {
  games: RelatedGame[];
}

export interface RelatedGamesProps {
  relations: GameRelations;
  /** Whether to list every expansion BGG names, as the game's own page does. */
  listExpansions: boolean;
}

export interface OwnerExpansionsProps {
  username: string;
  query: CollectionQuery;
  expansions: OwnerExpansion[];
}

export interface NameWithYearProps {
  name: string;
  year: number | null;
  /** The class of the bracketed year, which reads fainter than the name. */
  yearClassName: string | undefined;
}

export interface TitleWithCountProps {
  title: string;
  count: number;
}

export interface GameDescriptionProps {
  blocks: DescriptionBlock[];
}

export interface DescriptionBlockProps {
  block: DescriptionBlock;
}
