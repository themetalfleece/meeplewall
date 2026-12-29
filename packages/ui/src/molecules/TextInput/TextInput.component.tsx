import { XIcon } from "@meeplewall/ui/Icon";
import { clsx } from "clsx";
import { useClearButton } from "./TextInput.hooks";
import styles from "./TextInput.module.css";
import type { TextInputProps } from "./TextInput.types";

/**
 * A labelled one-line field, for text or a search, with an icon before its text and a button that
 * clears it where the caller asks for them. `ref` reaches the input, so a caller can move focus
 * to it.
 */
export function TextInput({
  ref,
  id,
  label,
  icon,
  onClear,
  type = "text",
  value,
  className,
  ...attributes
}: TextInputProps) {
  const { boxRef, handleClear } = useClearButton(onClear);
  const isClearShown = onClear !== undefined && value !== "";

  return (
    <div className={clsx(styles.field, className)}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div
        ref={boxRef}
        className={styles.box}
        data-has-icon={icon === undefined ? undefined : ""}
        data-has-clear={isClearShown ? "" : undefined}
      >
        {icon !== undefined && (
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          ref={ref}
          className={styles.input}
          id={id}
          type={type}
          value={value}
          {...attributes}
        />
        {isClearShown && (
          <button
            className={styles.clear}
            type="button"
            aria-label="Clear search"
            onClick={handleClear}
          >
            <XIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
