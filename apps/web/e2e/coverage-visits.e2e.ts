import type { Locator, Page } from "@playwright/test";
import { DIVIDER_LABEL } from "../src/components/CollectionSplit/CollectionSplit.constants";
import { COLLECTION_3D_STORAGE_KEY } from "../src/components/CollectionViews/CollectionViews.constants";
import {
  BOX_VIEW_STORAGE_KEY,
  SHOW_FLAT_LABEL,
} from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { SHEET_HANDLE_LABEL } from "../src/components/GameSheet/GameSheet.constants";
import { externalLinks } from "../src/lib/navigation/external-links";
import { routes } from "../src/lib/navigation/route-params";
import {
  expect as browserExpect,
  stubTurnstile,
  test,
  turnstileWidgetsOf,
  waitForHydratedEffects,
} from "./browser";
import { BIG_USERNAME, FULL_GAME, FULL_GAME_EXPANSION } from "./coverage-data";
import { holdNavigations, offerInstall } from "./coverage-pages";
import {
  SEED_GAME,
  SEED_USERNAME,
  UNREACHABLE_ORIGIN,
  UNSYNCED_USERNAME,
  WAITING_GAME_ID,
} from "./fixtures";

// Criteria of the home, collection and game specs that only a visit in a browser proves: what a
// page asks of the server, and where the open game's pane and sheet stand.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

// three.js loads and draws its first frame in software, which takes a few seconds.
const expect = browserExpect.configure({ timeout: 20_000 });

const collectionPath = routes.collection(SEED_USERNAME);
const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug });
const openGamePath = `${collectionPath}${gamePath}`;

/** The narrowest window that shows the game beside the collection. */
const SPLIT_WIDTH = 1200;

async function chooseBoxes(page: Page, mode: "2d" | "3d"): Promise<void> {
  await page.addInitScript(
    ({ boxKey, viewKey, boxMode }) => {
      localStorage.setItem(
        boxKey,
        JSON.stringify({ mode: boxMode, by: "visitor" })
      );
      localStorage.setItem(
        viewKey,
        JSON.stringify({ mode: "2d", by: "visitor" })
      );
    },
    {
      boxKey: BOX_VIEW_STORAGE_KEY,
      viewKey: COLLECTION_3D_STORAGE_KEY,
      boxMode: mode,
    }
  );
}

type Box = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;

/** Where `locator` stands, waited for: a skeleton giving way to it takes it off the page a moment. */
async function boxOf(locator: Locator): Promise<Box> {
  const boxes: Box[] = [];
  await expect
    .poll(async () => {
      const box = await locator.boundingBox();
      if (box !== null) {
        boxes.push(box);
      }
      return boxes.length;
    })
    .toBeGreaterThan(0);
  const [box] = boxes;
  if (box === undefined) {
    throw new Error("The element is not laid out");
  }

  return box;
}

function paneOf(page: Page): Locator {
  return page.locator("[data-game-pane][data-open]");
}

function viewOf(page: Page): Locator {
  return page.locator("#collection-view");
}

function scrollTopOf(page: Page): Promise<number> {
  return page.evaluate(() => Math.round(window.scrollY));
}

function installOfferOf(page: Page): Locator {
  return page.locator('aside[aria-label="Install Meeplewall"]');
}

/** Where everything in the header, the page and the footer stands in the window. */
function placesOf(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("header *, main *, footer *")].map(
      (element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return `${element.tagName} ${x} ${y} ${width} ${height}`;
      }
    )
  );
}

/** The paths of every request `page` makes that could start a sync. */
function watchSyncStarts(page: Page): string[] {
  const starts: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (
      request.method() === "POST" &&
      /^\/api\/(sync|refresh)\//.test(pathname)
    ) {
      starts.push(pathname);
    }
  });

  return starts;
}

test("shows a collection synced within the day from the stored copy, asking for no bot check and no sync", async ({
  page,
  context,
}) => {
  const turnstile = await stubTurnstile(context);
  const starts = watchSyncStarts(page);

  await page.goto(collectionPath);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Azul", exact: true })
  ).toBeVisible();
  await waitForHydratedEffects(page.getByRole("heading", { level: 1 }));
  // A page that needs a sync asks as soon as it hydrates; this gives it time to.
  await page.waitForTimeout(1000);

  expect(await turnstileWidgetsOf(page)).toBe(0);
  expect(turnstile.scriptRequests()).toBe(0);
  expect(starts).toEqual([]);
});

test("starts a sync once for a collection never synced, after the bot check", async ({
  page,
  context,
}) => {
  await stubTurnstile(context);
  const starts = watchSyncStarts(page);
  await page.route(
    (url) => url.pathname === routes.syncStatus(UNSYNCED_USERNAME),
    (route) =>
      route.fulfill({
        json: {
          state: "checking",
          startedAt: null,
          finishedAt: null,
          stored: null,
          expected: null,
          isBggBuilding: false,
          reason: null,
        },
      })
  );

  await page.goto(routes.collection(UNSYNCED_USERNAME));

  await expect
    .poll(() => starts)
    .toEqual([routes.syncStatus(UNSYNCED_USERNAME)]);
  expect(await turnstileWidgetsOf(page)).toBe(1);
});

test("goes from a submitted username to that collection's page", async ({
  page,
}) => {
  await page.goto(routes.home());
  const field = page.getByRole("textbox", { name: "BoardGameGeek username" });
  await waitForHydratedEffects(field);
  await field.fill(SEED_USERNAME);
  await page.getByRole("button", { name: "Open collection" }).click();

  await expect(page).toHaveURL(new RegExp(`${collectionPath}(\\?|$)`));
  await expect(
    page.getByRole("heading", { level: 1, name: `${SEED_USERNAME}’s` })
  ).toBeVisible();
});

test("says on the collection's page that a failed bot check failed, offers to verify again, and asks for no sync", async ({
  page,
  context,
}) => {
  await stubTurnstile(context, ["fail"]);
  const starts = watchSyncStarts(page);
  await page.goto(routes.home());
  const field = page.getByRole("textbox", { name: "BoardGameGeek username" });
  await waitForHydratedEffects(field);
  await field.fill(UNSYNCED_USERNAME);
  await page.getByRole("button", { name: "Open collection" }).click();

  await expect(
    page.getByRole("button", { name: "Verify and try again" })
  ).toBeVisible();
  await expect(
    page
      .getByRole("main")
      .getByText("The bot check did not pass, so no sync started.")
  ).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`${routes.collection(UNSYNCED_USERNAME)}(\\?|$)`)
  );
  expect(starts).toEqual([]);
});

for (const { name, address, bggId } of [
  { name: "a game page", address: gamePath, bggId: SEED_GAME.bggId },
  {
    name: "a game open in a collection",
    address: openGamePath,
    bggId: SEED_GAME.bggId,
  },
  {
    name: "a game with every list full",
    address: routes.game(FULL_GAME),
    bggId: FULL_GAME.bggId,
  },
  {
    name: "an expansion's page",
    address: routes.game(FULL_GAME_EXPANSION),
    bggId: FULL_GAME_EXPANSION.bggId,
  },
  {
    name: "a game's page while it waits for its fetch",
    address: `/g/${WAITING_GAME_ID}`,
    bggId: WAITING_GAME_ID,
  },
]) {
  test(`links ${name} to the game on BGG`, async ({ page }) => {
    await page.goto(address);

    await expect(
      page.getByRole("main").getByRole("link", {
        name: /^View (it )?on (BGG|BoardGameGeek)\s\(opens in a new tab\)$/,
      })
    ).toHaveAttribute("href", externalLinks.bggGame(bggId));
  });
}

test("shows the error page with its retry, a way home and the BGG credit on a game page while the database is down", async ({
  page,
}) => {
  await page.goto(`${UNREACHABLE_ORIGIN}${gamePath}`);

  await expect(
    page.getByRole("heading", { level: 1, name: "Something went wrong" })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("link", { name: "Back to the home page" })
  ).toHaveAttribute("href", "/");
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "Powered by BGG" })
  ).toHaveAttribute("href", externalLinks.bggHome);
});

test.describe("beside the collection", () => {
  test.use({ viewport: { width: SPLIT_WIDTH, height: 800 } });

  test("stands an open game to the right of the collection's view from 1200 px, in reach as the page scrolls", async ({
    page,
  }) => {
    await chooseBoxes(page, "2d");
    await page.goto(`${routes.collection(BIG_USERNAME)}?view=grid`);
    const entry = viewOf(page).getByRole("link", {
      name: "Shelf Filler 1",
      exact: true,
    });
    await waitForHydratedEffects(entry);
    await entry.click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Shelf Filler 1" })
    ).toBeVisible();

    const view = await boxOf(viewOf(page));
    const pane = await boxOf(paneOf(page));
    expect(pane.x).toBeGreaterThanOrEqual(view.x + view.width);
    expect(pane.x + pane.width).toBeLessThanOrEqual(SPLIT_WIDTH);
    expect(view.width).toBeGreaterThanOrEqual(280);
    expect(pane.width).toBeGreaterThanOrEqual(420);

    await page.evaluate(() =>
      window.scrollTo({ top: 3000, behavior: "instant" })
    );
    await expect.poll(async () => (await boxOf(paneOf(page))).y).toBe(0);
  });

  test("gives the pane what the view loses as the divider moves by the arrow keys", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await chooseBoxes(page, "2d");
    await page.goto(openGamePath);
    const divider = page.getByRole("separator", { name: DIVIDER_LABEL });
    await waitForHydratedEffects(divider);
    await expect(
      page.getByRole("heading", { level: 1, name: "CATAN" })
    ).toBeVisible();
    const viewBefore = await boxOf(viewOf(page));
    const paneBefore = await boxOf(paneOf(page));

    await divider.focus();
    await page.keyboard.press("ArrowLeft");

    await expect
      .poll(async () => (await boxOf(paneOf(page))).width)
      .toBeGreaterThan(paneBefore.width);
    const viewAfter = await boxOf(viewOf(page));
    const paneAfter = await boxOf(paneOf(page));
    expect(viewBefore.width - viewAfter.width).toBeCloseTo(
      paneAfter.width - paneBefore.width,
      0
    );
  });

  test("puts the collection back where it was scrolled to when the game closes", async ({
    page,
  }) => {
    await chooseBoxes(page, "2d");
    await page.goto(`${routes.collection(BIG_USERNAME)}?view=grid`);
    const entry = viewOf(page).getByRole("link", {
      name: "Shelf Filler 120",
      exact: true,
    });
    await waitForHydratedEffects(entry);
    await entry.scrollIntoViewIfNeeded();
    const scrolledTo = await scrollTopOf(page);
    const entryAt = await boxOf(entry);
    expect(scrolledTo).toBeGreaterThan(0);

    await entry.click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Shelf Filler 120" })
    ).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(paneOf(page)).toHaveCount(0);
    await expect(entry).toBeFocused();
    await expect.poll(() => scrollTopOf(page)).toBe(scrolledTo);
    expect((await boxOf(entry)).y).toBeCloseTo(entryAt.y, 0);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true });

  test("lays an open game over the foot of the window, the collection behind it still scrolling and its last game clear of the sheet", async ({
    page,
  }) => {
    await chooseBoxes(page, "2d");
    await page.goto(openGamePath);
    await waitForHydratedEffects(
      page.getByRole("button", { name: SHEET_HANDLE_LABEL })
    );
    const sheetTop = 667 * 0.4;
    await expect
      .poll(async () => (await boxOf(paneOf(page))).y)
      .toBeCloseTo(sheetTop, 0);

    await page.mouse.move(180, 100);
    await page.mouse.wheel(0, 5000);
    await expect.poll(() => scrollTopOf(page)).toBeGreaterThan(0);
    const lastGame = viewOf(page).getByRole("link", {
      name: "Pandemic",
      exact: true,
    });
    await expect
      .poll(async () => {
        const box = await boxOf(lastGame);
        return box.y + box.height;
      })
      .toBeLessThanOrEqual(sheetTop);
  });

  test("holds the sheet's bar at its top as its content scrolls, to its last link, and drags to its full height", async ({
    page,
  }) => {
    await chooseBoxes(page, "2d");
    await page.goto(openGamePath);
    const handle = page.getByRole("button", { name: SHEET_HANDLE_LABEL });
    await waitForHydratedEffects(handle);
    await expect
      .poll(async () => (await boxOf(paneOf(page))).y)
      .toBeCloseTo(667 * 0.4, 0);
    const barAt = await boxOf(handle);
    const sheetAt = await boxOf(paneOf(page));

    // The game may still be streaming in, so the scroll runs again until its last link shows.
    const lastLink = paneOf(page).getByRole("link", { name: /^Next/ });
    await expect
      .poll(async () => {
        await paneOf(page).evaluate((pane) =>
          pane.scrollTo(0, pane.scrollHeight)
        );
        const { y, height } = await boxOf(lastLink);
        return y + height;
      })
      .toBeLessThanOrEqual(667);
    expect((await boxOf(lastLink)).y).toBeGreaterThan(barAt.y + barAt.height);
    expect(await boxOf(handle)).toEqual(barAt);

    const grip = barAt.y + barAt.height / 2;
    await page.mouse.move(180, grip);
    await page.mouse.down();
    await page.mouse.move(180, grip - 100, { steps: 5 });
    expect((await boxOf(paneOf(page))).y).toBeCloseTo(sheetAt.y - 100, 0);
    await page.mouse.move(180, grip - 200, { steps: 5 });
    await page.mouse.up();
    await expect
      .poll(async () => (await boxOf(paneOf(page))).y)
      .toBeCloseTo(667 * 0.08, 0);
  });

  test("scrolls the page for a vertical swipe on the 3D box, and turns the box for a sideways one", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Real touches come from Chromium's DevTools protocol"
    );
    // Reduced motion holds the box still, so only the swipe can turn it.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await chooseBoxes(page, "3d");
    await page.goto(gamePath);
    await expect(
      page.getByRole("button", { name: SHOW_FLAT_LABEL, exact: true })
    ).toBeVisible();
    const devTools = await context.newCDPSession(page);
    const canvas = page.locator("[data-box-stage] canvas");
    const box = await boxOf(canvas);
    const start = {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2),
    };

    async function swipe({ x, y }: { x: number; y: number }): Promise<void> {
      const steps = 10;
      await devTools.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [start],
      });
      for (let step = 1; step <= steps; step += 1) {
        await devTools.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            {
              x: start.x + (x * step) / steps,
              y: start.y + (y * step) / steps,
            },
          ],
        });
      }
      await devTools.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }

    const before = await canvas.screenshot();
    await swipe({ x: 100, y: 0 });
    await expect
      .poll(async () => before.equals(await canvas.screenshot()))
      .toBe(false);
    expect(await scrollTopOf(page)).toBe(0);

    await swipe({ x: 0, y: -150 });
    await expect.poll(() => scrollTopOf(page)).toBeGreaterThan(100);
  });
});

test("turns the 3D box for an arrow key without scrolling the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await chooseBoxes(page, "3d");
  await page.goto(gamePath);
  await expect(
    page.getByRole("button", { name: SHOW_FLAT_LABEL, exact: true })
  ).toBeVisible();
  const canvas = page.locator("[data-box-stage] canvas");
  await canvas.focus();
  const before = await scrollTopOf(page);

  for (const key of ["ArrowDown", "ArrowDown", "Home", "ArrowUp"]) {
    await page.keyboard.press(key);
  }
  await page.waitForTimeout(300);
  expect(await scrollTopOf(page)).toBe(before);

  // The page has room to scroll, so a key the box left alone would have moved it.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  // Pressed again until it does, since a browser short of time can drop one press.
  await expect
    .poll(async () => {
      await page.keyboard.press("ArrowDown");
      return scrollTopOf(page);
    })
    .toBeGreaterThan(before);
});

test.describe("while a game opens from its collection", () => {
  for (const viewport of [
    { width: 375, height: 667 },
    { width: 667, height: 375 },
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
  ]) {
    test(`holds the previous and next games' room under the whole of the game's at ${viewport.width} by ${viewport.height} px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await chooseBoxes(page, "2d");
      await holdNavigations(page);
      await page.goto(collectionPath);
      const entry = viewOf(page).getByRole("link", {
        name: "CATAN",
        exact: true,
      });
      await waitForHydratedEffects(entry);
      await entry.click();
      await expect(
        paneOf(page).locator(":scope > [aria-hidden='true']")
      ).toHaveCount(3);

      // Again until it is laid out: the router's own skeleton takes the place of the first one,
      // and a pane measured as it goes has no size.
      await expect(async () => {
        const { gameBottom, pagerTop } = await paneOf(page).evaluate((pane) => {
          const [, game, pager] = pane.querySelectorAll(
            ":scope > [aria-hidden='true']"
          );
          return {
            gameBottom: Math.max(
              ...[...(game?.querySelectorAll("*") ?? [])].map(
                (part) => part.getBoundingClientRect().bottom
              )
            ),
            pagerTop: pager?.getBoundingClientRect().top,
          };
        });
        expect(gameBottom).toBeGreaterThan(0);
        expect(pagerTop).toBeGreaterThanOrEqual(gameBottom);
      }).toPass({ timeout: 5000 });
    });
  }
});

test.describe("the offer to install the app", () => {
  for (const viewport of [
    { width: 375, height: 667 },
    { width: 667, height: 375 },
    { width: 1280, height: 800 },
  ]) {
    test(`arrives at ${viewport.width} by ${viewport.height} px without moving the page, at its top or its end`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(routes.home());
      await waitForHydratedEffects(
        page.getByRole("textbox", { name: "BoardGameGeek username" })
      );

      for (const isAtEnd of [false, true]) {
        await page.evaluate((shouldScroll) => {
          window.scrollTo({
            top: shouldScroll ? document.documentElement.scrollHeight : 0,
            behavior: "instant",
          });
        }, isAtEnd);
        const before = await placesOf(page);
        await offerInstall(page);
        // Time for anything the offer sets off to move what stands above it.
        await page.waitForTimeout(300);
        expect(await placesOf(page)).toEqual(before);
        await page.getByRole("button", { name: "Not now" }).click();
        await expect(installOfferOf(page)).toHaveCount(0);
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await waitForHydratedEffects(
          page.getByRole("textbox", { name: "BoardGameGeek username" })
        );
      }
    });

    test(`stands clear of the window's inset at ${viewport.width} by ${viewport.height} px, and of the footer at the page's end`, async ({
      page,
      context,
      browserName,
    }) => {
      test.skip(
        browserName !== "chromium",
        "A safe area comes from Chromium's DevTools protocol"
      );
      await page.setViewportSize(viewport);
      const devTools = await context.newCDPSession(page);
      await devTools.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { bottom: 34 },
      });
      await page.goto(routes.home());
      await waitForHydratedEffects(
        page.getByRole("textbox", { name: "BoardGameGeek username" })
      );
      await offerInstall(page);

      const offer = await boxOf(installOfferOf(page));
      expect(offer.y + offer.height).toBeLessThanOrEqual(
        viewport.height - 34 - 16
      );

      await page.evaluate(() =>
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: "instant",
        })
      );
      const footer = await boxOf(page.getByRole("contentinfo"));
      expect(footer.y + footer.height).toBeLessThanOrEqual(
        (await boxOf(installOfferOf(page))).y
      );
    });
  }

  test("waits while a game's sheet is open on a phone, and shows once it closes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await chooseBoxes(page, "2d");
    await page.goto(openGamePath);
    await waitForHydratedEffects(
      page.getByRole("button", { name: SHEET_HANDLE_LABEL })
    );
    await offerInstall(page);
    await expect(installOfferOf(page)).toBeHidden();

    await page.keyboard.press("Escape");
    await expect(installOfferOf(page)).toBeVisible();
  });
});
