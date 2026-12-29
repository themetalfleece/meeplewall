import { TURN_BUTTONS } from "./GameBoxViewer.constants";
import styles from "./GameBoxViewer.module.css";
import type { BoxTurnsProps } from "./GameBoxViewer.types";
import { TurnButtons } from "./TurnButtons.component";

/**
 * The room beside the switch for the buttons that zoom and reset the 3D box, held at their size whether or not they show, from the server render on, so the
 * box coming and going moves nothing under it: an unseen square per button, wrapped as the
 * buttons wrap, with the buttons laid over them. The buttons show only while the 3D box does.
 */
export function BoxTurns({
  shown,
  roomRef,
  onStep,
  onFocusDropped,
}: BoxTurnsProps) {
  return (
    <div ref={roomRef} className={styles.turnsRoom}>
      <div className={styles.turnSizers} aria-hidden="true">
        {TURN_BUTTONS.map((button) => (
          <span key={button.action} className={styles.turnSizer} />
        ))}
      </div>
      {shown && <TurnButtons onStep={onStep} onFocusDropped={onFocusDropped} />}
    </div>
  );
}
