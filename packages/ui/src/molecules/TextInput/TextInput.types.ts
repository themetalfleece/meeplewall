import type {
  ChangeEventHandler,
  InputHTMLAttributes,
  ReactNode,
  Ref,
} from "react";

/** The native input attributes a call site may pass through. */
type NativeTextInputAttributes = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  | "aria-describedby"
  | "aria-invalid"
  | "autoCapitalize"
  | "autoComplete"
  | "autoCorrect"
  | "enterKeyHint"
  | "name"
  | "onKeyDown"
  | "placeholder"
  | "spellCheck"
>;

export type TextInputProps = NativeTextInputAttributes & {
  /** The input itself, for a caller that moves focus to it. */
  ref?: Ref<HTMLInputElement> | undefined;
  /** Ties the label to the input. Unique on the page. */
  id: string;
  /** The visible label above the input. */
  label: string;
  /** Drawn inside the field, before its text. Decoration: the label names the field. */
  icon?: ReactNode;
  /**
   * Gives the field a button that empties it, shown while it holds text, in place of the
   * browser's own on a search field. The field takes focus once it runs.
   */
  onClear?: (() => void) | undefined;
  /** `text` (the default), or `search`, which a screen reader names a search field. */
  type?: "text" | "search" | undefined;
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  className?: string | undefined;
};
