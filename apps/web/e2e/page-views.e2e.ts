import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { z } from "zod";
import { NOT_FOUND_ROUTE } from "../src/components/Analytics/PageViewTracker.constants";
import { routes } from "../src/lib/navigation/route-params";
import { expect, test, watchHydrationErrors } from "./browser";
import {
  MALFORMED_USERNAME,
  REMOVED_USERNAME,
  SEED_GAME,
  SEED_USERNAME,
  WAITING_GAME_ID,
} from "./fixtures";
import { startUmamiStub, type UmamiStub } from "./umami-stub";

// Page views against the standalone build, in a real browser with a clean profile: each route a
// visitor opens reaches a stand-in for Umami (`umami-stub.ts`) as one view, its path without the
// query, a not-found page as the fixed route, and nothing is written to the browser; without
// configuration no tracker is fetched. Nothing calls Umami.
//
// The suite's build was given no Umami variables, so a page is handed the stub's the way Next hands
// the browser a variable it did not inline: through `process.env`, which Next's browser polyfill
// takes from `globalThis.process` when one is there.

const sendSchema = z.object({
  type: z.literal("event"),
  payload: z.looseObject({
    website: z.string(),
    url: z.string(),
    referrer: z.string().optional(),
    hostname: z.string(),
  }),
});

type View = z.infer<typeof sendSchema>["payload"];

let stub: UmamiStub;

test.beforeAll(async () => {
  stub = await startUmamiStub();
});

test.afterAll(async () => {
  await stub.close();
});

/** Hands every page of `context` the stub's tracker under a website id of its own. */
async function configureUmami(context: BrowserContext): Promise<string> {
  const websiteId = randomUUID();
  await context.addInitScript({
    content: `globalThis.process = { env: { NEXT_PUBLIC_UMAMI_SCRIPT_URL: ${JSON.stringify(stub.scriptUrl)}, NEXT_PUBLIC_UMAMI_WEBSITE_ID: ${JSON.stringify(websiteId)} } };`,
  });

  return websiteId;
}

/** The views the stub has received for `websiteId`, in order. */
function viewsOf(websiteId: string): View[] {
  return stub
    .sends()
    .map((send) => sendSchema.parse(send.body).payload)
    .filter((payload) => payload.website === websiteId);
}

function pathsOf(websiteId: string): string[] {
  return viewsOf(websiteId).map((view) => view.url);
}

/** Every request the page makes for a tracker or to send a view, by path. */
function watchTrackerRequests(page: Page): string[] {
  const requested: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.endsWith("/script.js") || pathname === "/api/send") {
      requested.push(pathname);
    }
  });

  return requested;
}

/** What the page could have stored in the browser, by name. */
async function storedNames(
  page: Page
): Promise<{ local: string[]; session: string[]; databases: string[] }> {
  return page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).map(
      (database) => database.name ?? ""
    ),
  }));
}

const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: "CATAN" });
const collectionPath = routes.collection(SEED_USERNAME);
const collectionGamePath = routes.collectionGame({
  username: SEED_USERNAME,
  bggId: SEED_GAME.bggId,
  name: "CATAN",
});

test.describe("page views", () => {
  // A page that fails to hydrate is rebuilt by React on the client: every test fails on one.
  let hydrationErrors: string[] = [];

  test.beforeEach(({ page }) => {
    hydrationErrors = watchHydrationErrors(page);
  });

  test.afterEach(() => {
    expect(hydrationErrors).toEqual([]);
  });

  test("counts one view each for the home page, a game and a collection, and a client navigation, without the query, writing nothing to the browser", async ({
    page,
    context,
  }) => {
    const websiteId = await configureUmami(context);

    await page.goto("/");
    await expect.poll(() => pathsOf(websiteId)).toEqual(["/"]);
    const tracker = page.locator("script[data-website-id]");
    await expect(tracker).toHaveAttribute("src", stub.scriptUrl);
    await expect(tracker).toHaveAttribute("data-website-id", websiteId);
    await expect(tracker).toHaveAttribute("data-auto-track", "false");
    await expect(tracker).toHaveAttribute("data-exclude-search", "true");
    await expect(tracker).toHaveAttribute("data-do-not-track", "true");

    await page.goto(`${gamePath}?ref=e2e`);
    await expect.poll(() => pathsOf(websiteId)).toEqual(["/", gamePath]);
    // Pinned to the host of the site's own address, which the page's canonical link is built on.
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute("href");
    await expect(tracker).toHaveAttribute(
      "data-domains",
      new URL(canonical ?? "").hostname
    );
    // The service worker, which controls the pages from here on, lets the tracker's cross-origin
    // requests through to the network.
    await expect
      .poll(() =>
        page.evaluate(() => navigator.serviceWorker.controller !== null)
      )
      .toBe(true);
    await page.goto(`${collectionPath}?username=${SEED_USERNAME}`);
    expect(
      await page.evaluate(() => navigator.serviceWorker.controller !== null)
    ).toBe(true);
    await expect
      .poll(() => pathsOf(websiteId))
      .toEqual(["/", gamePath, collectionPath]);
    expect(viewsOf(websiteId).at(-1)?.title).toBe("Meeplewall");

    await page.locator(`a[href^="${collectionGamePath}"]`).first().click();
    await expect(page).toHaveURL((url) => url.pathname === collectionGamePath);
    await expect
      .poll(() => pathsOf(websiteId))
      .toEqual(["/", gamePath, collectionPath, collectionGamePath]);

    const views = viewsOf(websiteId);
    expect(views.at(-1)?.referrer).toBe(collectionPath);
    for (const view of views) {
      expect(view.url).not.toContain("?");
      expect(view.referrer ?? "").not.toContain("?");
      expect(view.hostname).toBe("localhost");
    }
    for (const send of stub.sends()) {
      expect(send.headers.cookie).toBeUndefined();
    }
    expect(await context.cookies()).toEqual([]);
    const stored = await storedNames(page);
    for (const name of [
      ...stored.local,
      ...stored.session,
      ...stored.databases,
    ]) {
      expect(name).not.toMatch(/umami/i);
    }
    expect(stored.session).toEqual([]);
    expect(stored.databases).toEqual([]);
  });

  test("counts a not-found page as the fixed route, never the address it answered", async ({
    page,
    context,
  }) => {
    const websiteId = await configureUmami(context);

    const response = await page.goto(routes.collection(REMOVED_USERNAME));
    expect(response?.status()).toBe(404);
    await expect.poll(() => pathsOf(websiteId)).toEqual([NOT_FOUND_ROUTE]);
    await page.goto("/no-such-page/typed-by-a-visitor");
    await expect
      .poll(() => pathsOf(websiteId))
      .toEqual([NOT_FOUND_ROUTE, NOT_FOUND_ROUTE]);

    const sent = JSON.stringify(viewsOf(websiteId));
    expect(sent).not.toContain(REMOVED_USERNAME);
    expect(sent).not.toContain("typed-by-a-visitor");
  });

  test("counts a malformed username's collection address as the fixed route, never the name typed", async ({
    page,
    context,
  }) => {
    const websiteId = await configureUmami(context);

    const response = await page.goto(routes.collection(MALFORMED_USERNAME));
    expect(response?.status()).toBe(404);

    await expect.poll(() => pathsOf(websiteId)).toEqual([NOT_FOUND_ROUTE]);
    expect(JSON.stringify(viewsOf(websiteId))).not.toContain("example.com");
  });

  test("counts the page a not-found page links to by its own path", async ({
    page,
    context,
  }) => {
    const websiteId = await configureUmami(context);

    await page.goto("/no-such-page/typed-by-a-visitor");
    await expect.poll(() => pathsOf(websiteId)).toEqual([NOT_FOUND_ROUTE]);
    await page.getByRole("link", { name: "Back to the home page" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");

    await expect.poll(() => pathsOf(websiteId)).toEqual([NOT_FOUND_ROUTE, "/"]);
    expect(viewsOf(websiteId).at(-1)?.title).toBe("Meeplewall");
  });

  test("sends a collection's address for a game it lacks only as the game page the proxy redirects to, before any page renders", async ({
    page,
    context,
  }) => {
    const websiteId = await configureUmami(context);
    const lackedGamePath = routes.collectionGame({
      username: SEED_USERNAME,
      bggId: WAITING_GAME_ID,
      name: "Lacked",
    });

    await page.goto(lackedGamePath);
    await expect(page).toHaveURL((url) =>
      url.pathname.startsWith(`/g/${WAITING_GAME_ID}`)
    );

    await expect
      .poll(() => pathsOf(websiteId))
      .toEqual([new URL(page.url()).pathname]);
  });

  test("with no configuration fetches no tracker and sends nothing", async ({
    page,
  }) => {
    const requested = watchTrackerRequests(page);

    for (const path of ["/", gamePath, collectionPath]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }

    await expect(page.locator("script[data-website-id]")).toHaveCount(0);
    expect(requested).toEqual([]);
  });
});
