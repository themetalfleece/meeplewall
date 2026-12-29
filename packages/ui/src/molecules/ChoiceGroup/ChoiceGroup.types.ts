import type { ChangeEventHandler } from "react";

export interface Choice {
  value: string;
  /** Short enough for a small button, such as `10+`. */
  label: string;
}

export interface ChoiceGroupProps {
  /** The group's own id. Unique on the page. */
  id: string;
  /** The visible name above the choices. */
  label: string;
  choices: readonly Choice[];
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  /** Marks a choice other than the default, such as a filter that narrows a list. */
  isSet?: boolean | undefined;
  "aria-describedby"?: string | undefined;
  className?: string | undefined;
}
