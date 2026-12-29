import type { Page, Request } from "@playwright/test";
import { externalLinks } from "../src/lib/navigation/external-links";
import { routes } from "../src/lib/navigation/route-params";
import {
  expect as browserExpect,
  test as browserTest,
  expectFocusKept,
  fetchJobsOf,
  finishFetchJob,
  forgetFetchRequests,
  GOOGLEBOT_USER_AGENT,
  markGame,
  markWindow,
  runFetchJob,
  storeGame,
  stubTurnstile,
  turnstileWidgetsOf,
  waitForHydratedEffects,
  waitForHydration,
  wasReloaded,
} from "./browser";
import {
  PASSING_TURNSTILE_TOKEN,
  SEED_GAME,
  WAITING_GAME_ID,
} from "./fixtures";

// The waiting page of a game not stored here, in a browser against the standalone build: the
// fetch it asks for after the bot check, each state it shows, and the game it turns into. The
// server's answers are driven through its database, as the sync worker would change it; no
// worker runs and nothing calls BGG.

// One poll every 2 seconds, so a change in the database shows within one or two.
const expect = browserExpect.configure({ timeout: 10_000 });

/** Where this file's game ids start: well-formed, and clear of the seed and the fixtures' ids. */
const FIRST_GAME_ID = 98_000_000;

/** Ids per test, so a run with `--repeat-each` up to this many gives each repeat fresh ids. */
const IDS_PER_TEST = 100;

const QUEUED_LINE =
  "Waiting for BoardGameGeek. Requests go one at a time, so this can take a few minutes.";

const test = browserTest.extend<{
  /**
   * The id of a game no test has stored or marked, the `index`th of this test's own. Once the
   * test ends, every fetch of an id handed out is taken off the queue and its rows for the hourly
   * caps are deleted, so no test, and no repeat of it, leaves the caps fuller for the next.
   */
  gameId: (index: number) => number;
}>({
  gameId: async ({ seededDatabase }, use, testInfo) => {
    const handedOut: number[] = [];
    await use((index) => {
      // The test's line in this file, so no two tests share an id, in any worker.
      const bggId =
        FIRST_GAME_ID +
        (testInfo.line * 10 + index) * IDS_PER_TEST +
        testInfo.repeatEachIndex;
      handedOut.push(bggId);
      return bggId;
    });
    for (const bggId of handedOut) {
      await finishFetchJob(seededDatabase, bggId);
    }
    await forgetFetchRequests(seededDatabase, handedOut);
  },
});

/** The requests the page sends to start the fetch of `bggId`. */
function recordStarts(page: Page, bggId: number): Request[] {
  const starts: Request[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === routes.gameFetch(bggId)
    ) {
      starts.push(request);
    }
  });

  return starts;
}

function mainOf(page: Page) {
  return page.getByRole("main");
}

function statusOf(page: Page) {
  return mainOf(page).getByRole("status");
}

function headingOf(page: Page) {
  return mainOf(page).getByRole("heading", { level: 1 });
}

test.describe("a visitor's browser", () => {
  test("asks for the fetch after the bot check, shows it waiting and running, and turns into the game at its canonical address, its title focused, without a reload or a new history entry", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    const name = "E2E Arriving Game";
    const turnstile = await stubTurnstile(context);
    const starts = recordStarts(page, bggId);

    await page.goto(`/g/${bggId}`);

    await expect(headingOf(page)).toHaveText(
      "Fetching this game from BoardGameGeek"
    );
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    expect(starts.map((start) => start.postDataJSON())).toEqual([
      { token: PASSING_TURNSTILE_TOKEN },
    ]);
    expect(await turnstileWidgetsOf(page)).toBe(1);
    expect(turnstile.scriptRequests()).toBeGreaterThan(0);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(1);
    await markWindow(page);
    const historyLength = await page.evaluate(() => history.length);

    await runFetchJob(seededDatabase, bggId);
    await expect(statusOf(page)).toHaveText(
      "Fetching it from BoardGameGeek now."
    );

    await storeGame(seededDatabase, { bggId, name });

    await expect(page).toHaveURL(routes.game({ bggId, name }));
    const title = headingOf(page);
    await expect(title).toHaveText(`${name} (2026)`);
    await expect(title).toBeFocused();
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    expect(await wasReloaded(page)).toBe(false);
    expect(starts).toHaveLength(1);
  });

  test("refreshes the page in place when the game arrives at the address already canonical", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    const name = "E2E Game In Place";
    const canonicalPath = routes.game({ bggId, name });
    await stubTurnstile(context);

    await page.goto(canonicalPath);
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    await markWindow(page);
    const historyLength = await page.evaluate(() => history.length);

    await storeGame(seededDatabase, { bggId, name });

    const title = headingOf(page);
    await expect(title).toHaveText(`${name} (2026)`);
    await expect(title).toBeFocused();
    await expect(page).toHaveURL(canonicalPath);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    expect(await wasReloaded(page)).toBe(false);
  });

  test("says BGG has no game with the id once the fetch finds none, links home, and answers 404 on a reload", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context);
    await page.goto(`/g/${bggId}`);
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);

    await markGame(seededDatabase, { bggId, kind: "unknown" });
    await finishFetchJob(seededDatabase, bggId);

    await expect(headingOf(page)).toHaveText(
      "BoardGameGeek has no game with this id"
    );
    await expect(statusOf(page)).toHaveText(
      `The id ${bggId} may be mistyped, or BoardGameGeek has not given it out yet.`
    );
    await expect(
      mainOf(page).getByRole("link", { name: "Back to the home page" })
    ).toHaveAttribute("href", routes.home());
    await expect(mainOf(page).getByRole("button")).toHaveCount(0);

    const reload = await page.reload();
    expect(reload?.status()).toBe(404);
  });

  test("says BGG lists the id as another kind of thing, links to it on BGG, and answers 404 on a reload", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context);
    await page.goto(`/g/${bggId}`);
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);

    await markGame(seededDatabase, { bggId, kind: "not_board_game" });
    await finishFetchJob(seededDatabase, bggId);

    await expect(headingOf(page)).toHaveText("This is not a board game");
    await expect(statusOf(page)).toHaveText(
      `BoardGameGeek lists ${bggId} as another kind of item, such as an accessory.`
    );
    await expect(
      mainOf(page).getByRole("link", { name: "View it on BGG" })
    ).toHaveAttribute("href", externalLinks.bggThing(bggId));

    const reload = await page.reload();
    expect(reload?.status()).toBe(404);
  });

  test("says a game BGG could not give within the hour cannot be fetched, with no button, and queues nothing", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await markGame(seededDatabase, { bggId, kind: "unavailable" });
    await stubTurnstile(context);
    const starts = recordStarts(page, bggId);

    const response = await page.goto(`/g/${bggId}`);

    expect(response?.status()).toBe(200);
    await expect(headingOf(page)).toHaveText(
      "This game could not be fetched right now"
    );
    await expect(statusOf(page)).toHaveText(
      "BoardGameGeek could not give it. Try again in about an hour."
    );
    await expect(mainOf(page).getByRole("button")).toHaveCount(0);
    expect(starts).toHaveLength(1);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(0);
  });

  test("says busy when the visitor's address has 5 fetches waiting, queues nothing, and asks again on Try again, keeping focus", async ({
    page,
    context,
    request,
    seededDatabase,
    gameId,
  }) => {
    const waitingIds = [0, 1, 2, 3, 4].map(gameId);
    for (const waitingId of waitingIds) {
      const response = await request.post(routes.gameFetch(waitingId), {
        data: { token: PASSING_TURNSTILE_TOKEN },
      });
      expect(response.status(), `the fetch of ${waitingId}`).toBe(202);
    }
    const bggId = gameId(5);
    await stubTurnstile(context);

    await page.goto(`/g/${bggId}`);

    await expect(statusOf(page)).toHaveText(
      "Busy, try again in a few minutes."
    );
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(0);

    const [firstWaitingId] = waitingIds;
    if (firstWaitingId === undefined) {
      throw new Error("No waiting fetch to finish");
    }
    await finishFetchJob(seededDatabase, firstWaitingId);
    const button = mainOf(page).getByRole("button", { name: "Try again" });
    await button.focus();
    await button.press("Enter");

    await expectFocusKept(page, "Try again");
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    await expect(button).toBeFocused();
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(1);
  });

  test("offers to verify and try again when the bot check fails in the browser, having sent nothing, and asks once it passes", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context, ["fail", "pass"]);
    const starts = recordStarts(page, bggId);

    await page.goto(`/g/${bggId}`);

    await expect(statusOf(page)).toHaveText(
      "The bot check did not pass, so nothing was fetched."
    );
    expect(starts).toHaveLength(0);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(0);

    const button = mainOf(page).getByRole("button", {
      name: "Verify and try again",
    });
    await button.focus();
    await button.press("Enter");

    await expectFocusKept(page, "Verify and try again");
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    expect(starts).toHaveLength(1);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(1);
  });

  test("offers to verify and try again when siteverify refuses the token, queuing nothing", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context, ["refused"]);
    const starts = recordStarts(page, bggId);

    await page.goto(`/g/${bggId}`);

    await expect(statusOf(page)).toHaveText(
      "The bot check did not pass, so nothing was fetched."
    );
    await expect(
      mainOf(page).getByRole("button", { name: "Verify and try again" })
    ).toBeVisible();
    expect(starts).toHaveLength(1);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(0);
  });

  test("says the bot check is unavailable when siteverify cannot be reached, queuing nothing, and asks again on Try again", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context, ["unreachable", "pass"]);

    await page.goto(`/g/${bggId}`);

    await expect(statusOf(page)).toHaveText(
      "The bot check is unavailable right now, so nothing was fetched. Try again shortly."
    );
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(0);

    const button = mainOf(page).getByRole("button", { name: "Try again" });
    await button.focus();
    await button.press("Enter");

    await expectFocusKept(page, "Try again");
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(1);
  });

  test("says the fetch request failed when it gets no answer, and asks again on Try again, keeping focus", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context);
    let aborted = false;
    await page.route(
      (url) => url.pathname === routes.gameFetch(bggId),
      async (route) => {
        if (route.request().method() === "POST" && !aborted) {
          aborted = true;
          await route.abort();
          return;
        }
        await route.fallback();
      }
    );

    await page.goto(`/g/${bggId}`);

    await expect(statusOf(page)).toHaveText("The fetch request failed.");
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(0);

    const button = mainOf(page).getByRole("button", { name: "Try again" });
    await button.focus();
    await button.press("Enter");

    await expectFocusKept(page, "Try again");
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    await expect(button).toBeFocused();
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(1);
  });

  test("says the game could not be fetched when its fetch ends leaving nothing, and queues it again on Try again", async ({
    page,
    context,
    seededDatabase,
    gameId,
  }) => {
    const bggId = gameId(0);
    await stubTurnstile(context);
    await page.goto(`/g/${bggId}`);
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);

    await finishFetchJob(seededDatabase, bggId);

    await expect(headingOf(page)).toHaveText("This game could not be fetched");
    await expect(statusOf(page)).toHaveText(
      "BoardGameGeek gave nothing back for it."
    );
    const button = mainOf(page).getByRole("button", { name: "Try again" });
    await button.focus();
    await button.press("Enter");

    await expectFocusKept(page, "Try again");
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);
    expect(await fetchJobsOf(seededDatabase, bggId)).toBe(1);
  });

  test("loads no Turnstile on a stored game's page, and does on a waiting page", async ({
    page,
    context,
    gameId,
  }) => {
    const turnstile = await stubTurnstile(context);
    const cloudflareRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).hostname === "challenges.cloudflare.com") {
        cloudflareRequests.push(request.url());
      }
    });

    await page.goto(routes.game({ bggId: SEED_GAME.bggId, name: "CATAN" }));
    await waitForHydratedEffects(headingOf(page));
    await page.waitForLoadState("networkidle");

    expect(cloudflareRequests).toEqual([]);
    expect(turnstile.scriptRequests()).toBe(0);
    await expect(
      page.locator('link[href*="challenges.cloudflare.com"]')
    ).toHaveCount(0);

    await page.goto(`/g/${gameId(0)}`);
    await expect(statusOf(page)).toHaveText(QUEUED_LINE);

    expect(turnstile.scriptRequests()).toBeGreaterThan(0);
  });
});

test.describe("a crawler's browser", () => {
  test.use({ userAgent: GOOGLEBOT_USER_AGENT });

  test("shows the waiting page and asks for no token and no fetch, polling nothing", async ({
    page,
    context,
    seededDatabase,
  }) => {
    await stubTurnstile(context);
    const fetchRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/game-fetch/")) {
        fetchRequests.push(`${request.method()} ${request.url()}`);
      }
    });

    // The page's clock runs only as the test advances it, so its polls, if any, are counted.
    await page.clock.install();
    await page.goto(`/g/${WAITING_GAME_ID}`);
    const heading = headingOf(page);
    await expect(heading).toHaveText("Fetching this game from BoardGameGeek");
    await waitForHydration(heading);
    // Past two poll intervals, with every frame and timer of the mount run.
    await page.clock.runFor(5_000);

    // Asking for a token adds Cloudflare's script at once, before any answer.
    await expect(
      page.locator('script[src*="challenges.cloudflare.com"]')
    ).toHaveCount(0);
    expect(await turnstileWidgetsOf(page)).toBe(0);
    expect(fetchRequests).toEqual([]);
    expect(await fetchJobsOf(seededDatabase, WAITING_GAME_ID)).toBe(0);
  });
});
