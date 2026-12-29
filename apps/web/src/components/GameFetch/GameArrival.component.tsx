"use client";

import { useArrivalFocus } from "./GameFetch.hooks";
import type { GameArrivalProps } from "./GameFetch.types";

/**
 * Rendered beside a stored game on its own page: when a waiting page has just sent the visitor
 * here as the game arrived, moves focus to the game's title. Renders nothing.
 */
export function GameArrival({ bggId }: GameArrivalProps) {
  useArrivalFocus(bggId);

  return null;
}
