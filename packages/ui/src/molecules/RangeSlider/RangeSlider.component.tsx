import { clsx } from "clsx";
import { raisedThumb, scaleFraction, thumbInset } from "./RangeSlider.data";
import { useRangeSlider, useTrackPress } from "./RangeSlider.hooks";
import styles from "./RangeSlider.module.css";
import type { RangeSliderProps } from "./RangeSlider.types";
import { Thumb } from "./Thumb.component";

/**
 * Two thumbs on one track that pick a range, such as a weight from 1.5 to 3. Each thumb is a
 * native range input, so the arrow keys move it one `step`, Home and End take it to the ends, and
 * it works on touch; each has its own name and reads its value as `valueText` says. A thumb stops
 * at the other, so the range never turns inside out, and a tap on the track moves the nearer
 * thumb there, so no range needs a drag. The group is named by the visible label,
 * and the hint is read with each thumb.
 */
export function RangeSlider({
  id,
  label,
  summary,
  hint,
  min,
  max,
  step,
  value,
  onValueChange,
  thumbLabels,
  valueText,
  disabled = false,
  isSet = false,
  className,
}: RangeSliderProps) {
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  const raised = raisedThumb({ range: value, min, max });
  const fill = {
    insetInlineStart: thumbInset(scaleFraction({ value: value.min, min, max })),
    insetInlineEnd: thumbInset(
      1 - scaleFraction({ value: value.max, min, max })
    ),
  };

  const { handleThumbChange, handleThumbPointerDown, handleThumbRelease } =
    useRangeSlider({
      value,
      onValueChange,
    });
  const handleTrackPress = useTrackPress({
    value,
    min,
    max,
    step,
    disabled,
    onValueChange,
  });

  return (
    <fieldset className={clsx(styles.slider, className)}>
      <legend className={styles.label}>{label}</legend>
      <span className={styles.summary} data-set={isSet ? "" : undefined}>
        {summary}
      </span>
      {hintId !== undefined && (
        <p className={styles.hint} id={hintId}>
          {hint}
        </p>
      )}
      {/* A press on the track moves the nearer thumb; the thumbs are the keyboard's way in. */}
      <div
        className={styles.track}
        data-disabled={disabled ? "" : undefined}
        onPointerUp={handleTrackPress}
      >
        <span className={styles.fill} style={fill} aria-hidden="true" />
        <Thumb
          id={`${id}-min`}
          thumb="min"
          label={thumbLabels.min}
          valueText={valueText({ thumb: "min", value: value.min })}
          describedBy={hintId}
          min={min}
          max={max}
          step={step}
          value={value.min}
          isRaised={raised === "min"}
          disabled={disabled}
          onThumbChange={handleThumbChange}
          onThumbPointerDown={handleThumbPointerDown}
          onThumbRelease={handleThumbRelease}
        />
        <Thumb
          id={`${id}-max`}
          thumb="max"
          label={thumbLabels.max}
          valueText={valueText({ thumb: "max", value: value.max })}
          describedBy={hintId}
          min={min}
          max={max}
          step={step}
          value={value.max}
          isRaised={raised === "max"}
          disabled={disabled}
          onThumbChange={handleThumbChange}
          onThumbPointerDown={handleThumbPointerDown}
          onThumbRelease={handleThumbRelease}
        />
      </div>
    </fieldset>
  );
}
