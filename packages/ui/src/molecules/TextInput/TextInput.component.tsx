import { clsx } from "clsx";
import styles from "./TextInput.module.css";
import type { TextInputProps } from "./TextInput.types";

/**
 * A labelled one-line field, for text or a search. The label is always visible above it. `ref`
 * reaches the input, so a caller can move focus to it.
 */
export function TextInput({
  ref,
  id,
  label,
  type = "text",
  className,
  ...attributes
}: TextInputProps) {
  return (
    <div className={clsx(styles.field, className)}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <input
        ref={ref}
        className={styles.input}
        id={id}
        type={type}
        {...attributes}
      />
    </div>
  );
}
