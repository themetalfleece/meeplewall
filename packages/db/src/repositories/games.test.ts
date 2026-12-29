import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { SEED_EXPANSION, SEED_GAMES } from "../dev/seed-data.ts";
import { bggGames } from "../schema/bgg-games.ts";
import type { BggGameLinkKind } from "../schema/enums.ts";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "../testing/vitest.ts";
import { recordBoxEstimateRun } from "./box-estimate-runs.ts";
import {
  applyRecomputedSizes,
  countGames,
  type GameInput,
  type GameLinkInput,
  getGame,
  getGameName,
  listGameAddressPage,
  listGameLinks,
  listGameRelations,
  listGames,
  listGamesForSizeRecompute,
  type RecomputedSize,
  upsertGame,
} from "./games.ts";

const serverUrl = await resolveTestServerUrl();

const [CATAN, CARCASSONNE] = SEED_GAMES;
if (CATAN === undefined || CARCASSONNE === undefined) {
  throw new Error("The seed data needs at least two games");
}

describe.skipIf(serverUrl === undefined)("games", () => {
  const database = useTestDatabase(serverUrl);

  describe("getGame", () => {
    it("returns undefined for an unknown BGG id", async () => {
      expect(await getGame(database(), { bggId: 999_999 })).toBeUndefined();
    });

    it("returns the stored game with its jsonb lists", async () => {
      await upsertGame(database(), { game: CATAN });

      const game = await getGame(database(), { bggId: CATAN.id });

      expect(game).toMatchObject({
        id: CATAN.id,
        name: CATAN.name,
        categories: CATAN.categories,
      });
    });
  });

  describe("game credits, rank and player counts", () => {
    it("stores and reads back the credits in order, the rank, the best counts and the poll", async () => {
      await upsertGame(database(), { game: CATAN });

      const game = await getGame(database(), { bggId: CATAN.id });

      expect(game).toMatchObject({
        designers: CATAN.designers,
        artists: CATAN.artists,
        publishers: CATAN.publishers,
        rank: CATAN.rank,
        bestPlayerCounts: CATAN.bestPlayerCounts,
        bestPlayersSummary: CATAN.bestPlayersSummary,
        playerCountPoll: CATAN.playerCountPoll,
      });
    });

    it("defaults to no credits, no rank and no poll", async () => {
      const saved = await upsertGame(database(), {
        game: { id: 2, name: "Bare" },
      });

      expect(saved).toMatchObject({
        designers: [],
        artists: [],
        publishers: [],
        rank: null,
        bestPlayerCounts: null,
        bestPlayersSummary: null,
        playerCountPoll: null,
      });
    });

    it("refuses to write a poll that does not match its schema", async () => {
      const malformed = {
        ...CATAN,
        playerCountPoll: {
          totalVotes: -1,
          results: [],
        },
      };

      await expect(upsertGame(database(), { game: malformed })).rejects.toThrow(
        /totalVotes/
      );
      expect(await getGame(database(), { bggId: CATAN.id })).toBeUndefined();
    });

    it("refuses to overwrite a stored game with a poll that does not match its schema", async () => {
      await upsertGame(database(), { game: CATAN });

      await expect(
        upsertGame(database(), {
          game: {
            id: CATAN.id,
            name: CATAN.name,
            playerCountPoll: {
              totalVotes: 3,
              results: [
                { players: "", best: 3, recommended: 0, notRecommended: 0 },
              ],
            },
          },
        })
      ).rejects.toThrow(/players/);
      expect(
        (await getGame(database(), { bggId: CATAN.id }))?.playerCountPoll
      ).toEqual(CATAN.playerCountPoll);
    });

    it("refuses to read a stored poll that does not match its schema", async () => {
      await upsertGame(database(), { game: CATAN });
      await database().execute(
        sql`update bgg_games set player_count_poll = '{"totalVotes": "many"}'::jsonb where id = ${CATAN.id}`
      );

      await expect(getGame(database(), { bggId: CATAN.id })).rejects.toThrow(
        /totalVotes/
      );
    });
  });

  describe("getGameName", () => {
    it("returns undefined for an unknown BGG id", async () => {
      expect(await getGameName(database(), { bggId: 999_999 })).toBeUndefined();
    });

    it("returns the stored game's name", async () => {
      await upsertGame(database(), { game: CATAN });

      expect(await getGameName(database(), { bggId: CATAN.id })).toBe(
        CATAN.name
      );
    });
  });

  describe("countGames", () => {
    it("counts no game in an empty table", async () => {
      expect(await countGames(database())).toBe(0);
    });

    it("counts base games and expansions alike", async () => {
      await upsertGame(database(), { game: CATAN });
      await upsertGame(database(), { game: SEED_EXPANSION });

      expect(await countGames(database())).toBe(2);
    });
  });

  describe("listGameAddressPage", () => {
    // Gaps between the ids, so a page that worked from id arithmetic instead of the order fails.
    const STORED_IDS = [5, 40, 41, 700, 9_000];

    async function storeGames(ids: number[]): Promise<void> {
      await database()
        .insert(bggGames)
        .values(ids.map((id) => ({ id, name: `Game ${id}` })));
    }

    function idsOf(page: { id: number }[]): number[] {
      return page.map((game) => game.id);
    }

    it("pages through every stored game once, in id order, with its name", async () => {
      await storeGames([...STORED_IDS].reverse());

      const pages = await Promise.all(
        [0, 1, 2].map((pageIndex) =>
          listGameAddressPage(database(), { pageIndex, pageSize: 2 })
        )
      );

      expect(pages.map(idsOf)).toEqual([[5, 40], [41, 700], [9_000]]);
      expect(pages[0]).toEqual([
        { id: 5, name: "Game 5" },
        { id: 40, name: "Game 40" },
      ]);
    });

    it("gives an empty page past the last, also when the last page is full", async () => {
      await storeGames(STORED_IDS.slice(0, 4));

      expect(
        idsOf(
          await listGameAddressPage(database(), { pageIndex: 1, pageSize: 2 })
        )
      ).toEqual([41, 700]);
      expect(
        await listGameAddressPage(database(), { pageIndex: 2, pageSize: 2 })
      ).toEqual([]);
    });

    it("gives an empty first page when no game is stored", async () => {
      expect(
        await listGameAddressPage(database(), { pageIndex: 0, pageSize: 2 })
      ).toEqual([]);
    });
  });

  describe("listGames", () => {
    it("returns nothing for no ids without querying", async () => {
      expect(await listGames(database(), { bggIds: [] })).toEqual([]);
    });

    it("returns the stored games and skips unknown ids", async () => {
      await upsertGame(database(), { game: CATAN });
      await upsertGame(database(), { game: CARCASSONNE });

      const games = await listGames(database(), {
        bggIds: [CARCASSONNE.id, 999_999],
      });

      expect(games.map((game) => game.id)).toEqual([CARCASSONNE.id]);
    });
  });

  describe("upsertGame", () => {
    it("defaults the category list to empty", async () => {
      const saved = await upsertGame(database(), {
        game: { id: 1, name: "Bare" },
      });

      expect(saved).toMatchObject({
        categories: [],
        year: null,
      });
    });

    it("updates an existing game in place and bumps updatedAt", async () => {
      const first = await upsertGame(database(), { game: CARCASSONNE });

      const second = await upsertGame(database(), {
        game: { id: CARCASSONNE.id, name: "Carcassonne (renamed)" },
      });

      expect(second.name).toBe("Carcassonne (renamed)");
      expect(second.createdAt).toEqual(first.createdAt);
      expect(second.updatedAt.getTime()).toBeGreaterThan(
        first.updatedAt.getTime()
      );
    });

    it("keeps fields the update leaves undefined", async () => {
      await upsertGame(database(), { game: CARCASSONNE });

      const updated = await upsertGame(database(), {
        game: { id: CARCASSONNE.id, name: "X" },
      });

      expect(updated.year).toBe(CARCASSONNE.year);
      expect(updated.boxWidthMm).toBe(CARCASSONNE.boxWidthMm);
    });

    it("stores a game as a base game unless told it is an expansion", async () => {
      const base = await upsertGame(database(), { game: CATAN });
      const expansion = await upsertGame(database(), { game: SEED_EXPANSION });

      expect(base.type).toBe("base_game");
      expect(expansion.type).toBe("expansion");
    });
  });

  describe("shape and size corrected by hand", () => {
    const ROUND_TIN_PARAMS = { diameter: 130, height: 45 };

    /** Sets CATAN's shape by hand, as `docs/ops/box-corrections.md` does. */
    const setShapeByHand = async () => {
      await database().execute(sql`
        update bgg_games
        set package_shape = 'round-tin',
            package_shape_params = '{"diameter": 130, "height": 45}'::jsonb,
            package_shape_source = 'manual'
        where id = ${CATAN.id}
      `);
    };

    /** Sets CATAN's size by hand, as `docs/ops/box-corrections.md` does. */
    const setSizeByHand = async () => {
      await database().execute(sql`
        update bgg_games
        set box_width_mm = 130, box_height_mm = 130, box_depth_mm = 50,
            box_size_source = 'manual'
        where id = ${CATAN.id}
      `);
    };

    /** CATAN as a later sync would store it: a tin family and new editions. */
    const RESYNCED_CATAN: GameInput = {
      ...CATAN,
      families: [{ id: 900_001, name: "Containers: Tins" }],
      packageShape: "rect-tin",
      packageShapeParams: null,
      packageShapeSource: "bgg",
      boxWidthMm: 200,
      boxHeightMm: 280,
      boxDepthMm: 60,
      boxSizeSource: "measured",
    };

    it("stores and reads back the families, the shape and both sources", async () => {
      const saved = await upsertGame(database(), {
        game: {
          ...RESYNCED_CATAN,
          packageShape: "round-tin",
          packageShapeParams: ROUND_TIN_PARAMS,
        },
      });

      expect(await getGame(database(), { bggId: CATAN.id })).toEqual(saved);
      expect(saved).toMatchObject({
        families: [{ id: 900_001, name: "Containers: Tins" }],
        packageShape: "round-tin",
        packageShapeParams: ROUND_TIN_PARAMS,
        packageShapeSource: "bgg",
        boxSizeSource: "measured",
      });
    });

    it("leaves the families, shape and sources empty for a game stored without them", async () => {
      const saved = await upsertGame(database(), {
        game: { id: 3, name: "Bare" },
      });

      expect(saved).toMatchObject({
        families: null,
        packageShape: null,
        packageShapeParams: null,
        packageShapeSource: null,
        boxSizeSource: null,
      });
    });

    it("keeps a shape set by hand through a resync, and rewrites the size", async () => {
      await upsertGame(database(), { game: CATAN });
      await setShapeByHand();

      const resynced = await upsertGame(database(), { game: RESYNCED_CATAN });

      expect(resynced).toMatchObject({
        families: RESYNCED_CATAN.families,
        packageShape: "round-tin",
        packageShapeParams: ROUND_TIN_PARAMS,
        packageShapeSource: "manual",
        boxWidthMm: 200,
        boxHeightMm: 280,
        boxDepthMm: 60,
        boxSizeSource: "measured",
      });
    });

    it("keeps a size set by hand through a resync, and rewrites the shape", async () => {
      await upsertGame(database(), { game: CATAN });
      await setSizeByHand();

      const resynced = await upsertGame(database(), { game: RESYNCED_CATAN });

      expect(resynced).toMatchObject({
        packageShape: "rect-tin",
        packageShapeParams: null,
        packageShapeSource: "bgg",
        boxWidthMm: 130,
        boxHeightMm: 130,
        boxDepthMm: 50,
        boxSizeSource: "manual",
      });
    });

    it("keeps a hand edit committed while a resync waited on the row", async () => {
      await upsertGame(database(), { game: CATAN });
      const editor = await database().$client.connect();
      try {
        await editor.query("begin");
        await editor.query(
          `update bgg_games set box_width_mm = 130, box_height_mm = 130, box_depth_mm = 50,
             box_size_source = 'manual' where id = $1`,
          [CATAN.id]
        );
        const resync = upsertGame(database(), { game: RESYNCED_CATAN });
        await waitForBlockedQueries({ database: database(), count: 1 });
        await editor.query("commit");

        expect(await resync).toMatchObject({
          boxWidthMm: 130,
          boxSizeSource: "manual",
          packageShape: "rect-tin",
        });
      } finally {
        editor.release();
      }
    });

    it("refuses a shape or a source the table does not list", async () => {
      await upsertGame(database(), { game: CATAN });

      await expect(
        database().execute(
          sql`update bgg_games set package_shape = 'roundtin' where id = ${CATAN.id}`
        )
      ).rejects.toThrow();
      await expect(
        database().execute(
          sql`update bgg_games set box_size_source = 'hand' where id = ${CATAN.id}`
        )
      ).rejects.toThrow();
      await expect(
        database().execute(
          sql`update bgg_games set package_shape = 'tube', package_shape_source = 'manual', box_size_source = 'manual' where id = ${CATAN.id}`
        )
      ).resolves.toBeDefined();
    });

    it("refuses a box side of zero or less, and accepts a missing one", async () => {
      await upsertGame(database(), { game: CATAN });

      await expect(
        database().execute(
          sql`update bgg_games set box_depth_mm = 0, box_size_source = 'manual' where id = ${CATAN.id}`
        )
      ).rejects.toThrow(
        expect.objectContaining({
          cause: expect.objectContaining({
            constraint: "bgg_games_box_depth_mm_check",
          }),
        })
      );
      await expect(
        database().execute(
          sql`update bgg_games set box_width_mm = -130 where id = ${CATAN.id}`
        )
      ).rejects.toThrow(
        expect.objectContaining({
          cause: expect.objectContaining({
            constraint: "bgg_games_box_width_mm_check",
          }),
        })
      );
      await expect(
        database().execute(
          sql`update bgg_games set box_height_mm = -0.5 where id = ${CATAN.id}`
        )
      ).rejects.toThrow(
        expect.objectContaining({
          cause: expect.objectContaining({
            constraint: "bgg_games_box_height_mm_check",
          }),
        })
      );
      await expect(
        database().execute(
          sql`update bgg_games set box_width_mm = null, box_height_mm = null, box_depth_mm = null, box_size_source = null where id = ${CATAN.id}`
        )
      ).resolves.toBeDefined();
    });

    it("refuses to write shape params that do not match their schema", async () => {
      await expect(
        upsertGame(database(), {
          game: {
            ...RESYNCED_CATAN,
            packageShapeParams: { diameter: -1 },
          },
        })
      ).rejects.toThrow(/diameter/);
    });

    it("reads stored shape params that do not match their schema as none", async () => {
      await upsertGame(database(), { game: CATAN });
      await database().execute(
        sql`update bgg_games set package_shape_params = '{"diamter": 130}'::jsonb where id = ${CATAN.id}`
      );

      expect(
        (await getGame(database(), { bggId: CATAN.id }))?.packageShapeParams
      ).toBeNull();
    });
  });

  describe("size recompute", () => {
    /** A game stored with the given size source and no size, as an unmeasured game is. */
    async function storeWithSource(
      id: number,
      boxSizeSource: GameInput["boxSizeSource"]
    ) {
      await upsertGame(database(), {
        game: {
          id,
          name: `Game ${id}`,
          categories: ["Card Game"],
          weight: 1.5,
          boxSizeSource,
        },
      });
    }

    function estimateFor(
      id: number,
      overrides: Partial<RecomputedSize> = {}
    ): RecomputedSize {
      return {
        id,
        categories: ["Card Game"],
        weight: 1.5,
        readSource: "estimated",
        widthMm: 125,
        heightMm: 180,
        depthMm: 45,
        source: "estimated",
        ...overrides,
      };
    }

    it("lists the games whose size source is estimated or unset, in id order, a page at a time", async () => {
      await storeWithSource(5, "estimated");
      await storeWithSource(1, null);
      await storeWithSource(2, "measured");
      await storeWithSource(3, "manual");
      await storeWithSource(4, "estimated");
      await storeWithSource(6, null);

      const first = await listGamesForSizeRecompute(database(), {
        afterId: 0,
        limit: 2,
      });
      const second = await listGamesForSizeRecompute(database(), {
        afterId: 4,
        limit: 2,
      });

      expect(first.map((game) => game.id)).toEqual([1, 4]);
      expect(second.map((game) => game.id)).toEqual([5, 6]);
      expect(first[0]).toEqual({
        id: 1,
        categories: ["Card Game"],
        weight: 1.5,
        boxWidthMm: null,
        boxHeightMm: null,
        boxDepthMm: null,
        boxSizeSource: null,
      });
    });

    it("lists only the games whose size source is unset when asked for the unsourced ones", async () => {
      await storeWithSource(1, "estimated");
      await storeWithSource(2, null);
      await storeWithSource(3, "measured");
      await storeWithSource(4, "manual");
      await storeWithSource(5, null);

      const unsourced = await listGamesForSizeRecompute(database(), {
        afterId: 0,
        limit: 10,
        unsourcedOnly: true,
      });

      expect(unsourced.map((game) => game.id)).toEqual([2, 5]);
    });

    it("writes each size and source, returns the games it changed, and keeps their update time", async () => {
      await storeWithSource(1, null);
      await storeWithSource(2, "estimated");
      const before = await getGame(database(), { bggId: 1 });

      const changed = await applyRecomputedSizes(database(), {
        version: 1,
        sizes: [estimateFor(1, { readSource: null }), estimateFor(2)],
      });

      expect(changed.sort()).toEqual([1, 2]);
      const after = await getGame(database(), { bggId: 1 });
      expect(after).toMatchObject({
        boxWidthMm: 125,
        boxHeightMm: 180,
        boxDepthMm: 45,
        boxSizeSource: "estimated",
      });
      expect(after?.updatedAt).toEqual(before?.updatedAt);
    });

    it("returns no game whose size and source already match", async () => {
      await storeWithSource(1, null);
      await applyRecomputedSizes(database(), {
        version: 1,
        sizes: [estimateFor(1, { readSource: null })],
      });

      expect(
        await applyRecomputedSizes(database(), {
          version: 1,
          sizes: [estimateFor(1)],
        })
      ).toEqual([]);
    });

    it("marks an unset source measured, keeping the size it holds", async () => {
      await upsertGame(database(), {
        game: { ...CATAN, boxSizeSource: null },
      });

      const changed = await applyRecomputedSizes(database(), {
        version: 1,
        sizes: [
          {
            id: CATAN.id,
            categories: CATAN.categories ?? [],
            weight: CATAN.weight ?? null,
            readSource: null,
            widthMm: 296,
            heightMm: 296,
            depthMm: 72,
            source: "measured",
          },
        ],
      });

      expect(changed).toEqual([CATAN.id]);
      expect(await getGame(database(), { bggId: CATAN.id })).toMatchObject({
        boxWidthMm: 296,
        boxSizeSource: "measured",
      });
    });

    it("never overwrites a size set by hand or measured since it was read", async () => {
      await storeWithSource(1, "manual");
      await storeWithSource(2, "measured");
      await storeWithSource(3, "estimated");

      const changed = await applyRecomputedSizes(database(), {
        version: 1,
        sizes: [estimateFor(1), estimateFor(2), estimateFor(3)],
      });

      expect(changed).toEqual([3]);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        boxWidthMm: null,
        boxSizeSource: "manual",
      });
    });

    it("never marks measured a size another writer estimated since it was read unset", async () => {
      await storeWithSource(1, "estimated");
      await storeWithSource(2, null);

      const changed = await applyRecomputedSizes(database(), {
        version: 1,
        sizes: [1, 2].map((id) =>
          estimateFor(id, { readSource: null, source: "measured" })
        ),
      });

      expect(changed).toEqual([2]);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        boxWidthMm: null,
        boxSizeSource: "estimated",
      });
    });

    it("skips a game whose categories or weight a sync changed since it was read", async () => {
      await storeWithSource(1, "estimated");
      await storeWithSource(2, "estimated");
      await storeWithSource(3, "estimated");

      const changed = await applyRecomputedSizes(database(), {
        version: 1,
        sizes: [
          estimateFor(1, { categories: ["Wargame"] }),
          estimateFor(2, { weight: 3 }),
          estimateFor(3),
        ],
      });

      expect(changed).toEqual([3]);
    });

    it("never writes an older table's estimate over a size a newer table estimated, and still fills an unset one", async () => {
      await storeWithSource(1, "estimated");
      await storeWithSource(2, null);
      await recordBoxEstimateRun(database(), { version: 2 });
      const sizes = [estimateFor(1), estimateFor(2, { readSource: null })];

      expect(
        await applyRecomputedSizes(database(), { version: 1, sizes })
      ).toEqual([2]);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        boxWidthMm: null,
      });
      expect(
        await applyRecomputedSizes(database(), { version: 2, sizes })
      ).toEqual([1]);
    });

    it("reads a missing weight as matching a missing weight", async () => {
      await upsertGame(database(), {
        game: { id: 1, name: "Unweighed", weight: null, boxSizeSource: null },
      });

      expect(
        await applyRecomputedSizes(database(), {
          version: 1,
          sizes: [
            estimateFor(1, { categories: [], weight: null, readSource: null }),
          ],
        })
      ).toEqual([1]);
    });

    it("writes nothing for no sizes", async () => {
      expect(
        await applyRecomputedSizes(database(), { version: 1, sizes: [] })
      ).toEqual([]);
    });
  });

  describe("game links", () => {
    const EXPANSION_FOR_CATAN: GameLinkInput = {
      linkedId: CATAN.id,
      linkedName: CATAN.name,
      kind: "expansion_for",
    };
    const EXPANSION_FOR_UNSTORED: GameLinkInput = {
      linkedId: 999_999,
      linkedName: "A game nobody fetched",
      kind: "expansion_for",
    };
    const REIMPLEMENTS: GameLinkInput = {
      linkedId: 555,
      linkedName: "An older game",
      kind: "reimplements",
    };

    async function storedLinks(gameId: number) {
      const kinds: BggGameLinkKind[] = ["expansion_for", "reimplements"];
      const links = await Promise.all(
        kinds.map((kind) =>
          listGameLinks(database(), { gameIds: [gameId], kind })
        )
      );

      return links
        .flat()
        .map(({ linkedId, linkedName, kind }) => ({
          linkedId,
          linkedName,
          kind,
        }))
        .sort((first, second) => first.linkedId - second.linkedId);
    }

    it("stores links to games that are not stored themselves", async () => {
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: [EXPANSION_FOR_CATAN, EXPANSION_FOR_UNSTORED],
      });

      expect(await storedLinks(SEED_EXPANSION.id)).toEqual([
        EXPANSION_FOR_CATAN,
        EXPANSION_FOR_UNSTORED,
      ]);
    });

    it("replaces a game's links when given and keeps them when not", async () => {
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: [EXPANSION_FOR_CATAN, EXPANSION_FOR_UNSTORED],
      });

      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: [EXPANSION_FOR_CATAN, REIMPLEMENTS],
      });
      await upsertGame(database(), { game: SEED_EXPANSION });

      expect(await storedLinks(SEED_EXPANSION.id)).toEqual([
        EXPANSION_FOR_CATAN,
        REIMPLEMENTS,
      ]);
    });

    it("keeps one link per linked game and kind", async () => {
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: [EXPANSION_FOR_CATAN, EXPANSION_FOR_CATAN],
      });

      expect(await storedLinks(SEED_EXPANSION.id)).toEqual([
        EXPANSION_FOR_CATAN,
      ]);
    });

    it("lists only the links of the given games and kind", async () => {
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: [EXPANSION_FOR_CATAN, REIMPLEMENTS],
      });
      await upsertGame(database(), {
        game: CARCASSONNE,
        links: [{ ...REIMPLEMENTS, linkedId: 556 }],
      });

      const links = await listGameLinks(database(), {
        gameIds: [SEED_EXPANSION.id, CARCASSONNE.id],
        kind: "reimplements",
      });

      expect(
        links.map(({ gameId, linkedId }) => [gameId, linkedId]).sort()
      ).toEqual([
        [CARCASSONNE.id, 556],
        [SEED_EXPANSION.id, REIMPLEMENTS.linkedId],
      ]);
      expect(
        await listGameLinks(database(), { gameIds: [], kind: "reimplements" })
      ).toEqual([]);
    });

    it("reads a game's links of every kind, with the linked game's row only when it is stored", async () => {
      await upsertGame(database(), { game: CATAN });
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: [EXPANSION_FOR_CATAN, EXPANSION_FOR_UNSTORED, REIMPLEMENTS],
      });

      const relations = await listGameRelations(database(), {
        gameId: SEED_EXPANSION.id,
      });

      expect(
        relations
          .map(({ link, linkedGame }) => ({
            linkedId: link.linkedId,
            kind: link.kind,
            linkedGame,
          }))
          .sort((first, second) => first.linkedId - second.linkedId)
      ).toEqual([
        {
          linkedId: CATAN.id,
          kind: "expansion_for",
          linkedGame: {
            id: CATAN.id,
            name: CATAN.name,
            year: CATAN.year,
            type: "base_game",
          },
        },
        {
          linkedId: REIMPLEMENTS.linkedId,
          kind: "reimplements",
          linkedGame: null,
        },
        {
          linkedId: EXPANSION_FOR_UNSTORED.linkedId,
          kind: "expansion_for",
          linkedGame: null,
        },
      ]);
    });

    it("reads no relations for a game with no links", async () => {
      await upsertGame(database(), { game: CARCASSONNE, links: [] });

      expect(
        await listGameRelations(database(), { gameId: CARCASSONNE.id })
      ).toEqual([]);
      expect(await listGameRelations(database(), { gameId: 424_242 })).toEqual(
        []
      );
    });

    it("leaves one sync's links whole when two store the same game at once", async () => {
      await upsertGame(database(), { game: SEED_EXPANSION, links: [] });

      await Promise.all([
        upsertGame(database(), {
          game: SEED_EXPANSION,
          links: [EXPANSION_FOR_CATAN, EXPANSION_FOR_UNSTORED],
        }),
        upsertGame(database(), {
          game: SEED_EXPANSION,
          links: [EXPANSION_FOR_CATAN, REIMPLEMENTS],
        }),
      ]);

      expect([
        [EXPANSION_FOR_CATAN, EXPANSION_FOR_UNSTORED],
        [EXPANSION_FOR_CATAN, REIMPLEMENTS],
      ]).toContainEqual(await storedLinks(SEED_EXPANSION.id));
    });
  });
});
