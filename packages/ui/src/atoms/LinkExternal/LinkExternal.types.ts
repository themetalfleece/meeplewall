import type { ReactNode } from "react";

export interface LinkExternalProps {
  href: string;
  children: ReactNode;
  /** Draws the icon after the text (the default); false for a logo, which keeps its artwork alone. */
  hasIcon?: boolean | undefined;
  className?: string | undefined;
}

export interface NewTabMarkProps {
  /** Follows a line of text, whose last word the icon stays beside as the line wraps. */
  isInText?: boolean | undefined;
}
