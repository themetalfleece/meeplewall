import { BggHttpError, BggTimeoutError } from "@meeplewall/boardgamegeek/http";
import { type Change, listenForChanges } from "@meeplewall/db/changes";
import { blockUsername } from "@meeplewall/db/repositories/blocked-usernames";
import {
  getCollectionSync,
  getLatestCollectionSync,
  recordFetchedCollection,
} from "@meeplewall/db/repositories/collection-syncs";
import {
  getCollectionByUsername,
  upsertCollection,
} from "@meeplewall/db/repositories/collections";
import {
  getGame,
  listGameLinks,
  upsertGame,
} from "@meeplewall/db/repositories/games";
import {
  getFreshGameMark,
  recordGameMarks,
} from "@meeplewall/db/repositories/not-found-games";
import { isUsernameUnknown } from "@meeplewall/db/repositories/not-found-usernames";
import { listGameTags } from "@meeplewall/db/repositories/tags";
import { findUser } from "@meeplewall/db/repositories/users";
import { bggGames } from "@meeplewall/db/schema/bgg-games";
import { collectionItems } from "@meeplewall/db/schema/collection-items";
import {
  collectionSyncs,
  type FetchedItem,
} from "@meeplewall/db/schema/collection-syncs";
import {
  type ImageKind,
  imageKind,
  type RefreshSource,
} from "@meeplewall/db/schema/enums";
import { imageAssets } from "@meeplewall/db/schema/image-assets";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "@meeplewall/db/testing/vitest";
import { IMAGE_JOB, imageJobKey } from "@meeplewall/jobs/image-job";
import {
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
} from "@meeplewall/jobs/queue";
import {
  defineTask,
  type JobContext,
  runJobsOnce,
  type TaskHandler,
} from "@meeplewall/jobs/runner";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { estimateBoxSize } from "../box-size/box-estimate.ts";
import { GAME_DATA_VERSION } from "../games/data-version.ts";
import { toGameInput, toGameLinks } from "../games/game-input.ts";
import { SYNC_REQUEST_LOCK_KEY } from "../requests/caps.ts";
import {
  COLLECTION_BUILDING_LIMIT_SECONDS,
  GAME_MARK_MAX_AGE_SECONDS,
  SYNC_THROTTLE_SECONDS,
} from "../requests/freshness.ts";
import { requestGameFetch } from "../requests/request-game.ts";
import {
  requestCollectionSync,
  type SyncRequester,
} from "../requests/request-sync.ts";
import {
  bggThing,
  FakeBggThingClient,
  FakeBggUserClient,
  FakeCollectionProvider,
  FakeRevalidateTimeoutError,
  measuredVersion,
  RecordingLogger,
  RecordingRevalidate,
} from "../testing/bgg-fakes.ts";
import type { CollectedGame } from "./collection-provider.ts";
import {
  CollectionSyncService,
  marksOfAnswer,
} from "./collection-sync-service.ts";
import {
  COLLECTION_JOB,
  collectionJobKey,
  THING_JOB,
  thingJobIds,
  thingJobKey,
} from "./jobs.ts";
import { REVALIDATION_PAUSE_MILLISECONDS } from "./revalidate-games.ts";

const serverUrl = await resolveTestServerUrl();

const AZUL = bggThing({ bggId: 230802, name: "Azul" });
const CATAN = bggThing({ bggId: 13, name: "CATAN" });
const BARE = bggThing({ bggId: 7, name: "Bare Box", imageUrl: null });
const ZOO = bggThing({ bggId: 11, name: "Zoo Keepers" });
const SEAFARERS = bggThing({
  bggId: 325,
  name: "Catan: Seafarers",
  type: "boardgameexpansion",
  relations: [
    { id: 999_001, name: "A Catan nobody owns", kind: "expansion_for" },
    { id: CATAN.bggId, name: CATAN.name, kind: "expansion_for" },
  ],
});
const AZUL_PROMO = bggThing({
  bggId: 8,
  name: "Azul: Promo Tile",
  type: "boardgameexpansion",
  relations: [{ id: AZUL.bggId, name: AZUL.name, kind: "expansion_for" }],
});
/** An expansion whose only base is another expansion. */
const SEAFARERS_SCENARIO = bggThing({
  bggId: 9,
  name: "Catan: Seafarers Scenario",
  type: "boardgameexpansion",
  relations: [
    { id: SEAFARERS.bggId, name: SEAFARERS.name, kind: "expansion_for" },
  ],
});

/** A provider whose every answer takes 61 seconds on `clock`, as a slow BGG would. */
class SlowProvider extends FakeCollectionProvider {
  readonly #clock: { time: number };

  constructor({
    clock,
    collections,
  }: {
    clock: { time: number };
    collections: Record<string, CollectedGame[]>;
  }) {
    super({ collections });
    this.#clock = clock;
  }

  override fetchCollection(options: {
    username: string;
  }): Promise<CollectedGame[] | null> {
    this.#clock.time += (COLLECTION_BUILDING_LIMIT_SECONDS / 2 + 1) * 1_000;
    return super.fetchCollection(options);
  }
}

/** A visitor whose bot check passed, behind one IP. */
const REQUESTER: SyncRequester = { verified: true, ipHash: "test-ip-hash" };

const FIRST_ATTEMPT: JobContext = {
  attempt: 1,
  maxAttempts: 3,
  isLastAttempt: false,
};

const LAST_ATTEMPT: JobContext = {
  attempt: 3,
  maxAttempts: 3,
  isLastAttempt: true,
};

/** An id no fake `thing` client serves. */
const UNKNOWN_ID = 999_999;

/** An id the marks tests have BGG answer as an accessory. */
const ACCESSORY_ID = 221_005;

/** A `thing` client that stores `game` itself, as another writer would, while BGG answers. */
class StoringThingClient extends FakeBggThingClient {
  readonly #store: () => Promise<unknown>;

  constructor({
    things,
    store,
  }: {
    things: ReturnType<typeof bggThing>[];
    store: () => Promise<unknown>;
  }) {
    super({ things });
    this.#store = store;
  }

  override async fetchThings(options: { bggIds: number[] }) {
    await this.#store();
    return super.fetchThings(options);
  }
}

describe("marksOfAnswer", () => {
  const answer = {
    things: [AZUL],
    rejected: [{ bggId: CATAN.bggId, reason: "name: Invalid input" }],
    others: [{ bggId: ACCESSORY_ID, type: "boardgameaccessory" }],
  };

  it("marks an id of another type, a malformed one and one left out, and no game", () => {
    expect(
      marksOfAnswer({
        bggIds: [AZUL.bggId, CATAN.bggId, ACCESSORY_ID, UNKNOWN_ID],
        answer,
      })
    ).toEqual([
      { bggId: CATAN.bggId, kind: "unavailable" },
      { bggId: ACCESSORY_ID, kind: "not_board_game" },
      { bggId: UNKNOWN_ID, kind: "unknown" },
    ]);
  });

  it("marks an id left out unavailable when an item's id could not be read", () => {
    expect(
      marksOfAnswer({
        bggIds: [AZUL.bggId, UNKNOWN_ID],
        answer: {
          ...answer,
          rejected: [{ bggId: null, reason: "id: Invalid input" }],
        },
      })
    ).toEqual([{ bggId: UNKNOWN_ID, kind: "unavailable" }]);
  });

  it("marks nothing when BGG served every id as a game", () => {
    expect(
      marksOfAnswer({
        bggIds: [AZUL.bggId],
        answer: { things: [AZUL], rejected: [], others: [] },
      })
    ).toEqual([]);
  });
});

function collected(
  bggId: number,
  overrides: Partial<CollectedGame> = {}
): CollectedGame {
  return {
    bggId,
    owned: true,
    previouslyOwned: false,
    forTrade: false,
    wantInTrade: false,
    wantToPlay: false,
    wantToBuy: false,
    wishlist: false,
    wishlistPriority: null,
    preordered: false,
    userRating: null,
    ...overrides,
  };
}

/** An owned entry as a collection job stores it on its sync. */
function fetchedItem(bggGameId: number): FetchedItem {
  const { bggId, ...flags } = collected(bggGameId);
  return { bggGameId: bggId, ...flags };
}

describe.skipIf(serverUrl === undefined)("CollectionSyncService", () => {
  const database = useTestDatabase(serverUrl);

  function createService({
    bgg = new FakeBggThingClient({
      things: [
        AZUL,
        CATAN,
        BARE,
        ZOO,
        SEAFARERS,
        AZUL_PROMO,
        SEAFARERS_SCENARIO,
      ],
    }),
    collections = {},
    provider = new FakeCollectionProvider({ collections }),
    users = new FakeBggUserClient(),
    logger = new RecordingLogger(),
    revalidate = new RecordingRevalidate(),
    abortSignal,
    now = () => new Date(),
  }: {
    bgg?: FakeBggThingClient;
    collections?: Record<string, CollectedGame[]>;
    provider?: FakeCollectionProvider;
    users?: FakeBggUserClient;
    logger?: RecordingLogger;
    revalidate?: Pick<RecordingRevalidate, "revalidate">;
    abortSignal?: AbortSignal;
    now?: () => Date;
  } = {}) {
    return new CollectionSyncService({
      database: database(),
      bgg,
      provider,
      users,
      logger,
      revalidate: revalidate.revalidate,
      abortSignal,
      now,
    });
  }

  /** The sync worker's BGG tasks, as `apps/sync-worker` registers them. */
  function tasksOf(service: CollectionSyncService): TaskHandler[] {
    return [
      defineTask(COLLECTION_JOB, (payload, context) =>
        service.runCollectionJob(payload, context)
      ),
      defineTask(THING_JOB, (payload, context) =>
        service.runThingJob(payload, context)
      ),
    ];
  }

  /** The collection task alone, so a test can stop before any `thing` job runs. */
  function collectionTaskOf(service: CollectionSyncService): TaskHandler[] {
    return [
      defineTask(COLLECTION_JOB, (payload, context) =>
        service.runCollectionJob(payload, context)
      ),
    ];
  }

  /** Runs every due job of `tasks`, one at a time, as the sync worker would. */
  function runQueue(tasks: TaskHandler[]) {
    return runJobsOnce({ pgPool: database().$client, tasks });
  }

  /** Makes every BGG job still to run due now: a retry after a failure, or a reschedule. */
  async function makeDue() {
    await database().execute(sql`
      select graphile_worker.reschedule_jobs(
        array(
          select id from graphile_worker.jobs
          where task_identifier in ('collection', 'thing')
            and attempts < max_attempts and locked_at is null
        ),
        run_at := now()
      )
    `);
  }

  /** Runs the queue, retries included, until no BGG job is left to run. */
  async function runUntilSettled(service: CollectionSyncService) {
    for (let round = 0; round < 10; round += 1) {
      await runQueue(tasksOf(service));
      const left = [
        ...(await listQueuedJobs(database(), { task: COLLECTION_JOB.name })),
        ...(await listQueuedJobs(database(), { task: THING_JOB.name })),
      ];
      if (left.length === 0) {
        return;
      }
      await makeDue();
    }
    throw new Error("The queue did not settle in 10 rounds");
  }

  async function request(username: string, source: RefreshSource = "api") {
    const requested = await requestCollectionSync(database(), {
      username,
      source,
      requester: REQUESTER,
    });
    if (requested.kind === "unknown" || requested.kind === "busy") {
      throw new Error(`Expected a sync for ${username}, got ${requested.kind}`);
    }
    return requested;
  }

  /** The batch keys a sync waits on. */
  async function awaitedBatches(syncId: string): Promise<string[]> {
    const sync = await getCollectionSync(database(), { syncId });
    return sync?.awaitedBatchKeys ?? [];
  }

  /** Queues a sync the way the web app does, then drains the queue the way the sync worker does. */
  async function startAndRun(service: CollectionSyncService, username: string) {
    const requested = await request(username);
    if (requested.kind !== "started") {
      throw new Error(`Expected a started sync, got ${requested.kind}`);
    }
    await runUntilSettled(service);
    const sync = await getCollectionSync(database(), {
      syncId: requested.sync.id,
    });
    if (sync === undefined) {
      throw new Error("The sync row is gone");
    }

    return { sync, outcome: { status: sync.status } };
  }

  /** Lets the next sync of `username` start, as if the throttle window had passed. */
  async function passThrottle(username: string) {
    const latest = await getLatestCollectionSync(database(), { username });
    if (latest === undefined) {
      return;
    }
    await database()
      .update(collectionSyncs)
      .set({
        queuedAt: new Date(Date.now() - (SYNC_THROTTLE_SECONDS + 1) * 1_000),
      })
      .where(eq(collectionSyncs.id, latest.id));
  }

  /** Every stored item of a user's collection, expansions included, in sort order. */
  async function storedItems(username: string) {
    const stored = await getCollectionByUsername(database(), { username });
    if (stored === undefined) {
      throw new Error(`No collection stored for ${username}`);
    }

    return database()
      .select()
      .from(collectionItems)
      .where(eq(collectionItems.collectionId, stored.collection.id))
      .orderBy(asc(collectionItems.sortIndex));
  }

  /** How many items a user's stored collection holds, 0 before any is stored. */
  async function storedItemCount(username: string): Promise<number> {
    const stored = await getCollectionByUsername(database(), { username });
    if (stored === undefined) {
      return 0;
    }

    return (await storedItems(username)).length;
  }

  /** The game id of every queued cover job. */
  async function queuedImages(): Promise<string[]> {
    const jobs = await listQueuedJobs(database(), { task: IMAGE_JOB.name });
    return jobs.map(({ key }) => key.replace(/^image:/, "")).sort();
  }

  /** The fresh mark of `bggId` by the sync worker's lifetimes, or undefined. */
  function freshMark(bggId: number) {
    return getFreshGameMark(database(), {
      bggId,
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
  }

  /** Every stored game mark as `<id>:<kind>`, by id. */
  async function storedMarks(): Promise<string[]> {
    const result = await database().execute(
      sql`select bgg_id, kind from not_found_games order by bgg_id`
    );
    return result.rows.map((row) => `${row.bgg_id}:${row.kind}`);
  }

  /** Makes a stored game old enough that the next sync asks BGG for it again. */
  async function makeStale(bggId: number) {
    await database()
      .update(bggGames)
      .set({ updatedAt: sql`now() - interval '31 days'` })
      .where(eq(bggGames.id, bggId));
  }

  describe("a sync", () => {
    it("stores the collection sorted by name with the user flags, and succeeds", async () => {
      const service = createService({
        collections: {
          alice: [
            collected(CATAN.bggId, { wantToPlay: true }),
            collected(AZUL.bggId, {
              owned: false,
              wishlist: true,
              wishlistPriority: 2,
              userRating: 8.5,
            }),
          ],
        },
      });

      const { sync, outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      expect(
        (await getCollectionSync(database(), { syncId: sync.id }))?.status
      ).toBe("succeeded");
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.collection).toMatchObject({
        source: "xmlapi2",
        itemCount: 2,
      });
      expect(stored?.items.map(({ game, item }) => [game.name, item])).toEqual([
        [
          "Azul",
          expect.objectContaining({
            owned: false,
            wishlist: true,
            wishlistPriority: 2,
            userRating: 8.5,
            sortIndex: 0,
          }),
        ],
        ["CATAN", expect.objectContaining({ wantToPlay: true, sortIndex: 1 })],
      ]);
    });

    it("asks for new games 20 at a time, and stores every batch", async () => {
      const things = [...Array(45).keys()].map((index) =>
        bggThing({ bggId: 1_000 + index, name: `Game ${index}` })
      );
      const bgg = new FakeBggThingClient({ things });
      const service = createService({
        bgg,
        collections: { alice: things.map((thing) => collected(thing.bggId)) },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      expect(bgg.requestedBatches.map((batch) => batch.length)).toEqual([
        20, 20, 5,
      ]);
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.collection.itemCount).toBe(45);
    });

    it("records its source, start, finish and counts on its row", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId), collected(CATAN.bggId)] },
      });

      const { sync } = await startAndRun(service, "alice");

      expect(sync).toMatchObject({
        status: "succeeded",
        source: "api",
        failureReason: null,
        awaitedBatchKeys: [],
        expectedCount: 2,
        storedCount: 2,
      });
      expect(sync.startedAt).toBeInstanceOf(Date);
      expect(sync.finishedAt).toBeInstanceOf(Date);
    });

    it("queues one cover job for each game with an image and none without", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId), collected(BARE.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(await queuedImages()).toEqual([String(AZUL.bggId)]);
    });

    it("queues no job for a cover already processed in every size", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: AZUL }) });
      await database()
        .insert(imageAssets)
        .values(
          imageKind.enumValues.map((kind) => ({
            bggGameId: AZUL.bggId,
            kind,
            storageKey: `covers/230802.${kind}.webp`,
            contentType: "image/webp",
            width: 1024,
            height: 1024,
            byteSize: 1,
            sideColor: "#123456",
            edgeColor: "#000000",
          }))
        );
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(await queuedImages()).toEqual([]);
    });

    it("removes the games BGG no longer lists once its last batch lands", async () => {
      await startAndRun(
        createService({
          collections: {
            alice: [collected(AZUL.bggId), collected(CATAN.bggId)],
          },
        }),
        "alice"
      );
      await passThrottle("alice");

      await startAndRun(
        createService({ collections: { alice: [collected(AZUL.bggId)] } }),
        "alice"
      );

      expect(
        (await storedItems("alice")).map(({ bggGameId }) => bggGameId)
      ).toEqual([AZUL.bggId]);
    });

    it("moves the time the collection was updated when BGG has nothing new", async () => {
      const first = new Date("2026-01-01T12:00:00Z");
      const second = new Date("2026-01-01T14:00:00Z");
      const clock = { now: first };
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
        now: () => clock.now,
      });
      await startAndRun(service, "alice");
      const before = await storedItems("alice");
      await passThrottle("alice");
      clock.now = second;

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      expect(await storedItems("alice")).toEqual(before);
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.collection.fetchedAt).toEqual(second);
    });

    it("runs its collection job once, however often the job is delivered", async () => {
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const service = createService({ provider });
      const requested = await request("alice");
      const payload = { username: "alice", syncId: requested.sync.id };

      await service.runCollectionJob(payload, FIRST_ATTEMPT);
      await service.runCollectionJob(payload, FIRST_ATTEMPT);

      expect(provider.requestedUsernames).toEqual(["alice"]);
    });
  });

  describe("the queue", () => {
    it("raises the batches a collection job queued while a refresh waited on it", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const visit = await request("alice");
      const pool = database().$client;
      const holder = await pool.connect();
      let refreshing: Promise<unknown> | undefined;
      try {
        // Holds the items table, so the job stops inside its store transaction, holding the
        // sync request lock and the sync's row, after it has queued its batch and before it
        // commits.
        await holder.query("begin");
        await holder.query(
          "lock table collection_items in access exclusive mode"
        );
        const running = runQueue(collectionTaskOf(service));
        await waitForBlockedQueries({ database: database(), count: 1 });
        refreshing = requestCollectionSync(database(), {
          username: "alice",
          source: "user",
          requester: REQUESTER,
        });
        await waitForBlockedQueries({ database: database(), count: 2 });
        await holder.query("commit");
        await running;
        await refreshing;
      } finally {
        holder.release();
      }

      const [batchKey] = await awaitedBatches(visit.sync.id);
      expect(batchKey).toBeDefined();
      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toEqual([
        { key: batchKey, priority: JOB_PRIORITY.refresh, running: false },
      ]);
    });

    it("asks BGG for nothing until the sync worker takes the collection job, then fetches the games in their own job", async () => {
      const bgg = new FakeBggThingClient({ things: [AZUL, CATAN] });
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId), collected(CATAN.bggId)] },
      });
      const service = createService({ bgg, provider });

      await request("alice");
      expect(provider.requestedUsernames).toEqual([]);

      await runQueue(collectionTaskOf(service));
      expect(provider.requestedUsernames).toEqual(["alice"]);
      expect(bgg.requestedBatches).toEqual([]);
      const ids = [AZUL.bggId, CATAN.bggId].sort(
        (first, second) => first - second
      );
      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toEqual([
        {
          key: `thing:${ids.join(",")}`,
          priority: JOB_PRIORITY.newCollection,
          running: false,
        },
      ]);

      await runQueue(tasksOf(service));
      expect(bgg.requestedBatches).toEqual([ids]);
    });

    it("waits on a game already queued by another sync instead of asking BGG for it again", async () => {
      const bgg = new FakeBggThingClient({ things: [AZUL, CATAN, ZOO] });
      const service = createService({
        bgg,
        collections: {
          alice: [collected(AZUL.bggId), collected(CATAN.bggId)],
          bob: [collected(AZUL.bggId), collected(ZOO.bggId)],
        },
      });
      await request("alice");
      await request("bob");

      await runUntilSettled(service);

      expect(bgg.requestedIds.filter((id) => id === AZUL.bggId)).toHaveLength(
        1
      );
      for (const username of ["alice", "bob"]) {
        expect(
          (await getLatestCollectionSync(database(), { username }))?.status
        ).toBe("succeeded");
      }
      expect(
        (await storedItems("bob")).map(({ bggGameId }) => bggGameId).sort()
      ).toEqual([AZUL.bggId, ZOO.bggId].sort());
    });

    it("queues a refresh's batches at the refresh's priority", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      await request("alice", "user");

      await runQueue(collectionTaskOf(service));

      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toEqual([
        {
          key: `thing:${AZUL.bggId}`,
          priority: JOB_PRIORITY.refresh,
          running: false,
        },
      ]);
    });

    it("moves a batch it waits on up to its own priority", async () => {
      const service = createService({
        collections: {
          alice: [collected(AZUL.bggId)],
          bob: [collected(AZUL.bggId)],
        },
      });
      await request("alice", "api");
      await runQueue(collectionTaskOf(service));

      await request("bob", "user");
      await runQueue(collectionTaskOf(service));

      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toEqual([
        {
          key: `thing:${AZUL.bggId}`,
          priority: JOB_PRIORITY.refresh,
          running: false,
        },
      ]);
    });
  });

  describe("progress", () => {
    it("stores each batch's games as it lands, and finishes with the last", async () => {
      const things = [...Array(25).keys()].map((index) =>
        bggThing({ bggId: 2_000 + index, name: `Game ${index}` })
      );
      const service = createService({
        bgg: new FakeBggThingClient({ things }),
        collections: { alice: things.map((thing) => collected(thing.bggId)) },
      });
      const requested = await request("alice");
      const syncId = requested.sync.id;
      await runQueue(collectionTaskOf(service));
      expect(await getCollectionSync(database(), { syncId })).toMatchObject({
        status: "running",
        expectedCount: 25,
        storedCount: 0,
      });
      const [firstBatch] = await awaitedBatches(syncId);
      if (firstBatch === undefined) {
        throw new Error("The sync waits on no batch");
      }

      await service.runThingJob(
        { bggIds: thingJobIds(firstBatch) },
        FIRST_ATTEMPT
      );

      expect(await getCollectionSync(database(), { syncId })).toMatchObject({
        status: "running",
        storedCount: 20,
      });
      const partial = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(partial?.collection).toMatchObject({
        fetchedAt: null,
        itemCount: 20,
      });

      await runUntilSettled(service);

      expect(await getCollectionSync(database(), { syncId })).toMatchObject({
        status: "succeeded",
        storedCount: 25,
      });
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.collection.itemCount).toBe(25);
      expect(stored?.collection.fetchedAt).toBeInstanceOf(Date);
    });
  });

  describe("when BGG is still building the collection", () => {
    it("asks again a few seconds later, and stores the collection once it is ready", async () => {
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      provider.stillBuildingFor(2);
      const service = createService({ provider });
      await request("alice");

      await runQueue(tasksOf(service));
      expect(provider.requestedUsernames).toHaveLength(1);
      // Rescheduled, not failed: no attempt is spent, and it waits a few seconds.
      const rescheduled = await database().execute(sql`
        select attempts, run_at > now() + interval '2 seconds' as later
        from graphile_worker.jobs where key = ${collectionJobKey("alice")}
      `);
      expect(rescheduled.rows).toEqual([{ attempts: 0, later: true }]);
      expect(
        await listQueuedJobs(database(), { task: COLLECTION_JOB.name })
      ).toEqual([
        {
          key: collectionJobKey("alice"),
          priority: JOB_PRIORITY.newCollection,
          running: false,
        },
      ]);

      await runUntilSettled(service);

      expect(provider.requestedUsernames).toHaveLength(3);
      expect(
        (await getLatestCollectionSync(database(), { username: "alice" }))
          ?.status
      ).toBe("succeeded");
    });

    it("asks less often the longer BGG has been building it", async () => {
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      provider.stillBuildingFor(100);
      const startedAt = new Date();
      const clock = { time: startedAt.getTime() };
      const service = createService({
        provider,
        now: () => new Date(clock.time),
      });
      await request("alice");
      await runQueue(tasksOf(service));

      clock.time += 5 * 60 * 1_000;
      await makeDue();
      await runQueue(tasksOf(service));

      const { rows } = await database().execute(sql`
        select run_at = ${new Date(clock.time + 50_000).toISOString()}::timestamptz as later
        from graphile_worker.jobs where key = ${collectionJobKey("alice")}
      `);
      expect(rows).toEqual([{ later: true }]);
      expect(
        await getLatestCollectionSync(database(), { username: "alice" })
      ).toMatchObject({ status: "running", bggBuildingSince: startedAt });
    });

    it("counts the 30 minutes from the first request sent, not from BGG's first answer", async () => {
      const clock = { time: Date.now() };
      const provider = new SlowProvider({
        clock,
        collections: { alice: [collected(AZUL.bggId)] },
      });
      provider.stillBuildingFor(100);
      const service = createService({
        provider,
        now: () => new Date(clock.time),
      });
      await request("alice");

      // Each answer takes 901 seconds: sent at 0 and 901, the second answer comes at 1802.
      for (let round = 0; round < 2; round += 1) {
        await runQueue(tasksOf(service));
        await makeDue();
      }

      expect(provider.requestedUsernames).toHaveLength(2);
      expect(
        await getLatestCollectionSync(database(), { username: "alice" })
      ).toMatchObject({ status: "failed", failureReason: "bgg_unavailable" });
    });

    it("fails with BGG unavailable once 30 minutes have passed since the first request", async () => {
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      provider.stillBuildingFor(100);
      const clock = { time: Date.now() };
      const service = createService({
        provider,
        now: () => new Date(clock.time),
      });
      await request("alice");

      // Asked at 0, 901 and 1802 seconds: the third answer is past the limit.
      for (let round = 0; round < 3; round += 1) {
        await runQueue(tasksOf(service));
        clock.time += (COLLECTION_BUILDING_LIMIT_SECONDS / 2 + 1) * 1_000;
        await makeDue();
      }

      expect(provider.requestedUsernames).toHaveLength(3);
      expect(
        await getLatestCollectionSync(database(), { username: "alice" })
      ).toMatchObject({ status: "failed", failureReason: "bgg_unavailable" });
      expect(
        await listQueuedJobs(database(), { task: COLLECTION_JOB.name })
      ).toEqual([]);
    });
  });

  describe("when one waiting sync's write fails", () => {
    it("fails that sync alone, and the others waiting on the batch still finish", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const alice = await request("alice");
      await runQueue(collectionTaskOf(service));
      const [batchKey] = await awaitedBatches(alice.sync.id);
      if (batchKey === undefined) {
        throw new Error("Alice's sync waits on no batch");
      }
      const bob = await request("bob");
      await recordFetchedCollection(database(), {
        syncId: bob.sync.id,
        fetchedItems: [],
        awaitedBatchKeys: [batchKey],
        storedCount: 0,
      });
      // A sync with no fetched list cannot be written, which stands in for any failed write.
      await database()
        .update(collectionSyncs)
        .set({ fetchedItems: null })
        .where(eq(collectionSyncs.id, bob.sync.id));

      await service.runThingJob(
        { bggIds: thingJobIds(batchKey) },
        FIRST_ATTEMPT
      );

      expect(
        await getCollectionSync(database(), { syncId: bob.sync.id })
      ).toMatchObject({ status: "failed", failureReason: "fetch_failed" });
      expect(
        await getCollectionSync(database(), { syncId: alice.sync.id })
      ).toMatchObject({ status: "succeeded" });
    });
  });

  describe("when BGG fails", () => {
    it("retries the collection job, then fails the sync with BGG unavailable and keeps the stored copy", async () => {
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const service = createService({ provider });
      await startAndRun(service, "alice");
      await passThrottle("alice");
      provider.failWith(new BggHttpError({ status: 500, url: "collection" }));

      const { sync } = await startAndRun(service, "alice");

      expect(provider.requestedUsernames).toHaveLength(4);
      expect(sync).toMatchObject({
        status: "failed",
        failureReason: "bgg_unavailable",
      });
      expect(
        (await storedItems("alice")).map(({ bggGameId }) => bggGameId)
      ).toEqual([AZUL.bggId]);
    });

    it("fails the sync with BGG unavailable when BGG misses every request's deadline", async () => {
      const provider = new FakeCollectionProvider({ collections: {} });
      provider.failWith(new BggTimeoutError({ url: "collection" }));

      const { sync } = await startAndRun(createService({ provider }), "alice");

      expect(sync).toMatchObject({
        status: "failed",
        failureReason: "bgg_unavailable",
      });
    });

    it("stores a failed store's query, with its placeholders, and its cause and code in the sync's error, never its bound values", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      await database().execute(
        sql`alter table collection_syncs add constraint refuse_fetched_items check (fetched_items is null) not valid`
      );
      try {
        const { sync } = await startAndRun(service, "alice");

        expect(sync.error).toContain(
          'update "collection_syncs" set "fetched_items" = $1'
        );
        expect(sync.error).toContain("refuse_fetched_items");
        expect(sync.error).toContain("(code 23514)");
        expect(sync.error).not.toContain("params");
        expect(sync.error).not.toContain("bggGameId");
      } finally {
        await database().execute(
          sql`alter table collection_syncs drop constraint refuse_fetched_items`
        );
      }
    });

    it("fails the sync on the collection job's last attempt when storing the fetched list fails", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      // Refuses any fetched list from here on, which stands in for any failed store.
      await database().execute(
        sql`alter table collection_syncs add constraint refuse_fetched_items check (fetched_items is null) not valid`
      );
      try {
        const { sync } = await startAndRun(service, "alice");

        expect(sync).toMatchObject({
          status: "failed",
          failureReason: "fetch_failed",
        });
      } finally {
        await database().execute(
          sql`alter table collection_syncs drop constraint refuse_fetched_items`
        );
      }
    });

    it("fails the sync with BGG unavailable when a batch fails, keeping the games earlier batches stored and the earlier copy", async () => {
      const things = [...Array(25).keys()].map((index) =>
        bggThing({ bggId: 3_000 + index, name: `Game ${index}` })
      );
      const bgg = new FakeBggThingClient({ things: [...things, CATAN] });
      await startAndRun(
        createService({
          bgg,
          collections: { alice: [collected(CATAN.bggId)] },
        }),
        "alice"
      );
      await passThrottle("alice");
      const service = createService({
        bgg,
        collections: { alice: things.map((thing) => collected(thing.bggId)) },
      });
      const requested = await request("alice");
      await runQueue(collectionTaskOf(service));
      const [firstBatch] = await awaitedBatches(requested.sync.id);
      if (firstBatch === undefined) {
        throw new Error("The sync waits on no batch");
      }
      await service.runThingJob(
        { bggIds: thingJobIds(firstBatch) },
        FIRST_ATTEMPT
      );
      bgg.failWith(new BggHttpError({ status: 503, url: "thing" }));

      await runUntilSettled(service);

      expect(
        await getCollectionSync(database(), { syncId: requested.sync.id })
      ).toMatchObject({ status: "failed", failureReason: "bgg_unavailable" });
      const items = (await storedItems("alice")).map(
        ({ bggGameId }) => bggGameId
      );
      expect(items).toHaveLength(21);
      expect(items).toContain(CATAN.bggId);
    });
  });

  describe("an unknown or removed username", () => {
    it("leaves only the not-found mark for a name BGG does not know", async () => {
      await request("ghost");

      await runUntilSettled(createService());

      expect(await findUser(database(), { username: "ghost" })).toBeUndefined();
      expect(
        await isUsernameUnknown(database(), {
          username: "ghost",
          maxAgeSeconds: 3_600,
        })
      ).toBe(true);
    });

    it("deletes a stored user's copy when BGG no longer knows the name", async () => {
      await startAndRun(
        createService({ collections: { alice: [collected(AZUL.bggId)] } }),
        "alice"
      );
      await passThrottle("alice");

      await request("alice");
      await runUntilSettled(createService());

      expect(
        await getCollectionByUsername(database(), { username: "alice" })
      ).toBeUndefined();
      expect(
        await isUsernameUnknown(database(), {
          username: "alice",
          maxAgeSeconds: 3_600,
        })
      ).toBe(true);
    });

    describe("BGG's spelling of the username", () => {
      const COLLECTIONS = { alice: [collected(AZUL.bggId)] };

      function storedUser() {
        return findUser(database(), { username: "alice" });
      }

      it("replaces the typed one at the first sync, before the collection finishes, and is never asked for again", async () => {
        const users = new FakeBggUserClient({ spellings: { alice: "Alice" } });
        const service = createService({ users, collections: COLLECTIONS });
        const { sync } = await request("ALICE");

        await runQueue(collectionTaskOf(service));
        expect(
          await getCollectionSync(database(), { syncId: sync.id })
        ).toMatchObject({ status: "running" });
        expect(await storedUser()).toMatchObject({
          bggUsername: "Alice",
          usernameConfirmed: true,
        });

        await runUntilSettled(service);
        await passThrottle("alice");
        const { outcome } = await startAndRun(service, "aLiCe");
        expect(outcome).toEqual({ status: "succeeded" });
        expect(users.requestedUsernames).toEqual(["ALICE"]);
        expect((await storedUser())?.bggUsername).toBe("Alice");
      });

      it("is learnt at the next sync of a user stored before it was asked for, its copy kept", async () => {
        await upsertCollection(database(), {
          username: "ALICE",
          source: "xmlapi2",
          fetchedAt: new Date(),
          items: [],
        });
        const before = await storedUser();

        await startAndRun(
          createService({
            users: new FakeBggUserClient({ spellings: { alice: "Alice" } }),
            collections: COLLECTIONS,
          }),
          "ALICE"
        );

        expect(await storedUser()).toMatchObject({
          id: before?.id,
          bggUsername: "Alice",
          usernameConfirmed: true,
        });
        expect(await storedItemCount("alice")).toBe(1);
      });

      it("keeps the typed one when BGG fails or gives none, finishing the sync, and asks once at the next", async () => {
        const users = new FakeBggUserClient({ spellings: { alice: null } });
        const logger = new RecordingLogger();
        const service = createService({
          users,
          logger,
          collections: COLLECTIONS,
        });
        users.failWith(new BggHttpError({ status: 503, url: "user" }));

        expect((await startAndRun(service, "ALICE")).outcome).toEqual({
          status: "succeeded",
        });
        expect(await storedUser()).toMatchObject({
          bggUsername: "ALICE",
          usernameConfirmed: false,
        });
        expect(users.requestedUsernames).toHaveLength(1);

        users.failWith(undefined);
        await passThrottle("alice");
        expect((await startAndRun(service, "alice")).outcome).toEqual({
          status: "succeeded",
        });
        expect(await storedUser()).toMatchObject({
          bggUsername: "ALICE",
          usernameConfirmed: false,
        });
        expect(users.requestedUsernames).toHaveLength(2);
        expect(logger.warnings.map(({ message }) => message)).toEqual([
          "Asking BGG how it spells a username failed",
          "BGG gave no spelling for a username",
        ]);
      });

      it("is not asked for while BGG builds the collection, nor for a name BGG does not know", async () => {
        const provider = new FakeCollectionProvider({
          collections: COLLECTIONS,
        });
        provider.stillBuildingFor(1);
        const users = new FakeBggUserClient();
        const service = createService({ provider, users });

        await request("alice");
        await runQueue(collectionTaskOf(service));
        expect(users.requestedUsernames).toEqual([]);

        await request("nobody");
        await runQueue(collectionTaskOf(service));
        expect(users.requestedUsernames).toEqual([]);
      });

      it("writes nothing for a username removed while BGG answered, whatever its spelling", async () => {
        class RemovingUserClient extends FakeBggUserClient {
          override async fetchSpelling(options: { username: string }) {
            await blockUsername(database(), { username: "aLICE" });
            return super.fetchSpelling(options);
          }
        }
        const service = createService({
          users: new RemovingUserClient({ spellings: { alice: "Alice" } }),
          collections: COLLECTIONS,
        });
        const { sync } = await request("ALICE");

        await runUntilSettled(service);

        expect(await storedUser()).toMatchObject({
          bggUsername: "ALICE",
          usernameConfirmed: false,
        });
        expect(await storedItemCount("alice")).toBe(0);
        expect(
          await getCollectionSync(database(), { syncId: sync.id })
        ).toMatchObject({ status: "failed" });
      });
    });

    it("never asks BGG for a username removed on request, and fails its sync", async () => {
      const provider = new FakeCollectionProvider({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const requested = await request("alice");
      await blockUsername(database(), { username: "Alice" });

      await runUntilSettled(createService({ provider }));

      expect(provider.requestedUsernames).toEqual([]);
      expect(
        await getCollectionSync(database(), { syncId: requested.sync.id })
      ).toMatchObject({ status: "failed", failureReason: "fetch_failed" });
    });

    it("writes nothing for a username removed while its games were being fetched", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const requested = await request("alice");
      await runQueue(collectionTaskOf(service));
      await blockUsername(database(), { username: "alice" });

      await runUntilSettled(service);

      expect(
        await getCollectionSync(database(), { syncId: requested.sync.id })
      ).toMatchObject({ status: "failed", storedCount: 0 });
      expect(await storedItems("alice")).toEqual([]);
    });
  });

  describe("storing games", () => {
    it("reuses a fresh stored game and refetches a stale one", async () => {
      await upsertGame(database(), {
        game: toGameInput({ thing: AZUL }),
      });
      await upsertGame(database(), {
        game: toGameInput({ thing: CATAN }),
      });
      await database()
        .update(bggGames)
        .set({ updatedAt: sql`now() - interval '31 days'` })
        .where(eq(bggGames.id, CATAN.bggId));
      const bgg = new FakeBggThingClient({ things: [AZUL, CATAN] });
      const service = createService({
        bgg,
        collections: { alice: [collected(AZUL.bggId), collected(CATAN.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(bgg.requestedIds).toEqual([CATAN.bggId]);
    });

    it("stores each fetched game's credits, rank, best player count and poll", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(await getGame(database(), { bggId: AZUL.bggId })).toMatchObject({
        designers: AZUL.designers,
        artists: AZUL.artists,
        publishers: AZUL.publishers,
        rank: AZUL.rank,
        bestPlayerCounts: AZUL.bestPlayerCounts,
        bestPlayersSummary: AZUL.bestPlayersSummary,
        playerCountPoll: AZUL.playerCountPoll,
      });
    });

    it("stores a fetched game's families, and the shape its container family gives", async () => {
      const families = [
        { id: 74_823, name: "Theme: Pirates" },
        { id: 900_001, name: "Containers: Tin/Metal Box" },
        { id: 900_002, name: "Containers: Round Boxes" },
      ];
      const tin = bggThing({ bggId: 31, name: "Tin Game", families });
      const service = createService({
        bgg: new FakeBggThingClient({ things: [tin] }),
        collections: { alice: [collected(tin.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(await getGame(database(), { bggId: tin.bggId })).toMatchObject({
        families,
        packageShape: "round-tin",
        packageShapeParams: null,
        packageShapeSource: "bgg",
        boxSizeSource: "estimated",
      });
    });

    it("stores an estimated size, and succeeds, for a game whose only edition has a side that rounds to 0", async () => {
      const flat = bggThing({
        bggId: 32,
        name: "Flat Game",
        versions: [measuredVersion({ length: 11, width: 11, depth: 0.01 })],
      });
      const service = createService({
        bgg: new FakeBggThingClient({ things: [flat] }),
        collections: { alice: [collected(flat.bggId)] },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      const estimate = estimateBoxSize({
        categories: flat.categories.map((category) => category.name),
        weight: flat.weight,
      });
      expect(await getGame(database(), { bggId: flat.bggId })).toMatchObject({
        boxWidthMm: estimate.widthMm,
        boxHeightMm: estimate.heightMm,
        boxDepthMm: estimate.depthMm,
        boxSizeSource: "estimated",
      });
    });

    it("keeps a shape and a size set by hand when the game is fetched again", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: AZUL }) });
      await database().execute(sql`
        update bgg_games
        set package_shape = 'round-tin',
            package_shape_params = '{"diameter": 130, "height": 45}'::jsonb,
            package_shape_source = 'manual',
            box_width_mm = 130, box_height_mm = 130, box_depth_mm = 50,
            box_size_source = 'manual'
        where id = ${AZUL.bggId}
      `);
      await makeStale(AZUL.bggId);
      const bgg = new FakeBggThingClient({ things: [AZUL] });
      const service = createService({
        bgg,
        collections: { alice: [collected(AZUL.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(bgg.requestedIds).toEqual([AZUL.bggId]);
      expect(await getGame(database(), { bggId: AZUL.bggId })).toMatchObject({
        packageShape: "round-tin",
        packageShapeParams: { diameter: 130, height: 45 },
        packageShapeSource: "manual",
        boxWidthMm: 130,
        boxHeightMm: 130,
        boxDepthMm: 50,
        boxSizeSource: "manual",
      });
    });

    it("asks the web to re-render each game a batch stored, and only those", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: CATAN }) });
      const web = new RecordingRevalidate();
      const service = createService({
        revalidate: web,
        collections: {
          alice: [collected(AZUL.bggId), collected(CATAN.bggId)],
        },
      });

      await startAndRun(service, "alice");

      expect(web.bggGameIds).toEqual([AZUL.bggId]);
    });

    it("writes a batch's items before asking the web to re-render its games", async () => {
      const itemsWhenAsked: number[] = [];
      const web = {
        revalidate: async () => {
          itemsWhenAsked.push((await storedItems("alice")).length);
        },
      };
      const service = createService({
        revalidate: web,
        collections: { alice: [collected(AZUL.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(itemsWhenAsked).toEqual([1]);
    });

    it("finishes the sync when the web cannot re-render the stored games", async () => {
      const web = new RecordingRevalidate();
      web.failWith(new Error("fetch failed"));
      const logger = new RecordingLogger();
      const service = createService({
        revalidate: web,
        logger,
        collections: { alice: [collected(AZUL.bggId)] },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome.status).toBe("succeeded");
      expect(web.bggGameIds).toEqual([AZUL.bggId]);
      expect(logger.warnings.map((warning) => warning.message)).toContain(
        "Revalidating the game pages failed"
      );
    });

    it("skips re-rendering for a minute after the web failed a whole batch, and tries again after", async () => {
      const clock = { time: Date.now() };
      const web = new RecordingRevalidate();
      web.failWith(new Error("fetch failed"));
      const logger = new RecordingLogger();
      const service = createService({
        revalidate: web,
        logger,
        now: () => new Date(clock.time),
        collections: {
          alice: [collected(AZUL.bggId), collected(ZOO.bggId)],
          bob: [collected(CATAN.bggId)],
          carol: [collected(BARE.bggId)],
        },
      });

      await startAndRun(service, "alice");
      clock.time += REVALIDATION_PAUSE_MILLISECONDS - 1;
      const { outcome } = await startAndRun(service, "bob");

      expect(outcome.status).toBe("succeeded");
      expect(web.bggGameIds).toEqual([ZOO.bggId, AZUL.bggId]);
      expect(logger.warnings).toContainEqual({
        message:
          "Revalidating the game pages skipped, since the web failed recently",
        fields: { skipped: 1 },
      });

      clock.time += 1;
      await startAndRun(service, "carol");

      expect(web.bggGameIds).toEqual([ZOO.bggId, AZUL.bggId, BARE.bggId]);
    });

    it("keeps re-rendering after the one game of a batch failed", async () => {
      const web = new RecordingRevalidate();
      web.failGame({
        bggGameId: AZUL.bggId,
        error: new Error("Revalidate failed with 500"),
      });
      const logger = new RecordingLogger();
      const service = createService({
        revalidate: web,
        logger,
        collections: {
          alice: [collected(AZUL.bggId)],
          bob: [collected(CATAN.bggId)],
        },
      });

      await startAndRun(service, "alice");
      await startAndRun(service, "bob");

      expect(web.bggGameIds).toEqual([AZUL.bggId, CATAN.bggId]);
      expect(logger.warnings.map((warning) => warning.message)).not.toContain(
        "Revalidating the game pages skipped, since the web failed recently"
      );
    });

    it("stops re-rendering a batch at a timeout, and skips re-rendering for a minute after", async () => {
      const things = [...Array(10).keys()].map((index) =>
        bggThing({ bggId: 4_000 + index, name: `Game ${index}` })
      );
      const web = new RecordingRevalidate();
      web.failGame({
        bggGameId: 4_000,
        error: new FakeRevalidateTimeoutError(),
      });
      const logger = new RecordingLogger();
      const service = createService({
        bgg: new FakeBggThingClient({ things: [...things, CATAN] }),
        revalidate: web,
        logger,
        collections: {
          alice: things.map((thing) => collected(thing.bggId)),
          bob: [collected(CATAN.bggId)],
        },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome.status).toBe("succeeded");
      expect(web.bggGameIds).toEqual(
        things.slice(0, 8).map((thing) => thing.bggId)
      );
      expect(logger.warnings).toContainEqual({
        message: "Revalidating the game pages failed",
        fields: {
          failed: 1,
          timedOut: 1,
          skipped: 2,
          error: "Revalidate got no answer in 10000 ms",
        },
      });

      await startAndRun(service, "bob");

      expect(web.bggGameIds).not.toContain(CATAN.bggId);
      expect(logger.warnings).toContainEqual({
        message:
          "Revalidating the game pages skipped, since the web failed recently",
        fields: { skipped: 1 },
      });
    });

    it("skips re-rendering for a minute after one group of a batch failed whole, though an earlier group succeeded", async () => {
      // Ten games: the first group of eight re-renders, the second group of two fails whole.
      const things = [...Array(10).keys()].map((index) =>
        bggThing({ bggId: 4_000 + index, name: `Game ${index}` })
      );
      const web = new RecordingRevalidate();
      for (const thing of things.slice(8)) {
        web.failGame({
          bggGameId: thing.bggId,
          error: new Error("fetch failed"),
        });
      }
      const logger = new RecordingLogger();
      const service = createService({
        bgg: new FakeBggThingClient({ things: [...things, CATAN] }),
        revalidate: web,
        logger,
        collections: {
          alice: things.map((thing) => collected(thing.bggId)),
          bob: [collected(CATAN.bggId)],
        },
      });

      await startAndRun(service, "alice");
      await startAndRun(service, "bob");

      expect(web.bggGameIds).toEqual(things.map((thing) => thing.bggId));
      expect(logger.warnings).toContainEqual({
        message:
          "Revalidating the game pages skipped, since the web failed recently",
        fields: { skipped: 1 },
      });
    });

    it("keeps re-rendering after a batch with a failure that is not a timeout", async () => {
      const web = new RecordingRevalidate();
      web.failGame({
        bggGameId: AZUL.bggId,
        error: new Error("Revalidate failed with 500"),
      });
      const service = createService({
        revalidate: web,
        collections: {
          alice: [collected(AZUL.bggId), collected(ZOO.bggId)],
          bob: [collected(CATAN.bggId)],
        },
      });

      await startAndRun(service, "alice");
      await startAndRun(service, "bob");

      expect(web.bggGameIds).toContain(CATAN.bggId);
    });

    it("leaves the rest of a batch out once a slow web used up its time budget, and re-renders the next batch", async () => {
      const things = [...Array(20).keys()].map((index) =>
        bggThing({ bggId: 4_000 + index, name: `Game ${index}` })
      );
      const web = new RecordingRevalidate();
      const logger = new RecordingLogger();
      // Every group of eight answers just inside the web's 10 second timeout.
      const service = createService({
        bgg: new FakeBggThingClient({ things: [...things, CATAN] }),
        revalidate: web,
        logger,
        now: () => new Date(Math.ceil(web.bggGameIds.length / 8) * 9_900),
      });

      await service.runThingJob(
        { bggIds: things.map((thing) => thing.bggId) },
        FIRST_ATTEMPT
      );
      expect(web.bggGameIds).toHaveLength(8);
      expect(logger.warnings).toEqual([
        {
          message: "Revalidating the game pages stopped before the last",
          fields: { revalidated: 8, skipped: 12 },
        },
      ]);

      await service.runThingJob({ bggIds: [CATAN.bggId] }, FIRST_ATTEMPT);
      expect(web.bggGameIds).toContain(CATAN.bggId);
    });

    it("sends no further group of re-renders once the worker stops, keeping the games stored", async () => {
      const things = [...Array(20).keys()].map((index) =>
        bggThing({ bggId: 4_000 + index, name: `Game ${index}` })
      );
      const web = new RecordingRevalidate();
      const stopping = new AbortController();
      const service = createService({
        bgg: new FakeBggThingClient({ things }),
        revalidate: {
          revalidate: async (options) => {
            await web.revalidate(options);
            stopping.abort();
          },
        },
        abortSignal: stopping.signal,
      });

      await service.runThingJob(
        { bggIds: things.map((thing) => thing.bggId) },
        FIRST_ATTEMPT
      );

      expect(web.bggGameIds).toHaveLength(8);
      expect(await getGame(database(), { bggId: 4_019 })).toBeDefined();
    });

    it("re-renders the games stored before a later upsert in the batch failed", async () => {
      // A batch stores its games in id order, so Zoo Keepers (11) lands before CATAN (13).
      const first = ZOO.bggId;
      const second = CATAN.bggId;
      await database().execute(sql`
        create function refuse_game() returns trigger language plpgsql as $$
        begin
          raise exception 'refused game %', new.id;
        end $$;
        create trigger refuse_game before insert on bgg_games
        for each row when (new.id = ${sql.raw(String(second))})
        execute function refuse_game();
      `);
      const web = new RecordingRevalidate();
      const service = createService({ revalidate: web });

      try {
        await expect(
          service.runThingJob({ bggIds: [first, second] }, FIRST_ATTEMPT)
        ).rejects.toThrow();
      } finally {
        await database().execute(sql`
          drop trigger refuse_game on bgg_games;
          drop function refuse_game();
        `);
      }

      expect(await getGame(database(), { bggId: first })).toBeDefined();
      expect(web.bggGameIds).toEqual([first]);
    });

    it("asks BGG for nothing when every game is fresh", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: AZUL }) });
      const bgg = new FakeBggThingClient({ things: [AZUL] });
      const service = createService({
        bgg,
        collections: { alice: [collected(AZUL.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(bgg.requestedBatches).toEqual([]);
    });

    it("stores every item of a collection too large for one insert", async () => {
      // One more than fits the 65,535 values Postgres binds in a statement, at 13 an item.
      const itemCount = 5_042;
      await database().execute(sql`
        insert into bgg_games (id, name, data_version)
        select id, 'Game ' || id, ${GAME_DATA_VERSION}::int
        from generate_series(1, ${itemCount}::int) as id
      `);
      const service = createService({
        collections: {
          alice: Array.from({ length: itemCount }, (_, index) =>
            collected(index + 1)
          ),
        },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.collection.itemCount).toBe(itemCount);
      expect(stored?.items).toHaveLength(itemCount);
    });

    it("drops and logs a game BGG served malformed, and keeps the rest", async () => {
      const bgg = new FakeBggThingClient({
        things: [AZUL],
        rejected: [{ bggId: CATAN.bggId, reason: "name: Invalid input" }],
      });
      const logger = new RecordingLogger();
      const service = createService({
        bgg,
        logger,
        collections: { alice: [collected(AZUL.bggId), collected(CATAN.bggId)] },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.items.map(({ game }) => game.id)).toEqual([AZUL.bggId]);
      expect(logger.warnings).toEqual([
        {
          message: "BGG served a game that did not match the schema",
          fields: {
            reason: "malformed_bgg_game",
            bggId: CATAN.bggId,
            problem: "name: Invalid input",
          },
        },
      ]);
    });

    it("keeps a stale stored game's last good row when BGG now serves it malformed", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: CATAN }) });
      await database()
        .update(bggGames)
        .set({ updatedAt: sql`now() - interval '31 days'` })
        .where(eq(bggGames.id, CATAN.bggId));
      const before = await getGame(database(), { bggId: CATAN.bggId });
      const bgg = new FakeBggThingClient({
        things: [AZUL],
        rejected: [{ bggId: CATAN.bggId, reason: "name: Invalid input" }],
      });
      const logger = new RecordingLogger();
      const service = createService({
        bgg,
        logger,
        collections: { alice: [collected(AZUL.bggId), collected(CATAN.bggId)] },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      expect([...bgg.requestedIds].sort()).toEqual(
        [AZUL.bggId, CATAN.bggId].sort()
      );
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.items.map(({ game }) => game.id)).toEqual([
        AZUL.bggId,
        CATAN.bggId,
      ]);
      expect(await getGame(database(), { bggId: CATAN.bggId })).toEqual(before);
      expect(logger.warnings).toEqual([
        {
          message: "BGG served a game that did not match the schema",
          fields: {
            reason: "malformed_bgg_game",
            bggId: CATAN.bggId,
            problem: "name: Invalid input",
          },
        },
      ]);
    });

    it("drops a game BGG does not know and counts each game once", async () => {
      const service = createService({
        collections: {
          alice: [
            collected(AZUL.bggId),
            collected(999_999),
            collected(AZUL.bggId),
          ],
        },
      });

      await startAndRun(service, "alice");

      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.items.map(({ game }) => game.id)).toEqual([AZUL.bggId]);
    });

    it("stores the user's expansions with their own flags, after the base games, and keeps them off the views", async () => {
      const service = createService({
        collections: {
          alice: [
            collected(SEAFARERS.bggId, {
              owned: false,
              wishlist: true,
              wishlistPriority: 1,
              userRating: 9,
            }),
            collected(ZOO.bggId),
            collected(CATAN.bggId),
            collected(AZUL.bggId, { owned: false, wantToPlay: true }),
          ],
        },
      });

      const { outcome } = await startAndRun(service, "alice");

      expect(outcome).toEqual({ status: "succeeded" });
      expect(
        await getGame(database(), { bggId: SEAFARERS.bggId })
      ).toMatchObject({ type: "expansion" });
      expect(await getGame(database(), { bggId: CATAN.bggId })).toMatchObject({
        type: "base_game",
      });
      expect(
        (await storedItems("alice")).map(
          ({
            bggGameId,
            owned,
            wishlist,
            wishlistPriority,
            userRating,
            sortIndex,
          }) => ({
            bggGameId,
            owned,
            wishlist,
            wishlistPriority,
            userRating,
            sortIndex,
          })
        )
      ).toEqual([
        expect.objectContaining({ bggGameId: AZUL.bggId, sortIndex: 0 }),
        expect.objectContaining({ bggGameId: CATAN.bggId, sortIndex: 1 }),
        expect.objectContaining({ bggGameId: ZOO.bggId, sortIndex: 2 }),
        {
          bggGameId: SEAFARERS.bggId,
          owned: false,
          wishlist: true,
          wishlistPriority: 1,
          userRating: 9,
          sortIndex: 3,
        },
      ]);
      const stored = await getCollectionByUsername(database(), {
        username: "alice",
      });
      expect(stored?.collection.itemCount).toBe(3);
      expect(stored?.items.map(({ game }) => game.id)).toEqual([
        AZUL.bggId,
        CATAN.bggId,
        ZOO.bggId,
      ]);
    });

    it("stores each fetched game's links, to games stored or not", async () => {
      const service = createService({
        collections: {
          alice: [collected(CATAN.bggId), collected(SEAFARERS.bggId)],
        },
      });

      await startAndRun(service, "alice");

      const links = await listGameLinks(database(), {
        gameIds: [SEAFARERS.bggId],
        kind: "expansion_for",
      });
      expect(
        links.map(({ linkedId, linkedName }) => [linkedId, linkedName]).sort()
      ).toEqual([
        [CATAN.bggId, CATAN.name],
        [999_001, "A Catan nobody owns"],
      ]);
    });

    it("leaves out an expansion when the user has none of its base games", async () => {
      const service = createService({
        collections: {
          alice: [
            collected(CATAN.bggId),
            collected(AZUL_PROMO.bggId),
            collected(SEAFARERS_SCENARIO.bggId),
          ],
        },
      });

      await startAndRun(service, "alice");

      expect(
        (await storedItems("alice")).map(({ bggGameId }) => bggGameId)
      ).toEqual([CATAN.bggId]);
    });

    it("reads a fresh expansion's base games from its stored links", async () => {
      await upsertGame(database(), {
        game: toGameInput({ thing: SEAFARERS }),
        links: toGameLinks({ thing: SEAFARERS }),
      });
      const bgg = new FakeBggThingClient({ things: [CATAN, SEAFARERS] });
      const service = createService({
        bgg,
        collections: {
          alice: [collected(CATAN.bggId), collected(SEAFARERS.bggId)],
        },
      });

      await startAndRun(service, "alice");

      expect(bgg.requestedIds).toEqual([CATAN.bggId]);
      expect(
        (await storedItems("alice")).map(({ bggGameId }) => bggGameId)
      ).toEqual([CATAN.bggId, SEAFARERS.bggId]);
    });

    it("replaces a refetched game's links", async () => {
      await upsertGame(database(), {
        game: toGameInput({ thing: SEAFARERS }),
        links: [
          {
            linkedId: 404,
            linkedName: "A link BGG dropped",
            kind: "reimplements",
          },
        ],
      });
      await makeStale(SEAFARERS.bggId);
      const service = createService({
        collections: {
          alice: [collected(CATAN.bggId), collected(SEAFARERS.bggId)],
        },
      });

      await startAndRun(service, "alice");

      expect(
        await listGameLinks(database(), {
          gameIds: [SEAFARERS.bggId],
          kind: "reimplements",
        })
      ).toEqual([]);
    });

    it("stores the tags of a refetched game", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: CATAN }) });
      await makeStale(CATAN.bggId);
      const service = createService({
        collections: { alice: [collected(CATAN.bggId)] },
      });

      await startAndRun(service, "alice");

      expect(await listGameTags(database(), { gameId: CATAN.bggId })).toEqual([
        ...CATAN.categories,
        ...CATAN.mechanics,
      ]);
      expect(CATAN.categories).not.toEqual([]);
      expect(CATAN.mechanics).not.toEqual([]);
    });

    it("announces a batch when it starts and again only after its pages re-rendered, failed or not", async () => {
      const { connectionString } = database().$client.options;
      if (connectionString === undefined) {
        throw new Error("The test pool has no connection string");
      }
      const heard: Change[] = [];
      const listener = await listenForChanges({
        connectionString,
        connectMilliseconds: 5_000,
        onChange: (change) => heard.push(change),
        onLost: () => undefined,
      });
      const heardAtRender: number[] = [];
      const service = createService({
        revalidate: {
          revalidate: async () => {
            // Long enough for an announcement sent too early to arrive.
            await new Promise((resolve) => setTimeout(resolve, 200));
            heardAtRender.push(heard.length);
          },
        },
      });
      const attempt = { attempt: 1, maxAttempts: 3, isLastAttempt: false };

      await service.runThingJob({ bggIds: [AZUL.bggId] }, attempt);
      expect(heardAtRender).toEqual([1]);
      const announced = { kind: "game", bggId: AZUL.bggId };
      await expect.poll(() => heard).toEqual([announced, announced]);

      const failing = createService({
        bgg: new FakeBggThingClient({
          things: [{ ...BARE, yearPublished: 99_999_999_999 }],
        }),
      });
      await expect(
        failing.runThingJob({ bggIds: [BARE.bggId] }, attempt)
      ).rejects.toThrow();
      await expect.poll(() => heard).toHaveLength(4);
      await listener.close();
    });

    describe("a refetched game's images", () => {
      async function storeProcessedAzul() {
        await upsertGame(database(), { game: toGameInput({ thing: AZUL }) });
        for (const kind of ["cover", "thumb", "medium"] satisfies ImageKind[]) {
          await database()
            .insert(imageAssets)
            .values({
              bggGameId: AZUL.bggId,
              kind,
              storageKey: `covers/230802.${kind}.webp`,
              contentType: "image/webp",
              width: 1024,
              height: 1024,
              byteSize: 1,
              sideColor: "#123456",
              edgeColor: "#000000",
            });
        }
        await makeStale(AZUL.bggId);
      }

      it("are queued again when the image URL changed", async () => {
        await storeProcessedAzul();
        const bgg = new FakeBggThingClient({
          things: [
            bggThing({
              bggId: AZUL.bggId,
              name: AZUL.name,
              imageUrl: "https://cf.geekdo-images.com/230802/new.jpg",
            }),
          ],
        });

        await startAndRun(
          createService({
            bgg,
            collections: { alice: [collected(AZUL.bggId)] },
          }),
          "alice"
        );

        expect(await queuedImages()).toEqual([String(AZUL.bggId)]);
      });

      it("are queued with the game, so a later game's failure loses none", async () => {
        await storeProcessedAzul();
        const broken = {
          ...BARE,
          bggId: AZUL.bggId + 1,
          yearPublished: 99_999_999_999,
        };
        const service = createService({
          bgg: new FakeBggThingClient({
            things: [
              { ...AZUL, imageUrl: "https://cf.geekdo-images.com/new.jpg" },
              broken,
            ],
          }),
        });

        await expect(
          service.runThingJob(
            { bggIds: [AZUL.bggId, broken.bggId] },
            { attempt: 1, maxAttempts: 3, isLastAttempt: false }
          )
        ).rejects.toThrow();

        expect(await queuedImages()).toEqual([String(AZUL.bggId)]);
      });

      /** The priority Azul's cover waits at, or undefined when it is not queued. */
      async function queuedPriority() {
        const [job] = await listQueuedJobs(database(), {
          task: IMAGE_JOB.name,
          keys: [imageJobKey({ bggGameId: AZUL.bggId })],
        });

        return job?.priority;
      }

      /** Removes some of Azul's processed images, as if they were never made. */
      async function dropImages(kinds: ImageKind[]) {
        await database()
          .delete(imageAssets)
          .where(inArray(imageAssets.kind, kinds));
      }

      function syncAzul(imageUrl: string | null = AZUL.imageUrl) {
        return startAndRun(
          createService({
            bgg: new FakeBggThingClient({ things: [{ ...AZUL, imageUrl }] }),
            collections: { alice: [collected(AZUL.bggId)] },
          }),
          "alice"
        );
      }

      it("wait behind new covers when a processed cover only lacks a smaller size", async () => {
        await storeProcessedAzul();
        await dropImages(["medium"]);

        await syncAzul();

        expect(await queuedPriority()).toBe(JOB_PRIORITY.imageBackfill);
      });

      it("wait at a new cover's priority when the image changed or the cover is not processed", async () => {
        await storeProcessedAzul();
        await syncAzul("https://cf.geekdo-images.com/230802/new.jpg");
        expect(await queuedPriority()).toBe(JOB_PRIORITY.image);

        await database().execute(
          sql`select graphile_worker.complete_jobs(array(select id from graphile_worker.jobs))`
        );
        await dropImages(["cover", "thumb", "medium"]);
        await makeStale(AZUL.bggId);
        await passThrottle("alice");
        await syncAzul("https://cf.geekdo-images.com/230802/new.jpg");
        expect(await queuedPriority()).toBe(JOB_PRIORITY.image);
      });

      it("are left alone when only the thumbnail URL changed", async () => {
        await storeProcessedAzul();
        const bgg = new FakeBggThingClient({
          things: [
            {
              ...AZUL,
              thumbnailUrl: "https://cf.geekdo-images.com/230802/new-thumb.jpg",
            },
          ],
        });

        await startAndRun(
          createService({
            bgg,
            collections: { alice: [collected(AZUL.bggId)] },
          }),
          "alice"
        );

        expect(await queuedImages()).toEqual([]);
      });

      it("are left alone when the URLs did not change", async () => {
        await storeProcessedAzul();

        await startAndRun(
          createService({ collections: { alice: [collected(AZUL.bggId)] } }),
          "alice"
        );

        expect(await queuedImages()).toEqual([]);
      });
    });
  });
  describe("game marks", () => {
    it("marks an id BGG left out of its answer as unknown for a day", async () => {
      await createService().runThingJob(
        { bggIds: [AZUL.bggId, UNKNOWN_ID] },
        FIRST_ATTEMPT
      );

      expect(await freshMark(UNKNOWN_ID)).toEqual({
        kind: "unknown",
        secondsLeft: 24 * 60 * 60,
      });
      expect(await storedMarks()).toEqual([`${UNKNOWN_ID}:unknown`]);
    });

    it("marks an id BGG answers as another kind of thing for 30 days, logged at info only", async () => {
      const logger = new RecordingLogger();
      const bgg = new FakeBggThingClient({
        things: [AZUL],
        others: [{ bggId: ACCESSORY_ID, type: "boardgameaccessory" }],
      });

      await createService({ bgg, logger }).runThingJob(
        { bggIds: [AZUL.bggId, ACCESSORY_ID] },
        FIRST_ATTEMPT
      );

      expect(await freshMark(ACCESSORY_ID)).toEqual({
        kind: "not_board_game",
        secondsLeft: 30 * 24 * 60 * 60,
      });
      expect(
        await getGame(database(), { bggId: ACCESSORY_ID })
      ).toBeUndefined();
      expect(logger.warnings).toEqual([]);
      expect(logger.infos).toContainEqual({
        message: "Game id marked as one BGG could not give",
        fields: {
          bggId: ACCESSORY_ID,
          kind: "not_board_game",
          type: "boardgameaccessory",
        },
      });
    });

    it("marks an id BGG served malformed as unavailable for an hour, and still warns", async () => {
      const logger = new RecordingLogger();
      const bgg = new FakeBggThingClient({
        things: [AZUL],
        rejected: [{ bggId: CATAN.bggId, reason: "name: Invalid input" }],
      });

      await createService({ bgg, logger }).runThingJob(
        { bggIds: [AZUL.bggId, CATAN.bggId] },
        FIRST_ATTEMPT
      );

      expect(await freshMark(CATAN.bggId)).toEqual({
        kind: "unavailable",
        secondsLeft: 60 * 60,
      });
      expect(logger.warnings.map(({ fields }) => fields.reason)).toEqual([
        "malformed_bgg_game",
      ]);
    });

    it("marks an id left out as unavailable when an item's id could not be read", async () => {
      const bgg = new FakeBggThingClient({
        things: [AZUL],
        rejected: [{ bggId: null, reason: "id: Invalid input" }],
      });

      await createService({ bgg }).runThingJob(
        { bggIds: [AZUL.bggId, UNKNOWN_ID] },
        FIRST_ATTEMPT
      );

      expect(await storedMarks()).toEqual([`${UNKNOWN_ID}:unavailable`]);
    });

    it("marks every id of a batch unavailable for an hour once its last attempt fails, but for a stored game", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: CATAN }) });
      await makeStale(CATAN.bggId);
      const bgg = new FakeBggThingClient({ things: [AZUL, CATAN] });
      bgg.failWith(new BggHttpError({ status: 503, url: "thing" }));
      const service = createService({ bgg });

      await expect(
        service.runThingJob(
          { bggIds: [AZUL.bggId, CATAN.bggId, UNKNOWN_ID] },
          FIRST_ATTEMPT
        )
      ).rejects.toThrow(BggHttpError);
      expect(await storedMarks()).toEqual([]);

      await expect(
        service.runThingJob(
          { bggIds: [AZUL.bggId, CATAN.bggId, UNKNOWN_ID] },
          LAST_ATTEMPT
        )
      ).rejects.toThrow(BggHttpError);

      expect(await storedMarks()).toEqual([
        `${AZUL.bggId}:unavailable`,
        `${UNKNOWN_ID}:unavailable`,
      ]);
      expect(await freshMark(AZUL.bggId)).toEqual({
        kind: "unavailable",
        secondsLeft: 60 * 60,
      });
    });

    it("keeps an earlier attempt's unknown mark, still fresh after two hours, when the last attempt fails, and replaces an expired one", async () => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [
          { bggId: UNKNOWN_ID, kind: "unknown" },
          { bggId: AZUL.bggId, kind: "unknown" },
        ],
      });
      await database().execute(sql`
        update not_found_games set recorded_at = case bgg_id
          when ${UNKNOWN_ID}::int then now() - interval '2 hours'
          else now() - make_interval(secs => ${GAME_MARK_MAX_AGE_SECONDS.unknown + 1})
        end
      `);
      const bgg = new FakeBggThingClient({ things: [] });
      bgg.failWith(new BggHttpError({ status: 503, url: "thing" }));

      await expect(
        createService({ bgg }).runThingJob(
          { bggIds: [AZUL.bggId, UNKNOWN_ID] },
          LAST_ATTEMPT
        )
      ).rejects.toThrow(BggHttpError);

      expect(await storedMarks()).toEqual([
        `${AZUL.bggId}:unavailable`,
        `${UNKNOWN_ID}:unknown`,
      ]);
    });

    it("keeps the marks BGG's answer gave when a last attempt fails after them", async () => {
      const bgg = new FakeBggThingClient({
        things: [AZUL],
        others: [{ bggId: ACCESSORY_ID, type: "boardgameaccessory" }],
      });
      const service = createService({ bgg });
      // Looking up the waiting syncs is the step after the marks, so it fails there.
      await database().execute(
        sql`alter table collection_syncs rename to hidden_syncs`
      );
      try {
        await expect(
          service.runThingJob(
            { bggIds: [AZUL.bggId, ACCESSORY_ID, UNKNOWN_ID] },
            LAST_ATTEMPT
          )
        ).rejects.toThrow();
      } finally {
        await database().execute(
          sql`alter table hidden_syncs rename to collection_syncs`
        );
      }

      expect(await storedMarks()).toEqual([
        `${ACCESSORY_ID}:not_board_game`,
        `${UNKNOWN_ID}:unknown`,
      ]);
    });

    it("marks a failed batch's games unavailable even when failing its waiting syncs throws", async () => {
      const bgg = new FakeBggThingClient({ things: [AZUL] });
      const service = createService({
        bgg,
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const requested = await request("alice");
      await runQueue(collectionTaskOf(service));
      const [batchKey] = await awaitedBatches(requested.sync.id);
      if (batchKey === undefined) {
        throw new Error("The sync waits on no batch");
      }
      bgg.failWith(new BggHttpError({ status: 503, url: "thing" }));
      await database().execute(sql`
        create function refuse_sync_updates() returns trigger language plpgsql as $$
        begin
          raise exception 'sync updates refused';
        end $$;
        create trigger refuse_sync_updates before update on collection_syncs
          for each row execute function refuse_sync_updates();
      `);
      try {
        await expect(
          service.runThingJob({ bggIds: thingJobIds(batchKey) }, LAST_ATTEMPT)
        ).rejects.toThrow();
      } finally {
        await database().execute(sql`
          drop trigger refuse_sync_updates on collection_syncs;
          drop function refuse_sync_updates();
        `);
      }

      expect(await storedMarks()).toEqual([`${AZUL.bggId}:unavailable`]);
    });

    it("writes no mark for a stored game BGG now leaves out, serves malformed or lists as another type", async () => {
      for (const thing of [AZUL, CATAN, ZOO]) {
        await upsertGame(database(), { game: toGameInput({ thing }) });
      }
      const before = await getGame(database(), { bggId: CATAN.bggId });
      const bgg = new FakeBggThingClient({
        things: [],
        rejected: [{ bggId: CATAN.bggId, reason: "name: Invalid input" }],
        others: [{ bggId: ZOO.bggId, type: "boardgameaccessory" }],
      });

      await createService({ bgg }).runThingJob(
        { bggIds: [AZUL.bggId, CATAN.bggId, ZOO.bggId] },
        FIRST_ATTEMPT
      );

      expect(await storedMarks()).toEqual([]);
      expect(await getGame(database(), { bggId: CATAN.bggId })).toEqual(before);
    });

    it("writes no mark for a game stored while BGG answered", async () => {
      const bgg = new StoringThingClient({
        things: [AZUL],
        store: () =>
          upsertGame(database(), { game: toGameInput({ thing: CATAN }) }),
      });

      await createService({ bgg }).runThingJob(
        { bggIds: [AZUL.bggId, CATAN.bggId] },
        FIRST_ATTEMPT
      );

      expect(await storedMarks()).toEqual([]);
    });

    it("removes an id's mark when a later job stores its game", async () => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: AZUL.bggId, kind: "unavailable" }],
      });

      await createService().runThingJob(
        { bggIds: [AZUL.bggId] },
        FIRST_ATTEMPT
      );

      expect(await storedMarks()).toEqual([]);
      expect(await getGame(database(), { bggId: AZUL.bggId })).toBeDefined();
    });
  });

  describe("a batch already running", () => {
    it("is not joined: a sync needing one of its games queues a batch of its own", async () => {
      await enqueueJob(database(), {
        job: THING_JOB,
        payload: { bggIds: [AZUL.bggId, CATAN.bggId] },
        jobKey: thingJobKey([AZUL.bggId, CATAN.bggId]),
        priority: JOB_PRIORITY.newCollection,
        jobKeyMode: "preserve_run_at",
      });
      // As the sync worker holds it once it has taken the job.
      await database().execute(sql`
        update graphile_worker._private_jobs
        set locked_at = now(), locked_by = 'another-worker', attempts = 1
      `);
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      const requested = await request("alice");

      await runQueue(collectionTaskOf(service));

      expect(await awaitedBatches(requested.sync.id)).toEqual([
        thingJobKey([AZUL.bggId]),
      ]);
      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toContainEqual({
        key: thingJobKey([AZUL.bggId]),
        priority: JOB_PRIORITY.newCollection,
        running: false,
      });
    });
  });

  describe("a batch already running whose every game a sync needs", () => {
    it("has the sync queue the same batch again under the key it takes over, which finishes it", async () => {
      const batch = { bggIds: [AZUL.bggId, CATAN.bggId] };
      const batchKey = thingJobKey(batch.bggIds);
      await enqueueJob(database(), {
        job: THING_JOB,
        payload: batch,
        jobKey: batchKey,
        priority: JOB_PRIORITY.newCollection,
        jobKeyMode: "preserve_run_at",
      });
      await database().execute(sql`
        update graphile_worker._private_jobs
        set locked_at = now(), locked_by = 'another-worker', attempts = 1
      `);
      const service = createService({
        collections: { alice: batch.bggIds.map((id) => collected(id)) },
      });
      const { sync } = await request("alice");

      await runQueue(collectionTaskOf(service));
      expect(await awaitedBatches(sync.id)).toEqual([batchKey]);
      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toEqual([
        {
          key: batchKey,
          priority: JOB_PRIORITY.newCollection,
          running: false,
        },
      ]);

      // The running batch, which read its waiting syncs before this one joined, never writes it.
      await runQueue(tasksOf(service));
      expect(
        await getCollectionSync(database(), { syncId: sync.id })
      ).toMatchObject({ status: "succeeded" });
      expect(await storedItemCount("alice")).toBe(2);
    });
  });

  describe("the request lock", () => {
    it("has a batch job wait for a collection joining the batch, and finish its sync", async () => {
      const service = createService();
      const { sync } = await request("alice");
      let running: Promise<void> | undefined;

      // A collection job that saw the batch still waiting, and has not committed when the batch
      // is fetched and stored.
      await database().transaction(async (transaction) => {
        await transaction.execute(
          sql`select pg_advisory_xact_lock(${SYNC_REQUEST_LOCK_KEY})`
        );
        await recordFetchedCollection(transaction, {
          syncId: sync.id,
          fetchedItems: [fetchedItem(AZUL.bggId)],
          awaitedBatchKeys: [thingJobKey([AZUL.bggId])],
          storedCount: 0,
        });
        running = service.runThingJob({ bggIds: [AZUL.bggId] }, FIRST_ATTEMPT);
        await waitForBlockedQueries({ database: database(), count: 1 });
      });
      await running;

      expect(
        await getCollectionSync(database(), { syncId: sync.id })
      ).toMatchObject({ status: "succeeded" });
      expect(await storedItemCount("alice")).toBe(1);
    });

    it("queues a collection's batches only once no request holds the sync request lock", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      await request("alice");
      const holder = await database().$client.connect();
      let running: Promise<unknown> | undefined;
      try {
        await holder.query("begin");
        await holder.query("select pg_advisory_xact_lock($1)", [
          SYNC_REQUEST_LOCK_KEY,
        ]);
        running = runQueue(collectionTaskOf(service));
        await waitForBlockedQueries({ database: database(), count: 1 });

        expect(
          await listQueuedJobs(database(), { task: THING_JOB.name })
        ).toEqual([]);
      } finally {
        await holder.query("commit");
        holder.release();
      }
      await running;

      expect(
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).toHaveLength(1);
    });

    it("queues a stored collection's images before it waits for the sync request lock, so a request never waits on them", async () => {
      await upsertGame(database(), { game: toGameInput({ thing: AZUL }) });
      const service = createService({
        collections: { alice: [collected(AZUL.bggId)] },
      });
      await request("alice");
      const holder = await database().$client.connect();
      let running: Promise<unknown> | undefined;
      try {
        await holder.query("begin");
        await holder.query("select pg_advisory_xact_lock($1)", [
          SYNC_REQUEST_LOCK_KEY,
        ]);
        running = runQueue(collectionTaskOf(service));
        await waitForBlockedQueries({ database: database(), count: 1 });

        expect(await queuedImages()).toEqual([String(AZUL.bggId)]);
        expect(await storedItemCount("alice")).toBe(0);
      } finally {
        await holder.query("commit");
        holder.release();
      }
      await running;

      expect(await storedItemCount("alice")).toBe(1);
    });

    it("queues a game once when a game page asks for it while the collection job queues it", async () => {
      const service = createService({
        collections: { alice: [collected(AZUL.bggId), collected(CATAN.bggId)] },
      });
      const requested = await request("alice");
      let running: Promise<unknown> | undefined;
      // The game page's request holds the lock until its transaction commits.
      await database().transaction(async (transaction) => {
        expect(
          await requestGameFetch(transaction, {
            bggId: AZUL.bggId,
            requester: REQUESTER,
          })
        ).toEqual({ kind: "started" });
        running = runQueue(collectionTaskOf(service));
        await waitForBlockedQueries({ database: database(), count: 1 });
      });
      await running;

      const batchesWithAzul = (
        await listQueuedJobs(database(), { task: THING_JOB.name })
      ).filter((job) => thingJobIds(job.key).includes(AZUL.bggId));
      expect(batchesWithAzul).toEqual([
        {
          key: thingJobKey([AZUL.bggId]),
          // Raised to the waiting sync's own, more urgent priority.
          priority: JOB_PRIORITY.newCollection,
          running: false,
        },
      ]);
      expect(await awaitedBatches(requested.sync.id)).toEqual([
        thingJobKey([AZUL.bggId]),
        thingJobKey([CATAN.bggId]),
      ]);
    });
  });
});
