import { CollectionNavSkeleton } from "@/components/CollectionNav/CollectionNavSkeleton.component";
import { CollectionPagerSkeleton } from "@/components/CollectionNav/CollectionPagerSkeleton.component";
import type { GameSectionSkeletonProps } from "@/components/GameSection/GameSection.types";
import { GameSectionSkeleton } from "@/components/GameSection/GameSectionSkeleton.component";
import { UnlessGameFailed } from "./UnlessGameFailed.component";

/**
 * The nav's skeleton above the game section's and the pager's below, standing in for all three
 * until all three have streamed: the collection game page's fallback, and the pane the split
 * shows at once for a game opened from the collection until that page arrives. Once the game's
 * request fails, what happened and a retry stand in its place.
 */
export function CollectionGamePageSkeleton({
  pathname,
}: GameSectionSkeletonProps) {
  return (
    <UnlessGameFailed>
      <CollectionNavSkeleton />
      <GameSectionSkeleton pathname={pathname} />
      <CollectionPagerSkeleton />
    </UnlessGameFailed>
  );
}
