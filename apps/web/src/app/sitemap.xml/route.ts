import { connection } from "next/server";
import {
  sitemapFileUrls,
  sitemapIndexXml,
  sitemapResponse,
  sitemapUnavailableResponse,
} from "@/lib/seo/sitemap";
import { loadSitemapGameCount } from "@/lib/seo/sitemap-reads";

/**
 * The sitemap index: the pages file, then one game file per 45,000 stored games. Read per request
 * from an hour's cache, since the build has no database to prerender it from.
 */
export async function GET(): Promise<Response> {
  await connection();
  const gameCount = await loadSitemapGameCount();
  if (!gameCount.ok) {
    return sitemapUnavailableResponse();
  }

  return sitemapResponse(sitemapIndexXml(sitemapFileUrls(gameCount.value)));
}
