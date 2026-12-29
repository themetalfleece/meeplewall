import { useThumb } from "./RangeSlider.hooks";
import styles from "./RangeSlider.module.css";
import type { ThumbProps } from "./RangeSlider.types";

/** One of the slider's two thumbs: a native range input, so its keys come from the browser. */
export function Thumb({
  id,
  thumb,
  label,
  valueText,
  describedBy,
  min,
  max,
  step,
  value,
  isRaised,
  disabled,
  onThumbChange,
  onThumbPointerDown,
  onThumbRelease,
}: ThumbProps) {
  const handleChange = useThumb({ thumb, onThumbChange });

  return (
    <input
      id={id}
      className={styles.thumb}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={handleChange}
      onPointerDown={onThumbPointerDown}
      onPointerUp={onThumbRelease}
      onPointerCancel={onThumbRelease}
      onKeyUp={onThumbRelease}
      onBlur={onThumbRelease}
      disabled={disabled}
      aria-label={label}
      aria-valuetext={valueText}
      aria-describedby={describedBy}
      data-raised={isRaised ? "" : undefined}
    />
  );
}
