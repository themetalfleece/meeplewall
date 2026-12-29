import { useTurnButton } from "./GameBoxViewer.hooks";
import styles from "./GameBoxViewer.module.css";
import type { TurnButtonProps } from "./GameBoxViewer.types";
import { Glyph } from "./Glyph.component";

/**
 * One turn button: a glyph with a spoken label, which takes the box one step of its action when
 * pressed.
 */
export function TurnButton({ button, onStep }: TurnButtonProps) {
  const handleClick = useTurnButton({ action: button.action, onStep });

  return (
    <button
      type="button"
      className={styles.turn}
      aria-label={button.label}
      onClick={handleClick}
    >
      <Glyph path={button.glyphPath} />
    </button>
  );
}
