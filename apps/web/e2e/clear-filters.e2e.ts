import { expect } from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

// "Clear filters" stays in sight as the filters scroll, and hides no field a visitor tabs to.

test.use({
  // Short enough for the rail to scroll by itself.
  viewport: { width: 1280, height: 600 },
  serviceWorkers: "block",
});

test("keeps Clear filters pressable at the end of the filters", async ({
  page,
}) => {
  await page.goto("/u/seed-user?players=4");
  const rail = page.getByRole("search", { name: "Shelves, search" });
  const clear = rail.getByRole("link", { name: "Clear filters" });
  await waitForHydratedEffects(clear);

  const opener = rail.getByRole("button", { name: "Select tags" });
  await opener.scrollIntoViewIfNeeded();
  await expect(clear).toBeInViewport({ ratio: 1 });
  await clear.click();

  await expect(page).toHaveURL(/\/u\/seed-user$/);
});

for (const { size, css } of [
  { size: "the default size", css: "html { font-size: 100%; }" },
  { size: "200%", css: "html { font-size: 200% !important; }" },
]) {
  test(`stops every field reached backwards below the pinned line with text at ${size}`, async ({
    page,
  }) => {
    await page.goto("/u/seed-user?players=4");
    await page.addStyleTag({ content: css });
    const rail = page.getByRole("search", { name: "Shelves, search" });
    const clear = rail.getByRole("link", { name: "Clear filters" });
    await waitForHydratedEffects(clear);
    await rail.getByRole("button", { name: "Select tags" }).focus();

    // How far each field's top is below the line's end, down to the search, the last before it.
    const search = rail.getByRole("searchbox");
    const gaps: number[] = [];
    while (!(await search.evaluate((node) => node.matches(":focus")))) {
      await page.keyboard.press("Shift+Tab");
      gaps.push(
        await clear.evaluate((node) => {
          const lineEnd = node.getBoundingClientRect().bottom;
          const field = document.activeElement?.getBoundingClientRect();

          return (field?.top ?? 0) - lineEnd;
        })
      );
    }

    expect(gaps.length).toBeGreaterThan(5);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0);
  });
}

test("fills a picked choice, each with its neighbours' colour apart, and leaves Any plain", async ({
  page,
}) => {
  await page.goto("/u/seed-user?players=4&optimal=3");
  const fill = (group: string) =>
    page
      .getByRole("group", { name: group, exact: true })
      .getByRole("radio", { checked: true })
      .evaluate((node) => getComputedStyle(node).backgroundColor);

  const fills = [
    await fill("Players"),
    await fill("Optimal players"),
    await fill("Rating"),
  ];

  expect(new Set(fills).size).toBe(3);
  const unpicked = page
    .getByRole("group", { name: "Rating", exact: true })
    .getByRole("radio", { checked: false })
    .first();
  await expect(unpicked).toHaveCSS("background-color", fills[2] ?? "");
});
