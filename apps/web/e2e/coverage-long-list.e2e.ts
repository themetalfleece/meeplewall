import { expect, type Locator, type Page } from "@playwright/test";
import { COLLECTION_3D_STORAGE_KEY } from "../src/components/CollectionViews/CollectionViews.constants";
import { routes } from "../src/lib/navigation/route-params";
import { test, waitForHydratedEffects } from "./browser";
import { BIG_COLLECTION_SIZE, BIG_USERNAME } from "./coverage-data";

const VIEWS = ["column", "grid"];

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" });

async function openView({
  page,
  view,
}: {
  page: Page;
  view: string;
}): Promise<void> {
  await page.goto(`${routes.collection(BIG_USERNAME)}?view=${view}`);
  await waitForHydratedEffects(
    page.locator("#collection-view a[href]").first()
  );
}

/** The first game showing under the window's top, and where. */
async function topGame(
  page: Page
): Promise<{ id: string | undefined; top: number }> {
  return page.evaluate(() => {
    const entries = document.querySelectorAll<HTMLElement>(
      "#collection-view li[data-entry-id]:not([data-entry-id] [data-entry-id])"
    );
    for (const entry of entries) {
      const { top, bottom } = entry.getBoundingClientRect();
      if (bottom > 0) {
        return { id: entry.dataset.entryId, top };
      }
    }

    return { id: undefined, top: 0 };
  });
}

for (const view of VIEWS) {
  test(`builds only the games near the window whole in the ${view}, the rest still in the page by name and link`, async ({
    page,
  }) => {
    await openView({ page, view });
    const games = page.locator("#collection-view li[data-entry-id]");
    const isWhole = (entry: Locator) =>
      entry
        .locator("[data-box-slot]")
        .count()
        .then((count) => count === 1);

    await expect(games).toHaveCount(BIG_COLLECTION_SIZE);
    await expect(
      page.locator("#collection-view a[data-game-name]")
    ).toHaveCount(BIG_COLLECTION_SIZE);
    expect(await isWhole(games.first())).toBe(true);
    expect(await isWhole(games.last())).toBe(false);

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    );
    await expect.poll(() => isWhole(games.last())).toBe(true);
    expect(await isWhole(games.first())).toBe(false);
  });

  test(`returns to the same game after a reload deep in the ${view}`, async ({
    page,
  }) => {
    await openView({ page, view });
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight * 0.6)
    );
    await page.waitForFunction(() =>
      JSON.stringify(window.history.state).includes("meeplewallPlace")
    );
    const before = await topGame(page);

    await page.reload();
    await waitForHydratedEffects(
      page.locator("#collection-view a[href]").first()
    );

    await expect.poll(async () => (await topGame(page)).id).toBe(before.id);
    expect(Math.abs((await topGame(page)).top - before.top)).toBeLessThan(3);
  });
}

test("moves the column by what a phone's visitor scrolls up and no more, in 3D, as entries above take their real height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ mode: "3d", by: "visitor" }));
  }, COLLECTION_3D_STORAGE_KEY);
  await openView({ page, view: "column" });
  // At a large text size the longer names outgrow the height guessed for their entries.
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await expect
    .poll(
      () =>
        page
          .locator("main canvas")
          .first()
          .evaluate((canvas) => canvas.getBoundingClientRect().height),
      { timeout: 20_000 }
    )
    .toBeGreaterThan(0);
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight * 0.6)
  );
  await page.waitForTimeout(500);

  const { extraMoves, resized } = await page.evaluate(async () => {
    const STEP_PX = 40;
    const entries = [
      ...document.querySelectorAll<HTMLElement>(
        "#collection-view li[data-entry-id]:not([data-entry-id] [data-entry-id])"
      ),
    ];
    const heights = () =>
      entries.map((entry) => entry.getBoundingClientRect().height);
    const nextFrame = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    const before = heights();
    const moves: number[] = [];
    for (let step = 0; step < 60; step += 1) {
      const entry = entries.find(
        (candidate) => candidate.getBoundingClientRect().top > 200
      );
      const top = entry?.getBoundingClientRect().top ?? 0;
      window.scrollBy({ top: -STEP_PX, behavior: "instant" });
      await nextFrame();
      await nextFrame();
      moves.push((entry?.getBoundingClientRect().top ?? 0) - top - STEP_PX);
    }
    const after = heights();

    return {
      extraMoves: moves.filter((move) => Math.abs(move) > 2),
      resized: after.filter(
        (height, index) => Math.abs(height - (before[index] ?? 0)) > 2
      ).length,
    };
  });

  // Without an entry that took another height there is nothing to hold the page still through.
  expect(resized).toBeGreaterThan(0);
  expect(extraMoves).toEqual([]);
});
