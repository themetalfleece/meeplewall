import type { CollectionSummary } from "@/lib/collection/collections";
import { type CountedNoun, formatCounted } from "@/lib/display/format";

const BOARD_GAMES: CountedNoun = { one: "board game", other: "board games" };

/** The words on a collection's social image. */
export function collectionOgText({
  summary,
  username,
}: {
  summary: CollectionSummary | null;
  username: string | null;
}): { title: string; subtitle: string | null } {
  if (summary !== null) {
    const count = formatCounted({
      count: summary.itemCount,
      noun: BOARD_GAMES,
    });
    return { title: `${summary.displayName}'s collection`, subtitle: count };
  }
  if (username !== null) {
    return { title: `${username}'s collection`, subtitle: null };
  }

  return { title: "Collection not found", subtitle: null };
}
