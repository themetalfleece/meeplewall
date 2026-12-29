import { readFileSync } from "node:fs";
import { z } from "zod";

/** The five games the `thing` fixtures and the legacy box report both cover. */
export const FIXTURE_GAME_IDS = {
  codenames: 178900,
  celts: 40832,
  fantasyRealmsDeluxe: 363289,
  skullQueen: 423432,
  wizWar: 324937,
} as const;

/**
 * An XMLAPI2 collection in the documented response shape, covering an owned game, a
 * want-to-play game, a previously owned wishlist game, a game listed once per copy and a
 * rated-only entry with no status flag.
 */
export function readCollectionFixture(): string {
  return readFileSync(new URL("./collection.xml", import.meta.url), "utf8");
}

/**
 * A real XMLAPI2 collection answer with `subtype=boardgameexpansion&stats=1`, from a live probe,
 * trimmed by deleting whole `<item>` elements only. It keeps an owned expansion rated `N/A`, a
 * wishlisted one with a priority, an entry with no status flag and an owned, rated promo.
 */
export function readExpansionCollectionFixture(): string {
  return readFileSync(
    new URL("./collection-expansions.xml", import.meta.url),
    "utf8"
  );
}

/**
 * An XMLAPI2 `user` answer, written by hand in the endpoint's shape with every value invented: a
 * real one carries a person's name and place, so it is never recorded.
 */
export function readUserFixture(): string {
  return readFileSync(new URL("./user.xml", import.meta.url), "utf8");
}

/**
 * Real XMLAPI2 `thing` answers with `versions=1&stats=1`, from a live probe, trimmed by deleting
 * whole elements only: the games' alternate names, Codenames' editions with no dimensions, and
 * the editions' images, languages and publishers. Two things in them are invented. Every
 * description, since a publisher's prose is not ours to keep here: each stand-in is about as long
 * as the original and keeps its doubly escaped entities, line breaks, lists and closing publisher
 * line. And one added element, Skull Queen's family "Containers: Tins" (id 900001), standing in
 * for BGG's "Containers: Tin/Metal Box". `games` holds the five fixture games, `expansions` one
 * expansion and four promos, and `too-many-ids` the body of BGG's 400 for a request with 21 ids. `others` is not a
 * recording: it is written in the shape of a `thing` item for the accessory 221005, which
 * Codenames' recorded links name, with one edition nested as XMLAPI2 nests them, until the live
 * suite confirms how BGG answers an id of another type.
 */
export function readThingFixture(
  name: "games" | "expansions" | "others" | "too-many-ids"
): string {
  const file =
    name === "too-many-ids" ? "thing-too-many-ids.txt" : `thing-${name}.xml`;

  return readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
}

const legacyBoxesSchema = z.record(
  z.string(),
  z.object({
    title: z.string(),
    size: z.object({ w: z.number(), h: z.number(), d: z.number() }),
    source: z.string(),
    agreement: z.number(),
    versionsWithDimensions: z.number(),
  })
);

/** What the legacy enrichment step computed for each fixture game, from its report. */
export function readLegacyBoxes(): z.output<typeof legacyBoxesSchema> {
  return legacyBoxesSchema.parse(
    JSON.parse(
      readFileSync(new URL("./legacy-boxes.json", import.meta.url), "utf8")
    )
  );
}
