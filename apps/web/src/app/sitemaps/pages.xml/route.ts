import { connection } from "next/server";
import { routes } from "@/lib/navigation/route-params";
import {
  absoluteUrl,
  sitemapResponse,
  sitemapUnavailableResponse,
  urlSetXml,
} from "@/lib/seo/sitemap";
import { loadSitemapCollections } from "@/lib/seo/sitemap-reads";

/**
 * The home page and each curated collection with a base game on a shelf. No other collection is
 * listed, and neither are the about, privacy or offline pages.
 */
export async function GET(): Promise<Response> {
  await connection();
  const collections = await loadSitemapCollections();
  if (!collections.ok) {
    return sitemapUnavailableResponse();
  }
  const paths = [routes.home(), ...collections.value.map(routes.collection)];

  return sitemapResponse(urlSetXml(paths.map(absoluteUrl)));
}
