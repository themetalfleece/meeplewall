import Link from "next/link";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { routes } from "@/lib/navigation/route-params";
import styles from "./CollectionNav.module.css";
import type { NeighbourLinkProps } from "./CollectionNav.types";

/** The previous or next game in the collection's order. */
export function NeighbourLink({
  username,
  query,
  neighbour,
  side,
}: NeighbourLinkProps) {
  const isPrevious = side === "previous";

  return (
    <Link
      className={styles.neighbour}
      href={routes.collectionGame({
        username,
        query,
        bggId: neighbour.bggId,
        name: neighbour.name,
      })}
      rel={isPrevious ? "prev" : "next"}
      {...gameLinkAttributes(neighbour)}
      data-direction={side}
    >
      <span className={styles.direction}>
        {isPrevious ? "Previous" : "Next"}
      </span>
      <span className={styles.neighbourName} dir="auto">
        {neighbour.name}
      </span>
    </Link>
  );
}
