import Link from "next/link";
import { clsx } from "clsx";
import { Badges } from "@/components/Badges/Badges.component";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { routes } from "@/lib/navigation/route-params";
import { shelfBadgesOf } from "./CollectionViews.data";
import styles from "./CollectionViews.module.css";
import type { ExpansionListProps } from "./CollectionViews.types";

/**
 * A base game's expansions on a chosen shelf, by name, each linked to its page within the
 * collection and followed by its shelf badges, or named alone where the card around it is one link
 * (`isLinked`). The one open beside the collection is the current
 * page, marked by a soft ground behind its name. Each line names its game, so the open one can be found.
 */
export function ExpansionList({
  username,
  query,
  baseGameName,
  expansions,
  openGameId,
  isLinked = true,
}: ExpansionListProps) {
  return (
    <ul
      className={styles.expansions}
      aria-label={`Expansions of ${baseGameName}`}
    >
      {expansions.map((expansion) => (
        <li
          key={expansion.bggId}
          className={styles.expansion}
          data-entry-id={expansion.bggId}
        >
          {isLinked ? (
            <Link
              className={clsx(
                styles.expansionLink,
                expansion.bggId === openGameId && styles.openExpansion
              )}
              aria-current={expansion.bggId === openGameId ? "page" : undefined}
              {...gameLinkAttributes(expansion)}
              href={routes.collectionGame({
                username,
                query,
                bggId: expansion.bggId,
                name: expansion.name,
              })}
            >
              {expansion.name}
            </Link>
          ) : (
            <span
              className={clsx(
                styles.expansionName,
                expansion.bggId === openGameId && styles.openExpansion
              )}
              aria-current={expansion.bggId === openGameId ? "true" : undefined}
            >
              {expansion.name}
            </span>
          )}
          <Badges badges={shelfBadgesOf(expansion.badges)} size="small" />
        </li>
      ))}
    </ul>
  );
}
