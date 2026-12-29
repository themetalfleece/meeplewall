import styles from "./GameDetail.module.css";
import type { RelatedGameListProps } from "./GameDetail.types";
import { RelatedGameLink } from "./RelatedGameLink.component";

/** A list of related games, each linking here or to BGG. */
export function RelatedGameList({ games }: RelatedGameListProps) {
  return (
    <ul className={styles.relatedList}>
      {games.map((game) => (
        <li key={game.bggId}>
          <RelatedGameLink game={game} />
        </li>
      ))}
    </ul>
  );
}
