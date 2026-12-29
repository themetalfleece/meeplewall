import { Badges } from "@/components/Badges/Badges.component";
import {
  contextLineOf,
  entryBadgesOf,
  playFactsOf,
} from "./CollectionViews.data";
import styles from "./CollectionViews.module.css";
import type { EntryFactsProps } from "./CollectionViews.types";

/**
 * A base game's year and badges under its name, then how many it plays, how many it is best with
 * and its weight, whichever BGG gives. A context entry says which chosen shelves it is
 * not on in place of its shelf badges.
 */
export function EntryFacts({ entry, query }: EntryFactsProps) {
  const { record, isContext } = entry;
  const playFacts = playFactsOf(record);

  return (
    <>
      <div className={styles.facts}>
        {record.year !== null && <span>{record.year}</span>}
        {isContext && (
          <span className={styles.contextLine}>
            {contextLineOf(query.shelves)}
          </span>
        )}
        <Badges badges={entryBadgesOf(entry)} size="small" />
      </div>
      {playFacts.length > 0 && (
        <ul className={styles.playFacts}>
          {playFacts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
    </>
  );
}
