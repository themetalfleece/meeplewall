"use client";

import { useParams } from "next/navigation";
import { parseUsername } from "@/lib/navigation/route-params";

/**
 * The collection's title as the skeleton holds it: the real words, from the address, so it wraps
 * where the real heading will. The address's spelling stands in for BGG's, the same length. It
 * suspends while the route's params are not known, as in the prerendered shell.
 */
export function SkeletonTitle() {
  const { uId } = useParams<{ uId: string }>();
  const username = parseUsername(uId);
  if (username === null) {
    return null;
  }

  return <>{username}&rsquo;s collection</>;
}
