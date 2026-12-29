import { TURN_BUTTONS } from "@/components/GameBoxViewer/GameBoxViewer.constants";
import viewerStyles from "@/components/GameBoxViewer/GameBoxViewer.module.css";
import { LineSizers } from "@/components/GameBoxViewer/LineSizers.component";
import { SwitchSizers } from "@/components/GameBoxViewer/SwitchSizers.component";
import styles from "./GameSection.module.css";
import type { GameSectionSkeletonProps } from "./GameSection.types";
import { TitlePlaceholder } from "./TitlePlaceholder.component";

/** As many as `gameFacts` can return, so the facts block holds its full height. */
const FACT_COUNT = 6;
const CREDIT_COUNT = 3;

function placeholders(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index);
}

/**
 * Holds the game layout's shape until the game streams in: the box square, the line's room under
 * it, as tall as `GameBoxViewer`'s at any text size, the row its switch and turn buttons sit in,
 * laid out as `GameBoxViewer` lays it, and the room of the note on an estimated size, which the
 * viewer holds for a measured one too; then the title, on as many lines as it will take
 * (`TitlePlaceholder`), the facts grid and the credits, laid out on `GameDetail`'s grids. It draws
 * nothing below those: whether base games, expansions and tags come before the description is not
 * known yet, so a bar there would stand where nothing does. The line's, the switch's and the note's
 * rooms hold the viewer's own unseen words, which its stylesheet draws, so the skeleton's HTML
 * carries none of them. In the one column a phone shows, the details move up the row and the
 * line's height when a game nothing has sized arrives, since that one has no switch, no turn
 * buttons and no line to hold room for. On a game's own page it is at least a window tall, as the
 * game is, so the footer stays out of sight whichever related games the page ends in. It is marked
 * busy.
 */
export function GameSectionSkeleton({
  pathname = null,
}: GameSectionSkeletonProps) {
  return (
    // Busy while it stands in, which an error page's retry waits out (`RetryStatus`).
    <div className={styles.skeleton} aria-hidden="true" aria-busy="true">
      <div className={styles.viewer}>
        <div className={styles.stage}>
          {/* `BOX_SQUARE_ATTRIBUTE`: where a box travelling from the collection aims. */}
          <div className={styles.square} data-box-square="" />
          <div className={styles.lineRoom}>
            <LineSizers />
          </div>
        </div>
        <div className={styles.controls}>
          <div className={styles.switchRoom}>
            <SwitchSizers />
          </div>
          <div className={styles.turnsRoom}>
            {TURN_BUTTONS.map((button) => (
              <span key={button.action} className={styles.turnSizer} />
            ))}
          </div>
        </div>
        <div className={styles.noteRoom}>
          <span className={viewerStyles.noteSizer} aria-hidden="true" />
        </div>
      </div>
      <div className={styles.details}>
        <TitlePlaceholder pathname={pathname} />
        <div className={styles.facts}>
          {placeholders(FACT_COUNT).map((index) => (
            <div key={index} className={styles.fact} />
          ))}
        </div>
        <div className={styles.credits}>
          {placeholders(CREDIT_COUNT).map((index) => (
            <div key={index} className={styles.credit} />
          ))}
        </div>
      </div>
    </div>
  );
}
