import { notFound } from "next/navigation";
import { connection } from "next/server";
import { gameTitleId } from "@/components/CollectionSplit/CollectionSplit.data";
import { GameArrival } from "@/components/CollectionSplit/GameArrival.component";
import { GameDetail } from "@/components/GameDetail/GameDetail.component";
import { GameJsonLd } from "@/components/GameJsonLd/GameJsonLd.component";
import { parseCollectionQuery } from "@/lib/collection/collection-state";
import {
  loadCollectionExpansion,
  loadCollectionGame,
  loadCollectionTagIds,
  loadOwnerExpansions,
} from "@/lib/collection/collections";
import { loadGame, loadGameRelations } from "@/lib/game/games";
import {
  parseGameId,
  parseUsername,
  searchParamsOf,
} from "@/lib/navigation/route-params";
import {
  cardShelfOf,
  collectionLinkQuery,
  ownedBaseGameIds,
} from "./GameSection.data";
import type { CollectionGameSectionProps } from "./GameSection.types";

/**
 * A stored game as seen from a user's collection in the state its address names: the shared
 * cached reads of the game, plus the owner's expansions of it on the chosen shelves, the shelves
 * it sits on (which colour its title card as the views do) and, for an expansion, which of its
 * base games the owner has, and the tags the collection can be filtered by, read per request since a sync in another process changes them. A game
 * the stored collection does not hold never reaches it: `proxy.ts` sends it to its own page. It
 * shows in the collection's pane, which its title names and which it resets as it arrives, with
 * the game's schema.org data, whose address is the game's own canonical one.
 */
export async function CollectionGameSection({
  params,
  searchParams,
}: CollectionGameSectionProps) {
  const [{ uId, gId }, query] = await Promise.all([params, searchParams]);
  const username = parseUsername(uId);
  const bggId = parseGameId(gId);
  if (username === null || bggId === null) {
    notFound();
  }
  await connection();

  const state = parseCollectionQuery(searchParamsOf(query));
  const [
    game,
    relations,
    ownerExpansions,
    collectionExpansion,
    collectionGame,
    tagIds,
  ] = await Promise.all([
    loadGame({ bggId }),
    loadGameRelations({ bggId }),
    loadOwnerExpansions({ username, baseGameId: bggId, query: state }),
    loadCollectionExpansion({ username, bggId }),
    loadCollectionGame({ username, bggId, query: state }),
    loadCollectionTagIds({ username }),
  ]);
  if (game === null) {
    notFound();
  }

  return (
    <>
      <GameDetail
        game={game}
        relations={relations}
        expansions={{
          source: "owner",
          username,
          query: collectionLinkQuery({ game: collectionGame, opened: state }),
          items: ownerExpansions,
          baseGameIds: ownedBaseGameIds(collectionExpansion),
          tagIds,
        }}
        cardShelf={cardShelfOf({
          game: collectionGame,
          expansion: collectionExpansion,
          opened: state,
        })}
        titleId={gameTitleId(bggId)}
      />
      <GameArrival bggId={bggId} />
      <GameJsonLd game={game} />
    </>
  );
}
