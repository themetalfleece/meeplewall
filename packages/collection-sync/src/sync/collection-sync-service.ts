import {
  BggHttpError,
  BggStillBuildingError,
  BggTimeoutError,
} from "@meeplewall/boardgamegeek/http";
import type {
  BggThingClient,
  BggThingResult,
  RejectedThing,
} from "@meeplewall/boardgamegeek/thing";
import type { BggUserClient } from "@meeplewall/boardgamegeek/user";
import { notifyGameChanges } from "@meeplewall/db/changes";
import type { DatabaseExecutor } from "@meeplewall/db/database";
import { lockForTransaction } from "@meeplewall/db/locks";
import { isUsernameBlocked } from "@meeplewall/db/repositories/blocked-usernames";
import {
  finishCollectionSync,
  getCollectionSync,
  listSyncsAwaitingBatch,
  lockCollectionSync,
  markCollectionSyncBuilding,
  markCollectionSyncStarted,
  type RunningCollectionSync,
  recordCollectionSyncProgress,
  recordFetchedCollection,
  removeAwaitedBatch,
} from "@meeplewall/db/repositories/collection-syncs";
import {
  type CollectionItemInput,
  listCollectionItems,
  writeCollectionItems,
} from "@meeplewall/db/repositories/collections";
import {
  listGameLinks,
  listGames,
  upsertGame,
} from "@meeplewall/db/repositories/games";
import { listImageAssets } from "@meeplewall/db/repositories/image-assets";
import {
  type GameMarkInput,
  recordGameMarks,
} from "@meeplewall/db/repositories/not-found-games";
import { recordUnknownUsername } from "@meeplewall/db/repositories/not-found-usernames";
import { confirmUsername, findUser } from "@meeplewall/db/repositories/users";
import type { BggGame } from "@meeplewall/db/schema/bgg-games";
import type { CollectionItem } from "@meeplewall/db/schema/collection-items";
import type {
  CollectionSync,
  FetchedItem,
} from "@meeplewall/db/schema/collection-syncs";
import {
  type CollectionSyncFailure,
  imageKind,
} from "@meeplewall/db/schema/enums";
import { enqueueImageJob } from "@meeplewall/jobs/image-job";
import {
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
  raiseJobPriority,
} from "@meeplewall/jobs/queue";
import { describeJobError, type JobContext } from "@meeplewall/jobs/runner";
import { COLLECTION_DATA_VERSION } from "../games/data-version.ts";
import { toGameInput, toGameLinks } from "../games/game-input.ts";
import {
  enqueueOutdatedGamesRefresh,
  MAX_FAILED_BATCHES,
  nextOutdatedGames,
  type RefreshOutdatedGamesPayload,
} from "../games/refresh-outdated-games.ts";
import { SYNC_REQUEST_LOCK_KEY } from "../requests/caps.ts";
import {
  COLLECTION_BUILDING_LIMIT_SECONDS,
  collectionBuildingRetrySeconds,
  GAME_MARK_MAX_AGE_SECONDS,
  GAME_MAX_AGE_SECONDS,
  isOlderThan,
} from "../requests/freshness.ts";
import type {
  CollectedGame,
  CollectionProvider,
} from "./collection-provider.ts";
import {
  COLLECTION_JOB,
  type CollectionJobPayload,
  collectionJobKey,
  sortedBatchIds,
  THING_BATCH_SIZE,
  THING_JOB,
  type ThingJobPayload,
  thingJobIds,
  thingJobKey,
} from "./jobs.ts";
import {
  REVALIDATION_PAUSE_MILLISECONDS,
  type RevalidateGame,
  revalidateGames,
} from "./revalidate-games.ts";

type LogFields = Record<string, string | number | boolean | null>;

/** Where a sync reports what happened. The worker's `JsonLogger` fits it as is. */
export interface SyncLogger {
  info(message: string, fields: LogFields): void;
  warn(message: string, fields: LogFields): void;
}

export interface CollectionSyncServiceOptions {
  database: DatabaseExecutor;
  /** Fetches game data over XMLAPI2 `thing`. */
  bgg: BggThingClient;
  provider: CollectionProvider;
  /** Asks BGG how it spells a username. */
  users: BggUserClient;
  logger: SyncLogger;
  /** Re-renders a game's pages on apps/web once a `thing` job has stored the game. */
  revalidate: RevalidateGame;
  /** Aborted when the worker stops, so a `thing` job sends no further group of re-renders. */
  abortSignal?: AbortSignal | undefined;
  /** The current time. Tests pass a fixed clock. */
  now?: () => Date;
}

const MILLISECONDS_PER_SECOND = 1_000;

/**
 * BGG's own errors and a network failure read as BGG being unavailable; anything else, such as
 * an answer that did not parse, as a fetch that failed.
 */
function failureReasonOf(error: unknown): CollectionSyncFailure {
  if (error instanceof BggHttpError) {
    return "bgg_unavailable";
  }
  // BGG missed the deadline on every attempt, or while its body was read.
  if (
    error instanceof BggTimeoutError ||
    (error instanceof Error && error.name === "TimeoutError")
  ) {
    return "bgg_unavailable";
  }
  // What Node's fetch rejects with when the connection fails.
  if (error instanceof TypeError && error.message === "fetch failed") {
    return "bgg_unavailable";
  }

  return "fetch_failed";
}

function toFetchedItem({ bggId, ...flags }: CollectedGame): FetchedItem {
  return { bggGameId: bggId, ...flags };
}

/** An item's flags without its place in the order, which is computed on every write. */
type UnorderedItem = Omit<CollectionItemInput, "sortIndex">;

/** A stored item's flags, without its collection and place. */
function toUnorderedItem(item: CollectionItem): UnorderedItem {
  return {
    bggGameId: item.bggGameId,
    owned: item.owned,
    previouslyOwned: item.previouslyOwned,
    forTrade: item.forTrade,
    wantInTrade: item.wantInTrade,
    wantToPlay: item.wantToPlay,
    wantToBuy: item.wantToBuy,
    wishlist: item.wishlist,
    wishlistPriority: item.wishlistPriority,
    preordered: item.preordered,
    userRating: item.userRating,
  };
}

/** A collection entry whose game is stored. */
interface KnownEntry {
  item: UnorderedItem;
  game: BggGame;
}

/** Base games first, then expansions, each by name. */
function compareForSortIndex(first: KnownEntry, second: KnownEntry): number {
  if (first.game.type !== second.game.type) {
    return first.game.type === "base_game" ? -1 : 1;
  }

  return first.game.name.localeCompare(second.game.name, "en");
}

/** Each entry with its place: base games by name, then expansions by name. */
function inSortOrder(entries: KnownEntry[]): CollectionItemInput[] {
  return [...entries]
    .sort(compareForSortIndex)
    .map(({ item }, sortIndex) => ({ ...item, sortIndex }));
}

/**
 * The mark each id of a batch gets from BGG's answer, stored or not: `not_board_game` for an id
 * BGG answered as another kind of thing, `unavailable` for one it served in a form the schema
 * cannot read, and `unknown` for one it left out. When an item's id could not be read, an id left
 * out may be that item, so it is marked `unavailable` instead. An id BGG served as a game gets
 * none.
 */
export function marksOfAnswer({
  bggIds,
  answer,
}: {
  bggIds: number[];
  answer: BggThingResult;
}): GameMarkInput[] {
  const games = new Set(answer.things.map((thing) => thing.bggId));
  const others = new Set(answer.others.map((other) => other.bggId));
  const malformed = new Set(answer.rejected.map((entry) => entry.bggId));
  const missingKind = malformed.has(null) ? "unavailable" : "unknown";

  return bggIds.flatMap((bggId): GameMarkInput[] => {
    if (games.has(bggId)) {
      return [];
    }
    if (others.has(bggId)) {
      return [{ bggId, kind: "not_board_game" }];
    }
    if (malformed.has(bggId)) {
      return [{ bggId, kind: "unavailable" }];
    }

    return [{ bggId, kind: missingKind }];
  });
}

/** Every game id the given `thing` batch keys name. */
function idsOfBatches(keys: string[]): Set<number> {
  return new Set(keys.flatMap((key) => thingJobIds(key)));
}

/**
 * Keeps stored collections in step with BGG, as two kinds of job. A collection job fetches the
 * user's collection, writes the entries whose games are stored, and queues `thing` batches of 20
 * for the games missing or over 30 days old, waiting on a batch another sync already queued
 * rather than asking BGG twice. Each `thing` job stores its games, then writes the waiting items
 * of every sync that waits on it; the job that clears a sync's last batch finishes it, removing
 * what BGG no longer lists. Both are safe to run twice, since delivery is at least once.
 */
export class CollectionSyncService {
  readonly #database: DatabaseExecutor;
  readonly #bgg: BggThingClient;
  readonly #provider: CollectionProvider;
  readonly #users: BggUserClient;
  readonly #logger: SyncLogger;
  readonly #revalidate: RevalidateGame;
  readonly #abortSignal: AbortSignal | undefined;
  readonly #now: () => Date;
  /** Until when, in epoch milliseconds, revalidation is skipped after the web failed. */
  #revalidationPausedUntil = 0;

  constructor({
    database,
    bgg,
    provider,
    users,
    logger,
    revalidate,
    abortSignal,
    now,
  }: CollectionSyncServiceOptions) {
    this.#database = database;
    this.#bgg = bgg;
    this.#provider = provider;
    this.#users = users;
    this.#logger = logger;
    this.#revalidate = revalidate;
    this.#abortSignal = abortSignal;
    this.#now = now ?? (() => new Date());
  }

  /**
   * Runs one collection job. A sync that already finished, or whose collection was already
   * fetched, is left alone. BGG still building the collection reschedules the job 5 to 60
   * seconds out, up to 30 minutes from the first request. An unknown username deletes any stored copy
   * and leaves the not-found mark. A user whose spelling BGG has not given yet costs one request
   * more, before the collection is stored, so its page opens under BGG's spelling. Any other failure is thrown for the queue to retry, and the
   * last attempt's failure fails the sync.
   */
  async runCollectionJob(
    payload: CollectionJobPayload,
    context: JobContext
  ): Promise<void> {
    const { username, syncId } = payload;
    const sync = await getCollectionSync(this.#database, { syncId });
    if (
      sync === undefined ||
      sync.status !== "running" ||
      sync.expectedCount !== null
    ) {
      return;
    }
    if (await this.#stopIfBlocked({ sync, username })) {
      return;
    }
    await markCollectionSyncStarted(this.#database, { syncId });
    // The 30-minute limit counts from the first request BGG received, not its first 202.
    const firstRequestAt =
      payload.firstRequestAt === undefined
        ? this.#now()
        : new Date(payload.firstRequestAt);

    let collected: CollectedGame[] | null;
    try {
      collected = await this.#provider.fetchCollection({ username });
    } catch (error) {
      if (error instanceof BggStillBuildingError) {
        await this.#askAgainLater({ payload, sync, firstRequestAt });
        return;
      }
      if (context.isLastAttempt) {
        await this.#fail({ sync, username, error });
      }
      throw error;
    }

    if (await this.#stopIfBlocked({ sync, username })) {
      return;
    }
    if (collected === null) {
      await recordUnknownUsername(this.#database, { username });
      this.#logger.info("BGG has no user with that name", {
        syncId,
        username,
      });
      return;
    }
    const spelling = await this.#askSpelling({ syncId, username });
    // Again after that request, so a removal made while BGG answered writes nothing.
    if (await this.#stopIfBlocked({ sync, username })) {
      return;
    }
    try {
      if (spelling !== null) {
        await confirmUsername(this.#database, {
          userId: sync.userId,
          username: spelling,
        });
      }
      await this.#storeFetchedCollection({ sync, username, collected });
    } catch (error) {
      if (context.isLastAttempt) {
        await this.#fail({ sync, username, error });
      }
      throw error;
    }
  }

  /**
   * BGG's own spelling of a user's name, or null when it is already stored or BGG gives none. A
   * failed request is logged, not thrown: the typed spelling stays, and the next sync asks again.
   */
  async #askSpelling({
    syncId,
    username,
  }: {
    syncId: string;
    username: string;
  }): Promise<string | null> {
    try {
      const user = await findUser(this.#database, { username });
      if (user === undefined || user.usernameConfirmed) {
        return null;
      }
      const spelling = await this.#users.fetchSpelling({ username });
      if (spelling === null) {
        this.#logger.warn("BGG gave no spelling for a username", {
          syncId,
          username,
        });
      }

      return spelling;
    } catch (error) {
      this.#logger.warn("Asking BGG how it spells a username failed", {
        syncId,
        username,
        error: describeJobError(error),
      });

      return null;
    }
  }

  /**
   * Runs one `thing` job: fetches its games, stores each with its links, marks each id BGG could
   * not give (`marksOfAnswer`) unless its game is stored, and queues the images that are new or
   * changed, writes the items of every sync that waits on the batch, then re-renders the games'
   * pages, so the items are written before any re-render; a slow web delays the next batch only
   * until its timeout starts the pause or the re-renders' time budget runs out. A sync whose write fails is failed on its own and the
   * others carry on. When the job itself fails, its last attempt fails every sync still waiting on
   * it and marks `unavailable` each id of the batch neither stored nor marked by then; the games
   * earlier batches stored stay, and the pages of the games this one stored are re-rendered all
   * the same.
   */
  async runThingJob(
    payload: ThingJobPayload,
    context: JobContext
  ): Promise<void> {
    const bggIds = sortedBatchIds(payload.bggIds);
    const batchKey = thingJobKey(bggIds);

    // Filled as each game's upsert commits, so every page stored re-renders even when a later
    // upsert or step fails.
    const storedIds: number[] = [];
    // A page waiting for one of these games shows that its fetch has started.
    await this.#announceGames(bggIds);
    // Filled once BGG's answer is marked, so a last attempt failing after it keeps those marks.
    const markedIds: number[] = [];
    try {
      await this.#storeThings({ bggIds, storedIds, markedIds });
      for (const awaiting of await this.#syncsAwaiting(batchKey)) {
        await this.#writeBatchFor({ ...awaiting, batchKey });
      }
    } catch (error) {
      if (context.isLastAttempt) {
        // First, since it never throws, so a failure while failing the syncs cannot skip it.
        await this.#markSpent({ bggIds, storedIds, markedIds });
        for (const { sync, username } of await this.#syncsAwaiting(batchKey)) {
          await this.#fail({ sync, username, error });
        }
      }
      throw error;
    } finally {
      await this.#revalidateStored(storedIds);
      // After the re-renders, so a page told of its game never opens the copy from before.
      await this.#announceGames(bggIds);
    }
  }

  /**
   * Refetches the next batch of games stored by an earlier version of the data and queues the job
   * for the batch after it (`REFRESH_OUTDATED_GAMES_JOB`). A batch whose last attempt fails is
   * passed over, so one bad batch never stops the rest; `MAX_FAILED_BATCHES` in a row end the pass.
   * The next daily pass asks again.
   */
  async runOutdatedGamesRefresh(
    { afterId, failed }: RefreshOutdatedGamesPayload,
    context: JobContext
  ): Promise<void> {
    const bggIds = await nextOutdatedGames(this.#database, { afterId });
    const lastId = bggIds.at(-1);
    if (lastId === undefined) {
      return;
    }

    const storedIds: number[] = [];
    try {
      await this.#storeThings({ bggIds, storedIds, markedIds: [] });
    } catch (error) {
      if (context.isLastAttempt && failed + 1 < MAX_FAILED_BATCHES) {
        await enqueueOutdatedGamesRefresh(this.#database, {
          afterId: lastId,
          failed: failed + 1,
        });
      }
      throw error;
    } finally {
      await this.#revalidateStored(storedIds);
    }
    this.#logger.info("Outdated games refetched", {
      asked: bggIds.length,
      stored: storedIds.length,
      lastId,
    });
    await enqueueOutdatedGamesRefresh(this.#database, { afterId: lastId });
  }

  /** Tells the pages waiting on these games to look again. A failure only delays them. */
  async #announceGames(bggIds: number[]): Promise<void> {
    try {
      await notifyGameChanges(this.#database, { bggIds });
    } catch (error) {
      this.#logger.warn("Announcing a batch's games failed", {
        batchKey: thingJobKey(bggIds),
        error: describeJobError(error),
      });
    }
  }

  /**
   * The syncs waiting on a batch this job runs, read under `SYNC_REQUEST_LOCK_KEY`. A collection
   * job that saw the batch still waiting joins it in a transaction holding that lock, so the read
   * waits for its commit and finds its sync; one that takes the lock later sees the batch running
   * and queues its own.
   */
  #syncsAwaiting(batchKey: string): Promise<RunningCollectionSync[]> {
    return this.#database.transaction(async (transaction) => {
      await lockForTransaction(transaction, { key: SYNC_REQUEST_LOCK_KEY });
      return listSyncsAwaitingBatch(transaction, { batchKey });
    });
  }

  /**
   * Marks `unavailable` each id of a batch whose last attempt failed, but for those this attempt
   * stored or marked. A failure to mark is logged, not thrown, so the job's own error is the one
   * the queue keeps.
   */
  async #markSpent({
    bggIds,
    storedIds,
    markedIds,
  }: {
    bggIds: number[];
    storedIds: number[];
    markedIds: number[];
  }): Promise<void> {
    const settled = new Set([...storedIds, ...markedIds]);
    try {
      await this.#recordMarks({
        marks: bggIds
          .filter((bggId) => !settled.has(bggId))
          .map((bggId) => ({ bggId, kind: "unavailable" })),
        others: [],
      });
    } catch (error) {
      this.#logger.warn("Marking a failed batch's games unavailable failed", {
        batchKey: thingJobKey(bggIds),
        error: describeJobError(error),
      });
    }
  }

  /**
   * Records `marks`, skipping every id whose game is stored, and logs each mark written with the
   * type BGG gave an id of another kind. Returns the ids marked.
   */
  async #recordMarks({
    marks,
    others,
  }: {
    marks: GameMarkInput[];
    others: BggThingResult["others"];
  }): Promise<number[]> {
    const marked = await recordGameMarks(this.#database, {
      marks,
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
    const kinds = new Map(marks.map((mark) => [mark.bggId, mark.kind]));
    const types = new Map(others.map((other) => [other.bggId, other.type]));
    for (const bggId of marked) {
      this.#logger.info("Game id marked as one BGG could not give", {
        bggId,
        kind: kinds.get(bggId) ?? null,
        type: types.get(bggId) ?? null,
      });
    }

    return marked;
  }

  /**
   * Fetches the games of one batch and stores them, each with its new or changed image queued in
   * the same transaction, since a retry would find the changed URL stored and queue nothing. Then
   * marks the ids BGG could not give. Pushes each game's id into `storedIds` as its upsert
   * commits, and the marked ids into `markedIds` once they are, so the caller knows what was
   * settled when a later step throws.
   */
  async #storeThings({
    bggIds,
    storedIds,
    markedIds,
  }: {
    bggIds: number[];
    storedIds: number[];
    markedIds: number[];
  }): Promise<void> {
    const answer = await this.#bgg.fetchThings({ bggIds });
    const { things, rejected } = answer;
    this.#reportRejected(rejected);
    const before = await listGames(this.#database, { bggIds });
    const previousImages = new Map(
      before.map((game) => [game.id, game.imageUrlRaw])
    );
    // An id BGG does not know, or lists as another kind of thing, is missing from `things`, so
    // no game is stored for it.
    for (const thing of things) {
      const game = await this.#database.transaction(async (transaction) => {
        const saved = await upsertGame(transaction, {
          game: toGameInput({ thing }),
          links: toGameLinks({ thing }),
          tags: [...thing.categories, ...thing.mechanics],
        });
        const isChanged =
          previousImages.has(saved.id) &&
          previousImages.get(saved.id) !== saved.imageUrlRaw;
        await this.#queueImages({
          database: transaction,
          games: [saved],
          changedImageIds: new Set(isChanged ? [saved.id] : []),
        });

        return saved;
      });
      storedIds.push(game.id);
    }
    // After the upserts, so an id stored before or during the job gets no mark.
    markedIds.push(
      ...(await this.#recordMarks({
        marks: marksOfAnswer({ bggIds, answer }),
        others: answer.others,
      }))
    );
  }

  /**
   * Asks apps/web to re-render the stored games, whose pages would otherwise show the old data
   * until their cache expires. When a request times out, or every request of a group of more than
   * one fails, the web is taken to be slow or down: the rest of the batch is skipped, and the
   * batches stored in the next minute skip it with a warning, so each does not wait out a timeout.
   * A web that answers slowly gets `REVALIDATION_BUDGET_MILLISECONDS` a batch, and a stopping worker
   * sends no further group; what is left out then is logged.
   * Never throws: the games are stored, and their pages catch up when their cache expires.
   */
  async #revalidateStored(bggIds: number[]): Promise<void> {
    if (bggIds.length === 0) {
      return;
    }
    if (this.#now().getTime() < this.#revalidationPausedUntil) {
      this.#logger.warn(
        "Revalidating the game pages skipped, since the web failed recently",
        { skipped: bggIds.length }
      );
      return;
    }
    const result = await revalidateGames({
      bggIds,
      revalidate: this.#revalidate,
      logger: this.#logger,
      abortSignal: this.#abortSignal,
      now: this.#now,
    });
    if (result.stopped) {
      this.#revalidationPausedUntil =
        this.#now().getTime() + REVALIDATION_PAUSE_MILLISECONDS;
    }
  }

  /**
   * Takes the batch off one waiting sync and writes its items, in one transaction. A failure here
   * fails that sync alone, so one bad collection never holds up the others waiting on the batch.
   */
  async #writeBatchFor({
    sync,
    username,
    batchKey,
  }: {
    sync: CollectionSync;
    username: string;
    batchKey: string;
  }): Promise<void> {
    if (await this.#stopIfBlocked({ sync, username })) {
      return;
    }
    try {
      await this.#database.transaction(async (transaction) => {
        const current = await removeAwaitedBatch(transaction, {
          syncId: sync.id,
          batchKey,
        });
        if (current === undefined) {
          return;
        }
        await this.#writeItems({
          database: transaction,
          sync: current,
          username,
          awaitedBatchKeys: current.awaitedBatchKeys,
        });
      });
    } catch (error) {
      await this.#fail({ sync, username, error });
    }
  }

  /** Fails a sync whose username was removed on request, before any BGG call or write for it. */
  async #stopIfBlocked({
    sync,
    username,
  }: {
    sync: CollectionSync;
    username: string;
  }): Promise<boolean> {
    if (!(await isUsernameBlocked(this.#database, { username }))) {
      return false;
    }
    await finishCollectionSync(this.#database, {
      syncId: sync.id,
      outcome: {
        status: "failed",
        reason: "fetch_failed",
        error: "The username was removed on request",
      },
    });

    return true;
  }

  async #fail({
    sync,
    username,
    error,
  }: {
    sync: CollectionSync;
    username: string;
    error: unknown;
  }): Promise<void> {
    const reason = failureReasonOf(error);
    const message = describeJobError(error);
    await finishCollectionSync(this.#database, {
      syncId: sync.id,
      outcome: { status: "failed", reason, error: message },
    });
    this.#logger.warn("Collection sync failed", {
      syncId: sync.id,
      username,
      reason,
      error: message,
    });
  }

  /**
   * Queues the collection job again under the same key, further out the longer BGG has been
   * building, carrying the time of the first request, or fails the sync after 30 minutes.
   * The page is told that BGG is building.
   */
  async #askAgainLater({
    payload,
    sync,
    firstRequestAt,
  }: {
    payload: CollectionJobPayload;
    sync: CollectionSync;
    firstRequestAt: Date;
  }): Promise<void> {
    const now = this.#now();
    const buildingSeconds =
      (now.getTime() - firstRequestAt.getTime()) / MILLISECONDS_PER_SECOND;
    if (buildingSeconds >= COLLECTION_BUILDING_LIMIT_SECONDS) {
      await this.#fail({
        sync,
        username: payload.username,
        error: new BggStillBuildingError({
          url: `collection of ${payload.username}`,
        }),
      });
      return;
    }

    await markCollectionSyncBuilding(this.#database, {
      syncId: sync.id,
      since: firstRequestAt,
    });
    const current = await getCollectionSync(this.#database, {
      syncId: sync.id,
    });
    await enqueueJob(this.#database, {
      job: COLLECTION_JOB,
      payload: { ...payload, firstRequestAt: firstRequestAt.toISOString() },
      jobKey: collectionJobKey(payload.username),
      priority: current === undefined ? sync.priority : current.priority,
      runAt: new Date(
        now.getTime() +
          collectionBuildingRetrySeconds({ buildingSeconds }) *
            MILLISECONDS_PER_SECOND
      ),
      jobKeyMode: "replace",
    });
  }

  /**
   * Queues the images the collection's fresh stored games still lack, then records the fetched
   * collection on the sync, queues the batches it needs or joins the ones already queued, and
   * writes the items whose games are stored, in one transaction under `SYNC_REQUEST_LOCK_KEY`, so
   * a visitor's request never queues or raises a batch between this job's read of the queue and
   * its writes. The images go first and outside the lock: a few thousand of them take seconds,
   * which would hold every visitor's request past the web's query bound, and their jobs are keyed,
   * so a retry after a later failure queues none twice.
   */
  async #storeFetchedCollection({
    sync,
    username,
    collected,
  }: {
    sync: CollectionSync;
    username: string;
    collected: CollectedGame[];
  }): Promise<void> {
    const fetchedItems = collected.map(toFetchedItem);
    const ids = [...new Set(fetchedItems.map((item) => item.bggGameId))];

    await this.#database.transaction(async (transaction) => {
      await this.#queueImages({
        database: transaction,
        games: await this.#freshGames({ database: transaction, ids }),
        changedImageIds: new Set(),
      });
    });
    await this.#database.transaction(async (transaction) => {
      // First, as every request takes it first, so the two never wait on each other's row locks.
      await lockForTransaction(transaction, { key: SYNC_REQUEST_LOCK_KEY });
      // A refresh may have moved the sync up since this job read it, so the priority is read here.
      // A refresh that comes meanwhile waits for this commit on the lock, and then reads the sync
      // with the batches queued here, which it raises.
      const current = await lockCollectionSync(transaction, {
        syncId: sync.id,
      });
      const priority = current === undefined ? sync.priority : current.priority;
      const fresh = await this.#freshGames({ database: transaction, ids });
      const freshIds = new Set(fresh.map((game) => game.id));
      const awaitedBatchKeys = await this.#queueBatches({
        database: transaction,
        priority,
        neededIds: ids.filter((id) => !freshIds.has(id)),
      });

      await recordFetchedCollection(transaction, {
        syncId: sync.id,
        fetchedItems,
        awaitedBatchKeys,
        storedCount: 0,
      });
      await this.#writeItems({
        database: transaction,
        sync: { ...sync, fetchedItems },
        username,
        awaitedBatchKeys,
      });
    });
  }

  /** The stored games among `ids` that are fresh enough not to be asked of BGG again. */
  async #freshGames({
    database,
    ids,
  }: {
    database: DatabaseExecutor;
    ids: number[];
  }): Promise<BggGame[]> {
    const stored = await listGames(database, { bggIds: ids });
    const now = this.#now();

    return stored.filter(
      (game) =>
        !isOlderThan({
          timestamp: game.updatedAt,
          now,
          maxAgeSeconds: GAME_MAX_AGE_SECONDS,
        })
    );
  }

  /**
   * Returns the keys of the `thing` batches holding `neededIds`. A game already in a batch another
   * sync queued, and not yet started, is waited on there, and that batch is moved up to this sync's
   * priority when it is lower; the rest are queued in new batches of 20 at this sync's priority. A
   * running batch is never joined: it may have read its waiting syncs already, and would leave
   * this one waiting for good.
   */
  async #queueBatches({
    database,
    priority,
    neededIds,
  }: {
    database: DatabaseExecutor;
    priority: number;
    neededIds: number[];
  }): Promise<string[]> {
    const remaining = new Set(neededIds);
    const awaited: string[] = [];
    if (remaining.size === 0) {
      return awaited;
    }

    for (const queued of await listQueuedJobs(database, {
      task: THING_JOB.name,
    })) {
      if (queued.running) {
        continue;
      }
      const batchIds = thingJobIds(queued.key);
      if (!batchIds.some((id) => remaining.has(id))) {
        continue;
      }
      awaited.push(queued.key);
      for (const id of batchIds) {
        remaining.delete(id);
      }
    }
    await raiseJobPriority(database, {
      task: THING_JOB.name,
      keys: awaited,
      priority,
    });

    const newIds = sortedBatchIds([...remaining]);
    for (let start = 0; start < newIds.length; start += THING_BATCH_SIZE) {
      const bggIds = newIds.slice(start, start + THING_BATCH_SIZE);
      const jobKey = thingJobKey(bggIds);
      await enqueueJob(database, {
        job: THING_JOB,
        payload: { bggIds },
        jobKey,
        priority,
        jobKeyMode: "preserve_run_at",
      });
      awaited.push(jobKey);
    }

    return awaited;
  }

  /**
   * Writes a sync's items whose games are stored, with the sort order and the expansion filter
   * recomputed over the whole collection, and records the batches it still waits on. With none
   * left it finishes the sync: items BGG no longer lists are removed, and the fetch time and game
   * count are set. Until then the items of the earlier copy stay, so a failure never shrinks it.
   */
  async #writeItems({
    database,
    sync,
    username,
    awaitedBatchKeys,
  }: {
    database: DatabaseExecutor;
    sync: CollectionSync;
    username: string;
    awaitedBatchKeys: string[];
  }): Promise<void> {
    const fetched = sync.fetchedItems;
    if (fetched === null) {
      throw new Error(`Sync ${sync.id} has no fetched collection to write`);
    }
    const fetchedIds = [...new Set(fetched.map((item) => item.bggGameId))];
    const pendingIds = idsOfBatches(awaitedBatchKeys);
    const storedCount = fetchedIds.filter((id) => !pendingIds.has(id)).length;

    const wanted = await this.#wantedEntries({ database, fetched });
    const finished = awaitedBatchKeys.length === 0;
    const entries = finished
      ? wanted
      : [
          ...wanted,
          ...(await this.#earlierEntries({
            database,
            userId: sync.userId,
            wanted,
          })),
        ];
    const now = this.#now();

    await writeCollectionItems(database, {
      userId: sync.userId,
      source: this.#provider.transport,
      items: inSortOrder(entries),
      fetchedAt: finished ? now : undefined,
      dataVersion: finished ? COLLECTION_DATA_VERSION : undefined,
    });
    await recordCollectionSyncProgress(database, {
      syncId: sync.id,
      storedCount,
    });
    if (finished) {
      await finishCollectionSync(database, {
        syncId: sync.id,
        outcome: { status: "succeeded" },
      });
      this.#logger.info("Collection sync succeeded", {
        syncId: sync.id,
        username,
        games: storedCount,
      });
    }
  }

  /**
   * The fetched entries whose games are stored. Games BGG does not know are dropped, and so is
   * an expansion none of whose base games is a base game in this collection.
   */
  async #wantedEntries({
    database,
    fetched,
  }: {
    database: DatabaseExecutor;
    fetched: FetchedItem[];
  }): Promise<KnownEntry[]> {
    const games = await listGames(database, {
      bggIds: fetched.map((item) => item.bggGameId),
    });
    const gamesById = new Map(games.map((game) => [game.id, game]));
    const baseGamesOf = await this.#baseGamesOfExpansions({ database, games });

    const seen = new Set<number>();
    const known: KnownEntry[] = fetched.flatMap((item) => {
      const game = gamesById.get(item.bggGameId);
      // BGG lists a game once per owned copy; the first entry stands.
      if (game === undefined || seen.has(item.bggGameId)) {
        return [];
      }
      seen.add(item.bggGameId);
      return [{ item, game }];
    });
    const baseGameIds = new Set(
      known
        .filter(({ game }) => game.type === "base_game")
        .map(({ game }) => game.id)
    );

    return known.filter(
      ({ game }) =>
        game.type === "base_game" ||
        (baseGamesOf.get(game.id) ?? []).some((baseGameId) =>
          baseGameIds.has(baseGameId)
        )
    );
  }

  /** The stored items not among `wanted`, kept in the order until the sync finishes. */
  async #earlierEntries({
    database,
    userId,
    wanted,
  }: {
    database: DatabaseExecutor;
    userId: string;
    wanted: KnownEntry[];
  }): Promise<KnownEntry[]> {
    const wantedIds = new Set(wanted.map(({ game }) => game.id));
    const earlier = (await listCollectionItems(database, { userId })).filter(
      (item) => !wantedIds.has(item.bggGameId)
    );
    const games = await listGames(database, {
      bggIds: earlier.map((item) => item.bggGameId),
    });
    const gamesById = new Map(games.map((game) => [game.id, game]));

    return earlier.flatMap((item) => {
      const game = gamesById.get(item.bggGameId);
      return game === undefined ? [] : [{ item: toUnorderedItem(item), game }];
    });
  }

  /** The base game ids each stored expansion among `games` names, from its stored links. */
  async #baseGamesOfExpansions({
    database,
    games,
  }: {
    database: DatabaseExecutor;
    games: BggGame[];
  }): Promise<Map<number, number[]>> {
    const links = await listGameLinks(database, {
      gameIds: games
        .filter((game) => game.type === "expansion")
        .map((game) => game.id),
      kind: "expansion_for",
    });
    const baseGamesOf = new Map<number, number[]>();
    for (const link of links) {
      baseGamesOf.set(link.gameId, [
        ...(baseGamesOf.get(link.gameId) ?? []),
        link.linkedId,
      ]);
    }

    return baseGamesOf;
  }

  /** Logs each game whose data did not match the schema; its new data is never stored. */
  #reportRejected(rejected: RejectedThing[]): void {
    for (const entry of rejected) {
      this.#logger.warn("BGG served a game that did not match the schema", {
        reason: "malformed_bgg_game",
        bggId: entry.bggId,
        problem: entry.reason,
      });
    }
  }

  /**
   * Queues a cover job for each game that has a source image but lacks a processed size of it, and
   * for each whose source URL changed, so the stored images are redone. Every size is built from
   * that one URL, so a change to BGG's thumbnail URL alone redoes nothing. An unchanged, processed
   * cover that only lacks a smaller size waits behind new covers, as the daily sweep queues it.
   */
  async #queueImages({
    database,
    games,
    changedImageIds,
  }: {
    database: DatabaseExecutor;
    games: BggGame[];
    changedImageIds: Set<number>;
  }): Promise<void> {
    const withSource = games.filter((game) => game.imageUrlRaw !== null);
    const assets = await listImageAssets(database, {
      bggGameIds: withSource.map((game) => game.id),
    });
    const processed = new Set(
      assets.map((asset) => `${asset.bggGameId}:${asset.kind}`)
    );

    for (const game of withSource) {
      const isChanged = changedImageIds.has(game.id);
      const isComplete = imageKind.enumValues.every((kind) =>
        processed.has(`${game.id}:${kind}`)
      );
      if (isComplete && !isChanged) {
        continue;
      }
      const hasCurrentCover = !isChanged && processed.has(`${game.id}:cover`);
      await enqueueImageJob(database, {
        bggGameId: game.id,
        priority: hasCurrentCover
          ? JOB_PRIORITY.imageBackfill
          : JOB_PRIORITY.image,
      });
    }
  }
}
