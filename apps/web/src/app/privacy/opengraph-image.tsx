import drawSiteImage from "@/app/opengraph-image";
import {
  OG_IMAGE_SIZE,
  SITE_OG_IMAGE_ALT,
} from "@/components/OgImage/OgImage.constants";

export const alt = SITE_OG_IMAGE_ALT;
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

/** The site's image, named here again since the page's own Open Graph tags replace the root's. */
export default function PrivacyOpenGraphImage() {
  return drawSiteImage();
}
