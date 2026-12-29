"use client";

import { useParams } from "next/navigation";
import { parseGameId } from "@/lib/navigation/route-params";
import { gameTitleId } from "./CollectionSplit.data";
import styles from "./CollectionSplit.module.css";
import type { GameRegionProps } from "./CollectionSplit.types";

/** The open game in the collection's pane, a region the game's title names. */
export function GameRegion({ children }: GameRegionProps) {
  const { gId } = useParams<{ gId: string }>();
  const bggId = parseGameId(gId);

  return (
    <section
      className={styles.region}
      aria-labelledby={bggId === null ? undefined : gameTitleId(bggId)}
    >
      {children}
    </section>
  );
}
