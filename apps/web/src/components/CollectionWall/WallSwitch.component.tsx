import { clsx } from "clsx";
import styles from "./CollectionWall.module.css";
import type { WallSwitchProps } from "./CollectionWall.types";
import { WallLineSizers } from "./WallLineSizers.component";
import { WallSwitchSizers } from "./WallSwitchSizers.component";

/**
 * The view's one switch between 3D boxes and flat covers, and beside it the line saying why the
 * view is flat or that 3D is on its way. Each holds room only for what can show in the state: the
 * switch as wide as its longest label wherever a switch can show, and the line as tall as the
 * longest line it may come to show while the view can turn 3D, so neither appearing moves the
 * view. With no WebGL the switch's room goes and the line takes its place. The ready line is
 * visually hidden, taking no room, and only announced. The unseen labels and lines that hold
 * those rooms are drawn by the stylesheet, so the page's text carries none of their words.
 */
export function WallSwitch({ wall }: WallSwitchProps) {
  return (
    <div className={styles.controls}>
      <div className={styles.switchRoom} hidden={!wall.holdsSwitchRoom}>
        <WallSwitchSizers />
        <button
          type="button"
          className={styles.switch}
          hidden={wall.switchLabel === null}
          onClick={wall.handleSwitch}
        >
          {wall.switchLabel}
        </button>
      </div>
      <div className={styles.lineRoom}>
        {wall.holdsLineRoom && <WallLineSizers />}
        <p
          className={clsx(styles.line, wall.revealed && styles.lineAnnounced)}
          role="status"
        >
          {wall.line}
        </p>
      </div>
    </div>
  );
}
