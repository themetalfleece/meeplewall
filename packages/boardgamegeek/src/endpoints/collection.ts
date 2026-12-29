import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import {
  BggResponseError,
  BggStillBuildingError,
  PoliteHttpClient,
  throwUnlessOk,
} from "../transport/http.ts";
import { bggIdSchema, parseXml } from "../transport/xml.ts";

const COLLECTION_URL = "https://boardgamegeek.com/xmlapi2/collection";

/** One game or expansion in a user's collection, with that user's own status flags and rating. */
export type BggCollectionItem = z.output<typeof collectionItemSchema>;

/** Reads whole collections over XMLAPI2, the only BGG API that lists one. */
export type BggCollectionClient = {
  readonly transport: "xmlapi2";
  /**
   * Every base game and expansion in a user's collection with at least one status flag set, one
   * entry per game, or null when BGG has no user with that name. It takes two requests, base
   * games then expansions, since one request cannot list both apart. Which entries are
   * expansions is left to `thing`, whose item type is the truth.
   *
   * @throws BggStillBuildingError when BGG answers 202 to either request, so the caller can ask
   * again later. Both halves have been asked for by then, so BGG builds them side by side.
   */
  fetchCollection(options: {
    username: string;
  }): Promise<BggCollectionItem[] | null>;
};

const flagSchema = z
  .union([z.string(), z.number()])
  .transform((value) => String(value) === "1");

/** `N/A` until the user rates the game. */
const ratingSchema = z
  .union([z.string(), z.number()])
  .transform((value) => Number(value))
  .transform((value) => (Number.isFinite(value) && value > 0 ? value : null));

/** 1 (must have) to 5 (don't buy this) on wishlist games. Anything else reads as unknown. */
const wishlistPrioritySchema = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => Number(value))
  .transform((value) =>
    Number.isInteger(value) && value >= 1 && value <= 5 ? value : null
  );

const collectionItemSchema = z
  .object({
    objectid: bggIdSchema,
    status: z.object({
      own: flagSchema,
      prevowned: flagSchema,
      fortrade: flagSchema,
      want: flagSchema,
      wanttoplay: flagSchema,
      wanttobuy: flagSchema,
      wishlist: flagSchema,
      wishlistpriority: wishlistPrioritySchema,
      preordered: flagSchema,
    }),
    stats: z.object({ rating: z.object({ value: ratingSchema }) }).optional(),
  })
  .transform(({ objectid, status, stats }) => ({
    bggId: objectid,
    owned: status.own,
    previouslyOwned: status.prevowned,
    forTrade: status.fortrade,
    wantInTrade: status.want,
    wantToPlay: status.wanttoplay,
    wantToBuy: status.wanttobuy,
    wishlist: status.wishlist,
    wishlistPriority: status.wishlist ? status.wishlistpriority : null,
    preordered: status.preordered,
    /** The user's rating out of 10, or null when they have not rated it. */
    userRating: stats === undefined ? null : stats.rating.value,
  }));

/** The two halves of a collection, each asked for in its own request. */
type CollectionSubtype = "boardgame" | "boardgameexpansion";

const STATUS_FLAGS = [
  "owned",
  "previouslyOwned",
  "forTrade",
  "wantInTrade",
  "wantToPlay",
  "wantToBuy",
  "wishlist",
  "preordered",
] as const satisfies readonly (keyof BggCollectionItem)[];

function hasAnyStatus(item: BggCollectionItem): boolean {
  return STATUS_FLAGS.some((flag) => item[flag]);
}

/** Folds two entries for one game into one: any flag set on either, and the first known rating. */
function mergeEntries({
  first,
  second,
}: {
  first: BggCollectionItem;
  second: BggCollectionItem;
}): BggCollectionItem {
  const merged = { ...first };
  for (const flag of STATUS_FLAGS) {
    merged[flag] = first[flag] || second[flag];
  }
  if (merged.wishlistPriority === null) {
    merged.wishlistPriority = second.wishlistPriority;
  }
  if (merged.userRating === null) {
    merged.userRating = second.userRating;
  }

  return merged;
}

/**
 * One entry per game, in first-seen order. BGG lists a game once per copy, so a user can have it
 * owned once and wishlisted again.
 */
function mergeByGame(items: BggCollectionItem[]): BggCollectionItem[] {
  const byGame = new Map<number, BggCollectionItem>();
  for (const item of items) {
    const seen = byGame.get(item.bggId);
    byGame.set(
      item.bggId,
      seen === undefined ? item : mergeEntries({ first: seen, second: item })
    );
  }

  return [...byGame.values()];
}

const collectionDocumentSchema = z.union([
  z.object({
    items: z.union([
      z.object({ item: z.array(collectionItemSchema).default([]) }),
      // An empty collection parses to an empty string when the element has no attributes.
      z.literal("").transform(() => ({ item: [] })),
    ]),
  }),
  z.object({
    errors: z.object({ error: z.array(z.object({ message: z.string() })) }),
  }),
]);

const collectionOptionsSchema = z.object({
  http: z.instanceof(PoliteHttpClient),
  token: z.string().trim().min(1),
});

export type BggCollectionClientOptions = z.input<
  typeof collectionOptionsSchema
>;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  isArray: (name) => name === "item" || name === "error",
});

class XmlApiCollectionClient implements BggCollectionClient {
  readonly transport = "xmlapi2";
  readonly #http: PoliteHttpClient;
  readonly #token: string;

  constructor({ http, token }: { http: PoliteHttpClient; token: string }) {
    this.#http = http;
    this.#token = token;
  }

  async fetchCollection({
    username,
  }: {
    username: string;
  }): Promise<BggCollectionItem[] | null> {
    const baseGames = await this.#fetchBaseGames({ username });
    if (baseGames === null) {
      return null;
    }
    const expansions = await this.#fetchSubtype({
      username,
      subtype: "boardgameexpansion",
    });
    if (expansions === null) {
      return null;
    }

    return mergeByGame([...baseGames, ...expansions]);
  }

  /**
   * The base games. While BGG still builds them, it is asked for the expansions too before the
   * error is thrown: BGG starts on a half only once asked, and a large one takes minutes.
   */
  async #fetchBaseGames({
    username,
  }: {
    username: string;
  }): Promise<BggCollectionItem[] | null> {
    try {
      return await this.#fetchSubtype({ username, subtype: "boardgame" });
    } catch (error) {
      if (error instanceof BggStillBuildingError) {
        await this.#startBuildingExpansions({ username });
      }
      throw error;
    }
  }

  /**
   * Asks for the expansions only so BGG starts building them, and discards the answer. A failure
   * is ignored and not retried, since the expansions are asked for again once the base games are
   * ready.
   */
  async #startBuildingExpansions({
    username,
  }: {
    username: string;
  }): Promise<void> {
    try {
      const response = await this.#request({
        url: XmlApiCollectionClient.#collectionUrl({
          username,
          subtype: "boardgameexpansion",
        }),
        maxAttempts: 1,
      });
      await response.body?.cancel();
    } catch {
      // The base games' "still building" is what the caller acts on.
    }
  }

  /** Sends one collection request with the token, and returns BGG's answer unread. */
  #request({
    url,
    maxAttempts,
  }: {
    url: string;
    maxAttempts?: number;
  }): Promise<Response> {
    return this.#http.get({
      url,
      headers: {
        Accept: "application/xml",
        Authorization: `Bearer ${this.#token}`,
      },
      maxAttempts,
    });
  }

  /**
   * One half of the collection. BGG's 202 ("still building") is thrown as `BggStillBuildingError`
   * rather than waited out here: the sync reschedules its job, so the worker is free meanwhile.
   */
  async #fetchSubtype({
    username,
    subtype,
  }: {
    username: string;
    subtype: CollectionSubtype;
  }): Promise<BggCollectionItem[] | null> {
    const url = XmlApiCollectionClient.#collectionUrl({ username, subtype });
    const response = await this.#request({ url });
    if (response.status === 202) {
      await response.body?.cancel();
      throw new BggStillBuildingError({ url });
    }

    return XmlApiCollectionClient.#read({ url, response });
  }

  static #collectionUrl({
    username,
    subtype,
  }: {
    username: string;
    subtype: CollectionSubtype;
  }): string {
    const url = new URL(COLLECTION_URL);
    url.search = XmlApiCollectionClient.#collectionQuery({
      username,
      subtype,
    }).toString();

    return url.toString();
  }

  static #collectionQuery({
    username,
    subtype,
  }: {
    username: string;
    subtype: CollectionSubtype;
  }): URLSearchParams {
    if (subtype === "boardgame") {
      return new URLSearchParams({
        username,
        subtype,
        // `subtype=boardgame` alone still lists expansions, which the second request reads.
        excludesubtype: "boardgameexpansion",
        stats: "1",
      });
    }
    if (subtype === "boardgameexpansion") {
      return new URLSearchParams({ username, subtype, stats: "1" });
    }

    const unknownSubtype: never = subtype;
    throw new TypeError(`Unknown collection subtype ${String(unknownSubtype)}`);
  }

  static async #read({
    url,
    response,
  }: {
    url: string;
    response: Response;
  }): Promise<BggCollectionItem[] | null> {
    await throwUnlessOk({ url, response });

    const result = collectionDocumentSchema.safeParse(
      parseXml({ url, text: await response.text(), parser: xmlParser })
    );
    if (!result.success) {
      throw new BggResponseError({
        url,
        reason: z.prettifyError(result.error),
      });
    }
    if ("errors" in result.data) {
      return XmlApiCollectionClient.#readErrors({
        url,
        errors: result.data.errors.error,
      });
    }

    // Entries with no flag set are games the user only rated, commented on or logged plays of.
    return mergeByGame(result.data.items.item.filter(hasAnyStatus));
  }

  /** BGG reports an unknown user as a 200 with an error message instead of a 404. */
  static #readErrors({
    url,
    errors,
  }: {
    url: string;
    errors: { message: string }[];
  }): null {
    const messages = errors.map((error) => error.message);
    if (messages.some((message) => /invalid username/i.test(message))) {
      return null;
    }

    throw new BggResponseError({ url, reason: messages.join("; ") });
  }
}

/**
 * Creates a client for BGG's XMLAPI2 collection endpoint. `token` is the bearer token of an
 * application registered with BGG (the app reads it from `BGG_API_TOKEN`). `http` is the
 * process's one `PoliteHttpClient`, shared with the `thing` client so both wait for the same
 * throttle. Throws, naming each field, when an option is missing or invalid.
 */
export function createBggCollectionClient(
  options: BggCollectionClientOptions
): BggCollectionClient {
  const result = collectionOptionsSchema.safeParse(options);

  if (!result.success) {
    throw new TypeError(
      `Invalid BGG collection client options:\n${z.prettifyError(result.error)}`
    );
  }

  return new XmlApiCollectionClient(result.data);
}
