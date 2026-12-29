import { clsx } from "clsx";
import styles from "./Checkbox.module.css";
import type { CheckboxProps } from "./Checkbox.types";

/**
 * A labelled tick box, a native checkbox so keyboard, form and screen-reader behaviour come from
 * the browser. The label sits beside the box and ticks it. Its tick is drawn in
 * `--checkbox-accent`, which a parent sets (a shelf's colour), else the accent.
 */
export function Checkbox({
  ref,
  id,
  label,
  checked,
  onChange,
  className,
  ...attributes
}: CheckboxProps) {
  return (
    <div className={clsx(styles.choice, className)}>
      <input
        ref={ref}
        className={styles.box}
        id={id}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        {...attributes}
      />
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
    </div>
  );
}
