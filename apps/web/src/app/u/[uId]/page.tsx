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
import styles from "./layout.module.css";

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

/**
 * The collection alone: the layout draws it, and no game is open beside it. The router opens a page
 * at its top only where the page itself draws something to scroll to, so this draws an unseen mark
 * there. Without it a collection opened as far down as the page its link was on.
 */
export default function CollectionPage() {
  return (
    <>
      <span className={styles.pageTop} aria-hidden="true" />
      <Suspense fallback={null}>
        <RequestTimeMarker />
      </Suspense>
    </>
  );
}
