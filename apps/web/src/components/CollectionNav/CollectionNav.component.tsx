import { Badges } from "@/components/Badges/Badges.component";
import { collectionQueryString } from "@/lib/collection/collection-state";
import { routes } from "@/lib/navigation/route-params";
import { BackLink } from "./BackLink.component";
import {
  collectionBackLabel,
  loadCollectionNavEntry,
} from "./CollectionNav.data";
import styles from "./CollectionNav.module.css";
import type { CollectionNavProps } from "./CollectionNav.types";
import { ExpansionNav } from "./ExpansionNav.component";

/**
 * The way back to the user's collection and the user's own flags, above the game. Every link
 * carries the collection's state. An expansion links back to its base games instead. The game's
 * place in the order comes after the game, in `CollectionPager`. Read per request, since the
 * collection changes with every sync.
 */
export async function CollectionNav({
  params,
  searchParams,
}: CollectionNavProps) {
  const { username, bggId, state, entry } = await loadCollectionNavEntry({
    params,
    searchParams,
  });
  if (entry === null) {
    return <ExpansionNav username={username} bggId={bggId} query={state} />;
  }

  const { displayName } = entry;

  return (
    <nav
      className={styles.nav}
      aria-label={`${displayName}'s collection`}
      // `LINKED_STATE_ATTRIBUTE`, which following the pane's links reads.
      data-linked-state={collectionQueryString(state)}
    >
      <BackLink
        label={collectionBackLabel(displayName)}
        href={routes.collectionState({
          username: displayName,
          query: entry.query,
        })}
      />
      <div className={styles.badgeSlot}>
        <Badges badges={entry.badges} />
      </div>
    </nav>
  );
}
