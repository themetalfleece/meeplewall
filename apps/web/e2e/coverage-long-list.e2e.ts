import { expect, type Page } from "@playwright/test";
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
  test(`draws only the games near the window in the ${view}, the rest still in the page`, async ({
    page,
  }) => {
    await openView({ page, view });
    const drawn = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("#collection-view [data-box-slot]")].map(
          (slot) => slot.checkVisibility({ contentVisibilityAuto: true })
        )
      );

    const atTop = await drawn();
    expect(atTop).toHaveLength(BIG_COLLECTION_SIZE);
    expect(atTop.at(0)).toBe(true);
    expect(atTop.at(-1)).toBe(false);

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    );
    await expect.poll(async () => (await drawn()).at(-1)).toBe(true);
    expect((await drawn()).at(0)).toBe(false);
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
