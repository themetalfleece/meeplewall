import { expect, type Page } from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

const COLLECTION = "/u/seed-user";
const TRADING = "Trading";

test.use({
  viewport: { width: 1400, height: 900 },
  serviceWorkers: "block",
});

async function openCollection(page: Page): Promise<void> {
  await page.goto(COLLECTION);
  await waitForHydratedEffects(
    page.locator("#collection-view a[href]").first()
  );
}

test("opens a game from any spot of its card, its expansions' names included, under the pointer cursor", async ({
  page,
}) => {
  await openCollection(page);
  const card = page.locator('[data-entry-id="13"]').first();
  await card.scrollIntoViewIfNeeded();
  const expansion = card.getByText("Catan: Cities & Knights");
  await expect(card.getByRole("link")).toHaveCount(1);

  for (const spot of [card.locator("[data-box-slot]"), expansion]) {
    const box = await spot.boundingBox();
    if (box === null) {
      throw new Error("The spot has no place on the page");
    }
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cursor = await page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      return hit === null ? null : getComputedStyle(hit).cursor;
    }, centre);
    expect(cursor).toBe("pointer");
  }

  await expansion.click({ force: true });

  await expect(page).toHaveURL(/\/g\/13-catan/);
});

test("filters by a tag pressed on the open game, and takes it off by its tag", async ({
  page,
}) => {
  await openCollection(page);
  await page.goto(`${COLLECTION}/g/13-catan`);
  const pane = page.locator("[data-game-pane][data-open]");
  const tag = pane.getByRole("button", { name: TRADING });
  await waitForHydratedEffects(tag);
  // The collection, a part of the page of its own, takes the press.
  await waitForHydratedEffects(
    page.getByRole("button", { name: "Select tags" })
  );

  await tag.click();

  await expect(page).toHaveURL(/\/g\/13-catan\?tag=\d+$/);
  await expect(tag).toHaveAttribute("aria-pressed", "true");
  await expect(tag).toBeFocused();
  await expect(pane.getByRole("heading", { level: 1 })).toHaveText(/CATAN/);

  await page.getByRole("button", { name: `Remove ${TRADING}` }).click();

  await expect(page).toHaveURL(/\/g\/13-catan$/);
  await expect(page.getByRole("button", { name: "Select tags" })).toBeFocused();
});

test("closes the tags dialog on Escape with the game left open, focus back on its button", async ({
  page,
}) => {
  await page.goto(`${COLLECTION}/g/13-catan`);
  const opener = page.getByRole("button", { name: "Select tags" });
  await waitForHydratedEffects(opener);
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Select tags" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("checkbox").first().check();

  await page.keyboard.press("Escape");

  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(page).toHaveURL(/\/g\/13-catan\?tag=\d+$/);
});

test("keeps the tags dialog on screen when a phone is turned upright", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openCollection(page);
  const opener = page.getByRole("button", { name: "Select tags" });
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Select tags" });
  await expect(dialog).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });

  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.getByRole("button", { name: "Done" }).click();
  // The button it opened from is in the phone's closed filters now.
  await expect(
    page.getByRole("button", { name: /^Sort and filter/ })
  ).toBeFocused();
});

test("filters by a category as by a mechanic, and copies the collection's link without it", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chromium grants the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${COLLECTION}/g/13-catan`);
  const pane = page.locator("[data-game-pane][data-open]");
  const category = pane.getByRole("button", { name: "Economic" });
  await waitForHydratedEffects(category);
  await expect(pane.getByRole("button", { name: TRADING })).toBeVisible();

  await category.click();
  await expect(page).toHaveURL(/\?tag=\d+$/);
  await page.getByRole("button", { name: "Copy link" }).click();

  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL(COLLECTION, page.url()).href
  );
});

test("leaves the page before usable on Back with the tags dialog still open", async ({
  page,
}) => {
  await page.goto("/");
  const field = page.getByRole("textbox", { name: /username/i });
  await waitForHydratedEffects(field);
  await field.fill("seed-user");
  await field.press("Enter");
  await expect(page).toHaveURL(COLLECTION);
  const opener = page.getByRole("button", { name: "Select tags" });
  await waitForHydratedEffects(opener);
  await opener.click();
  await expect(page.getByRole("dialog", { name: "Select tags" })).toBeVisible();

  await page.goBack();

  await expect(page).toHaveURL("/");
  // A real press: a modal still open in the hidden page would take it.
  await field.click({ timeout: 5_000 });
  await expect(field).toBeFocused();
});

for (const { screen, isMobile } of [
  { screen: "a computer, in the search field", isMobile: false },
  {
    screen: "a touch screen, on the title, with no keyboard up",
    isMobile: true,
  },
]) {
  test.describe(`on ${screen}`, () => {
    test.use({ isMobile, hasTouch: isMobile });

    test("the tags dialog takes its first focus", async ({
      page,
      browserName,
    }) => {
      test.skip(browserName === "firefox", "Firefox emulates no phone");
      await page.goto(COLLECTION);
      const opener = page.getByRole("button", { name: "Select tags" });
      await waitForHydratedEffects(opener);
      await opener.click();

      const dialog = page.getByRole("dialog", { name: "Select tags" });
      await expect(
        isMobile
          ? dialog.getByRole("heading", { name: "Select tags" })
          : dialog.getByRole("searchbox", { name: "Find a tag" })
      ).toBeFocused();
    });
  });
}
