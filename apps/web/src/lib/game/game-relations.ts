import type { GameRelation } from "@meeplewall/db/repositories/games";
import type { BggGameLinkKind } from "@meeplewall/db/schema/enums";
import { externalLinks } from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";

/** A game another game links to, whether or not it is stored here. */
export interface RelatedGame {
  bggId: number;
  /** The stored name when the game is stored, else the name BGG wrote on the link. */
  name: string;
  /** Known only for a stored game. */
  year: number | null;
  /** Whether the game has a page here; otherwise it links to BGG. */
  stored: boolean;
}

/** A game's links to other games, grouped as its page lists them, each list by name. */
export interface GameRelations {
  /** The base games an expansion is for. */
  expansionFor: RelatedGame[];
  /** The expansions of a game that are not promos. */
  expansions: RelatedGame[];
  promos: RelatedGame[];
  reimplements: RelatedGame[];
  reimplementedBy: RelatedGame[];
  integratesWith: RelatedGame[];
}

const PROMO = /promo/i;

const nameCollator = new Intl.Collator("en-GB", { sensitivity: "base" });

/**
 * Whether an expansion is a promo. BGG has no reliable promo flag: its `Promotional` family is
 * missing from some promos, while their names say so.
 */
export function isPromo(name: string): boolean {
  return PROMO.test(name);
}

function toRelatedGame({ link, linkedGame }: GameRelation): RelatedGame {
  if (linkedGame === null) {
    return {
      bggId: link.linkedId,
      name: link.linkedName,
      year: null,
      stored: false,
    };
  }

  return {
    bggId: linkedGame.id,
    name: linkedGame.name,
    year: linkedGame.year,
    stored: true,
  };
}

function byName(first: RelatedGame, second: RelatedGame): number {
  return nameCollator.compare(first.name, second.name);
}

function ofKind({
  relations,
  kind,
}: {
  relations: GameRelation[];
  kind: BggGameLinkKind;
}): RelatedGame[] {
  return relations
    .filter((relation) => relation.link.kind === kind)
    .map(toRelatedGame)
    .sort(byName);
}

/** Groups a game's stored links for its page, with promos apart from the other expansions. */
export function groupRelations(relations: GameRelation[]): GameRelations {
  const allExpansions = ofKind({ relations, kind: "has_expansion" });

  return {
    expansionFor: ofKind({ relations, kind: "expansion_for" }),
    expansions: allExpansions.filter((game) => !isPromo(game.name)),
    promos: allExpansions.filter((game) => isPromo(game.name)),
    reimplements: ofKind({ relations, kind: "reimplements" }),
    reimplementedBy: ofKind({ relations, kind: "reimplemented_by" }),
    integratesWith: ofKind({ relations, kind: "integrates_with" }),
  };
}

/** Where a related game links: its page here when it is stored, else its page on BGG. */
export function relatedGameHref(game: RelatedGame): string {
  if (game.stored) {
    return routes.game({ bggId: game.bggId, name: game.name });
  }

  return externalLinks.bggGame(game.bggId);
}
