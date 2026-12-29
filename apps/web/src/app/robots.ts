import type { MetadataRoute } from "next";
import { routes } from "@/lib/navigation/route-params";
import { absoluteUrl } from "@/lib/seo/sitemap";

/**
 * One group for every crawler, AI crawlers included, with no disallow, and the sitemap index at
 * its absolute address on the configured origin. Built at build time from `SITE_URL`.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: absoluteUrl(routes.sitemapIndex()),
  };
}
