import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/config/brand";

/**
 * A page's metadata from its title, description and canonical path, mirrored into the Open
 * Graph and Twitter cards so the three cannot drift: `og:url` is the canonical, and the Open
 * Graph card restates the site name and type, since a page's `openGraph` replaces the layout's
 * whole. The images come from the route's `opengraph-image` file, which Next adds to both cards.
 * It sets no `robots`: an explicit `robots: undefined` would drop the layout's own.
 */
export function pageMetadata({
  title,
  description,
  canonical,
}: {
  title: string;
  description: string;
  canonical: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description },
  };
}
