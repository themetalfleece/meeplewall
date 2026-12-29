import { TURN_BUTTONS, TURN_BUTTONS_LABEL } from "./GameBoxViewer.constants";
import { useFocusDropReport } from "./GameBoxViewer.hooks";
import styles from "./GameBoxViewer.module.css";
import type { TurnButtonsProps } from "./GameBoxViewer.types";
import { TurnButton } from "./TurnButton.component";

/**
 * The labelled group of turn buttons. It is its own component so that, when the group unmounts
 * while one of its buttons has focus, the focus-drop report's layout-effect cleanup runs and
 * moves focus on before React removes the buttons.
 */
export function TurnButtons({ onStep, onFocusDropped }: TurnButtonsProps) {
  const groupRef = useFocusDropReport(onFocusDropped);

  return (
    <fieldset
      ref={groupRef}
      className={styles.turns}
      aria-label={TURN_BUTTONS_LABEL}
    >
      {TURN_BUTTONS.map((button) => (
        <TurnButton key={button.action} button={button} onStep={onStep} />
      ))}
    </fieldset>
  );
}
