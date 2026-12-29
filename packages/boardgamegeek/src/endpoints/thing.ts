import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import type { VersionDimensions } from "../box-dimensions.ts";
import { decodeHtmlEntities, htmlToPlainText } from "../transport/html.ts";
import {
  BggResponseError,
  PoliteHttpClient,
  throwUnlessOk,
} from "../transport/http.ts";
import { bggIdSchema, parseXml } from "../transport/xml.ts";

const THING_URL = "https://boardgamegeek.com/xmlapi2/thing";

/** BGG answers 400, "Cannot load more than 20 items", to a `thing` request for more ids. */
export const THING_BATCH_SIZE = 20;

// Response shapes of XMLAPI2 `thing` with `versions=1&stats=1`, transformed into the public
// camelCase types. Every value arrives as an XML attribute string, and `0` or `""` means
// unknown. Only the fields we use are listed.

/** A positive number, or null for `0`, an empty string or anything that is not a number. */
const optionalPositiveNumberSchema = z
  .string()
  .optional()
  .transform((value) => {
    const parsed = Number(value ?? 0);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  });

const countSchema = z
  .string()
  .transform(Number)
  .pipe(z.number().int().nonnegative());

/** An element whose only content is its `value` attribute, such as `<minplayers value="2" />`. */
const optionalValueSchema = z
  .object({ value: z.string() })
  .optional()
  .transform((element) => element?.value)
  .pipe(optionalPositiveNumberSchema);

/** An image URL, or null when the element is missing or empty. */
const optionalUrlSchema = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();

    return trimmed === undefined || trimmed === "" ? null : trimmed;
  })
  .pipe(z.url().nullable());

const nameSchema = z.object({ type: z.string(), value: z.string() });

/** The primary name, which every item and version has once among its alternates. */
const primaryNameSchema = z
  .array(nameSchema)
  .transform((names) => names.find((name) => name.type === "primary")?.value)
  .pipe(z.string().min(1))
  .transform(decodeHtmlEntities);

const linkSchema = z.object({
  type: z.string(),
  id: bggIdSchema,
  value: z.string().transform(decodeHtmlEntities),
  inbound: z.literal("true").optional(),
});

type Link = z.output<typeof linkSchema>;

/** A designer, artist, publisher, category, mechanic or family, as BGG names it. */
export type BggCredit = { id: number; name: string };

/**
 * How a linked game relates to the fetched one, read off the fetched game's own links:
 * `expansion_for` names a base game it expands, `has_expansion` an expansion of it,
 * `reimplements` a game it reimplements, `reimplemented_by` a game that reimplements it, and
 * `integrates_with` a game it combines with.
 */
export type BggRelationKind =
  | "expansion_for"
  | "has_expansion"
  | "reimplements"
  | "reimplemented_by"
  | "integrates_with";

export type BggRelation = { id: number; name: string; kind: BggRelationKind };

/** One player count of BGG's "User Suggested Number of Players" poll, with its raw votes. */
export type PlayerCountPollResult = {
  /** As BGG writes it: `"4"`, or `"4+"` for more than the box's maximum. */
  players: string;
  best: number;
  recommended: number;
  notRecommended: number;
};

/** BGG's whole player-count poll, kept raw so other math can be done on it later. */
export type PlayerCountPoll = {
  totalVotes: number;
  results: PlayerCountPollResult[];
};

const pollResultsSchema = z
  .object({
    numplayers: z.string().min(1),
    result: z
      .array(z.object({ value: z.string(), numvotes: countSchema }))
      .default([]),
  })
  .transform(({ numplayers, result }) => {
    const votesFor = (answer: string): number =>
      result.find((vote) => vote.value === answer)?.numvotes ?? 0;

    return {
      players: numplayers,
      best: votesFor("Best"),
      recommended: votesFor("Recommended"),
      notRecommended: votesFor("Not Recommended"),
    };
  });

const playerCountPollSchema = z
  .object({
    name: z.string(),
    totalvotes: countSchema,
    results: z.array(pollResultsSchema).default([]),
  })
  .transform(
    ({ totalvotes, results }): PlayerCountPoll => ({
      totalVotes: totalvotes,
      results,
    })
  );

const PLAYER_COUNT_POLL = "suggested_numplayers";

/** BGG serves three polls per item; only the player-count one is read. */
const pollsSchema = z
  .array(z.looseObject({ name: z.string() }))
  .default([])
  .transform((polls) => polls.find((poll) => poll.name === PLAYER_COUNT_POLL))
  .pipe(playerCountPollSchema.optional())
  .transform((poll) => poll ?? null);

/** BGG's own wording of the best player count, such as "Best with 3–4 players", or null. */
const bestPlayersSummarySchema = z
  .array(
    z.object({
      name: z.string(),
      result: z
        .array(z.object({ name: z.string(), value: z.string() }))
        .default([]),
    })
  )
  .default([])
  .transform((summaries) => {
    const summary = summaries.find((entry) => entry.name === PLAYER_COUNT_POLL);
    const bestWith = summary?.result.find((entry) => entry.name === "bestwith");
    if (bestWith === undefined || bestWith.value.trim() === "") {
      return null;
    }

    return decodeHtmlEntities(bestWith.value.trim());
  });

const WHOLE_NUMBER = /^\d+$/;

/**
 * The player counts whose Best votes beat both their Recommended and their Not Recommended
 * votes. Counts written "N+" are ignored. Null when nobody voted.
 */
export function bestPlayerCounts(
  poll: PlayerCountPoll | null
): number[] | null {
  if (poll === null || poll.totalVotes === 0) {
    return null;
  }

  return poll.results
    .filter(
      (result) =>
        WHOLE_NUMBER.test(result.players) &&
        result.best > result.recommended &&
        result.best > result.notRecommended
    )
    .map((result) => Number(result.players));
}

/** XMLAPI2 writes the rank as a number, or `Not Ranked`. */
function toRank(value: string): number | null {
  const rank = Number(value);

  return Number.isInteger(rank) && rank > 0 ? rank : null;
}

const statisticsSchema = z
  .object({
    ratings: z.object({
      usersrated: z.object({ value: countSchema }),
      average: optionalValueSchema,
      averageweight: optionalValueSchema,
      ranks: z
        .object({
          rank: z
            .array(
              z.object({
                type: z.string(),
                name: z.string(),
                value: z.string(),
              })
            )
            .default([]),
        })
        .optional(),
    }),
  })
  .transform(({ ratings }) => {
    // Only the overall board game rank; the family ranks (party games and so on) are skipped.
    const boardGameRank = ratings.ranks?.rank.find(
      (rank) => rank.type === "subtype" && rank.name === "boardgame"
    );

    return {
      averageRating: ratings.average,
      ratingCount: ratings.usersrated.value,
      weight: ratings.averageweight,
      rank: boardGameRank === undefined ? null : toRank(boardGameRank.value),
    };
  });

const NO_STATISTICS: {
  averageRating: number | null;
  ratingCount: number | null;
  weight: number | null;
  rank: number | null;
} = {
  averageRating: null,
  ratingCount: null,
  weight: null,
  rank: null,
};

/**
 * One edition. XMLAPI2 gives its dimensions in inches, with `0` for unknown; the box check
 * still reads the unit from the size, as it does for every source.
 */
const versionSchema = z
  .object({
    id: bggIdSchema,
    name: primaryNameSchema,
    canonicalname: z
      .object({ value: z.string().transform(decodeHtmlEntities) })
      .optional(),
    yearpublished: optionalValueSchema,
    width: optionalValueSchema,
    length: optionalValueSchema,
    depth: optionalValueSchema,
  })
  .transform((version) => ({
    versionId: version.id,
    name: versionName(version),
    yearPublished: version.yearpublished,
    dimensions: toDimensions(version),
  }));

export type BggThingVersion = z.output<typeof versionSchema>;

/**
 * The edition's full name, as BGG's site writes it: the title printed on that edition, then its
 * own name in brackets, such as "Codenames XXL (German edition 2026)". The box check looks for
 * size words (XXL, Deluxe) and Greek titles in it, and those are in the printed title.
 */
function versionName({
  name,
  canonicalname,
}: {
  name: string;
  canonicalname?: { value: string } | undefined;
}): string {
  const printedTitle = canonicalname?.value.trim();
  if (printedTitle === undefined || printedTitle === "") {
    return name;
  }

  return `${printedTitle} (${name})`;
}

function toDimensions(version: {
  length: number | null;
  width: number | null;
  depth: number | null;
}): VersionDimensions | null {
  if (
    version.length === null ||
    version.width === null ||
    version.depth === null
  ) {
    return null;
  }

  return { length: version.length, width: version.width, depth: version.depth };
}

/**
 * An item with no versions has an empty `<versions>` element, which parses to `""`. An edition
 * that does not match its schema is skipped rather than costing the game: a popular game has
 * about a hundred, entered by contributors, and the box check only needs the ones it can read.
 */
const versionsSchema = z
  .union([
    z.object({ item: z.array(z.unknown()).default([]) }),
    z.literal("").transform(() => ({ item: [] })),
  ])
  .optional()
  .transform((versions) =>
    (versions?.item ?? []).flatMap((version) => {
      const parsed = versionSchema.safeParse(version);

      return parsed.success ? [parsed.data] : [];
    })
  );

function credits({
  links,
  type,
}: {
  links: Link[];
  type: string;
}): BggCredit[] {
  return links
    .filter((link) => link.type === type)
    .map((link) => ({ id: link.id, name: link.value }));
}

/** The relation a link names, or null for a link that is not a relation to another game. */
function toRelationKind(link: Link): BggRelationKind | null {
  const inbound = link.inbound === "true";
  if (link.type === "boardgameexpansion") {
    return inbound ? "expansion_for" : "has_expansion";
  }
  if (link.type === "boardgameimplementation") {
    return inbound ? "reimplements" : "reimplemented_by";
  }
  if (link.type === "boardgameintegration") {
    return "integrates_with";
  }

  return null;
}

function relations(links: Link[]): BggRelation[] {
  return links.flatMap((link) => {
    const kind = toRelationKind(link);

    return kind === null ? [] : [{ id: link.id, name: link.value, kind }];
  });
}

/** The two kinds of `thing` item the site stores; any other top-level type is not a board game. */
const BOARD_GAME_TYPES = ["boardgame", "boardgameexpansion"] as const;

const thingSchema = z
  .object({
    id: bggIdSchema,
    type: z.enum(BOARD_GAME_TYPES),
    name: primaryNameSchema,
    description: z.string().optional(),
    thumbnail: optionalUrlSchema,
    image: optionalUrlSchema,
    yearpublished: optionalValueSchema,
    minplayers: optionalValueSchema,
    maxplayers: optionalValueSchema,
    minplaytime: optionalValueSchema,
    maxplaytime: optionalValueSchema,
    poll: pollsSchema,
    "poll-summary": bestPlayersSummarySchema,
    link: z.array(linkSchema).default([]),
    statistics: statisticsSchema.optional(),
    versions: versionsSchema,
  })
  .transform((item) => {
    const statistics = item.statistics ?? NO_STATISTICS;

    return {
      bggId: item.id,
      type: item.type,
      name: item.name,
      yearPublished: item.yearpublished,
      description: htmlToPlainText(item.description ?? ""),
      players: { min: item.minplayers, max: item.maxplayers },
      playTime: { min: item.minplaytime, max: item.maxplaytime },
      imageUrl: item.image,
      thumbnailUrl: item.thumbnail,
      designers: credits({ links: item.link, type: "boardgamedesigner" }),
      artists: credits({ links: item.link, type: "boardgameartist" }),
      publishers: credits({ links: item.link, type: "boardgamepublisher" }),
      categories: credits({ links: item.link, type: "boardgamecategory" }),
      mechanics: credits({ links: item.link, type: "boardgamemechanic" }),
      families: credits({ links: item.link, type: "boardgamefamily" }),
      relations: relations(item.link),
      averageRating: statistics.averageRating,
      ratingCount: statistics.ratingCount,
      weight: statistics.weight,
      rank: statistics.rank,
      bestPlayersSummary: item["poll-summary"],
      bestPlayerCounts: bestPlayerCounts(item.poll),
      playerCountPoll: item.poll,
      versions: item.versions,
    };
  });

/** A board game or expansion as XMLAPI2 `thing` describes it, with its editions and stats. */
export type BggThing = z.output<typeof thingSchema>;

/** An item of a `thing` answer that did not match the schema, kept out of the result. */
export type RejectedThing = {
  /** Its id, or null when even that could not be read. */
  bggId: number | null;
  reason: string;
};

/** An item BGG lists as something other than a board game, such as an accessory. */
export type OtherThing = {
  bggId: number;
  /** BGG's own name for its type, such as `boardgameaccessory`. */
  type: string;
};

export type BggThingResult = {
  /** Every requested game BGG knows, in BGG's order. An unknown id is simply missing. */
  things: BggThing[];
  rejected: RejectedThing[];
  /** Every requested id BGG answered as another kind of thing, in BGG's order. */
  others: OtherThing[];
};

/** Reads games over XMLAPI2 `thing`. */
export type BggThingClient = {
  /**
   * The games among `bggIds`, with their versions and stats, asking BGG for at most 20 ids a
   * request. Throws when a request still fails after the retries.
   */
  fetchThings(options: { bggIds: number[] }): Promise<BggThingResult>;
};

const XML_ARRAYS = new Set([
  "item",
  "name",
  "link",
  "poll",
  "results",
  "result",
  "poll-summary",
  "rank",
]);

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  // A description of digits alone must stay a string.
  parseTagValue: false,
  // Attributes reach this too, and `name` is both an element and an attribute.
  isArray: (
    ...[tagName, , , isAttribute]: [string, unknown, boolean, boolean]
  ) => !isAttribute && XML_ARRAYS.has(tagName),
});

const documentSchema = z.object({
  items: z.object({ item: z.array(z.unknown()).default([]) }),
});

const itemIdSchema = z.object({ id: bggIdSchema });

const itemTypeSchema = z.object({ id: bggIdSchema, type: z.string().min(1) });

/** The item's id and type when it reads as a type other than the two board game types. */
function otherThingOf(item: unknown): OtherThing | null {
  const typed = itemTypeSchema.safeParse(item);
  if (!typed.success) {
    return null;
  }
  if (BOARD_GAME_TYPES.some((type) => type === typed.data.type)) {
    return null;
  }

  return { bggId: typed.data.id, type: typed.data.type };
}

/**
 * Splits each item from the schema, so one malformed item costs only itself. Only the answer's
 * top-level items are read: the `boardgameversion` items nested in a game's `<versions>` are its
 * editions, never another kind of thing.
 */
function readItems(items: unknown[]): BggThingResult {
  const result: BggThingResult = { things: [], rejected: [], others: [] };
  for (const item of items) {
    const other = otherThingOf(item);
    if (other !== null) {
      result.others.push(other);
      continue;
    }
    const parsed = thingSchema.safeParse(item);
    if (parsed.success) {
      result.things.push(parsed.data);
      continue;
    }
    const id = itemIdSchema.safeParse(item);
    result.rejected.push({
      bggId: id.success ? id.data.id : null,
      reason: z.prettifyError(parsed.error),
    });
  }

  return result;
}

const idsSchema = z.array(z.number().int().positive());

function chunk({ ids, size }: { ids: number[]; size: number }): number[][] {
  const chunks: number[][] = [];
  for (let start = 0; start < ids.length; start += size) {
    chunks.push(ids.slice(start, start + size));
  }

  return chunks;
}

class XmlApiThingClient implements BggThingClient {
  readonly #http: PoliteHttpClient;
  readonly #token: string;

  constructor({ http, token }: { http: PoliteHttpClient; token: string }) {
    this.#http = http;
    this.#token = token;
  }

  async fetchThings({ bggIds }: { bggIds: number[] }): Promise<BggThingResult> {
    const ids = [...new Set(XmlApiThingClient.#parseIds(bggIds))];
    const result: BggThingResult = { things: [], rejected: [], others: [] };

    // One batch at a time: the shared throttle spaces them, and BGG gets no burst.
    for (const batch of chunk({ ids, size: THING_BATCH_SIZE })) {
      const batchResult = await this.#fetchBatch(batch);
      result.things.push(...batchResult.things);
      result.rejected.push(...batchResult.rejected);
      result.others.push(...batchResult.others);
    }

    return result;
  }

  async #fetchBatch(ids: number[]): Promise<BggThingResult> {
    const url = XmlApiThingClient.#thingUrl(ids);
    const response = await this.#http.get({
      url,
      headers: {
        Accept: "application/xml",
        Authorization: `Bearer ${this.#token}`,
      },
    });
    await throwUnlessOk({ url, response });

    const document = documentSchema.safeParse(
      parseXml({ url, text: await response.text(), parser: xmlParser })
    );
    if (!document.success) {
      throw new BggResponseError({
        url,
        reason: z.prettifyError(document.error),
      });
    }

    return readItems(document.data.items.item);
  }

  static #parseIds(bggIds: number[]): number[] {
    const result = idsSchema.safeParse(bggIds);
    if (!result.success) {
      throw new RangeError(
        `BGG ids must be positive integers, got ${bggIds.join(", ")}`
      );
    }

    return result.data;
  }

  static #thingUrl(ids: number[]): string {
    const url = new URL(THING_URL);
    // Commas stay literal, as BGG documents the id list.
    url.search = `id=${ids.join(",")}&versions=1&stats=1`;

    return url.toString();
  }
}

const thingOptionsSchema = z.object({
  http: z.instanceof(PoliteHttpClient),
  token: z.string().trim().min(1),
});

export type BggThingClientOptions = z.input<typeof thingOptionsSchema>;

/**
 * Creates a client for BGG's XMLAPI2 `thing` endpoint. `token` is the bearer token of an
 * application registered with BGG (the app reads it from `BGG_API_TOKEN`). `http` is the
 * process's one `PoliteHttpClient`, shared with the collection client so both wait for the same
 * throttle. Throws, naming each field, when an option is missing or invalid.
 */
export function createBggThingClient(
  options: BggThingClientOptions
): BggThingClient {
  const result = thingOptionsSchema.safeParse(options);

  if (!result.success) {
    throw new TypeError(
      `Invalid BGG thing client options:\n${z.prettifyError(result.error)}`
    );
  }

  return new XmlApiThingClient(result.data);
}
