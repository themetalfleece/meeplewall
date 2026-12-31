import type {
  ButtonHTMLAttributes,
  MouseEventHandler,
  ReactNode,
  Ref,
} from "react";

/** The native button attributes a call site may pass through. */
type NativeButtonAttributes = Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  | "aria-controls"
  | "aria-describedby"
  | "aria-disabled"
  | "aria-expanded"
  | "aria-haspopup"
  | "aria-label"
  | "aria-pressed"
  | "id"
  | "name"
  | "onClick"
  | "title"
  | "type"
  | "value"
>;

/** What every button shares, whatever element it renders. */
interface ButtonLook {
  children: ReactNode;
  /** `primary` (the default) is filled with the accent; `secondary` is outlined. */
  appearance?: "primary" | "secondary" | undefined;
  /** `md` (the default) or the compact `sm`. */
  size?: "md" | "sm" | undefined;
  className?: string | undefined;
}

/** A `<button>`, `type="button"` unless the caller names another type. */
export type ButtonAsButtonProps = ButtonLook &
  NativeButtonAttributes & {
    ref?: Ref<HTMLButtonElement> | undefined;
  };

/** A link drawn as a button, for an action that is also an address. */
export interface ButtonAsLinkProps extends ButtonLook {
  href: string;
  /** Whether it leads to another site: it opens in a new tab, says so and ends in the icon. */
  isExternal?: boolean | undefined;
  /** Marks the link to the state already shown, such as the picked view, drawn as pressed. */
  "aria-current"?: "true" | undefined;
  onClick?: MouseEventHandler<HTMLAnchorElement> | undefined;
  ref?: Ref<HTMLAnchorElement> | undefined;
}

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;
