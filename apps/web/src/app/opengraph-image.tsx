import { loadSocialImageFonts } from "@meeplewall/ui/Theme/social-image-fonts";
import {
  OG_IMAGE_SIZE,
  SITE_OG_IMAGE_ALT,
} from "@/components/OgImage/OgImage.constants";

export const alt = SITE_OG_IMAGE_ALT;
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

/**
 * The site's own social image, drawn once at build: the home page's, and the one a page with no
 * Open Graph tags of its own falls back to. The about and privacy pages share it.
 */
export default async function SiteOpenGraphImage() {
  const [{ ImageResponse }, { SiteOgImage }] = await Promise.all([
    import("next/og"),
    import("@/components/OgImage/SiteOgImage.component"),
  ]);

  return new ImageResponse(<SiteOgImage />, {
    ...size,
    fonts: await loadSocialImageFonts(),
  });
}
