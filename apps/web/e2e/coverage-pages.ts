import type { Page } from "@playwright/test";
import { COLLECTION_3D_STORAGE_KEY } from "../src/components/CollectionViews/CollectionViews.constants";
import { BOX_VIEW_STORAGE_KEY } from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { routes } from "../src/lib/navigation/route-params";
import type { GameFetchStatusBody } from "../src/lib/sync/game-fetch-status";
import type { CollectionStatus } from "../src/lib/sync/sync-status";
import {
  expect,
  stubTurnstile,
  waitForHydratedEffects,
  waitForMotionEnd,
} from "./browser";
import {
  BARE_GAME,
  BIG_USERNAME,
  EMPTY_USERNAME,
  FULL_GAME,
  LONG_NAME_GAME,
  LONG_USERNAME,
} from "./coverage-data";
import {
  SEED_GAME,
  SEED_USERNAME,
  UNREACHABLE_ORIGIN,
  UNSYNCED_USERNAME,
  WAITING_GAME_ID,
} from "./fixtures";

// Every kind of page the site has, in each state a visitor meets it, for the suites that check
// them all: accessibility, keyboard and viewports. Each opens with flat covers chosen, so a page
// is the same on every machine; the 3D box has suites of its own.

/** One page in one state. */
export interface PageState {
  name: string;
  /** A path on the seeded server, or a whole address on another. */
  address: string;
  /** How the page's one top heading starts (a game's goes on with its year). */
  heading: string;
  /** Stands in for a server that would answer otherwise, before the page loads. */
  prepare?: (page: Page) => Promise<void>;
  /** What the visitor does, after the page has loaded, to reach the state. */
  arrive?: (page: Page) => Promise<void>;
  /** The outage page runs no script, so there is nothing to hydrate, and has no site header. */
  isStaticDocument?: boolean;
}

const seedCollection = routes.collection(SEED_USERNAME);
const longCollection = routes.collection(LONG_USERNAME);
const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug });

const ALL_SHELVES =
  "shelf=owned&shelf=preordered&shelf=wishlist&shelf=want-to-buy&shelf=want-to-play&shelf=want-in-trade&shelf=for-trade&shelf=previously-owned";

const RUNNING_SYNC: CollectionStatus = {
  state: "running",
  startedAt: "2026-12-22T12:00:00.000Z",
  finishedAt: null,
  stored: 40,
  expected: 1234,
  isBggBuilding: false,
  reason: null,
  coversPending: 0,
};

const RUNNING_FETCH: GameFetchStatusBody = { state: "running" };

/** Has the browser offer to install the app, as Chrome does once a visit qualifies. */
export async function offerInstall(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeinstallprompt"));
  });
  // Attached and not shown while a game's sheet is open, which it waits for.
  await expect(
    page.locator('aside[aria-label="Install Meeplewall"]')
  ).toBeAttached();
  await waitForMotionEnd(page);
}

/**
 * Passes the bot check and answers the page's own start and status requests, queuing nothing. The
 * stream beside them stays shut, so the server's own answer never replaces this one.
 */
async function answerAs({
  page,
  path,
  body,
}: {
  page: Page;
  path: string;
  body: CollectionStatus | GameFetchStatusBody;
}): Promise<void> {
  await stubTurnstile(page.context());
  await page.route(
    (url) => url.pathname === path,
    (route) => route.fulfill({ json: body })
  );
  await page.route(
    (url) => url.pathname === `${path}/events`,
    (route) => route.abort()
  );
}

/** Leaves every navigation in the page waiting for its data, so what stands in for it stays. */
export async function holdNavigations(page: Page): Promise<void> {
  await page.route(
    (url) => url.searchParams.has("_rsc"),
    (route) => {
      const isPrefetch =
        route.request().headers()["next-router-prefetch"] !== undefined;
      // A held request is never answered: the page closing ends it.
      return isPrefetch ? route.fallback() : undefined;
    }
  );
}

/** The site's pages and states with ordinary data. */
export const PAGE_STATES: PageState[] = [
  {
    name: "the home page",
    address: routes.home(),
    heading: "Board game collections, shelved as boxes.",
  },
  {
    name: "the home page after an empty username",
    address: routes.home(),
    heading: "Board game collections, shelved as boxes.",
    arrive: async (page) => {
      await page.getByRole("button", { name: "Open collection" }).click();
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    },
  },
  {
    name: "the home page offering to install the app",
    address: routes.home(),
    heading: "Board game collections, shelved as boxes.",
    arrive: offerInstall,
  },
  {
    name: "a collection in the column view",
    address: `${seedCollection}?view=column`,
    heading: `${SEED_USERNAME}’s collection`,
  },
  {
    name: "a collection in the grid view",
    address: `${seedCollection}?view=grid`,
    heading: `${SEED_USERNAME}’s collection`,
  },
  {
    name: "a collection in the spine view with an expansion list open",
    address: `${seedCollection}?view=spine`,
    heading: `${SEED_USERNAME}’s collection`,
    arrive: async (page) => {
      await page
        .getByRole("button", { name: /expansion/ })
        .first()
        .click();
      await expect(
        page.getByRole("link", { name: "Catan: Cities & Knights" })
      ).toBeVisible();
    },
  },
  {
    name: "a collection sorted and filtered",
    address: `${seedCollection}?sort=rating&players=4&weight=1.5-3&rating=5&q=a`,
    heading: `${SEED_USERNAME}’s collection`,
  },
  {
    name: "a collection with its tags being picked",
    address: `${seedCollection}?tag=2072&tag=2008`,
    heading: `${SEED_USERNAME}’s collection`,
    arrive: async (page) => {
      const opener = page.getByRole("button", { name: "Select tags" });
      if (!(await opener.isVisible())) {
        await page.getByRole("button", { name: /^Sort and filter/ }).click();
      }
      await opener.click();
      await expect(
        page.getByRole("dialog", { name: "Select tags" })
      ).toBeVisible();
    },
  },
  {
    name: "a collection whose filter matches nothing",
    address: `${seedCollection}?q=zzzz`,
    heading: `${SEED_USERNAME}’s collection`,
  },
  {
    name: "an empty collection",
    address: routes.collection(EMPTY_USERNAME),
    heading: `${EMPTY_USERNAME}’s collection`,
  },
  {
    name: "a collection's first sync",
    address: routes.collection(UNSYNCED_USERNAME),
    heading: `${UNSYNCED_USERNAME}’s collection`,
    prepare: (page) =>
      answerAs({
        page,
        path: routes.syncStatus(UNSYNCED_USERNAME),
        body: RUNNING_SYNC,
      }),
    arrive: async (page) => {
      await expect(page.getByText(/40 of/)).toBeVisible();
    },
  },
  { name: "a game page", address: gamePath, heading: "CATAN" },
  {
    name: "a game open in a collection",
    address: `${seedCollection}${gamePath}`,
    heading: "CATAN",
  },
  {
    name: "a game open in a collection, with the app offered to install",
    address: `${seedCollection}${gamePath}`,
    heading: "CATAN",
    arrive: offerInstall,
  },
  {
    name: "a game waiting for its fetch",
    address: routes.game({ bggId: WAITING_GAME_ID, name: "" }),
    heading: "Fetching this game from BoardGameGeek",
    prepare: (page) =>
      answerAs({
        page,
        path: routes.gameFetch(WAITING_GAME_ID),
        body: RUNNING_FETCH,
      }),
  },
  {
    name: "the not-found page",
    address: "/no-such-page",
    heading: "Not found",
  },
  {
    name: "the error page",
    address: `${UNREACHABLE_ORIGIN}${gamePath}`,
    heading: "Something went wrong",
  },
  {
    name: "the outage page",
    address: `${UNREACHABLE_ORIGIN}${seedCollection}`,
    heading: "Something went wrong",
    isStaticDocument: true,
  },
  { name: "the privacy page", address: routes.privacy(), heading: "Privacy" },
  {
    name: "the about page",
    address: routes.about(),
    heading: "About Meeplewall",
  },
  { name: "the offline page", address: "/offline", heading: "You are offline" },
];

/** The same kinds of page with the worst data each will really receive. */
export const STRESS_STATES: PageState[] = [
  {
    name: "a game whose name is one long word",
    address: routes.game(LONG_NAME_GAME),
    heading: LONG_NAME_GAME.name,
  },
  {
    name: "a game with nothing but a name",
    address: routes.game(BARE_GAME),
    heading: BARE_GAME.name,
  },
  {
    name: "a game with every list full",
    address: routes.game(FULL_GAME),
    heading: FULL_GAME.name,
  },
  {
    name: "the full game open in the longest username's collection",
    address: `${longCollection}${routes.game(FULL_GAME)}?${ALL_SHELVES}`,
    heading: FULL_GAME.name,
  },
  {
    name: "the longest names in the column view",
    address: `${longCollection}?${ALL_SHELVES}&view=column`,
    heading: `${LONG_USERNAME}’s collection`,
  },
  {
    name: "the longest names in the grid view",
    address: `${longCollection}?${ALL_SHELVES}&view=grid`,
    heading: `${LONG_USERNAME}’s collection`,
  },
  {
    name: "the longest names in the spine view",
    address: `${longCollection}?${ALL_SHELVES}&view=spine`,
    heading: `${LONG_USERNAME}’s collection`,
  },
  {
    name: "a collection of 400 games in the spine view",
    address: `${routes.collection(BIG_USERNAME)}?view=spine`,
    heading: `${BIG_USERNAME}’s collection`,
  },
];

/** Stores the visitor's choice of flat covers, for a game's box and for a collection's views. */
/**
 * What a visitor sees while something loads, held there by a request that is never answered. Each
 * is reached from a settled page, whose `heading` it opens with, and most have no heading yet.
 */
export const LOADING_STATES: PageState[] = [
  {
    name: "a game opening from its collection",
    address: `${seedCollection}?view=column`,
    heading: `${SEED_USERNAME}’s collection`,
    prepare: holdNavigations,
    arrive: async (page) => {
      await page
        .locator("#collection-view")
        .getByRole("link", { name: "CATAN", exact: true })
        .click();
      await expect(
        page.locator("[data-game-pane][data-open] [aria-hidden='true']").first()
      ).toBeAttached();
    },
  },
  {
    name: "a game page loading",
    address: gamePath,
    heading: "CATAN",
    prepare: holdNavigations,
    arrive: async (page) => {
      await page
        .getByRole("main")
        .getByRole("link", { name: /Cities & Knights/ })
        .click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);
    },
  },
  {
    name: "a collection loading",
    address: routes.home(),
    heading: "Board game collections, shelved as boxes.",
    prepare: holdNavigations,
    arrive: async (page) => {
      // The skeleton comes with the link's prefetch: without it the router stays on this page.
      await page.waitForLoadState("networkidle");
      await page
        .getByRole("main")
        .getByRole("link", { name: /themetalfleece/ })
        .click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);
      await expect(page.getByText("Clear filters")).toBeAttached();
    },
  },
  {
    name: "a collection's first sync, not answered yet",
    address: routes.collection(UNSYNCED_USERNAME),
    heading: `${UNSYNCED_USERNAME}’s collection`,
    prepare: async (page) => {
      await stubTurnstile(page.context());
      await page.route(
        (url) => url.pathname === routes.syncStatus(UNSYNCED_USERNAME),
        () => undefined
      );
    },
  },
];

async function chooseFlatCovers(page: Page): Promise<void> {
  await page.addInitScript(
    (keys) => {
      for (const key of keys) {
        localStorage.setItem(
          key,
          JSON.stringify({ mode: "2d", by: "visitor" })
        );
      }
    },
    [BOX_VIEW_STORAGE_KEY, COLLECTION_3D_STORAGE_KEY]
  );
}

/** Opens `state` and waits until the visitor would see it settled. */
export async function openState(page: Page, state: PageState): Promise<void> {
  await chooseFlatCovers(page);
  await state.prepare?.(page);
  await page.goto(state.address);
  const heading = page.getByRole("heading", {
    level: 1,
    name: state.heading,
  });
  await expect(heading).toBeVisible();
  if (state.isStaticDocument !== true) {
    await waitForHydratedEffects(heading);
  }
  // The title streams in after the page's shell.
  await expect(page).toHaveTitle(/Meeplewall$/);
  await state.arrive?.(page);
  await waitForMotionEnd(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
