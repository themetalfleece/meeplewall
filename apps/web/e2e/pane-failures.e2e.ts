import {
  type BrowserContext,
  expect,
  type Page,
  type Route,
} from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

/** Below 1200 px the open game is a sheet over the collection. */
const PHONE = { width: 390, height: 800 };
const WIDE = { width: 1400, height: 900 };

const COLLECTION = "/u/seed-user";
const FAILURE_TITLE = "This game could not be shown";
const OFFLINE_TEXT =
  "You are offline. Collections and games need a connection.";
const FAILED_TEXT = "Meeplewall did not answer.";

/** Marks the document, so a full page load, which makes a new one, is told from a navigation. */
async function markDocument(page: Page) {
  await page.evaluate(() => {
    document.documentElement.dataset.sameDocument = "";
  });
}

/** Holds that the collection's page never reloaded and still shows its games. */
async function expectCollectionKept(page: Page) {
  await expect(page.locator("html[data-same-document]")).toHaveCount(1);
  await expect(page.locator("#collection-view")).toBeVisible();
  await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
}

/** The name link of a game in the collection's view. */
function gameLink({ page, name }: { page: Page; name: string }) {
  return page
    .locator("#collection-view")
    .getByRole("link", { name, exact: true })
    .first();
}

function gameTitle({ page, name }: { page: Page; name: string }) {
  return page
    .locator("[data-game-pane][data-open]")
    .getByRole("heading", { level: 1, name });
}

/** Has the page refresh itself, as a finished sync or a stored cover does, and be refused. */
async function refuseRefresh(page: Page) {
  const refused = page.waitForResponse((response) => response.status() === 503);
  await page.evaluate("window.next.router.refresh()");
  await refused;
}

/** The notice of a game that could not be loaded. */
function failureNotice(page: Page) {
  return page.getByRole("region", { name: FAILURE_TITLE });
}

/** The line under the split that says which game is on its way, or why it did not come. */
function splitStatus(page: Page) {
  return page.locator("[data-collection-split] > [role='status']");
}

/** Opens the collection with the service worker in control, as a second visit has it. */
async function openControlledCollection(page: Page) {
  await page.goto(COLLECTION);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null)
    )
    .toBe(true);
  await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await markDocument(page);
}

for (const [device, viewport] of [
  ["phone", PHONE],
  ["wide window", WIDE],
] as const) {
  test.describe(`offline, on a ${device}`, () => {
    test.use({ viewport });

    test("says why a game does not open, keeps the collection, and opens it on Try again", async ({
      page,
      context,
    }) => {
      await openControlledCollection(page);
      await context.setOffline(true);

      await gameLink({ page, name: "CATAN" }).click();

      const notice = page.getByRole("region", { name: FAILURE_TITLE });
      await expect(notice).toBeVisible();
      await expect(notice).toContainText(OFFLINE_TEXT);
      await expect(
        page.getByRole("status").filter({ hasText: OFFLINE_TEXT })
      ).toHaveCount(1);
      await expect(
        notice.getByRole("heading", { name: FAILURE_TITLE })
      ).toBeFocused();
      await expectCollectionKept(page);

      await notice.getByRole("button", { name: "Try again" }).click();
      await expect(notice).toContainText("Trying again");
      await expect(notice).not.toContainText("Trying again");
      await expect(notice).toBeVisible();

      await context.setOffline(false);
      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await expect(notice).toHaveCount(0);
      await expectCollectionKept(page);
    });

    test("closes an open game and keeps the collection", async ({
      page,
      context,
    }) => {
      await openControlledCollection(page);
      await gameLink({ page, name: "CATAN" }).click();
      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await context.setOffline(true);

      await page.keyboard.press("Escape");

      await expect(page.locator("[data-game-pane][data-open]")).toHaveCount(0);
      await expectCollectionKept(page);
      await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));

      await context.setOffline(false);
      await gameLink({ page, name: "Pandemic" }).click();
      await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
      await expectCollectionKept(page);
    });
  });
}

test("loads a game in full, at its own address, when its answers come to nothing", async ({
  page,
}) => {
  // Answers cut off early, as a proxy that gives up in the middle sends them, which the router
  // takes as answered and waits on for ever.
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await send(input, init);
      if (!/\/g\/30549/.test(String(input))) {
        return response;
      }
      const payload = await response.clone().text();
      const cut = new Response(
        payload.slice(0, payload.length * 0.3),
        response
      );
      Object.defineProperty(cut, "url", { value: response.url });

      return cut;
    };
  });
  await page.goto(COLLECTION);
  const loaded = page.waitForEvent("load", { timeout: 20_000 });
  await gameLink({ page, name: "Pandemic" }).click();
  await expect(splitStatus(page)).toHaveText("Loading Pandemic\u2026");
  await loaded;

  await expect(page).toHaveURL(/\/g\/30549-pandemic$/);
  await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
});

test("keeps the collection's title in the tab while a game is held offline, and after Close, from an open game too", async ({
  page,
  context,
}) => {
  await page.setViewportSize(WIDE);
  await openControlledCollection(page);
  const title = await page.title();
  expect(title).toContain("collection");
  await context.setOffline(true);
  await gameLink({ page, name: "CATAN" }).click();
  await expect(failureNotice(page)).toBeVisible();
  await expect(page).toHaveTitle(title);

  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator("[data-game-pane][data-open]")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
  await expect(page).toHaveTitle(title);

  await context.setOffline(false);
  await gameLink({ page, name: "Pandemic" }).click();
  await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
  await expect(page).toHaveTitle(/^Pandemic/);
  await context.setOffline(true);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
  await expect(page).toHaveTitle(title);
  await expect(page.locator("head > title")).toHaveCount(1);
});

test("says so again for a failed game opened anew while its sheet slides away", async ({
  page,
  context,
}) => {
  await page.setViewportSize(PHONE);
  await openControlledCollection(page);
  await context.setOffline(true);
  await gameLink({ page, name: "CATAN" }).click();
  await expect(failureNotice(page)).toBeVisible();
  await expect(page).toHaveURL(/\/g\/13-catan$/);

  // In one go, so the link is followed in the first frames of the slide, and as a pointer clicks
  // (`detail` 1), since a key closes with no slide.
  await gameLink({ page, name: "CATAN" }).evaluate((link) => {
    const close = [...document.querySelectorAll("button")].find(
      (button) =>
        button.textContent === "Close" && button.getClientRects().length > 0
    );
    close?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })
    );
    if (link instanceof HTMLElement) {
      link.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })
      );
    }
  });

  await expect(failureNotice(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(failureNotice(page)).toBeVisible();
  await context.setOffline(false);
  await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
  await expectCollectionKept(page);
});

for (const [device, viewport] of [
  ["phone", PHONE],
  ["wide window", WIDE],
] as const) {
  test.describe(`after a game failed offline, on a ${device}`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page, context }) => {
      await openControlledCollection(page);
      await context.setOffline(true);
      await gameLink({ page, name: "CATAN" }).click();
      await expect(failureNotice(page)).toBeVisible();
      await expect(page).toHaveURL(/\/g\/13-catan$/);
    });

    test("shows the game on Back then Forward once the connection is back", async ({
      page,
      context,
    }) => {
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
      await expect(failureNotice(page)).toHaveCount(0);
      await context.setOffline(false);

      await page.goForward();

      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await expectCollectionKept(page);
    });

    test("says so again on Back then Forward while still offline, and shows the game once the connection is back", async ({
      page,
      context,
    }) => {
      await page.goBack();
      await expect(failureNotice(page)).toHaveCount(0);

      await page.goForward();

      await expect(failureNotice(page)).toBeVisible();
      await context.setOffline(false);
      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await expectCollectionKept(page);
    });

    test("says so once for each game opened next, and shows every one once the connection is back", async ({
      page,
      context,
    }) => {
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
      await gameLink({ page, name: "Pandemic" }).click();
      await expect(page).toHaveURL(/\/g\/30549-pandemic$/);
      await expect(failureNotice(page)).toHaveCount(1);

      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
      await expect(splitStatus(page)).toHaveText("");
      await page.goForward();
      await expect(failureNotice(page)).toHaveCount(1);

      await context.setOffline(false);
      await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
      await page.goBack();
      await gameLink({ page, name: "CATAN" }).click();
      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await expectCollectionKept(page);
    });

    test("shows the game on Close then Back once the connection is back", async ({
      page,
      context,
    }) => {
      await failureNotice(page).getByRole("button", { name: "Close" }).click();
      await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
      await context.setOffline(false);

      await page.goBack();

      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await expectCollectionKept(page);
    });
  });
}

test.describe("a failed game request", () => {
  // A page's route never sees a request its service worker makes.
  test.use({ serviceWorkers: "block", viewport: WIDE });

  /** Answers the router's requests for a game with `status`, prefetches included, until undone. */
  async function failGames({
    context,
    status,
  }: {
    context: BrowserContext;
    status: number;
  }) {
    const pattern = /\/u\/seed-user\/g\/[^?]*\?(?:.*&)?_rsc=/;
    await context.route(pattern, (route) =>
      route.fulfill({
        status,
        contentType: "text/html; charset=utf-8",
        body: "<h1>Meeplewall is unavailable</h1>",
      })
    );

    return () => context.unroute(pattern);
  }

  /** Answers the router's requests for pages `pattern` names with a 503, prefetches left alone. */
  async function failNavigations({
    context,
    pattern,
  }: {
    context: BrowserContext;
    pattern: RegExp;
  }) {
    await context.route(pattern, (route) => {
      const headers = route.request().headers();
      const isPrefetch =
        headers["next-router-prefetch"] !== undefined ||
        headers["next-router-segment-prefetch"] !== undefined;

      return isPrefetch
        ? route.continue()
        : route.fulfill({ status: 503, body: "unavailable" });
    });

    return () => context.unroute(pattern);
  }

  test("brings the notice into view above an open game scrolled to its end", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1400, height: 400 });
    await page.goto(`${COLLECTION}/g/13-catan`);
    await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await failNavigations({ context, pattern: /[?&]_rsc=/ });
    // With a refresh unanswered the router shows no next page, so the open game stays.
    await refuseRefresh(page);
    const next = page
      .locator("[data-game-pane][data-open]")
      .getByRole("link", { name: /Next/ });
    await next.scrollIntoViewIfNeeded();
    await expect(gameTitle({ page, name: "CATAN" })).not.toBeInViewport();

    await next.click();

    const notice = failureNotice(page);
    await expect(
      notice.getByRole("heading", { name: FAILURE_TITLE })
    ).toBeInViewport({ ratio: 1 });
    await expect(
      notice.getByRole("button", { name: "Try again" })
    ).toBeInViewport({ ratio: 1 });
    await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
  });

  test("opens a game after a refresh the page made itself failed, which says nothing", async ({
    page,
    context,
  }) => {
    await page.goto(COLLECTION);
    await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await markDocument(page);
    const recover = await failNavigations({ context, pattern: /[?&]_rsc=/ });
    await refuseRefresh(page);
    await expect(failureNotice(page)).toHaveCount(0);
    await expect(splitStatus(page)).toHaveText("");
    await recover();

    await gameLink({ page, name: "Pandemic" }).click();

    await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
    await expect(splitStatus(page)).toHaveText("");
    await page.keyboard.press("Escape");
    await gameLink({ page, name: "CATAN" }).click();
    await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
    await expectCollectionKept(page);
  });

  test("opens a game when a refresh of the page's own and the game's request both hang and then break", async ({
    page,
    context,
  }) => {
    // With no prefetch the router has not learnt the route, so it runs nothing else until the
    // game's request is answered, a refresh included.
    const learn = await failGames({ context, status: 503 });
    await page.goto(COLLECTION);
    await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await markDocument(page);
    const hanging: Route[] = [];
    const pattern = /[?&]_rsc=/;
    await learn();
    await context.route(pattern, (route) => {
      hanging.push(route);
    });
    await page.evaluate("window.next.router.refresh()");
    await expect.poll(() => hanging.length).toBeGreaterThan(0);
    await gameLink({ page, name: "Pandemic" }).click();
    await expect
      .poll(() =>
        hanging.some((route) => /\/g\/30549/.test(route.request().url()))
      )
      .toBe(true);

    await context.unroute(pattern);
    await context.setOffline(true);
    await Promise.all(hanging.map((route) => route.abort()));
    await expect(failureNotice(page)).toHaveCount(1);
    await context.setOffline(false);

    await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
    await expect(failureNotice(page)).toHaveCount(0);
    await expect(splitStatus(page)).toHaveText("");
    await expectCollectionKept(page);
  });

  test("opens another game while one keeps failing", async ({
    page,
    context,
  }) => {
    await failNavigations({ context, pattern: /\/g\/13-catan\?.*_rsc=/ });
    await page.goto(COLLECTION);
    await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await markDocument(page);
    await gameLink({ page, name: "CATAN" }).click();
    await expect(failureNotice(page)).toBeVisible();

    await gameLink({ page, name: "Pandemic" }).click();

    await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
    await expect(failureNotice(page)).toHaveCount(0);
    await expectCollectionKept(page);
  });

  test("asks for the failed game again as the rail changes, and shows it", async ({
    page,
    context,
  }) => {
    await page.goto(COLLECTION);
    await expect(gameLink({ page, name: "CATAN" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await markDocument(page);
    const recover = await failNavigations({ context, pattern: /\/g\/.*_rsc=/ });
    await gameLink({ page, name: "CATAN" }).click();
    await expect(failureNotice(page)).toBeVisible();
    await expect(page).toHaveURL(/\/g\/13-catan$/);
    await recover();

    await page.getByRole("searchbox", { name: "Search names" }).fill("a");

    await expect(page).toHaveURL(/\/g\/13-catan\?q=a$/);
    await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
    await expect(splitStatus(page)).toHaveText("");
    await expect(
      page.getByRole("searchbox", { name: "Search names" })
    ).toBeFocused();
    await expectCollectionKept(page);
  });

  test("gives up a failed game whose address never came as the rail changes", async ({
    page,
    context,
  }) => {
    await failGames({ context, status: 503 });
    await page.goto(COLLECTION);
    await expect(gameLink({ page, name: "CATAN" })).toBeVisible();
    await markDocument(page);
    await gameLink({ page, name: "CATAN" }).click();
    await expect(failureNotice(page)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));

    await page.getByRole("searchbox", { name: "Search names" }).fill("a");

    await expect(page).toHaveURL(/\/u\/seed-user\?q=a$/);
    await expect(failureNotice(page)).toHaveCount(0);
    await expect(splitStatus(page)).toHaveText("");
    await expect(page.locator("[data-game-pane][data-open]")).toHaveCount(0);
  });

  for (const status of [500, 503]) {
    test(`keeps the collection on a ${status}, says so, and opens the game on Try again`, async ({
      page,
      context,
    }) => {
      const recover = await failGames({ context, status });
      await page.goto(COLLECTION);
      await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
      await markDocument(page);

      await gameLink({ page, name: "CATAN" }).click();

      const notice = page.getByRole("region", { name: FAILURE_TITLE });
      await expect(notice).toContainText(FAILED_TEXT);
      await expectCollectionKept(page);

      await recover();
      await notice.getByRole("button", { name: "Try again" }).click();
      await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
      await expect(gameTitle({ page, name: "CATAN" })).toBeFocused();
      await expectCollectionKept(page);
    });
  }

  test("closes the notice back to the collection, focus on the game's link, and opens another game after", async ({
    page,
    context,
  }) => {
    const recover = await failGames({ context, status: 500 });
    await page.goto(COLLECTION);
    await expect(gameLink({ page, name: "Pandemic" })).toBeVisible();
    await markDocument(page);
    await gameLink({ page, name: "CATAN" }).click();
    const notice = page.getByRole("region", { name: FAILURE_TITLE });

    await notice.getByRole("button", { name: "Close" }).click();

    await expect(notice).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
    await expect(gameLink({ page, name: "CATAN" })).toBeFocused();
    await recover();
    await gameLink({ page, name: "Pandemic" }).click();
    await expect(gameTitle({ page, name: "Pandemic" })).toBeVisible();
    await expectCollectionKept(page);
  });
});

test("carries text typed in the rail to a game opened from the pane at once", async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await page.goto(`${COLLECTION}/g/13-catan`);
  await expect(gameTitle({ page, name: "CATAN" })).toBeVisible();
  const next = page
    .locator("[data-game-pane][data-open]")
    .getByRole("link", { name: /Next/ });
  await waitForHydratedEffects(next);

  await page.getByRole("searchbox", { name: "Search names" }).fill("a");
  await next.click();

  await expect(page).toHaveURL(/\/g\/(?!13-)[^?]*\?q=a$/);
  await expect(
    page.getByRole("searchbox", { name: "Search names" })
  ).toHaveValue("a");
});
