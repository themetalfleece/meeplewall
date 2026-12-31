import type { MouseEventHandler } from "react";

export interface CloseButtonProps {
  /** The button's name, such as "Close the game". */
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  /** Places it; its look stays the same wherever it is. */
  className?: string | undefined;
}
