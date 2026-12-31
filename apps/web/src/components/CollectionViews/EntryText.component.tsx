import Link from "next/link";
import { clsx } from "clsx";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { routes } from "@/lib/navigation/route-params";
import styles from "./CollectionViews.module.css";
import type { EntryTextProps } from "./CollectionViews.types";
import { EntryFacts } from "./EntryFacts.component";
import { ExpansionList } from "./ExpansionList.component";

/**
 * What a card of the column or the grid says of its game: its name, facts and expansions. The
 * name's link is stretched over the whole card, so a click anywhere on it opens the game, and is
 * the current page while the game is open; the expansions are plain names, which open from the
 * game itself. The pointer handlers hear the whole card, and the focus ones its name.
 */
export function EntryText({
  username,
  query,
  entry,
  openGameId,
  isNear,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
}: EntryTextProps) {
  const { record, expansions } = entry;

  return (
    <div className={styles.entryText}>
      <Link
        className={clsx(styles.name, styles.cardLink)}
        href={routes.collectionGame({
          username,
          query,
          bggId: record.bggId,
          name: record.name,
        })}
        prefetch={isNear ? "auto" : false}
        {...gameLinkAttributes(record)}
        aria-current={openGameId === record.bggId ? "page" : undefined}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        {record.name}
      </Link>
      <EntryFacts entry={entry} query={query} />
      {expansions.length > 0 && (
        <ExpansionList
          username={username}
          query={query}
          entry={entry}
          openGameId={openGameId}
          isLinked={false}
          isNear={isNear}
        />
      )}
    </div>
  );
}
