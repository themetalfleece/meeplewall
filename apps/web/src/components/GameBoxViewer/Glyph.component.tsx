import styles from "./GameBoxViewer.module.css";
import type { GlyphProps } from "./GameBoxViewer.types";

/**
 * A button's glyph, drawn as an SVG in the button's text colour, so no font or colour emoji stands
 * in for it. It is hidden from assistive technology, which reads the button's name.
 */
export function Glyph({ path }: GlyphProps) {
  return (
    <svg
      className={styles.glyph}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
