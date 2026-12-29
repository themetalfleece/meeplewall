import { ChevronDownIcon } from "@meeplewall/ui/Icon";
import { clsx } from "clsx";
import styles from "./Select.module.css";
import type { SelectProps } from "./Select.types";

/**
 * A labelled native drop-down list, which brings the platform's own keyboard and screen-reader
 * behaviour, and submits with its form when scripts do not run.
 */
export function Select({
  id,
  label,
  options,
  value,
  onChange,
  isSet = false,
  className,
  ...attributes
}: SelectProps) {
  return (
    <div className={clsx(styles.field, className)}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control}>
        <select
          className={styles.select}
          id={id}
          value={value}
          onChange={onChange}
          data-set={isSet ? "" : undefined}
          {...attributes}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className={styles.arrow} size={16} />
      </div>
    </div>
  );
}
