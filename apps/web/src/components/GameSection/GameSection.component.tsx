import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { GameDetail } from "@/components/GameDetail/GameDetail.component";
import { GameArrival } from "@/components/GameFetch/GameArrival.component";
import { GameFetch } from "@/components/GameFetch/GameFetch.component";
import { GameJsonLd } from "@/components/GameJsonLd/GameJsonLd.component";
import { gameReadStateOf } from "@/lib/game/game-read-header";
import type { GameRelations } from "@/lib/game/game-relations";
import { type GameView, loadGame, loadGameRelations } from "@/lib/game/games";
import { isMarkedAfterFailedRead } from "@/lib/game/marked-game";
import { parseGameId } from "@/lib/navigation/route-params";
import { withinReadGrace } from "@/lib/server/read-grace";
import type { GameSectionProps } from "./GameSection.types";

/**
 * A stored game from the cached reads, with every expansion BGG names for it, or the waiting
 * page that fetches a game not stored here (`GameFetch`). A stored game renders with
 * `GameArrival`, which moves focus to its title when the waiting page has just shown it, and its
 * schema.org data (`GameJsonLd`), which the waiting page has none of. The game is read only when
 * the proxy found it stored or could not tell, and when it could not tell, its relations only
 * once the game is found, so a game not stored here caches no miss. After a database that did not
 * answer the proxy, the page waits a moment for a cached copy and no longer (`withinReadGrace`).
 * An id the proxy would have answered 404 had its read not failed (`isMarkedAfterFailedRead`) gets
 * the not-found page, with its `noindex` but a 200, since the shell has gone out by then.
 */
export async function GameSection({ params }: GameSectionProps) {
  const bggId = parseGameId((await params).gId);
  if (bggId === null) {
    notFound();
  }

  const gameRead = gameReadStateOf(await headers());
  if (gameRead === "missing") {
    return <GameFetch bggId={bggId} />;
  }
  // A game the proxy found stored has relations to cache, so both reads run together; after a
  // failed proxy read the relations wait for the game, so a miss caches no empty relations.
  const [game, relations] =
    gameRead === "stored"
      ? await Promise.all([loadGame({ bggId }), loadGameRelations({ bggId })])
      : await withinReadGrace({
          gameRead,
          read: () => readGameThenRelations(bggId),
        });
  if (game === null || relations === null) {
    if (await isMarkedAfterFailedRead({ bggId, gameRead })) {
      notFound();
    }

    return <GameFetch bggId={bggId} />;
  }

  return (
    <>
      <GameDetail
        game={game}
        relations={relations}
        expansions={{ source: "bgg" }}
        cardShelf={null}
      />
      <GameArrival bggId={bggId} />
      <GameJsonLd game={game} />
    </>
  );
}

/** The game, then its relations only when the game is stored; null relations for no game. */
async function readGameThenRelations(
  bggId: number
): Promise<[GameView | null, GameRelations | null]> {
  const game = await loadGame({ bggId });
  if (game === null) {
    return [null, null];
  }

  return [game, await loadGameRelations({ bggId })];
}
