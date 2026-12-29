import type { GameView } from "@/lib/game/games";

/** The stored game's fields its schema.org data is built from, all of them read for the page. */
export type JsonLdGame = Pick<
  GameView,
  | "bggId"
  | "name"
  | "year"
  | "description"
  | "players"
  | "playTime"
  | "categories"
  | "designers"
  | "publishers"
> & { images: Pick<GameView["images"], "processedCoverUrl"> };

export interface GameJsonLdProps {
  game: JsonLdGame;
}

/** A range of player counts, either end left out when BGG gives none. */
export interface PlayerCountLd {
  "@type": "QuantitativeValue";
  minValue: number | undefined;
  maxValue: number | undefined;
}

/** A credit, linked to its page on BGG. */
export interface CreditLd {
  "@type": "Person" | "Organization";
  name: string;
  sameAs: string;
}

/**
 * A schema.org `BoardGame`. A field left `undefined` has no data and is dropped when serialised,
 * so the block never states a value the page does not show.
 */
export interface BoardGameLd {
  "@context": "https://schema.org";
  "@type": "BoardGame";
  name: string;
  url: string;
  image: string | undefined;
  description: string | undefined;
  numberOfPlayers: PlayerCountLd | undefined;
  timeRequired: string | undefined;
  datePublished: string | undefined;
  author: CreditLd[] | undefined;
  publisher: CreditLd[] | undefined;
  genre: string[] | undefined;
  sameAs: string;
}
