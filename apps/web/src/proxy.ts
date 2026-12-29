import { type NextRequest, NextResponse } from "next/server";
import {
  GAME_READ_HEADER,
  type GameReadState,
} from "@/lib/game/game-read-header";
import {
  canonicalGamePath,
  checkGamePath,
  type GamePathCheck,
  parseGamePath,
} from "@/lib/game/game-redirect";
import { isHtmlLimitedBot } from "@/lib/seo/html-limited-bots";
import { NOT_FOUND_PATH } from "@/lib/server/not-found-rewrite";
import { unavailableResponse } from "@/lib/server/unavailable-page";
import { checkUserPath } from "@/lib/sync/unknown-users";
import { storedSpellingPath } from "@/lib/sync/username-spelling";

/** What the proxy answers, before the failure policy of the route is applied. */
type ProxyAnswer =
  | { kind: "page"; gameRead: GameReadState | null }
  | { kind: "not_found" }
  | { kind: "uncollected"; pathname: string }
  | { kind: "canonical"; pathname: string; isSpellingFixed: boolean }
  | { kind: "read_failed"; isTimeout: boolean };

/** The game check of a path that names no game: nothing read, nothing to decide. */
type NoGame = { kind: "no_game" };

const NO_GAME: NoGame = { kind: "no_game" };

/** A game check that lets the page render. */
type PageGameCheck =
  Extract<GamePathCheck, { kind: "stored" | "missing" }> | NoGame;

/**
 * Decides the status of a collection or game request before the page renders, since once its
 * shell has streamed the status can no longer be a 404 or a redirect. In order:
 *
 * 1. 404 for a malformed game id, on both game routes, or a malformed username, before any read,
 *    so the page never renders a not-found after its shell under the address as typed.
 * 2. 404 for the collection, or a game in it, of a username BGG did not know within the hour, or
 *    one removed on request.
 * 3. 307 to the game's own page for a game the collection cannot show: any game under a username
 *    with no stored user, or in a collection stored to the end that lacks it, and a game not
 *    stored here in a collection not stored to the end.
 * 4. 404 for a game id BGG has no board game under, by its fresh mark.
 * 5. One redirect to the canonical form, keeping the query: a username spelt in another case than
 *    the stored one, a missing or stale slug, or both. A slug fix alone is permanent (308); a
 *    spelling fix is temporary (307), alone or with the slug's, since the stored spelling changes
 *    when a collection is deleted and stored again in another case.
 *
 * Anything else reaches the page, a game not stored here included, which the page waits for.
 * The game's read reaches it in the `GAME_READ_HEADER` request header, set or removed on every
 * request, so a client cannot send its own.
 *
 * A read that fails answers 503 on a collection's address, which cannot render without the
 * database, and lets a game's own page through as `unread`, so the page reads the game itself
 * and can serve its cached copy, or show the not-found page for an id marked as no board game, or
 * as `unanswered` after a read that ran out one of the database's bounds, so the page does not wait
 * a second one out. A crawler Next renders the whole document for
 * (`isHtmlLimitedBot`) gets the 503 on a game's own page too: a failure there reaches it as
 * Next's empty error document, with no text for a crawler that runs no script. The one exception
 * is a game the collection cannot show whose name cannot be read: it still gets the 307, by its
 * bare id.
 */
export async function proxy(request: NextRequest): Promise<Response> {
  const { pathname } = request.nextUrl;
  const answer = await answerFor(pathname);

  if (answer.kind === "page") {
    return passThrough({ request, gameRead: answer.gameRead });
  }
  if (answer.kind === "not_found") {
    const notFound = request.nextUrl.clone();
    notFound.pathname = NOT_FOUND_PATH;
    notFound.search = "";
    return NextResponse.rewrite(notFound, {
      request: { headers: requestHeaders({ request, gameRead: null }) },
    });
  }
  if (answer.kind === "uncollected") {
    const location = request.nextUrl.clone();
    location.pathname = answer.pathname;
    location.search = "";
    return NextResponse.redirect(location, 307);
  }
  if (answer.kind === "canonical") {
    const location = request.nextUrl.clone();
    location.pathname = answer.pathname;
    return NextResponse.redirect(location, answer.isSpellingFixed ? 307 : 308);
  }
  if (answer.kind === "read_failed") {
    const isPageWithoutDatabase =
      pathname.startsWith("/u/") ||
      isHtmlLimitedBot(request.headers.get("user-agent"));
    return isPageWithoutDatabase
      ? unavailableResponse()
      : passThrough({
          request,
          gameRead: answer.isTimeout ? "unanswered" : "unread",
        });
  }

  const unknownAnswer: never = answer;
  throw new Error(`Unknown proxy answer: ${JSON.stringify(unknownAnswer)}`);
}

/** The request's headers with the game's read set to `gameRead`, or removed for null. */
function requestHeaders({
  request,
  gameRead,
}: {
  request: NextRequest;
  gameRead: GameReadState | null;
}): Headers {
  const headers = new Headers(request.headers);
  headers.delete(GAME_READ_HEADER);
  if (gameRead !== null) {
    headers.set(GAME_READ_HEADER, gameRead);
  }

  return headers;
}

function passThrough({
  request,
  gameRead,
}: {
  request: NextRequest;
  gameRead: GameReadState | null;
}): Response {
  return NextResponse.next({
    request: { headers: requestHeaders({ request, gameRead }) },
  });
}

async function answerFor(pathname: string): Promise<ProxyAnswer> {
  const gamePath = parseGamePath(pathname);
  if (gamePath.kind === "malformed") {
    return { kind: "not_found" };
  }

  const user = await checkUserPath(pathname);
  if (user.kind === "failed") {
    return { kind: "read_failed", isTimeout: false };
  }
  if (user.kind === "malformed" || user.kind === "unavailable") {
    return { kind: "not_found" };
  }

  // Neither read needs the other's answer, so they run together; the game's answer takes
  // precedence, so a redirect off the collection or a 404 holds whatever the spelling read found.
  const [game, spelling] = await Promise.all([
    gamePath.kind === "game" ? checkGamePath(gamePath) : NO_GAME,
    storedSpellingPath(pathname),
  ]);
  if (game.kind === "failed") {
    return { kind: "read_failed", isTimeout: game.isTimeout };
  }
  if (game.kind === "uncollected") {
    return { kind: "uncollected", pathname: game.pathname };
  }
  if (game.kind === "not_found") {
    return { kind: "not_found" };
  }

  if (spelling.kind === "failed") {
    return { kind: "read_failed", isTimeout: false };
  }
  const spelled = spelling.kind === "respelled" ? spelling.pathname : pathname;
  const isSpellingFixed = spelling.kind === "respelled";
  const slugged =
    game.kind === "stored"
      ? canonicalGamePath({ pathname: spelled, name: game.name })
      : null;
  if (slugged !== null) {
    return { kind: "canonical", pathname: slugged, isSpellingFixed };
  }
  if (isSpellingFixed) {
    return { kind: "canonical", pathname: spelled, isSpellingFixed };
  }

  return { kind: "page", gameRead: gameReadOf(game) };
}

/** What the page is told of the game it shows, or null for a page that shows none. */
function gameReadOf(game: PageGameCheck): GameReadState | null {
  if (game.kind === "stored") {
    return "stored";
  }
  if (game.kind === "missing") {
    return "missing";
  }
  if (game.kind === "no_game") {
    return null;
  }

  const unknownGame: never = game;
  throw new Error(`Unknown game check: ${JSON.stringify(unknownGame)}`);
}

export const config = {
  matcher: ["/g/:gId", "/u/:uId", "/u/:uId/g/:gId"],
};
