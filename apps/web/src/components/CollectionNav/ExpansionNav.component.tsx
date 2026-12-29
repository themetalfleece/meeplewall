import { Badges } from "@/components/Badges/Badges.component";
import { collectionQueryString } from "@/lib/collection/collection-state";
import { loadCollectionExpansion } from "@/lib/collection/collections";
import { BackLink } from "./BackLink.component";
import { expansionBackLinks } from "./CollectionNav.data";
import styles from "./CollectionNav.module.css";
import type { ExpansionNavProps } from "./CollectionNav.types";

/**
 * The collection nav of a game that is not a base game in the collection: for one of the
 * owner's expansions, links back to its base games and the owner's flags, with no previous or
 * next game; otherwise a link back to the collection.
 */
export async function ExpansionNav({
  username,
  bggId,
  query,
}: ExpansionNavProps) {
  const expansion = await loadCollectionExpansion({ username, bggId });
  const owner = expansion === null ? username : expansion.displayName;
  const backLinks = expansionBackLinks({ username, expansion, query });

  return (
    <nav
      className={styles.nav}
      aria-label={`${owner}'s collection`}
      // `LINKED_STATE_ATTRIBUTE`, which following the pane's links reads.
      data-linked-state={collectionQueryString(query)}
    >
      {backLinks.map((backLink) => (
        <BackLink
          key={backLink.href}
          label={backLink.label}
          href={backLink.href}
        />
      ))}
      <div className={styles.badgeSlot}>
        {expansion !== null && <Badges badges={expansion.badges} />}
      </div>
    </nav>
  );
}
