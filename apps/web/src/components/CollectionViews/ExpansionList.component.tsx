import Link from "next/link";
import { clsx } from "clsx";
import { Badges } from "@/components/Badges/Badges.component";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { routes } from "@/lib/navigation/route-params";
import { expansionBadgesOf, shelfBadgesOf } from "./CollectionViews.data";
import styles from "./CollectionViews.module.css";
import type { ExpansionListProps } from "./CollectionViews.types";

/**
 * A base game's expansions on a chosen shelf, by name, each linked to its page within the
 * collection and followed by its shelf badges. Where the card around it is one link (`isLinked`),
 * each is named alone, with its badges only where they differ from those the card shows of its
 * base game. The one open beside the collection is the current page, marked by a soft ground
 * behind its name. Each line names its game, so the open one can be found.
 */
export function ExpansionList({
  username,
  query,
  entry,
  openGameId,
  isLinked = true,
  isNear,
}: ExpansionListProps) {
  const { record, expansions } = entry;

  return (
    <ul
      className={styles.expansions}
      aria-label={`Expansions of ${record.name}`}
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
              prefetch={isNear ? "auto" : false}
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
          <Badges
            badges={
              isLinked
                ? shelfBadgesOf(expansion.badges)
                : expansionBadgesOf({ expansion, entry })
            }
            size="small"
          />
        </li>
      ))}
    </ul>
  );
}
