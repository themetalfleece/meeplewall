import type { Ref } from "react";
import type { GameBoxInput, GameBoxOptions, GameBoxStepper } from "../types.js";

export interface GameBoxProps {
  game: GameBoxInput;
  /** Read once on mount. Remount the component (change its `key`) to apply new options. */
  options?: GameBoxOptions;
  /** Sizes the container; the canvas fills it. */
  className?: string;
  /** Reaches the mounted box's view steps, for controls of the caller's own. */
  ref?: Ref<GameBoxStepper>;
}
