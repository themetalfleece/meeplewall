import { clsx } from "clsx";
import styles from "./Surface.module.css";
import type { SurfaceProps } from "./Surface.types";

/**
 * A card: content on the surface colour, inside an edge and the brand's surface radius, with its
 * soft shadow where the scheme has one. Renders as `as`, a `div` unless told otherwise, named by
 * `aria-labelledby` when given.
 */
export function Surface({
  children,
  as = "div",
  className,
  "aria-labelledby": labelledBy,
}: SurfaceProps) {
  const Element = as;

  return (
    <Element
      className={clsx(styles.surface, className)}
      aria-labelledby={labelledBy}
    >
      {children}
    </Element>
  );
}
