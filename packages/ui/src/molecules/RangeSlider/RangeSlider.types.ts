/** Both ends of a range, each on the slider's scale. */
export interface SliderRange {
  min: number;
  max: number;
}

/** One of a range slider's two thumbs, by the end it sets. */
export type SliderThumb = keyof SliderRange;

export interface RangeSliderProps {
  /** Unique on the page; the label, the hint and the two thumbs take their ids from it. */
  id: string;
  /** The visible name of the pair, such as "Weight". */
  label: string;
  /** The chosen range in words, shown beside the label, such as "1.5 to 3" or "Any". */
  summary: string;
  /** A line under the label that explains the scale, read with each thumb. */
  hint?: string | undefined;
  /** The ends of the scale and the step each thumb moves by. */
  min: number;
  max: number;
  step: number;
  value: SliderRange;
  /** The range after a thumb moves, already stopped at the other thumb. */
  onValueChange: (range: SliderRange) => void;
  /** Each thumb's accessible name, such as "Lowest weight". */
  thumbLabels: Record<SliderThumb, string>;
  /** What a thumb's value reads as, such as "weight from 1.5". */
  valueText: (thumb: { thumb: SliderThumb; value: number }) => string;
  /** Both thumbs show the range and cannot move, such as before scripts can act on them. */
  disabled?: boolean | undefined;
  /** Marks a range other than the default, such as a filter that narrows a list. */
  isSet?: boolean | undefined;
  className?: string | undefined;
}

export interface ThumbProps {
  id: string;
  thumb: SliderThumb;
  label: string;
  valueText: string;
  describedBy: string | undefined;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Drawn above the other thumb where the two meet, so the one that can move is the one grabbed. */
  isRaised: boolean;
  disabled: boolean;
  onThumbChange: (change: { thumb: SliderThumb; value: number }) => void;
  /** A pointer pressed the thumb, so its moves are a drag. */
  onThumbPointerDown: () => void;
  /** The pointer or key that moved the thumb let go, or focus left it. */
  onThumbRelease: () => void;
}
