import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/config/brand";
import {
  OG_BAND_DOTS,
  OG_BAND_HEIGHT,
  OG_COLORS,
  OG_FRAME_STYLE,
  OG_PADDING,
  OG_TITLE_STYLE,
} from "./OgImage.constants";

/** The site's social image: its name and what it does, over the brand's confetti-dot band. */
export function SiteOgImage() {
  return (
    <div style={{ ...OG_FRAME_STYLE, flexDirection: "column", padding: 0 }}>
      <div
        style={{
          display: "flex",
          flex: 1,
          flexDirection: "column",
          justifyContent: "center",
          gap: 24,
          padding: OG_PADDING,
        }}
      >
        <div style={{ ...OG_TITLE_STYLE, fontSize: 128, lineHeight: 1.1 }}>
          {SITE_NAME}
        </div>
        <div
          style={{
            display: "flex",
            maxWidth: 900,
            fontSize: 44,
            lineHeight: 1.35,
            color: OG_COLORS.muted,
          }}
        >
          {SITE_DESCRIPTION}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          position: "relative",
          height: OG_BAND_HEIGHT,
          background: OG_COLORS.surface,
        }}
      >
        {OG_BAND_DOTS.map(({ centreX, centreY, radius, color }) => (
          <div
            key={centreX}
            style={{
              display: "flex",
              position: "absolute",
              left: centreX - radius,
              top: centreY - radius,
              width: 2 * radius,
              height: 2 * radius,
              borderRadius: radius,
              background: color,
            }}
          />
        ))}
      </div>
    </div>
  );
}
