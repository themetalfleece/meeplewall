"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { parseUsername, routes } from "@/lib/navigation/route-params";

/** The way back from a game the pane cannot show to the collection, in the state it was in. */
export function BackToCollectionLink() {
  const { uId } = useParams<{ uId: string }>();
  const search = useSearchParams().toString();
  const username = parseUsername(uId);
  if (username === null) {
    return null;
  }

  return (
    <Link
      href={`${routes.collection(username)}${search === "" ? "" : `?${search}`}`}
    >
      Back to {username}&rsquo;s collection
    </Link>
  );
}
