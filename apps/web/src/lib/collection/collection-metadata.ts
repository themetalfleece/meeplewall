import type { Metadata } from "next";
import { connection } from "next/server";
import { routes } from "@/lib/navigation/route-params";
import { pageMetadata } from "@/lib/next/metadata";
import type { CollectionQuery } from "./collection-state";
import { loadCollectionIndexable } from "./collections";

/**
 * Metadata for a collection page in the state `query`. Every state points its canonical URL at
 * the bare collection, and a search, a filter or a collection with nothing on its shelves is
 * `noindex` (`isCollectionIndexable`).
 */
export async function collectionMetadata({
  username,
  query,
}: {
  username: string;
  query: CollectionQuery;
}): Promise<Metadata> {
  await connection();
  const indexable = await loadCollectionIndexable({ username, query });
  const metadata = pageMetadata({
    title: `${username}'s collection`,
    description: `${username}'s board game collection from BoardGameGeek.`,
    canonical: routes.collection(username),
  });

  // Set only when needed: an explicit `robots: undefined` would drop the layout's own.
  if (indexable) {
    return metadata;
  }
  return { ...metadata, robots: { index: false } };
}
