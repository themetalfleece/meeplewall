import { CreditNames } from "./CreditNames.component";
import styles from "./GameDetail.module.css";
import type { GameCreditsProps } from "./GameDetail.types";

/** Who made the game: designers, artists and publishers, each as BGG names them. */
export function GameCredits({ rows }: GameCreditsProps) {
  return (
    <dl className={styles.credits}>
      {rows.map((row) => (
        <div key={row.label} className={styles.credit}>
          <dt>{row.label}</dt>
          <dd>
            <CreditNames names={row.names} visibleCount={row.visibleCount} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
