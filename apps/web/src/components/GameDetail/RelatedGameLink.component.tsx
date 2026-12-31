import Link from "next/link";
import { LinkExternal } from "@meeplewall/ui/atoms/LinkExternal";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { relatedGameHref } from "@/lib/game/game-relations";
import styles from "./GameDetail.module.css";
import type { RelatedGameLinkProps } from "./GameDetail.types";
import { NameWithYear } from "./NameWithYear.component";

/**
 * A related game by name: to its page here when it is stored, else to BGG, marked as such. Lists
 * of these can run to hundreds, so they are not prefetched.
 */
export function RelatedGameLink({
  game,
  href: storedHref,
}: RelatedGameLinkProps) {
  const href = relatedGameHref(game);
  if (!game.stored) {
    return (
      <LinkExternal className={styles.related} href={href}>
        {`${game.name} `}
        <span className={styles.external}>on BGG</span>
      </LinkExternal>
    );
  }

  return (
    <Link
      className={styles.related}
      href={storedHref ?? href}
      prefetch={false}
      {...gameLinkAttributes(game)}
    >
      <NameWithYear
        name={game.name}
        year={game.year}
        yearClassName={styles.relatedYear}
      />
    </Link>
  );
}
