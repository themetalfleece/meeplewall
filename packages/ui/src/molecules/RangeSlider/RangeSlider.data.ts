import type { SliderRange, SliderThumb } from "./RangeSlider.types";

/**
 * The range after `thumb` moves to `value`. A thumb stops at the other one, so the two never
 * cross: the low thumb goes no higher than the high one, and the high one no lower.
 */
export function moveThumb({
  range,
  thumb,
  value,
}: {
  range: SliderRange;
  thumb: SliderThumb;
  value: number;
}): SliderRange {
  if (thumb === "min") {
    return { min: Math.min(value, range.max), max: range.max };
  }
  if (thumb === "max") {
    return { min: range.min, max: Math.max(value, range.min) };
  }

  const unknownThumb: never = thumb;
  throw new Error(`Unknown slider thumb: ${String(unknownThumb)}`);
}

/**
 * The thumb a move of `thumb` to `value` sets. Where the two meet, a thumb moved toward the other
 * one's side hands the move to the other, which has room to go there, so a drag either way from
 * any shared value widens the range; anywhere else each thumb sets its own end.
 */
export function handedThumb({
  range,
  thumb,
  value,
}: {
  range: SliderRange;
  thumb: SliderThumb;
  value: number;
}): SliderThumb {
  if (range.min !== range.max) {
    return thumb;
  }
  if (thumb === "max" && value < range.min) {
    return "min";
  }
  if (thumb === "min" && value > range.max) {
    return "max";
  }

  return thumb;
}

/**
 * The thumb drawn on top where the two inputs overlap. While the range is open the high one is,
 * so it can always be dragged up. Where both meet, the one raised is the one with room to move
 * away from the other: the low one in the lower half of the scale, so a drag down widens the
 * range, and the high one in the upper half. At either end of the scale only one of them can
 * move, so that one is raised.
 */
export function raisedThumb({
  range,
  min,
  max,
}: {
  range: SliderRange;
  min: number;
  max: number;
}): SliderThumb {
  if (range.min !== range.max) {
    return "max";
  }
  if (range.min === min) {
    return "max";
  }
  if (range.min === max) {
    return "min";
  }

  return range.min < (min + max) / 2 ? "min" : "max";
}

/**
 * The value a press at `offset` px along a track `trackSize` px long picks, snapped to `step`. A
 * native thumb's centre runs from half a thumb in to half a thumb short of the far end, so a press
 * there maps to the ends of the scale.
 */
export function valueAtOffset({
  offset,
  trackSize,
  thumbSize,
  min,
  max,
  step,
}: {
  offset: number;
  trackSize: number;
  thumbSize: number;
  min: number;
  max: number;
  step: number;
}): number {
  const travel = trackSize - thumbSize;
  if (travel <= 0) {
    return min;
  }
  const fraction = Math.min(Math.max((offset - thumbSize / 2) / travel, 0), 1);
  const steps = Math.round((fraction * (max - min)) / step);

  return Math.min(min + steps * step, max);
}

/**
 * The thumb a press on the track at `value` moves: the nearer one. Where both are as near, as
 * when they meet, the low one takes a press below them and the high one a press above.
 */
export function nearerThumb({
  range,
  value,
}: {
  range: SliderRange;
  value: number;
}): SliderThumb {
  const toMin = Math.abs(value - range.min);
  const toMax = Math.abs(value - range.max);
  if (toMin < toMax) {
    return "min";
  }
  if (toMax < toMin) {
    return "max";
  }

  return value < range.min ? "min" : "max";
}

/** Where `value` lies along a scale, from 0 at `min` to 1 at `max`. */
export function scaleFraction({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}): number {
  if (max === min) {
    return 0;
  }

  return (value - min) / (max - min);
}

/**
 * How far in from one end of the track a thumb's centre sits, at `fraction` of the way along. A
 * native thumb's centre runs from half a thumb in to half a thumb short of the far end.
 */
export function thumbInset(fraction: number): string {
  return `calc(var(--ds-slider-thumb-size) / 2 + (100% - var(--ds-slider-thumb-size)) * ${fraction})`;
}
