import { switchGlyphPath } from "./GameBoxViewer.data";
import styles from "./GameBoxViewer.module.css";
import type { BoxSwitchProps } from "./GameBoxViewer.types";
import { Glyph } from "./Glyph.component";
import { SwitchSizers } from "./SwitchSizers.component";

/**
 * The switch between the 3D box and the flat cover, in its room, which is held while there is
 * nothing to switch. On a wide screen it shows its label; at 820 px or less a glyph stands for the
 * label, which stays the button's name.
 */
export function BoxSwitch({ label, switchRef, onPress }: BoxSwitchProps) {
  return (
    <div className={styles.switchRoom}>
      <SwitchSizers />
      <button
        ref={switchRef}
        type="button"
        className={styles.switch}
        hidden={label === null}
        onClick={onPress}
      >
        {label !== null && <Glyph path={switchGlyphPath(label)} />}
        <span className={styles.switchLabel}>{label}</span>
      </button>
    </div>
  );
}
