import type { CollectionQuery } from "@/lib/collection/collection-state";
import type {
  CollectionGame,
  NeighbourGame,
} from "@/lib/collection/collections";
import type { RouteSearchParams } from "@/lib/navigation/route-params";

export interface CollectionNavProps extends RouteSearchParams {
  /** The still-encoded `[uId]` and `[gId]` segments. */
  params: Promise<{ uId: string; gId: string }>;
}

/** The game a collection game page names, as the nav and the pager read it. */
export interface CollectionNavEntry {
  username: string;
  bggId: number;
  /** The collection's state as the address names it. */
  state: CollectionQuery;
  /** The game's place in the collection, or null when it is not a base game there. */
  entry: CollectionGame | null;
}

export interface BackLinkProps {
  /** What the link reads after its arrow, such as "Back to CATAN". */
  label: string;
  href: string;
}

export interface NeighbourLinkProps {
  username: string;
  /** The collection's state, which the neighbour's link carries. */
  query: CollectionQuery;
  neighbour: NeighbourGame;
  side: "previous" | "next";
}

export interface ExpansionNavProps {
  username: string;
  bggId: number;
  /** The collection's state, which the links back keep. */
  query: CollectionQuery;
}
