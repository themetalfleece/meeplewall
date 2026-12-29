import type { CSSProperties } from "react";
import {
  BRAND_BACKGROUND_COLOR,
  SITE_DESCRIPTION,
  SITE_NAME,
} from "@/lib/config/brand";

/** Social images are 1200 by 630, the size every major network crops to. */
export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

/** What the site's own image says, for a reader who does not see it. */
export const SITE_OG_IMAGE_ALT = `${SITE_NAME}. ${SITE_DESCRIPTION}`;

/** Space between the image's edge and its content, on every side. */
export const OG_PADDING = 64;

/**
 * The light scheme of `@meeplewall/ui`'s tokens: `--ds-page`, `--ds-surface-raised`, `--ds-text`
 * and `--ds-text-muted`. The social image renderer resolves no CSS custom properties, so these
 * are repeated here.
 */
export const OG_COLORS = {
  background: BRAND_BACKGROUND_COLOR,
  surface: "#fff1ec",
  text: "#2a2633",
  muted: "#6d6778",
};

/** The full-bleed frame every social image draws inside, in the body face. */
export const OG_FRAME_STYLE: CSSProperties = {
  display: "flex",
  fontFamily: "Ubuntu",
  fontWeight: 400,
  width: "100%",
  height: "100%",
  padding: OG_PADDING,
  background: OG_COLORS.background,
  color: OG_COLORS.text,
};

/** A social image's title, in the heading face. */
export const OG_TITLE_STYLE: CSSProperties = {
  display: "flex",
  fontFamily: "Comfortaa",
  fontWeight: 700,
};

/** The height of the band across the foot of the site's own image. */
export const OG_BAND_HEIGHT = 176;

/**
 * The brand's confetti dots, placed on that band in pixels, in its three supporting colours:
 * `--ds-butter-300`, `--ds-periwinkle-300` and `--ds-salmon-300`.
 */
export const OG_BAND_DOTS = [
  { centreX: 112, centreY: 92, radius: 48, color: "#ffd36b" },
  { centreX: 330, centreY: 62, radius: 26, color: "#8fb3ff" },
  { centreX: 520, centreY: 112, radius: 38, color: "#ff9c8f" },
  { centreX: 742, centreY: 74, radius: 32, color: "#ffd36b" },
  { centreX: 922, centreY: 110, radius: 44, color: "#8fb3ff" },
  { centreX: 1106, centreY: 72, radius: 30, color: "#ff9c8f" },
];

export const NOT_FOUND_GAME_NAME = "Board game not found";
