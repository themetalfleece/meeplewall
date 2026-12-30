import { expect, type Page } from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

/** A wide window too short for a game's title under the header, so opening one scrolls the page. */
const SHORT_WINDOW = { width: 1200, height: 700 };

const COLLECTION = "/u/seed-user";

/** A game whose entry is in that window's view before it opens. */
const GAME = "Azul";

/** Where the visitor has the page: under the header, and not at its very top. */
const PLACE = 20;

function scrollOf(page: Page) {
  return page.evaluate(() => window.scrollY);
}

function openGame(page: Page) {
  return page.locator("[data-game-pane][data-open]");
}

test.describe("the collection's place as a game closes beside it", () => {
  test.use({ viewport: SHORT_WINDOW });

  test.beforeEach(async ({ page }) => {
    await page.goto(COLLECTION);
    const link = page
      .locator("#collection-view")
      .getByRole("link", { name: GAME, exact: true })
      .first();
    await expect(link).toBeVisible();
    // An earlier click opens the game as a page of its own, not beside the collection.
    await waitForHydratedEffects(link);
    await page.evaluate((top) => window.scrollTo(0, top), PLACE);
    await expect(link).toBeInViewport({ ratio: 1 });
    // Dispatched, since a real click may scroll the page first.
    await link.dispatchEvent("click");
    await expect(
      openGame(page).getByRole("heading", { level: 1, name: GAME })
    ).toBeFocused();
    expect(await scrollOf(page)).toBeGreaterThan(PLACE);
  });

  test("leaves one link to BoardGameGeek, the game's, until it closes", async ({
    page,
  }) => {
    const links = page.getByRole("link", { name: "View on BoardGameGeek" });
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute("href", /\/boardgame\//);

    await page.keyboard.press("Escape");

    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute("href", /\/collection\/user\//);
  });

  test("comes back on Escape", async ({ page }) => {
    await page.keyboard.press("Escape");

    await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
    await expect(openGame(page)).toHaveCount(0);
    expect(await scrollOf(page)).toBe(PLACE);
  });

  test("comes back on Back, over the place the browser kept", async ({
    page,
  }) => {
    await page.goBack();

    await expect(page).toHaveURL(new RegExp(`${COLLECTION}$`));
    await expect(openGame(page)).toHaveCount(0);
    // Long enough for the browser to have returned to the place it kept.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 300);
        })
    );
    expect(await scrollOf(page)).toBe(PLACE);
  });

  test("keeps the entry where the visitor scrolled it to with the game open", async ({
    page,
  }) => {
    const topOfEntry = () =>
      page
        .locator("#collection-view [data-entry-id]")
        .filter({ has: page.getByRole("link", { name: GAME, exact: true }) })
        .first()
        .evaluate((element) => element.getBoundingClientRect().top);
    await page.evaluate(() => window.scrollTo(0, 50));
    const top = await topOfEntry();

    await page.keyboard.press("Escape");

    await expect(openGame(page)).toHaveCount(0);
    expect(Math.abs((await topOfEntry()) - top)).toBeLessThanOrEqual(1);
  });
});
