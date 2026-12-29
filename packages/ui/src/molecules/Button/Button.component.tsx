import { clsx } from "clsx";
import styles from "./Button.module.css";
import type {
  ButtonAsButtonProps,
  ButtonAsLinkProps,
  ButtonProps,
} from "./Button.types";

function LinkButton({
  href,
  "aria-current": current,
  onClick,
  ref,
  appearance,
  size,
  className,
  children,
}: ButtonAsLinkProps) {
  return (
    <a
      ref={ref}
      href={href}
      aria-current={current}
      onClick={onClick}
      data-appearance={appearance}
      data-size={size}
      className={clsx(styles.button, className)}
    >
      {children}
    </a>
  );
}

function NativeButton({
  ref,
  appearance,
  size,
  className,
  type,
  children,
  ...attributes
}: ButtonAsButtonProps) {
  return (
    <button
      ref={ref}
      data-appearance={appearance}
      data-size={size}
      className={clsx(styles.button, className)}
      type={type ?? "button"}
      {...attributes}
    >
      {children}
    </button>
  );
}

/**
 * Every button. `appearance` and `size` render as data attributes the module matches. With an
 * `href` it renders a link drawn as a button, for an action that also has an address, such as
 * one that works without JavaScript as a plain link; otherwise a `<button>`, `type="button"`
 * unless the caller names another, so it never submits a form by accident.
 */
export function Button(props: ButtonProps) {
  if ("href" in props) {
    return <LinkButton {...props} />;
  }

  return <NativeButton {...props} />;
}
