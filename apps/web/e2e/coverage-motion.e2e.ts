import type { Page } from "@playwright/test";
import { COLLECTION_3D_STORAGE_KEY } from "../src/components/CollectionViews/CollectionViews.constants";
import { SHOW_FLAT_COVERS_LABEL } from "../src/components/CollectionWall/CollectionWall.constants";
import {
  BOX_VIEW_STORAGE_KEY,
  SHOW_FLAT_LABEL,
} from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { routes } from "../src/lib/navigation/route-params";
import { expect as browserExpect, test } from "./browser";
import { openState, PAGE_STATES } from "./coverage-pages";
import { SEED_GAME, SEED_USERNAME } from "./fixtures";

// With reduced motion asked for, nothing turns, drifts or slides by itself: no page keeps an
// animation running, and the 3D box and the 3D column stand still. The box's own swing without the
// setting is the control, so a box that never drew cannot pass as one that stands still.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

// three.js loads and draws its first frame in software, which takes a few seconds.
const expect = browserExpect.configure({ timeout: 20_000 });

const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug });

/** Long enough for the swing, which turns 60 degrees one way in seconds, to show. */
const WATCH_MS = 1500;

async function chooseBoxesIn3d(page: Page): Promise<void> {
  await page.addInitScript(
    (keys) => {
      for (const key of keys) {
        localStorage.setItem(
          key,
          JSON.stringify({ mode: "3d", by: "visitor" })
        );
      }
    },
    [BOX_VIEW_STORAGE_KEY, COLLECTION_3D_STORAGE_KEY]
  );
}

/** Whether what the visitor sees of the first canvas changes over `WATCH_MS` with no input. */
async function moves(page: Page): Promise<boolean> {
  const canvas = page.locator("main canvas").first();
  await expect(canvas).toBeVisible();
  const before = await canvas.screenshot();
  await page.waitForTimeout(WATCH_MS);

  return !before.equals(await canvas.screenshot());
}

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  for (const state of PAGE_STATES) {
    test(`leaves no animation running on ${state.name}`, async ({ page }) => {
      await openState(page, state);

      const running = await page.evaluate(() =>
        document
          .getAnimations()
          .filter((animation) => animation.playState === "running")
          .map((animation) => {
            const { effect } = animation;
            return effect instanceof KeyframeEffect
              ? (effect.target?.outerHTML.slice(0, 100) ?? "no target")
              : "no effect";
          })
      );
      expect(running).toEqual([]);
    });
  }

  test("holds the 3D box still on a game page", async ({ page }) => {
    await chooseBoxesIn3d(page);
    await page.goto(gamePath);
    await expect(
      page.getByRole("button", { name: SHOW_FLAT_LABEL, exact: true })
    ).toBeVisible();

    expect(await moves(page)).toBe(false);
  });

  test("holds a collection's 3D boxes still in the column", async ({
    page,
  }) => {
    await chooseBoxesIn3d(page);
    await page.goto(`${routes.collection(SEED_USERNAME)}?view=column`);
    await expect(
      page.getByRole("button", { name: SHOW_FLAT_COVERS_LABEL, exact: true })
    ).toBeVisible();
    await expect(page.locator("[data-box-drawn]").first()).toBeAttached();

    // Each box builds in turn, so the column changes until the last one shows, then holds still.
    await expect.poll(() => moves(page)).toBe(false);
  });
});

test("swings the 3D box by itself where the setting is off", async ({
  page,
}) => {
  await chooseBoxesIn3d(page);
  await page.goto(gamePath);
  await expect(
    page.getByRole("button", { name: SHOW_FLAT_LABEL, exact: true })
  ).toBeVisible();

  expect(await moves(page)).toBe(true);
});
