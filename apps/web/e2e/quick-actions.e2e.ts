import { expect, type Page, type Request, type Route } from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

const WIDE = { width: 1400, height: 900 };
const COLLECTION = "/u/seed-user";
const GAME = "13-catan";

/** The sorts the random visits pick from. */
const SORTS = ["name", "year", "rating", "weight"];

test.use({ viewport: WIDE, serviceWorkers: "block" });

/** Opens the collection and marks its document, which a load in full would replace. */
async function openCollection(page: Page) {
  await page.goto(COLLECTION);
  await waitForHydratedEffects(
    page.locator("#collection-view a[href]").first()
  );
  await expect(page.getByLabel("Sort by")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    document.documentElement.dataset.sameDocument = "";
  });
}

async function openGame(page: Page) {
  await page.evaluate(clickGame, GAME);
  await expect(page).toHaveURL(new RegExp(`/g/${GAME}`));
  await expect(gameTitle(page)).toBeVisible();
}

function gameTitle(page: Page) {
  return page
    .locator("[data-game-pane][data-open]")
    .getByRole("heading", { level: 1, name: "CATAN" });
}

async function expectSameDocument(page: Page) {
  await expect(page.locator("html[data-same-document]")).toHaveCount(1);
}

/** Has the page refresh itself, as a sync or a stored cover does. */
async function refresh(page: Page) {
  await page.evaluate("window.next.router.refresh()");
}

/** Clicks a game's link in the collection as a pointer does (`detail` 1). Runs in the page. */
function clickGame(segment: string) {
  document
    .querySelector<HTMLAnchorElement>(
      `#collection-view a[href*="/g/${segment}"]`
    )
    ?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })
    );
}

/** Picks sorts, one straight after another, then does `next` in the same moment. */
async function sortThen({
  page,
  sorts,
  next,
}: {
  page: Page;
  sorts: string[];
  next: "nothing" | "open" | "escape";
}) {
  await page.getByLabel("Sort by").evaluate(
    (select, { sorts: picked, next: then, segment }) => {
      if (!(select instanceof HTMLSelectElement)) {
        throw new Error("The sort is not a select");
      }
      for (const sort of picked) {
        select.value = sort;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (then === "open") {
        document
          .querySelector<HTMLAnchorElement>(
            `#collection-view a[href*="/g/${segment}"]`
          )
          ?.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 1,
            })
          );
      }
      if (then === "escape") {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          })
        );
      }
    },
    { sorts, next, segment: GAME }
  );
}

/** Whether a request is the router's for a page's data. */
function isRouterRequest(url: URL): boolean {
  return url.searchParams.has("_rsc");
}

/** How long the router must ask for nothing before what it asked for counts as shown. */
const QUIET_MILLISECONDS = 600;

/**
 * Waits until the router's requests are answered and it sends no more for a moment. The page's
 * own `networkidle` was reached as it loaded, so it says nothing of what came after.
 */
async function waitForRouter(page: Page) {
  let quietSince = Date.now();
  const inFlight = new Set<Request>();
  function noteSent(request: Request) {
    if (isRouterRequest(new URL(request.url()))) {
      inFlight.add(request);
    }
  }
  function noteEnded(request: Request) {
    if (isRouterRequest(new URL(request.url()))) {
      inFlight.delete(request);
      quietSince = Date.now();
    }
  }
  page.on("request", noteSent);
  page.on("requestfinished", noteEnded);
  page.on("requestfailed", noteEnded);
  await expect
    .poll(
      () => inFlight.size === 0 && Date.now() - quietSince > QUIET_MILLISECONDS
    )
    .toBe(true);
  page.off("request", noteSent);
  page.off("requestfinished", noteEnded);
  page.off("requestfailed", noteEnded);
}

/** Holds each of the router's answers back for as long as `wait` says, so several overlap. */
async function slowAnswers({ page, wait }: { page: Page; wait: () => number }) {
  await page.route(
    (url) => isRouterRequest(url),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, wait()));
      // The page may be gone by then, as the test ends.
      await route.fallback().catch(() => undefined);
    }
  );
}

test("refreshes the collection in place after its sort changed, however often", async ({
  page,
}) => {
  await openCollection(page);
  await slowAnswers({ page, wait: () => 300 });

  for (const sort of ["rating", "weight", "year"]) {
    await sortThen({ page, sorts: [sort], next: "nothing" });
    await refresh(page);
    await refresh(page);
  }
  await waitForRouter(page);

  await expectSameDocument(page);
  await expect(page).toHaveURL(/\?sort=year$/);
  await expect(page.getByLabel("Sort by")).toHaveValue("year");
});

test("goes Back to a sort and refreshes it in place", async ({ page }) => {
  await openCollection(page);
  await sortThen({ page, sorts: ["year"], next: "nothing" });
  await openGame(page);
  await refresh(page);
  await waitForRouter(page);

  await slowAnswers({ page, wait: () => 300 });
  await page.goBack();
  await refresh(page);
  await refresh(page);
  await waitForRouter(page);

  await expectSameDocument(page);
  await expect(page).toHaveURL(/\/u\/seed-user\?sort=year$/);
});

test("opens a game in the sort picked just before", async ({ page }) => {
  await openCollection(page);

  await sortThen({ page, sorts: ["rating"], next: "open" });

  await expect(gameTitle(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/g/${GAME}\\?sort=rating$`));
  await expect(page.getByLabel("Sort by")).toHaveValue("rating");
});

test("closes a game to the sort picked just before", async ({ page }) => {
  await openCollection(page);
  await openGame(page);

  await sortThen({ page, sorts: ["rating"], next: "escape" });

  await expect(page).toHaveURL(/\/u\/seed-user\?sort=rating$/);
  await expect(page.getByLabel("Sort by")).toHaveValue("rating");
});

test("keeps the first sort when it is picked again at once beside an open game", async ({
  page,
}) => {
  await openCollection(page);
  await openGame(page);
  await sortThen({ page, sorts: ["rating"], next: "nothing" });
  await expect(page).toHaveURL(/\?sort=rating$/);

  await sortThen({ page, sorts: ["year", "rating"], next: "nothing" });
  await waitForRouter(page);

  await expect(page).toHaveURL(/\?sort=rating$/);
  await expect(page.getByLabel("Sort by")).toHaveValue("rating");
});

test("keeps a closed game closed when a new build answers for it", async ({
  page,
}) => {
  await openCollection(page);
  let answerGame: () => void = () => undefined;
  const isClosed = new Promise<void>((resolve) => {
    answerGame = resolve;
  });
  const isAsked = page.waitForRequest((request) =>
    isGameNavigation(new URL(request.url()), request.headers())
  );
  await page.route(
    (url) => isRouterRequest(url),
    async (route) => {
      if (
        !isGameNavigation(
          new URL(route.request().url()),
          route.request().headers()
        )
      ) {
        await route.fallback();
        return;
      }
      await isClosed;
      await answerFromNewBuild(route);
    }
  );
  await page.evaluate(clickGame, GAME);
  await isAsked;
  await page.keyboard.press("Escape");
  await sortThen({ page, sorts: ["year"], next: "nothing" });

  const reloaded = page.waitForEvent("domcontentloaded");
  answerGame();
  await reloaded;

  await expect(page).toHaveURL(/\/u\/seed-user\?sort=year$/);
  await expect(page.locator("[data-game-pane][data-open]")).toHaveCount(0);
  await expect(page.getByLabel("Sort by")).toHaveValue("year");
});

test("keeps the game open when a new build answers for a view picked beside it", async ({
  page,
}) => {
  await openCollection(page);
  await openGame(page);
  await page.route((url) => isRouterRequest(url), answerFromNewBuild);

  const reloaded = page.waitForEvent("domcontentloaded");
  await page.getByRole("link", { name: "Grid", exact: true }).click();
  await reloaded;

  await expect(page).toHaveURL(new RegExp(`/g/${GAME}\\?view=grid$`));
  await expect(gameTitle(page)).toBeVisible();
  // The page still prefetches, and an answer cut off by the test's end would fail another test.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("steps on from a game its search leaves out, without the search", async ({
  page,
}) => {
  await page.goto(`${COLLECTION}/g/${GAME}?q=azul&sort=year`);
  const next = page
    .locator("[data-game-pane][data-open]")
    .getByRole("link", { name: /^Next/ });
  await waitForHydratedEffects(next);

  await next.click();

  await expect(page).toHaveURL(/\/g\/(?!13-)[^?]+\?sort=year$/);
  await expect(page.getByLabel("Search names and tags")).toHaveValue("");
});

test("opens a game with no code to fetch once its prefetch has come, as when the connection is lost then", async ({
  page,
}) => {
  let isPrefetched = false;
  const late: string[] = [];
  await page.route("**/_next/static/**/*.js", async (route) => {
    if (!isPrefetched) {
      await route.fallback();
      return;
    }
    late.push(route.request().url());
    await route.abort();
  });
  await page.route(
    (url) => isRouterRequest(url) && url.pathname.includes("/g/"),
    async (route) => {
      isPrefetched = true;
      await route.fallback();
    }
  );
  await openCollection(page);
  expect(isPrefetched).toBe(true);

  await openGame(page);

  expect(late).toEqual([]);
  await expectSameDocument(page);
});

/** Whether a request opens the game, rather than prefetching it. */
function isGameNavigation(url: URL, headers: Record<string, string>): boolean {
  return (
    url.pathname.endsWith(`/g/${GAME}`) &&
    headers["next-router-prefetch"] === undefined &&
    headers["next-router-segment-prefetch"] === undefined
  );
}

/** Answers with the server's own page, said to be of a build deployed since. */
async function answerFromNewBuild(route: Route) {
  const response = await route.fetch();
  await route.fulfill({
    response,
    headers: { ...response.headers(), "x-nextjs-deployment-id": "new-build" },
  });
}

/** Numbers from 0 up to 1, the same ones for the same seed. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

for (const seed of [11, 23, 37, 41]) {
  test(`keeps the page and its latest sort through a quick random visit, seed ${seed}`, async ({
    page,
  }) => {
    const random = randomFrom(seed);
    await slowAnswers({ page, wait: () => random() * 400 });
    await openCollection(page);
    let latest = "name";

    for (let step = 0; step < 20; step += 1) {
      const chance = random();
      if (chance < 0.45) {
        await refresh(page);
      } else if (chance < 0.8) {
        latest = SORTS[Math.floor(random() * SORTS.length)] ?? "name";
        await sortThen({ page, sorts: [latest], next: "nothing" });
      } else if (chance < 0.93) {
        await page.evaluate(clickGame, GAME);
      } else {
        await page.keyboard.press("Escape");
      }
      await page.waitForTimeout(random() * 120);
    }
    await waitForRouter(page);

    await expectSameDocument(page);
    await expect(page.getByLabel("Sort by")).toHaveValue(latest);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("sort") ?? "name")
      .toBe(latest);
  });
}
