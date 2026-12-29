import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { collectionMetadata } from "@/lib/collection/collection-metadata";
import { parseCollectionQuery } from "@/lib/collection/collection-state";
import {
  parseUsername,
  type RouteSearchParams,
  searchParamsOf,
  type UserRouteProps,
} from "@/lib/navigation/route-params";

export async function generateMetadata({
  params,
  searchParams,
}: UserRouteProps & RouteSearchParams): Promise<Metadata> {
  const username = parseUsername((await params).uId);
  // No `robots`: the layout answers it with `notFound()`, whose own tag is the `noindex`.
  if (username === null) {
    return { title: "Collection not found" };
  }

  return collectionMetadata({
    username,
    query: parseCollectionQuery(searchParamsOf(await searchParams)),
  });
}

/**
 * Renders nothing, at request time: the metadata reads the stored collection on every request, so
 * the page says it has request-time content, as the router asks of a page whose metadata does.
 */
async function RequestTimeMarker() {
  await connection();

  return null;
}

/** The collection alone: the layout draws it, and no game is open beside it. */
export default function CollectionPage() {
  return (
    <Suspense fallback={null}>
      <RequestTimeMarker />
    </Suspense>
  );
}
