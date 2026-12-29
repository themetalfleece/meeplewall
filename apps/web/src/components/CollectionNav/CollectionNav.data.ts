import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  type CollectionQuery,
  parseCollectionQuery,
} from "@/lib/collection/collection-state";
import {
  type CollectionExpansion,
  type CollectionGame,
  loadCollectionGame,
} from "@/lib/collection/collections";
import { MAIN_SHELF, shelfLabel } from "@/lib/collection/shelves";
import { formatCount } from "@/lib/display/format";
import {
  parseGameId,
  parseUsername,
  routes,
  searchParamsOf,
} from "@/lib/navigation/route-params";
import type {
  BackLinkProps,
  CollectionNavEntry,
  CollectionNavProps,
} from "./CollectionNav.types";

const SHELF_LIST = new Intl.ListFormat("en", {
  style: "long",
  type: "conjunction",
});

/**
 * The game's place in the order it was opened in: `3 of 40` on the main wall alone, `3 of 12 in
 * Wishlist` or `3 of 52 in Owned and Wishlist` on any other set of shelves, and `3 of 60 in the whole
 * collection` with none chosen.
 */
export function describePosition(
  entry: Pick<CollectionGame, "position" | "itemCount"> & {
    query: Pick<CollectionQuery, "shelves">;
  }
): string {
  const position = `${formatCount(entry.position)} of ${formatCount(entry.itemCount)}`;
  const { shelves } = entry.query;
  if (shelves.length === 1 && shelves[0] === MAIN_SHELF) {
    return position;
  }

  if (shelves.length === 0) {
    return `${position} in the whole collection`;
  }

  return `${position} in ${SHELF_LIST.format(shelves.map(shelfLabel))}`;
}

/** What the link back to a collection reads. */
export function collectionBackLabel(owner: string): string {
  return `Back to ${owner}’s collection`;
}

/**
 * Where an expansion opened from a collection links back to: each of its base games the owner
 * has, within the collection in the state `query`, or the collection in that state when the
 * owner has none of them or the expansion is not in the collection.
 */
export function expansionBackLinks({
  username,
  expansion,
  query,
}: {
  username: string;
  expansion: Pick<CollectionExpansion, "displayName" | "baseGames"> | null;
  query: CollectionQuery;
}): BackLinkProps[] {
  if (expansion === null || expansion.baseGames.length === 0) {
    const owner = expansion === null ? username : expansion.displayName;
    return [
      {
        label: collectionBackLabel(owner),
        href: routes.collectionState({ username: owner, query }),
      },
    ];
  }

  return expansion.baseGames.map((baseGame) => ({
    label: `Back to ${baseGame.name}`,
    href: routes.collectionGame({
      username: expansion.displayName,
      query,
      bggId: baseGame.bggId,
      name: baseGame.name,
    }),
  }));
}

/**
 * Reads the game the route names in the user's collection, in the state the address names, for
 * the nav above the game and the pager below it. Both read it, and the stored collection behind
 * it is read once per request. Not found when a segment does not parse.
 */
export async function loadCollectionNavEntry({
  params,
  searchParams,
}: CollectionNavProps): Promise<CollectionNavEntry> {
  const [{ uId, gId }, query] = await Promise.all([params, searchParams]);
  const username = parseUsername(uId);
  const bggId = parseGameId(gId);
  if (username === null || bggId === null) {
    notFound();
  }
  await connection();

  const state = parseCollectionQuery(searchParamsOf(query));
  const entry = await loadCollectionGame({ username, bggId, query: state });

  return { username, bggId, state, entry };
}
