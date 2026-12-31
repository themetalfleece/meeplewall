import { expect } from "@playwright/test";
import { routes } from "../src/lib/navigation/route-params";
import { test, waitForHydratedEffects } from "./browser";
import { SEED_USERNAME } from "./fixtures";

// A page opened from another starts at its top, and Back returns to where that one was left.

/** Short, so the home page scrolls with its form in view. */
test.use({ viewport: { width: 390, height: 400 } });

test("opens a collection at its top from a home page scrolled down, and Back returns to that place", async ({
  page,
}) => {
  await page.goto("/");
  const field = page.getByRole("textbox").first();
  await waitForHydratedEffects(field);
  await field.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await field.fill(SEED_USERNAME);
  const place = await page.evaluate(() => window.scrollY);
  expect(place).toBeGreaterThan(50);

  await field.press("Enter");
  await expect(page).toHaveURL(routes.collection(SEED_USERNAME));
  await expect(
    page.locator("#collection-view [data-entry-id]").first()
  ).toBeVisible();

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.goBack();
  await expect(field).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place);
});
