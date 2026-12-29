import type {
  ChangeEventHandler,
  InputHTMLAttributes,
  ReactNode,
  Ref,
} from "react";

/** The native input attributes a call site may pass through. */
type NativeCheckboxAttributes = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "aria-describedby" | "name" | "value"
>;

export type CheckboxProps = NativeCheckboxAttributes & {
  /** The input itself, for a caller that moves focus to it. */
  ref?: Ref<HTMLInputElement> | undefined;
  /** Ties the label to the box. Unique on the page. */
  id: string;
  /** The visible label beside the box; clicking it ticks the box. */
  label: ReactNode;
  checked: boolean;
  onChange: ChangeEventHandler<HTMLInputElement>;
  className?: string | undefined;
};
