import type { Metadata } from "next";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  type CollectionQuery,
  hasSearchOrFilter,
} from "@/lib/collection/collection-state";
import { logError } from "@/lib/errors/logger";
import { parseGameId, routes } from "@/lib/navigation/route-params";
import { pageMetadata } from "@/lib/next/metadata";
import { withinReadGrace } from "@/lib/server/read-grace";
import { flattenDescription } from "./description";
import type { GameReadState } from "./game-read-header";
import { type GameView, loadGame } from "./games";
import { isMarkedAfterFailedRead } from "./marked-game";

const DESCRIPTION_LENGTH = 200;

function summarise({
  description,
  fallback,
}: {
  description: string | null;
  fallback: string;
}): string {
  const text = description === null ? "" : flattenDescription(description);
  if (text === "") {
    return fallback;
  }

  return text.length > DESCRIPTION_LENGTH
    ? `${text.slice(0, DESCRIPTION_LENGTH - 1).trimEnd()}…`
    : text;
}

/**
 * A game the page cannot show. It sets no `robots`: the page answers with `notFound()`, and Next
 * adds a `noindex` tag of its own to every not-found answer, so one here would be a second.
 */
function notFoundMetadata(): Metadata {
  return { title: "Game not found" };
}

/**
 * A game whose read failed. A crawler Next renders the whole document for waits for this
 * metadata before the page's shell, so a throw here would leave it Next's empty error document;
 * the site's own metadata, `noindex`, lets the page render its error page instead.
 */
function unreadableMetadata(): Metadata {
  return { robots: { index: false } };
}

/**
 * The stored game, null when there is none, or `failed` when the read failed and was logged,
 * within the time the proxy's own read leaves it (`withinReadGrace`).
 */
async function readGame({
  bggId,
  gameRead,
}: {
  bggId: number;
  gameRead: GameReadState;
}): Promise<GameView | null | "failed"> {
  try {
    return await withinReadGrace({
      gameRead,
      read: () => loadGame({ bggId }),
    });
  } catch (error) {
    unstable_rethrow(error);
    // The log line takes the time, which Next refuses while it prerenders the page unless the
    // read is marked as request-time first.
    await io();
    logError({
      message: "Reading a game for its page's metadata failed",
      error,
      fields: { bggId },
    });

    return "failed";
  }
}

/**
 * A game page waiting for its fetch from BGG: `noindex` in its one robots directive, which a
 * later crawl drops once the game is stored, no canonical address, and no social image, the
 * layout's and the route's own image file included, since there is no game to draw yet.
 */
function waitingMetadata(): Metadata {
  const title = "Fetching a game";

  return {
    title,
    robots: { index: false },
    openGraph: { title, type: "website", images: [] },
    twitter: { images: [] },
  };
}

/**
 * Metadata for a game's own page, from what the proxy read of the game (`gameRead`): a game not
 * stored here gets the waiting page's metadata without a read, and so does a game the page's own
 * read cannot find. The canonical URL is `/g/[gId]` with the game's current slug.
 * An id the page answers with the not-found page after a failed proxy read
 * (`isMarkedAfterFailedRead`) gets the not-found metadata.
 */
export async function gameMetadata({
  segment,
  gameRead,
}: {
  segment: string;
  gameRead: GameReadState;
}): Promise<Metadata> {
  const bggId = parseGameId(segment);
  if (bggId === null) {
    return notFoundMetadata();
  }
  if (gameRead === "missing") {
    return waitingMetadata();
  }

  const metadata = await storedGameMetadata({
    bggId,
    username: null,
    gameRead,
  });
  if (metadata !== null) {
    return metadata;
  }
  if (await isMarkedAfterFailedRead({ bggId, gameRead })) {
    return notFoundMetadata();
  }

  return waitingMetadata();
}

/**
 * The metadata of the stored game `bggId`, or null when there is none, or the
 * `unreadableMetadata` when its read failed. Both game routes point their canonical URL at
 * `/g/[gId]`, since a game is the same page whichever collection it is viewed from.
 */
async function storedGameMetadata({
  bggId,
  username,
  gameRead,
}: {
  bggId: number;
  username: string | null;
  gameRead: GameReadState;
}): Promise<Metadata | null> {
  const game = await readGame({ bggId, gameRead });
  if (game === null) {
    return null;
  }
  if (game === "failed") {
    return unreadableMetadata();
  }

  const title =
    username === null ? game.name : `${game.name} in ${username}'s collection`;

  return pageMetadata({
    title,
    description: summarise({
      description: game.description,
      fallback: `${game.name} on BoardGameGeek, as a 3D box.`,
    }),
    canonical: routes.game({ bggId, name: game.name }),
  });
}

/**
 * Metadata for a game open beside a collection in the state `query`: the game's, `noindex` where
 * a search or a filter narrows the collection, as the collection's own page is. The proxy lets
 * such a request through only once its own read found the game stored. A game the page cannot show gets the not-found metadata alone, since Next's not-found tag is its `noindex`.
 */
export async function collectionGameMetadata({
  segment,
  username,
  query,
}: {
  segment: string;
  username: string | null;
  query: CollectionQuery;
}): Promise<Metadata> {
  const bggId = parseGameId(segment);
  const metadata =
    bggId === null
      ? null
      : await storedGameMetadata({ bggId, username, gameRead: "stored" });
  if (metadata === null) {
    return notFoundMetadata();
  }
  if (!hasSearchOrFilter(query)) {
    return metadata;
  }

  return { ...metadata, robots: { index: false } };
}
