import { notifyGameChanges } from "@meeplewall/db/changes";
import type { Database } from "@meeplewall/db/database";
import {
  finishCollectionSync,
  markCollectionSyncBuilding,
  markCollectionSyncStarted,
  recordCollectionSyncProgress,
  startCollectionSync,
} from "@meeplewall/db/repositories/collection-syncs";
import { upsertCollection } from "@meeplewall/db/repositories/collections";
import type { Page } from "@playwright/test";
import { routes } from "../src/lib/navigation/route-params";
import { expect, storeCover, storeGame, test } from "./browser";
import { INTERNAL_REVALIDATE_SECRET, SEEDED_ORIGIN } from "./fixtures";

// The streams that tell a waiting page of each change, in a browser against the standalone build.
// The database is changed as the workers would change it; no worker runs and nothing calls BGG.

/** Where this file's game ids start, clear of the seed and every other file's. */
const FIRST_GAME_ID = 97_500_000;

/** Under the page's own fallback for a cover (10 seconds), so only the stream can be in time. */
const LIVE = { timeout: 6_000 };

const COVER_SOURCE = "https://cf.geekdo-images.com/e2e-live.jpg";

/** What the image processor does once a cover is made: stores it, expires the game, announces it. */
async function finishCover(database: Database, bggId: number): Promise<void> {
  await storeCover(database, {
    bggId,
    sourceUrl: COVER_SOURCE,
    storageKey: `covers/${bggId}.e2e.webp`,
  });
  const response = await fetch(`${SEEDED_ORIGIN}/api/internal/revalidate`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${INTERNAL_REVALIDATE_SECRET}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ bggGameId: bggId }),
  });
  expect(response.status).toBe(200);
  await notifyGameChanges(database, { bggIds: [bggId] });
}

/** Serves the covers this file stores, which are in no storage, so none falls back to its title card. */
async function serveCovers(page: Page): Promise<void> {
  await page.route("**/covers/*.e2e.webp", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      headers: { "access-control-allow-origin": "*" },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"/>',
    })
  );
}

/** Every address under `/api/` the page asks, in order, but for its view beacon. */
function recordApiPaths(page: Page): string[] {
  const paths: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/") && !pathname.startsWith("/api/view/")) {
      paths.push(pathname);
    }
  });

  return paths;
}

/** The collection's freshness line, apart from the page's other live regions. */
function freshnessOf(page: Page) {
  return page
    .getByRole("status")
    .filter({ hasText: /BoardGameGeek|Updated/ })
    .first();
}

function coverOf(page: Page, bggId: number) {
  return page.locator(`img[src*="covers/${bggId}.e2e.webp"]`).first();
}

test("a game's cover replaces its placeholder as soon as it is stored, with no reload", async ({
  page,
  seededDatabase,
}, testInfo) => {
  const bggId = FIRST_GAME_ID + testInfo.repeatEachIndex;
  await storeGame(seededDatabase, {
    bggId,
    name: "E2E Live Cover",
    imageUrlRaw: COVER_SOURCE,
  });
  await serveCovers(page);
  const stream = page.waitForResponse(
    (response) => new URL(response.url()).pathname === routes.coverEvents(bggId)
  );
  await page.goto(routes.game({ bggId, name: "E2E Live Cover" }));
  const headers = (await stream).headers();
  expect(headers["content-type"]).toContain("text/event-stream");
  expect(headers["content-encoding"]).toBeUndefined();
  await expect(coverOf(page, bggId)).toHaveCount(0);

  await finishCover(seededDatabase, bggId);

  await expect(coverOf(page, bggId)).toBeAttached(LIVE);
});

test("a collection follows its sync and then its covers over one stream, never asking", async ({
  page,
  seededDatabase,
}, testInfo) => {
  const username = `live-collector-${testInfo.repeatEachIndex}`;
  const bggId = FIRST_GAME_ID + 1_000 + testInfo.repeatEachIndex;
  await storeGame(seededDatabase, {
    bggId,
    name: "E2E Live Collection",
    imageUrlRaw: COVER_SOURCE,
  });
  await upsertCollection(seededDatabase, {
    username,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items: [{ bggGameId: bggId, owned: true, sortIndex: 0 }],
  });
  const { sync } = await startCollectionSync(seededDatabase, {
    username,
    source: "user",
    priority: 0,
  });
  await serveCovers(page);
  const paths = recordApiPaths(page);
  await page.goto(routes.collection(username));
  const status = freshnessOf(page);
  await expect(status).toContainText("Checking. Updated");

  await markCollectionSyncStarted(seededDatabase, { syncId: sync.id });
  await expect(status).toContainText("Syncing. Updated", LIVE);
  await recordCollectionSyncProgress(seededDatabase, {
    syncId: sync.id,
    storedCount: 1,
  });
  await finishCollectionSync(seededDatabase, {
    syncId: sync.id,
    outcome: { status: "succeeded" },
  });
  await expect(status).toHaveText(/^Updated/, LIVE);

  await finishCover(seededDatabase, bggId);
  await expect(coverOf(page, bggId)).toBeAttached(LIVE);

  expect(paths).toContain(routes.syncEvents(username));
  // One question may go out before the stream's first message.
  expect(
    paths.filter((path) => path === routes.syncStatus(username)).length
  ).toBeLessThanOrEqual(1);
});

test("a page whose stream is blocked asks every 2 seconds instead", async ({
  page,
  seededDatabase,
}, testInfo) => {
  const username = `polling-collector-${testInfo.repeatEachIndex}`;
  const { sync } = await startCollectionSync(seededDatabase, {
    username,
    source: "user",
    priority: 0,
  });
  await page.route(`**${routes.syncEvents(username)}`, (route) =>
    route.abort()
  );
  await page.goto(routes.collection(username));
  const status = freshnessOf(page);
  await expect(status).toContainText("Checking BoardGameGeek");

  await markCollectionSyncStarted(seededDatabase, { syncId: sync.id });

  await expect(status).toContainText("Syncing from BoardGameGeek", LIVE);

  await markCollectionSyncBuilding(seededDatabase, {
    syncId: sync.id,
    since: new Date(),
  });

  await expect(status).toContainText(
    "BoardGameGeek is preparing this collection.",
    LIVE
  );
});

test("a collection shows a change made straight in the database at once", async ({
  request,
  seededDatabase,
}, testInfo) => {
  const username = `cached-collector-${testInfo.repeatEachIndex}`;
  const bggId = FIRST_GAME_ID + 2_000 + testInfo.repeatEachIndex;
  await storeGame(seededDatabase, { bggId, name: "E2E Before" });
  await upsertCollection(seededDatabase, {
    username,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items: [{ bggGameId: bggId, owned: true, sortIndex: 0 }],
  });
  const read = async () =>
    (await request.get(routes.collection(username))).text();
  expect(await read()).toContain("E2E Before");
  expect(await read()).toContain("E2E Before");

  await seededDatabase.$client.query(
    "update bgg_games set name = 'E2E After' where id = $1",
    [bggId]
  );

  const changed = await read();
  expect(changed).toContain("E2E After");
  expect(changed).not.toContain("E2E Before");
});
