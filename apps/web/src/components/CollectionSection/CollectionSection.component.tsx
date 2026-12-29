import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CollectionBrowser } from "@/components/CollectionBrowser/CollectionBrowser.component";
import { SyncWatcher } from "@/components/SyncWatcher/SyncWatcher.component";
import { loadCollectionPage } from "@/lib/collection/collections";
import { parseUsername } from "@/lib/navigation/route-params";
import type { CollectionSectionProps } from "./CollectionSection.types";

/**
 * A user's collection as it stands on this request, sent to the browser whole, where
 * the rail narrows and orders it in the state the address names (`CollectionBrowser` reads it, so
 * the layout that holds this needs no query and the request render still paints that state). A
 * missing or day-old collection starts a sync and shows the skeleton or the stale games while the
 * browser waits for the rest.
 */
export async function CollectionSection({ params }: CollectionSectionProps) {
  const { uId } = await params;
  const username = parseUsername(uId);
  if (username === null) {
    notFound();
  }
  await connection();

  const page = await loadCollectionPage({ username });
  // Usually answered as a 404 by `proxy` already; this covers a name marked since it checked.
  if (page === null) {
    notFound();
  }

  return (
    <CollectionBrowser
      username={page.displayName}
      shelves={page.shelves}
      items={page.items}
      tags={page.tags}
    >
      <SyncWatcher
        username={username}
        initialStatus={page.sync}
        fetchedAt={page.fetchedAt}
        needsSync={page.needsSync}
        gameCount={page.items?.length ?? 0}
      />
    </CollectionBrowser>
  );
}
