"use client";

import { useGameArrival } from "./CollectionSplit.hooks";
import type { GameArrivalProps } from "./CollectionSplit.types";

/**
 * Renders an empty hidden marker inside the collection's pane: once a game arrives there, the
 * pane scrolls back to its top and focus moves to the game's title where the visitor opened it
 * (`useGameArrival`), in the commit that shows the game.
 */
export function GameArrival({ bggId }: GameArrivalProps) {
  const markerRef = useGameArrival(bggId);

  // `SHOWN_GAME_ATTRIBUTE`, which says the pane shows this game.
  return <span ref={markerRef} data-shown-game={bggId} hidden />;
}
