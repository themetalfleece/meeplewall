import type { GameCredit } from "../schema/bgg-games.ts";
import type { PackageShape } from "../schema/package-shape.ts";
import type { CollectionShelf } from "../shelves.ts";

/** One game of the seeded library, with where it stands in `seed-user`'s collection. */
export interface LibraryGame {
  id: number;
  name: string;
  /** Null for a game older than its records, such as Go. */
  year: number | null;
  players: readonly [min: number, max: number];
  /** The player counts BGG's voters call best, or none where they agree on nothing. */
  bestAt: readonly number[];
  minutes: readonly [min: number | null, max: number | null];
  weight: number;
  rating: number;
  /** Null where BGG does not rank it, as every expansion. */
  rank: number | null;
  designers: readonly GameCredit[];
  publisher: GameCredit;
  categories: readonly string[];
  /** By id, named in `LIBRARY_MECHANICS`. */
  mechanics: readonly number[];
  /** The box's shorter front edge, its longer one and its thickness. */
  boxMm: readonly [width: number, height: number, depth: number];
  /** The shelves it is on, `wishlist` left to `wishlistPriority`. None is a game only rated. */
  shelves: readonly Exclude<CollectionShelf, "wishlist">[];
  /** The base game it is an expansion of. */
  expands?: number;
  /** A box where left out. */
  shape?: PackageShape;
  /** 1 (must have) to 5 (don't buy this), for a game on the wishlist. */
  wishlistPriority?: 1 | 2 | 3 | 4 | 5;
  /** The owner's own rating out of 10. */
  vote?: number;
  /** How its drawn cover lies, upright where left out, or `none` for a game with no cover. */
  cover?: "landscape" | "none";
}
