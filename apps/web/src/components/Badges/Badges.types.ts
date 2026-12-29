import type { CollectionBadge } from "@/lib/collection/collection-badges";

export interface BadgesProps {
  badges: CollectionBadge[];
  /** `small` for a badge row inside a list entry; the default is the size of the collection nav. */
  size?: "small";
}
