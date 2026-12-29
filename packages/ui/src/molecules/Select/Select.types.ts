import type { ChangeEventHandler, SelectHTMLAttributes } from "react";

/** The native select attributes a call site may pass through. */
type NativeSelectAttributes = Pick<
  SelectHTMLAttributes<HTMLSelectElement>,
  "aria-describedby" | "name"
>;

export interface SelectOption {
  value: string;
  label: string;
}

export type SelectProps = NativeSelectAttributes & {
  /** Ties the label to the select. Unique on the page. */
  id: string;
  /** The visible label above the select. */
  label: string;
  options: readonly SelectOption[];
  value: string;
  onChange: ChangeEventHandler<HTMLSelectElement>;
  /** Marks a choice other than the default, such as a filter that narrows a list. */
  isSet?: boolean | undefined;
  className?: string | undefined;
};
