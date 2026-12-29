import styles from "./GameSection.module.css";
import { GameSectionSkeleton } from "./GameSectionSkeleton.component";

/**
 * What a game's own page shows until the game streams in: the game's skeleton. Without JavaScript
 * nothing ever takes its place, since a script reveals the streamed game, so a line says so and
 * the skeleton is hidden, as the collection's page does.
 */
export function GamePageSkeleton() {
  return (
    <>
      <noscript>
        <p className={styles.noScript}>Showing this game needs JavaScript.</p>
      </noscript>
      <GameSectionSkeleton />
    </>
  );
}
