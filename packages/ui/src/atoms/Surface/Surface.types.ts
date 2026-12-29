import type { ReactNode } from "react";

export interface SurfaceProps {
  /** What the surface holds. */
  children: ReactNode;
  /**
   * The element it renders as: `div`, the default, `section` for a part of the page with its own
   * heading, or `article` for one item of a list.
   */
  as?: "div" | "section" | "article" | undefined;
  /** The id of the heading that names it, for a `section` with its own. */
  "aria-labelledby"?: string | undefined;
  className?: string | undefined;
}
