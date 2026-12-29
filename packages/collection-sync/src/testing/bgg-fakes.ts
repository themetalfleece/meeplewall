import { BggStillBuildingError } from "@meeplewall/boardgamegeek/http";
import type {
  BggCredit,
  BggRelation,
  BggThing,
  BggThingClient,
  BggThingResult,
  BggThingVersion,
  OtherThing,
  RejectedThing,
} from "@meeplewall/boardgamegeek/thing";
import type { BggUserClient } from "@meeplewall/boardgamegeek/user";
import type {
  CollectedGame,
  CollectionProvider,
} from "../sync/collection-provider.ts";
import type { RevalidateGame } from "../sync/revalidate-games.ts";

/** A game as the `thing` client returns it, with every optional field filled. */
export function bggThing({
  bggId,
  name,
  type = "boardgame",
  imageUrl = `https://cf.geekdo-images.com/${bggId}/original.jpg`,
  relations = [],
  versions = [],
  families = [],
}: {
  bggId: number;
  name: string;
  type?: BggThing["type"];
  imageUrl?: string | null;
  relations?: BggRelation[];
  versions?: BggThingVersion[];
  families?: BggCredit[];
}): BggThing {
  return {
    bggId,
    type,
    name,
    yearPublished: 2020,
    description: `All about ${name}.`,
    players: { min: 1, max: 4 },
    playTime: { min: 30, max: 60 },
    imageUrl,
    thumbnailUrl: imageUrl === null ? null : `${imageUrl}.thumb`,
    designers: [{ id: 10, name: "Some Designer" }],
    artists: [
      { id: 11, name: "First Artist" },
      { id: 12, name: "Second Artist" },
    ],
    publishers: [
      { id: 1, name: "Some Publisher" },
      { id: 4, name: "Another Publisher" },
    ],
    categories: [{ id: 2, name: "Card Game" }],
    mechanics: [{ id: 3, name: "Hand Management" }],
    families,
    relations,
    averageRating: 7.5,
    ratingCount: 1_000,
    weight: 2.1,
    rank: 100,
    bestPlayersSummary: "Best with 3–4 players",
    bestPlayerCounts: [3, 4],
    playerCountPoll: {
      totalVotes: 10,
      results: [
        { players: "3", best: 5, recommended: 3, notRecommended: 2 },
        { players: "4", best: 6, recommended: 3, notRecommended: 1 },
        { players: "4+", best: 0, recommended: 1, notRecommended: 9 },
      ],
    },
    versions,
  };
}

/** One edition with dimensions in centimetres. */
export function measuredVersion({
  length,
  width,
  depth,
}: {
  length: number;
  width: number;
  depth: number;
}): BggThingVersion {
  return {
    versionId: 1,
    name: "English edition",
    yearPublished: 2020,
    dimensions: { length, width, depth },
  };
}

/**
 * A `thing` client that serves the given games, the given malformed items and items of other
 * types for the ids asked for, records each call's ids, and checks that no call asks for more
 * than BGG's 20.
 */
export class FakeBggThingClient implements BggThingClient {
  readonly requestedBatches: number[][] = [];
  readonly #things: Map<number, BggThing>;
  readonly #rejected: RejectedThing[];
  readonly #others: OtherThing[];
  #failure: Error | undefined;

  constructor({
    things,
    rejected = [],
    others = [],
  }: {
    things: BggThing[];
    rejected?: RejectedThing[];
    others?: OtherThing[];
  }) {
    this.#things = new Map(things.map((thing) => [thing.bggId, thing]));
    this.#rejected = rejected;
    this.#others = others;
  }

  /** Every id asked for, across all calls, in order. */
  get requestedIds(): number[] {
    return this.requestedBatches.flat();
  }

  /** Makes every later request throw `error`, or none again when undefined. */
  failWith(error: Error | undefined): void {
    this.#failure = error;
  }

  fetchThings({ bggIds }: { bggIds: number[] }): Promise<BggThingResult> {
    if (this.#failure !== undefined) {
      return Promise.reject(this.#failure);
    }
    if (bggIds.length > 20) {
      return Promise.reject(
        new Error(`Asked for ${bggIds.length} ids in one call`)
      );
    }
    this.requestedBatches.push(bggIds);
    const requested = new Set(bggIds);

    return Promise.resolve({
      things: bggIds.flatMap((bggId) => {
        const thing = this.#things.get(bggId);
        return thing === undefined ? [] : [thing];
      }),
      // An entry whose id could not be read comes back with every answer.
      rejected: this.#rejected.filter(
        (entry) => entry.bggId === null || requested.has(entry.bggId)
      ),
      others: this.#others.filter((entry) => requested.has(entry.bggId)),
    });
  }
}

/**
 * A provider that serves fixed collections, keyed by lower-cased username. It can first answer
 * "still building" a set number of times, or fail every request.
 */
export class FakeCollectionProvider implements CollectionProvider {
  readonly transport = "xmlapi2";
  /** Every username asked for, in order. */
  readonly requestedUsernames: string[] = [];
  readonly #collections: Map<string, CollectedGame[]>;
  #stillBuilding = 0;
  #failure: Error | undefined;

  constructor({
    collections,
  }: { collections: Record<string, CollectedGame[]> }) {
    this.#collections = new Map(
      Object.entries(collections).map(([username, games]) => [
        username.toLowerCase(),
        games,
      ])
    );
  }

  /** Answers "still building" to the next `times` requests. */
  stillBuildingFor(times: number): void {
    this.#stillBuilding = times;
  }

  /** Makes every later request throw `error`. */
  failWith(error: Error | undefined): void {
    this.#failure = error;
  }

  fetchCollection({
    username,
  }: {
    username: string;
  }): Promise<CollectedGame[] | null> {
    this.requestedUsernames.push(username);
    if (this.#failure !== undefined) {
      return Promise.reject(this.#failure);
    }
    if (this.#stillBuilding > 0) {
      this.#stillBuilding -= 1;
      return Promise.reject(
        new BggStillBuildingError({ url: `collection of ${username}` })
      );
    }
    return Promise.resolve(
      this.#collections.get(username.toLowerCase()) ?? null
    );
  }
}

/**
 * Plays BGG's user endpoint: answers the spelling given for a name, ignoring case, else the name
 * as it was asked for. It can fail every request instead.
 */
export class FakeBggUserClient implements BggUserClient {
  /** Every username asked for, in order, failed requests included. */
  readonly requestedUsernames: string[] = [];
  readonly #spellings: Map<string, string | null>;
  #failure: Error | undefined;

  constructor({
    spellings = {},
  }: {
    spellings?: Record<string, string | null>;
  } = {}) {
    this.#spellings = new Map(
      Object.entries(spellings).map(([username, spelling]) => [
        username.toLowerCase(),
        spelling,
      ])
    );
  }

  /** Makes every later request reject with `error`, or none again when undefined. */
  failWith(error: Error | undefined): void {
    this.#failure = error;
  }

  fetchSpelling({ username }: { username: string }): Promise<string | null> {
    this.requestedUsernames.push(username);
    if (this.#failure !== undefined) {
      return Promise.reject(this.#failure);
    }
    const spelling = this.#spellings.get(username.toLowerCase());

    return Promise.resolve(spelling === undefined ? username : spelling);
  }
}

/** A logger that keeps every line, for tests that check what a sync reported. */
export class RecordingLogger {
  readonly infos: {
    message: string;
    fields: Record<string, string | number | boolean | null>;
  }[] = [];
  readonly warnings: {
    message: string;
    fields: Record<string, string | number | boolean | null>;
  }[] = [];

  info(
    message: string,
    fields: Record<string, string | number | boolean | null>
  ): void {
    this.infos.push({ message, fields });
  }

  warn(
    message: string,
    fields: Record<string, string | number | boolean | null>
  ): void {
    this.warnings.push({ message, fields });
  }
}

/** A revalidate request the web gave no answer to in time, as `createRevalidate` rejects one. */
export class FakeRevalidateTimeoutError extends Error {
  readonly reason = "timeout";

  constructor() {
    super("Revalidate got no answer in 10000 ms");
    this.name = "RevalidateTimeoutError";
  }
}

/**
 * Plays apps/web's revalidate route: records each game asked for, and fails every request or
 * those of chosen games.
 */
export class RecordingRevalidate {
  /** Every game id asked for, in order, failed requests included. */
  readonly bggGameIds: number[] = [];
  #failure: Error | undefined;
  readonly #gameFailures = new Map<number, Error>();

  /** Makes every later request reject with `error`, or none again when undefined. */
  failWith(error: Error | undefined): void {
    this.#failure = error;
  }

  /** Makes every later request for one game reject with `error`. */
  failGame({ bggGameId, error }: { bggGameId: number; error: Error }): void {
    this.#gameFailures.set(bggGameId, error);
  }

  readonly revalidate: RevalidateGame = ({ bggGameId }) => {
    this.bggGameIds.push(bggGameId);
    const gameFailure = this.#gameFailures.get(bggGameId);
    if (gameFailure !== undefined) {
      return Promise.reject(gameFailure);
    }
    if (this.#failure !== undefined) {
      return Promise.reject(this.#failure);
    }

    return Promise.resolve();
  };
}
