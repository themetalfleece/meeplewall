import { useId } from "react";
import { clsx } from "clsx";
import styles from "./ChoiceGroup.module.css";
import type { ChoiceGroupProps } from "./ChoiceGroup.types";

/**
 * One pick from a few short choices, all in sight and each a single press: native radio buttons
 * drawn as a grid of small buttons, so the arrow keys and screen readers work as on any radio
 * group. The group is named by the visible label.
 */
export function ChoiceGroup({
  id,
  label,
  choices,
  value,
  onChange,
  isSet = false,
  "aria-describedby": describedBy,
  className,
}: ChoiceGroupProps) {
  // Radios of one name share one pick across the document, also with a page the router keeps
  // hidden, so each group takes a name of its own.
  const name = useId();

  return (
    <fieldset
      className={clsx(styles.group, className)}
      id={id}
      aria-describedby={describedBy}
      data-set={isSet ? "" : undefined}
    >
      <legend className={styles.label}>{label}</legend>
      <div className={styles.choices}>
        {choices.map((choice) => (
          <label key={choice.value} className={styles.choice}>
            <input
              className={styles.radio}
              type="radio"
              name={name}
              value={choice.value}
              checked={choice.value === value}
              onChange={onChange}
            />
            <span className={styles.text}>{choice.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
