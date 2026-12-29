import { GAME_MARK_MAX_AGE_SECONDS } from "@meeplewall/collection-sync/freshness";
import { notifyGameChanges } from "@meeplewall/db/changes";
import {
  closeDatabase,
  createDatabase,
  type Database,
} from "@meeplewall/db/database";
import { upsertGame } from "@meeplewall/db/repositories/games";
import { saveImageAssets } from "@meeplewall/db/repositories/image-assets";
import {
  type GameMarkInput,
  recordGameMarks,
} from "@meeplewall/db/repositories/not-found-games";
import {
  type BrowserContext,
  test as base,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";
import { TURNSTILE_SCRIPT_URL } from "../src/components/Turnstile/Turnstile.constants";
import {
  blockOutsideRequests,
  PASSING_TURNSTILE_TOKEN,
  REFUSED_TURNSTILE_TOKEN,
  UNREACHABLE_TURNSTILE_TOKEN,
} from "./fixtures";

// What the browser suites share: a desktop Chrome that reaches nothing off this machine, with an
// address of its own for the per-IP caps, a stand-in for Cloudflare's Turnstile script, the
// seeded server's database for driving what the server reads, and the focus check.

/** A desktop Chrome's user agent with no "Headless" in it, so `isCrawler` does not match. */
export const DESKTOP_CHROME_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36";

/** Googlebot's user agent, which `isCrawler` matches. */
export const GOOGLEBOT_USER_AGENT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

/** The options `playwright.config.ts` gives every worker. */
export interface E2eOptions {
  /** The database the seeded server reads, which the tests change to drive its answers. */
  seededDatabaseUrl: string;
}

interface WorkerFixtures {
  /** A connection to the seeded server's database, one per worker. */
  seededDatabase: Database;
}

interface TestFixtures {
  /**
   * The address the browser and the test's own requests come from, through `CF-Connecting-IP`,
   * which the server reads first: an IPv6 /64 of the test's own, so no test meets another's
   * per-IP caps.
   */
  visitorIp: string;
}

let visitorsInWorker = 0;

/**
 * Playwright's `test` for the browser suites: every page and request runs as a desktop Chrome
 * from its own address, and every request off this machine is aborted.
 */
export const test = base.extend<TestFixtures, E2eOptions & WorkerFixtures>({
  seededDatabaseUrl: ["", { option: true, scope: "worker" }],
  seededDatabase: [
    async ({ seededDatabaseUrl }, use) => {
      if (seededDatabaseUrl === "") {
        throw new Error("playwright.config.ts gives no seededDatabaseUrl");
      }
      const database = createDatabase({ connectionString: seededDatabaseUrl });
      database.$client.on("error", (error) => {
        console.error(`Idle e2e database connection failed: ${error.message}`);
      });
      await use(database);
      await closeDatabase(database);
    },
    { scope: "worker" },
  ],
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern, and this one has none.
  visitorIp: async ({}, use, testInfo) => {
    visitorsInWorker += 1;
    await use(
      `2001:db8:${testInfo.workerIndex.toString(16)}:${visitorsInWorker.toString(16)}::1`
    );
  },
  extraHTTPHeaders: async ({ visitorIp }, use) => {
    await use({ "cf-connecting-ip": visitorIp });
  },
  userAgent: DESKTOP_CHROME_USER_AGENT,
  context: async ({ context }, use) => {
    await blockOutsideRequests(context);
    await use(context);
  },
});

export { expect };

/**
 * What the Turnstile stand-in does for each token asked of it, in order, the last repeated:
 * `pass` hands out the dummy token, `fail` fails the check in the browser, `refused` hands out a
 * token siteverify refuses, `unreachable` one siteverify never answers for, and `challenge` shows
 * a button in Cloudflare's box size, whose press hands out the dummy token.
 */
export type TurnstileOutcome =
  "pass" | "fail" | "refused" | "unreachable" | "challenge";

/** The name of the button a `challenge` shows. */
export const CHALLENGE_BUTTON = "Verify you are human";

function tokenOf(outcome: TurnstileOutcome): string | null {
  if (outcome === "pass" || outcome === "challenge") {
    return PASSING_TURNSTILE_TOKEN;
  }
  if (outcome === "fail") {
    return null;
  }
  if (outcome === "refused") {
    return REFUSED_TURNSTILE_TOKEN;
  }
  if (outcome === "unreachable") {
    return UNREACHABLE_TURNSTILE_TOKEN;
  }

  const unknownOutcome: never = outcome;
  throw new Error(`Unknown Turnstile outcome ${String(unknownOutcome)}`);
}

/**
 * Answers Cloudflare's script URL with a stand-in that renders nothing but a challenge and settles each widget it
 * runs by the next of `outcomes`. It counts the widgets on the root's
 * `data-e2e-turnstile-widgets`, so a test can tell no token was asked for. Returns how many times
 * the page asked for the script, its preload included.
 */
export async function stubTurnstile(
  context: BrowserContext,
  outcomes: TurnstileOutcome[] = ["pass"]
): Promise<{ scriptRequests: () => number }> {
  let requests = 0;
  const answers = JSON.stringify(
    outcomes.map((outcome) => ({
      token: tokenOf(outcome),
      isChallenge: outcome === "challenge",
    }))
  );
  await context.route(
    (url) => url.href === TURNSTILE_SCRIPT_URL,
    async (route) => {
      requests += 1;
      await route.fulfill({
        contentType: "text/javascript",
        body: `(() => {
  const answers = ${answers};
  const widgets = new Map();
  let rendered = 0;
  window.turnstile = {
    render(slot, options) {
      rendered += 1;
      document.documentElement.dataset.e2eTurnstileWidgets = String(rendered);
      const widget = String(rendered);
      widgets.set(widget, { slot, options, ...answers[Math.min(rendered, answers.length) - 1] });
      return widget;
    },
    execute(widget) {
      const { slot, options, token, isChallenge } = widgets.get(widget);
      setTimeout(() => {
        if (isChallenge) {
          const button = document.createElement("button");
          button.textContent = ${JSON.stringify(CHALLENGE_BUTTON)};
          button.style.cssText = "display:block;width:300px;height:65px";
          button.addEventListener("click", () => options.callback(token));
          slot.append(button);
          options["before-interactive-callback"]();
          return;
        }
        if (token === null) {
          options["error-callback"]("e2e");
          return;
        }
        options.callback(token);
      }, 0);
    },
    remove(widget) {
      widgets.delete(widget);
    },
  };
})();`,
      });
    }
  );

  return { scriptRequests: () => requests };
}

/** How many Turnstile widgets the page has run, each a token asked for. */
export async function turnstileWidgetsOf(page: Page): Promise<number> {
  return Number(
    (await page.locator("html").getAttribute("data-e2e-turnstile-widgets")) ??
      "0"
  );
}

/** Whether a browser error is React's hydration failure, in words or as a production code. */
function isHydrationError(text: string): boolean {
  return /hydrat|react\.dev\/errors\/(418|423|425)/i.test(text);
}

/**
 * Collects every hydration error `page` reports, as a console error or an uncaught one (React
 * reports a recoverable one through `reportError`). A page whose server and browser trees differ
 * is rebuilt by React on the client, so a test of it tests a page no visitor gets.
 */
export function watchHydrationErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && isHydrationError(message.text())) {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    if (isHydrationError(error.message)) {
      errors.push(error.message);
    }
  });

  return errors;
}

/** Waits until React has hydrated `element`: until it carries React's fiber. */
export async function waitForHydration(element: Locator): Promise<void> {
  await expect
    .poll(() =>
      element.evaluate((node) =>
        Object.keys(node).some((key) => key.startsWith("__reactFiber"))
      )
    )
    .toBe(true);
}

/**
 * Waits until React has hydrated `element` and has run the effects of that commit: two frames
 * and a task after the element carries React's fiber, by which point a mount effect has run.
 * Not for a page whose clock the test installed, which runs no frame until the test advances it.
 */
export async function waitForHydratedEffects(element: Locator): Promise<void> {
  await waitForHydration(element);
  await element.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setTimeout(resolve, 0);
          });
        });
      })
  );
}

/** Waits until every fade and slide on the page has ended, leaving out what repeats for ever. */
export async function waitForMotionEnd(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === "running" &&
          animation.effect?.getComputedTiming().endTime !==
            Number.POSITIVE_INFINITY
      );
    // One cut short rejects, and is over too.
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });
}

const FOCUS_WATCH_MS = 300;
const FOCUS_READ_EVERY_MS = 25;

/**
 * Fails, naming `action`, if focus drops to the page at any read over the next 300 ms: read every
 * 25 ms on the test's own clock, since a disabled or removed control drops focus only at a later
 * rendering update (the testing skill, "Focus after an async action").
 */
export async function expectFocusKept(
  page: Page,
  action: string
): Promise<void> {
  const until = Date.now() + FOCUS_WATCH_MS;
  while (Date.now() < until) {
    const isLost = await page.evaluate(
      () =>
        document.activeElement === null ||
        document.activeElement === document.body
    );
    expect(isLost, `focus dropped to the page after ${action}`).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, FOCUS_READ_EVERY_MS));
  }
}

/** Marks the page's window, so a later `wasReloaded` tells a reload from a client navigation. */
export async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Reflect.set(window, "e2eWindowMark", true);
  });
}

/** Whether the page loaded afresh since `markWindow`, which a client navigation never does. */
export async function wasReloaded(page: Page): Promise<boolean> {
  return page.evaluate(() => Reflect.get(window, "e2eWindowMark") !== true);
}

/** The queue key a game page's fetch of `bggId` is queued under. */
function fetchKeyOf(bggId: number): string {
  return `thing:${bggId}`;
}

/** How many queue jobs hold the fetch of `bggId` alone. */
export async function fetchJobsOf(
  database: Database,
  bggId: number
): Promise<number> {
  const result = await database.$client.query(
    "select count(*)::int as count from graphile_worker._private_jobs where key = $1",
    [fetchKeyOf(bggId)]
  );
  const [row] = result.rows;
  const count: unknown = row === undefined ? 0 : Reflect.get(row, "count");
  if (typeof count !== "number") {
    throw new Error(`Counting jobs read ${JSON.stringify(row)}`);
  }

  return count;
}

/** Deletes the rows that count the fetches of `bggIds` toward the hourly caps. */
export async function forgetFetchRequests(
  database: Database,
  bggIds: number[]
): Promise<void> {
  await database.$client.query(
    "delete from ip_game_requests where bgg_id = any($1::int[])",
    [bggIds]
  );
}

/** Locks the queued fetch of `bggId` as a worker that took it would, so it reads as running. */
export async function runFetchJob(
  database: Database,
  bggId: number
): Promise<void> {
  const result = await database.$client.query(
    "update graphile_worker._private_jobs set locked_at = now(), locked_by = 'e2e' where key = $1",
    [fetchKeyOf(bggId)]
  );
  expect(result.rowCount, `a queued fetch of ${bggId}`).toBe(1);
  await notifyGameChanges(database, { bggIds: [bggId] });
}

/** Deletes the fetch of `bggId` from the queue, as a finished job leaves it. */
export async function finishFetchJob(
  database: Database,
  bggId: number
): Promise<void> {
  await database.$client.query(
    "delete from graphile_worker._private_jobs where key = $1",
    [fetchKeyOf(bggId)]
  );
  await notifyGameChanges(database, { bggIds: [bggId] });
}

/**
 * Stores a game under `bggId` named `name`, as the `thing` job does once BGG answers, with BGG's
 * image at `imageUrlRaw` when given, which the page never requests: it shows the placeholder until
 * a processed cover is stored.
 */
export async function storeGame(
  database: Database,
  {
    bggId,
    name,
    imageUrlRaw = null,
    isSized = true,
  }: {
    bggId: number;
    name: string;
    imageUrlRaw?: string | null;
    /** Whether the game has a measured box; without one nothing has sized it yet. */
    isSized?: boolean;
  }
): Promise<void> {
  await upsertGame(database, {
    game: {
      id: bggId,
      name,
      imageUrlRaw,
      year: 2026,
      minPlayers: 2,
      maxPlayers: 4,
      minPlayTime: 30,
      maxPlayTime: 60,
      weight: 2,
      categories: [],
      designers: [],
      artists: [],
      publishers: [],
      rank: null,
      bestPlayerCounts: [],
      bestPlayersSummary: null,
      playerCountPoll: null,
      boxWidthMm: isSized ? 296 : null,
      boxHeightMm: isSized ? 296 : null,
      boxDepthMm: isSized ? 72 : null,
      boxSizeSource: isSized ? "measured" : null,
      families: [],
      packageShape: "box",
      packageShapeSource: "bgg",
    },
  });
  await notifyGameChanges(database, { bggIds: [bggId] });
}

/** Marks `bggId` as the `thing` job does when BGG cannot give it, for the kind's lifetime. */
export async function markGame(
  database: Database,
  mark: GameMarkInput
): Promise<void> {
  await recordGameMarks(database, {
    lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    marks: [mark],
  });
  await notifyGameChanges(database, { bggIds: [mark.bggId] });
}

/**
 * Stores a processed cover for the game under `bggId`, rendered from its `imageUrlRaw`
 * (`sourceUrl`), at `storageKey`, as the image processor does once it has the image.
 */
export async function storeCover(
  database: Database,
  {
    bggId,
    sourceUrl,
    storageKey,
  }: { bggId: number; sourceUrl: string; storageKey: string }
): Promise<void> {
  const saved = await saveImageAssets(database, {
    bggGameId: bggId,
    sourceUrl,
    images: [
      {
        kind: "cover",
        storageKey,
        contentType: "image/webp",
        width: 600,
        height: 600,
        byteSize: 1_000,
        sideColor: null,
        edgeColor: null,
      },
    ],
  });
  expect(saved, `a cover stored for ${bggId}`).toBeDefined();
}
