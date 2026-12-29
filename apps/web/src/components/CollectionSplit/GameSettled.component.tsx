"use client";

import { use, useLayoutEffect, useRef } from "react";
import { useParams } from "next/navigation";
import {
  endGameWait,
  GameArrivedContext,
  GameLoadingContext,
} from "./CollectionSplit.hooks";

/**
 * Tells the split that the pane shows what the visitor opened, for a page in the pane with no
 * game to arrive, as the not-found and error pages, so the status line stops saying it is
 * loading and the pane is no longer busy, in the commit that shows the page, before its heading
 * takes focus. It renders only an empty, hidden marker, which finds the pane.
 */
export function GameSettled() {
  const markerRef = useRef<HTMLSpanElement>(null);
  const arrive = use(GameArrivedContext);
  const isLoading = use(GameLoadingContext);
  const { gId } = useParams<{ gId?: string }>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the page settles the wait once, as it shows.
  useLayoutEffect(() => {
    endGameWait({ marker: markerRef.current, arrive, isLoading });
  }, []);

  // `SHOWN_GAME_ATTRIBUTE`, which says the pane shows what this game's address leads to.
  return <span ref={markerRef} data-shown-game={gId} hidden />;
}
