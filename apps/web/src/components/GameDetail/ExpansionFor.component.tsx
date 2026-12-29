import { baseGameHref } from "./GameDetail.data";
import styles from "./GameDetail.module.css";
import type { ExpansionForProps } from "./GameDetail.types";
import { RelatedGameLink } from "./RelatedGameLink.component";

/**
 * The base games an expansion is for, under its credits. Within a collection, a base game the
 * owner has opens on its page there, as the nav's back link does.
 */
export function ExpansionFor({ baseGames, collection }: ExpansionForProps) {
  return (
    <div className={styles.expansionFor}>
      <h2 className={styles.inlineHeading}>Expansion for</h2>
      <ul className={styles.inlineList}>
        {baseGames.map((game) => (
          <li key={game.bggId}>
            <RelatedGameLink
              game={game}
              href={baseGameHref({ game, collection })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
