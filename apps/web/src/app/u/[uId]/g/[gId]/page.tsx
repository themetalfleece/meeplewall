import { Suspense } from "react";
import type { Metadata } from "next";
import { CollectionNav } from "@/components/CollectionNav/CollectionNav.component";
import { CollectionPager } from "@/components/CollectionNav/CollectionPager.component";
import { CollectionGamePageSkeleton } from "@/components/CollectionSplit/CollectionGamePageSkeleton.component";
import { GamePane } from "@/components/CollectionSplit/GamePane.component";
import { GameRegion } from "@/components/CollectionSplit/GameRegion.component";
import { CollectionGameSection } from "@/components/GameSection/CollectionGameSection.component";
import { parseCollectionQuery } from "@/lib/collection/collection-state";
import { collectionGameMetadata } from "@/lib/game/game-metadata";
import {
  parseUsername,
  type RouteSearchParams,
  searchParamsOf,
  type UserGameRouteProps,
} from "@/lib/navigation/route-params";

export async function generateMetadata({
  params,
  searchParams,
}: UserGameRouteProps & RouteSearchParams): Promise<Metadata> {
  const { uId, gId } = await params;

  return collectionGameMetadata({
    segment: gId,
    username: parseUsername(uId),
    query: parseCollectionQuery(searchParamsOf(await searchParams)),
  });
}

/**
 * A game in one user's collection, in the pane beside the collection the layout keeps (below
 * 1200 px, a sheet over it). The game is the shared cached read of `/g/[gId]` with the
 * owner's expansions read per request; the nav above it (the way back and the badges) and the
 * pager after it (the place in the order and the previous and next games) are read per request
 * beside it. All three stream under one boundary with one skeleton, so the box never shows
 * before the nav above it has settled its height. The nav's skeleton holds the back line and
 * one badge row, which every nav fills, except an expansion with several base games (one back
 * link each) and badges that wrap at phone width. The pager, whose shape varies with the
 * game's neighbours, sits below everything it could move.
 */
export default function CollectionGamePage({
  params,
  searchParams,
}: UserGameRouteProps & RouteSearchParams) {
  return (
    <GamePane>
      <Suspense fallback={<CollectionGamePageSkeleton />}>
        <GameRegion>
          <CollectionNav params={params} searchParams={searchParams} />
          <CollectionGameSection params={params} searchParams={searchParams} />
          <CollectionPager params={params} searchParams={searchParams} />
        </GameRegion>
      </Suspense>
    </GamePane>
  );
}
