import { connection } from "next/server";
import {
  type GameSitemapRouteContext,
  routes,
} from "@/lib/navigation/route-params";
import {
  absoluteUrl,
  gameSitemapCount,
  parseGameSitemapPage,
  sitemapNotFoundResponse,
  sitemapResponse,
  sitemapUnavailableResponse,
  urlSetXml,
} from "@/lib/seo/sitemap";
import {
  loadSitemapGameCount,
  loadSitemapGames,
} from "@/lib/seo/sitemap-reads";

/**
 * One file of the game sitemap, `1.xml` onwards: up to 45,000 stored games at their canonical
 * `/g/<id>-<slug>`, in id order. A name that is not one is a 404, and so is a file past the last,
 * decided from the cached count before any page is read, so a crawler asking for every number
 * neither scans the table nor fills the cache. A marked id is never listed, since only stored
 * games are read.
 */
export async function GET(
  _request: Request,
  { params }: GameSitemapRouteContext
): Promise<Response> {
  await connection();
  const page = parseGameSitemapPage((await params).page);
  if (page === null) {
    return sitemapNotFoundResponse();
  }
  const gameCount = await loadSitemapGameCount();
  if (!gameCount.ok) {
    return sitemapUnavailableResponse();
  }
  if (page > gameSitemapCount(gameCount.value)) {
    return sitemapNotFoundResponse();
  }
  const games = await loadSitemapGames(page);
  if (!games.ok) {
    return sitemapUnavailableResponse();
  }
  if (games.value.length === 0) {
    return sitemapNotFoundResponse();
  }
  const paths = games.value.map((game) =>
    routes.game({ bggId: game.id, name: game.name })
  );

  return sitemapResponse(urlSetXml(paths.map(absoluteUrl)));
}
