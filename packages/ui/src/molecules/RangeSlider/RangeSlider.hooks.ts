import { type ChangeEvent, type PointerEvent, useRef } from "react";
import {
  handedThumb,
  moveThumb,
  nearerThumb,
  valueAtOffset,
} from "./RangeSlider.data";
import type { SliderRange, SliderThumb } from "./RangeSlider.types";

/** Whether two ranges hold the same ends, so a move that changed nothing reports nothing. */
function isSameRange({
  first,
  second,
}: {
  first: SliderRange;
  second: SliderRange;
}): boolean {
  return first.min === second.min && first.max === second.max;
}

/**
 * The slider's handlers for its thumbs. A moved thumb reports the new range, stopped at the other
 * thumb. Where the two meet, a pointer drag toward the other's side goes to the other thumb
 * (`handedThumb`), and keeps going to it until the thumb is released, so a drag that began on the
 * joined thumbs widens the range all the way. A key moves only the focused thumb, or nothing
 * where it is blocked, since a screen reader reads the focused thumb's value; the other thumb is
 * a Tab away.
 */
export function useRangeSlider({
  value,
  onValueChange,
}: {
  value: SliderRange;
  onValueChange: (range: SliderRange) => void;
}): {
  handleThumbChange: (change: { thumb: SliderThumb; value: number }) => void;
  handleThumbPointerDown: () => void;
  handleThumbRelease: () => void;
} {
  const isPointerDrag = useRef(false);
  const handedOver = useRef<{ from: SliderThumb; to: SliderThumb } | null>(
    null
  );

  function thumbFor(change: { thumb: SliderThumb; value: number }) {
    if (!isPointerDrag.current) {
      return change.thumb;
    }
    if (handedOver.current?.from === change.thumb) {
      return handedOver.current.to;
    }
    const handed = handedThumb({ range: value, ...change });
    if (handed !== change.thumb) {
      handedOver.current = { from: change.thumb, to: handed };
    }

    return handed;
  }

  function handleThumbChange(change: { thumb: SliderThumb; value: number }) {
    const next = moveThumb({
      range: value,
      thumb: thumbFor(change),
      value: change.value,
    });
    if (isSameRange({ first: next, second: value })) {
      return;
    }

    onValueChange(next);
  }

  function handleThumbPointerDown() {
    isPointerDrag.current = true;
  }

  function handleThumbRelease() {
    isPointerDrag.current = false;
    handedOver.current = null;
  }

  return { handleThumbChange, handleThumbPointerDown, handleThumbRelease };
}

/** A thumb's change handler, which reports the thumb and the value it moved to. */
export function useThumb({
  thumb,
  onThumbChange,
}: {
  thumb: SliderThumb;
  onThumbChange: (change: { thumb: SliderThumb; value: number }) => void;
}): (event: ChangeEvent<HTMLInputElement>) => void {
  return (event) => onThumbChange({ thumb, value: Number(event.target.value) });
}

/** The thumb size the slider's CSS sets, in px, or 0 where no style is computed. */
function thumbSizeOf(track: HTMLElement): number {
  const size = Number.parseFloat(
    getComputedStyle(track).getPropertyValue("--ds-slider-thumb-size")
  );

  return Number.isNaN(size) ? 0 : size;
}

/**
 * The track's handler for a press released on it, outside both thumbs: the nearer thumb moves to
 * the value pressed, so a range can be set with single taps and no drag. A press on a thumb is
 * the thumb's own, and a disabled slider takes none.
 */
export function useTrackPress({
  value,
  min,
  max,
  step,
  disabled,
  onValueChange,
}: {
  value: SliderRange;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onValueChange: (range: SliderRange) => void;
}): (event: PointerEvent<HTMLDivElement>) => void {
  return (event) => {
    if (
      disabled ||
      event.button !== 0 ||
      event.target instanceof HTMLInputElement
    ) {
      return;
    }
    const track = event.currentTarget;
    const bounds = track.getBoundingClientRect();
    const isRightToLeft = getComputedStyle(track).direction === "rtl";
    const offset = isRightToLeft
      ? bounds.right - event.clientX
      : event.clientX - bounds.left;
    const pressed = valueAtOffset({
      offset,
      trackSize: bounds.width,
      thumbSize: thumbSizeOf(track),
      min,
      max,
      step,
    });
    const next = moveThumb({
      range: value,
      thumb: nearerThumb({ range: value, value: pressed }),
      value: pressed,
    });
    if (isSameRange({ first: next, second: value })) {
      return;
    }

    onValueChange(next);
  };
}
