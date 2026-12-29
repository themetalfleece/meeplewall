import { crossCheckBoxSize } from "@meeplewall/boardgamegeek/box-dimensions";
import type { BggCredit, BggThing } from "@meeplewall/boardgamegeek/thing";
import type {
  GameInput,
  GameLinkInput,
} from "@meeplewall/db/repositories/games";
import type { BggGameType } from "@meeplewall/db/schema/enums";
import type { BoxSizeSource } from "@meeplewall/db/schema/package-shape";
import { type BoxSizeMm, estimateBoxSize } from "../box-size/box-estimate.ts";
import { packageShapeFromFamilies } from "../box-size/package-shape.ts";
import { GAME_DATA_VERSION } from "./data-version.ts";

const MILLIMETRES_PER_CENTIMETRE = 10;

function toMillimetres(centimetres: number): number {
  return Math.round(centimetres * MILLIMETRES_PER_CENTIMETRE);
}

function names(credits: BggCredit[]): string[] {
  return credits.map((credit) => credit.name);
}

function toGameType(type: BggThing["type"]): BggGameType {
  if (type === "boardgame") {
    return "base_game";
  }
  if (type === "boardgameexpansion") {
    return "expansion";
  }

  const unknownType: never = type;
  throw new TypeError(`Unknown BGG thing type ${String(unknownType)}`);
}

/** The box size and where it came from: the editions' median when any has dimensions, else the estimate. */
function boxSizeOf(
  thing: BggThing
): BoxSizeMm & { source: Exclude<BoxSizeSource, "manual"> } {
  const box = crossCheckBoxSize({
    versions: thing.versions,
    title: thing.name,
  });
  if (box === null) {
    return {
      ...estimateBoxSize({
        categories: names(thing.categories),
        weight: thing.weight,
      }),
      source: "estimated",
    };
  }

  return {
    widthMm: toMillimetres(box.size.width),
    heightMm: toMillimetres(box.size.height),
    depthMm: toMillimetres(box.size.depth),
    source: "measured",
  };
}

/**
 * Turns a game fetched from XMLAPI2 `thing` into the stored row. The box size is its editions'
 * cross-checked median, marked measured, or the category and weight estimate when no edition has
 * dimensions, marked estimated. The shape comes from BGG's "Containers:" families. A shape or
 * size set by hand survives the write (`upsertGame`).
 */
export function toGameInput({ thing }: { thing: BggThing }): GameInput {
  const box = boxSizeOf(thing);

  return {
    id: thing.bggId,
    type: toGameType(thing.type),
    name: thing.name,
    year: thing.yearPublished,
    description: thing.description === "" ? null : thing.description,
    minPlayers: thing.players.min,
    maxPlayers: thing.players.max,
    minPlayTime: thing.playTime.min,
    maxPlayTime: thing.playTime.max,
    weight: thing.weight,
    averageRating: thing.averageRating,
    ratingCount: thing.ratingCount,
    rank: thing.rank,
    categories: names(thing.categories),
    families: thing.families,
    designers: thing.designers,
    artists: thing.artists,
    publishers: thing.publishers,
    bestPlayerCounts: thing.bestPlayerCounts,
    bestPlayersSummary: thing.bestPlayersSummary,
    playerCountPoll: thing.playerCountPoll,
    imageUrlRaw: thing.imageUrl,
    thumbUrlRaw: thing.thumbnailUrl,
    packageShape: packageShapeFromFamilies(thing.families),
    packageShapeParams: null,
    packageShapeSource: "bgg",
    boxWidthMm: box.widthMm,
    boxHeightMm: box.heightMm,
    boxDepthMm: box.depthMm,
    boxSizeSource: box.source,
    dataVersion: GAME_DATA_VERSION,
  };
}

/**
 * The stored links of a game fetched from XMLAPI2 `thing`: its relations to base games,
 * expansions, reimplementations and integrations, in BGG's order.
 */
export function toGameLinks({ thing }: { thing: BggThing }): GameLinkInput[] {
  return thing.relations.map((relation) => ({
    linkedId: relation.id,
    linkedName: relation.name,
    kind: relation.kind,
  }));
}
