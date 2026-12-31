import { expect, type Page } from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

// A phone's search and filters stay in reach down the whole list, and open in a dialog.

test.use({
  viewport: { width: 390, height: 600 },
  serviceWorkers: "block",
});

const COLLECTION = "/u/seed-user";

function filterOpener(page: Page) {
  return page.getByRole("button", { name: /^Sort and filter/ });
}

async function openCollection(page: Page, address = COLLECTION) {
  await page.goto(address);
  await waitForHydratedEffects(filterOpener(page));
}

test("keeps the search and the filter button at the top to the end of the list", async ({
  page,
}) => {
  await openCollection(page);
  const search = page.getByRole("searchbox", { name: "Search names" });

  await page
    .locator("#collection-view [data-entry-id]")
    .last()
    .scrollIntoViewIfNeeded();

  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(filterOpener(page)).toBeInViewport({ ratio: 1 });
  expect((await search.boundingBox())?.y).toBeLessThan(20);
});

test("shows the games from their start once a search made far down the list narrows them", async ({
  page,
}) => {
  await openCollection(page);
  await page
    .locator("#collection-view [data-entry-id]")
    .last()
    .scrollIntoViewIfNeeded();

  await page.getByRole("searchbox", { name: "Search names" }).fill("catan");

  await expect(
    page.locator("#collection-view [data-entry-id]").first()
  ).toBeInViewport();
});

test("opens the sort and filters in a dialog, and shows the games they leave with focus back on its button", async ({
  page,
}) => {
  await openCollection(page);
  const opener = filterOpener(page);
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Sort and filter" });
  await expect(dialog).toBeInViewport({ ratio: 1 });

  await dialog
    .getByRole("group", { name: "Players", exact: true })
    .getByRole("radio", { name: "4", exact: true })
    .check({ force: true });

  await expect(page).toHaveURL(/players=4/);
  await dialog.getByRole("button", { name: /^Show \d+ games?$/ }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAccessibleName("Sort and filter, 1 set");
});

test("opens the tags over the filters, and comes back to them on Escape", async ({
  page,
}) => {
  await openCollection(page);
  await filterOpener(page).click();
  const filters = page.getByRole("dialog", { name: "Sort and filter" });
  const tagOpener = filters.getByRole("button", { name: "Select tags" });
  await tagOpener.click();
  const tags = page.getByRole("dialog", { name: "Select tags" });
  await tags.getByRole("checkbox").first().check();

  await page.keyboard.press("Escape");

  await expect(tags).toBeHidden();
  await expect(filters).toBeVisible();
  await expect(tagOpener).toBeFocused();
});

test("shows the tags' button again once the dialog closes, however many picked tags stand above it", async ({
  page,
}) => {
  await openCollection(page);
  await filterOpener(page).click();
  const filters = page.getByRole("dialog", { name: "Sort and filter" });
  const tagOpener = filters.getByRole("button", { name: "Select tags" });
  await tagOpener.click();
  const tags = page.getByRole("dialog", { name: "Select tags" });
  const checkboxes = tags.getByRole("checkbox");
  for (let index = 0; index < 12; index += 1) {
    await checkboxes.nth(index).check();
  }

  await tags.getByRole("button", { name: "Done" }).click();

  await expect(tags).toBeHidden();
  await expect(tagOpener).toBeFocused();
  await expect(tagOpener).toBeInViewport({ ratio: 1 });
});

test("puts the filters back beside the games when the window widens with their dialog open", async ({
  page,
}) => {
  await openCollection(page);
  await filterOpener(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The next Tab goes on from the filters, not from the page's top.
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Sort by")).toBeFocused();
  await expect(page.getByLabel("Sort by")).toBeVisible();
  await page.getByLabel("Sort by").selectOption("year");
  await expect(page).toHaveURL(/sort=year/);
});

for (const width of [320, 390]) {
  test(`keeps the update time and its refresh button on one line at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await openCollection(page);
    const line = page.getByText(/^Updated /);
    const refresh = page.getByRole("button", { name: "Refresh from BGG" });

    const lineBox = await line.boundingBox();
    const refreshBox = await refresh.boundingBox();
    if (lineBox === null || refreshBox === null) {
      throw new Error("The line or its button is not on the page");
    }

    expect(lineBox.height).toBeLessThan(30);
    expect(refreshBox.y).toBeLessThan(lineBox.y + lineBox.height);
    expect(lineBox.y).toBeLessThan(refreshBox.y + refreshBox.height);
  });
}
