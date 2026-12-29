import type { GameRelation } from "@meeplewall/db/repositories/games";
import type { BggGameLinkKind } from "@meeplewall/db/schema/enums";
import { describe, expect, it } from "vitest";
import {
  groupRelations,
  isPromo,
  type RelatedGame,
  relatedGameHref,
} from "./game-relations";

function relation({
  linkedId,
  linkedName,
  kind,
  stored = null,
}: {
  linkedId: number;
  linkedName: string;
  kind: BggGameLinkKind;
  stored?: { name: string; year: number | null } | null;
}): GameRelation {
  return {
    link: { gameId: 13, linkedId, linkedName, kind },
    linkedGame:
      stored === null
        ? null
        : {
            id: linkedId,
            name: stored.name,
            year: stored.year,
            type: "expansion",
          },
  };
}

describe("isPromo", () => {
  it("reads a name containing 'promo' in any case as a promo", () => {
    expect(isPromo("Catan: Frenemies Promo")).toBe(true);
    expect(isPromo("CATAN: PROMOTIONAL Scenario")).toBe(true);
    expect(isPromo("Catan: Seafarers")).toBe(false);
  });
});

describe("groupRelations", () => {
  it("groups expansions apart from promos, each by name", () => {
    const groups = groupRelations([
      relation({
        linkedId: 3,
        linkedName: "Catan: Seafarers",
        kind: "has_expansion",
      }),
      relation({
        linkedId: 4,
        linkedName: "Catan: Frenemies Promo",
        kind: "has_expansion",
      }),
      relation({
        linkedId: 5,
        linkedName: "catan: cities & knights",
        kind: "has_expansion",
        stored: { name: "Catan: Cities & Knights", year: 1998 },
      }),
      relation({
        linkedId: 6,
        linkedName: "Catan: Abenteuer Promo",
        kind: "has_expansion",
      }),
    ]);

    expect(groups.expansions.map((game) => game.name)).toEqual([
      "Catan: Cities & Knights",
      "Catan: Seafarers",
    ]);
    expect(groups.promos.map((game) => game.name)).toEqual([
      "Catan: Abenteuer Promo",
      "Catan: Frenemies Promo",
    ]);
  });

  it("uses the stored name and year when the linked game is stored, else BGG's link name", () => {
    const groups = groupRelations([
      relation({
        linkedId: 5,
        linkedName: "Old name",
        kind: "has_expansion",
        stored: { name: "Catan: Cities & Knights", year: 1998 },
      }),
      relation({ linkedId: 3, linkedName: "Seafarers", kind: "has_expansion" }),
    ]);

    expect(groups.expansions).toEqual([
      { bggId: 5, name: "Catan: Cities & Knights", year: 1998, stored: true },
      { bggId: 3, name: "Seafarers", year: null, stored: false },
    ]);
  });

  it("files each kind of link in its own list", () => {
    const groups = groupRelations([
      relation({ linkedId: 1, linkedName: "Base", kind: "expansion_for" }),
      relation({ linkedId: 2, linkedName: "Older", kind: "reimplements" }),
      relation({ linkedId: 3, linkedName: "Newer", kind: "reimplemented_by" }),
      relation({ linkedId: 4, linkedName: "Sibling", kind: "integrates_with" }),
    ]);

    expect({
      expansionFor: groups.expansionFor.map((game) => game.bggId),
      expansions: groups.expansions.map((game) => game.bggId),
      promos: groups.promos.map((game) => game.bggId),
      reimplements: groups.reimplements.map((game) => game.bggId),
      reimplementedBy: groups.reimplementedBy.map((game) => game.bggId),
      integratesWith: groups.integratesWith.map((game) => game.bggId),
    }).toEqual({
      expansionFor: [1],
      expansions: [],
      promos: [],
      reimplements: [2],
      reimplementedBy: [3],
      integratesWith: [4],
    });
  });

  it("gives every list empty for a game with no links", () => {
    expect(groupRelations([])).toEqual({
      expansionFor: [],
      expansions: [],
      promos: [],
      reimplements: [],
      reimplementedBy: [],
      integratesWith: [],
    });
  });
});

describe("relatedGameHref", () => {
  const SEAFARERS: RelatedGame = {
    bggId: 325,
    name: "Catan: Seafarers",
    year: 1997,
    stored: true,
  };

  it("links a stored game to its page here", () => {
    expect(relatedGameHref(SEAFARERS)).toBe("/g/325-catan-seafarers");
  });

  it("links a game not stored here to BGG", () => {
    expect(relatedGameHref({ ...SEAFARERS, stored: false })).toBe(
      "https://boardgamegeek.com/boardgame/325"
    );
  });
});
