import styles from "./Badges.module.css";
import type { BadgesProps } from "./Badges.types";

/** The owner's flags and rating for a game, as a row of pills. Renders nothing when there are none. */
export function Badges({ badges, size }: BadgesProps) {
  if (badges.length === 0) {
    return null;
  }

  return (
    <ul className={styles.badges} data-size={size}>
      {badges.map((badge) => (
        <li key={badge.kind} className={styles.badge} data-kind={badge.kind}>
          {badge.label}
        </li>
      ))}
    </ul>
  );
}
