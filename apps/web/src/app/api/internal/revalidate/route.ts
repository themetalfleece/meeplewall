import { revalidateTag } from "next/cache";
import { z } from "zod";
import { internalRevalidateSecret } from "@/lib/config/env";
import { hasBearerSecret } from "@/lib/security/bearer";
import { gameCacheTag, SITEMAP_CACHE_TAG } from "@/lib/server/cache-tags";
import { jsonError, NO_STORE_HEADERS } from "@/lib/server/responses";

const revalidateBodySchema = z.object({
  bggGameId: z.number().int().positive(),
});

async function readBody(request: Request): Promise<unknown> {
  try {
    const body: unknown = await request.json();
    return body;
  } catch {
    return undefined;
  }
}

/**
 * Called by the sync worker once it stores games and by the image processor once a game's image
 * is stored, with the shared secret as a bearer token. Expires the game's cached reads, and the
 * relations of every game that links to it, so both game routes pick up the new cover, and a link
 * to the game now stored, on their next request. A cached collection needs
 * nothing: its key changes with its rows (`src/lib/collection/collections.ts`). The sitemap's reads are marked stale too: its next request is served the copy it had
 * while they are read again, so a sync storing thousands of games never makes a crawler wait.
 */
export async function POST(request: Request): Promise<Response> {
  const authorized = hasBearerSecret({
    authorization: request.headers.get("authorization"),
    secret: internalRevalidateSecret(),
  });
  if (!authorized) {
    return jsonError({ message: "Unauthorized", status: 401 });
  }

  const body = revalidateBodySchema.safeParse(await readBody(request));
  if (!body.success) {
    return jsonError({
      message: 'Expected { "bggGameId": <positive integer> }',
      status: 400,
    });
  }

  revalidateTag(gameCacheTag(body.data.bggGameId), { expire: 0 });
  revalidateTag(SITEMAP_CACHE_TAG, "max");

  return Response.json({ revalidated: true }, { headers: NO_STORE_HEADERS });
}
