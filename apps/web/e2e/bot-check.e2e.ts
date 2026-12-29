import type { Page } from "@playwright/test";
import { routes } from "../src/lib/navigation/route-params";
import {
  CHALLENGE_BUTTON,
  expect,
  stubTurnstile,
  test,
  waitForHydratedEffects,
} from "./browser";
import { SEED_GAME, SEED_USERNAME, WAITING_GAME_ID } from "./fixtures";

// Where a bot check that needs the visitor's answer shows: right under what asked for it.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

function challengeOf(page: Page) {
  return page.getByRole("region", { name: "Bot check" });
}

for (const { name, viewport } of [
  { name: "a laptop", viewport: { width: 1280, height: 720 } },
  { name: "a phone", viewport: { width: 375, height: 700 } },
  { name: "the narrowest phone", viewport: { width: 320, height: 568 } },
]) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test("shows the check a refresh needs right under the refresh line, without scrolling the page, its button's icon turning", async ({
      page,
      context,
    }) => {
      await stubTurnstile(context, ["challenge"]);
      const sent: string[] = [];
      await page.route(
        (url) => url.pathname === routes.refresh(SEED_USERNAME),
        (route) => {
          sent.push(route.request().url());
          return route.fulfill({ status: 503, json: {} });
        }
      );
      await page.goto(routes.collection(SEED_USERNAME));
      const button = page.getByRole("button", { name: "Refresh from BGG" });
      await waitForHydratedEffects(button);
      const before = await button.boundingBox();
      await button.click();

      const answer = page.getByRole("button", { name: CHALLENGE_BUTTON });
      await expect(answer).toBeInViewport({ ratio: 1 });
      await expect(challengeOf(page)).toBeFocused();
      const busy = page.getByRole("button", { name: "Refreshing from BGG" });
      const asker = await busy.boundingBox();
      const challenge = await challengeOf(page).boundingBox();
      if (asker === null || challenge === null) {
        throw new Error("The button or the challenge is not laid out");
      }
      expect(asker).toEqual(before);
      const gap = challenge.y - (asker.y + asker.height);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(32);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(
        await busy
          .locator("svg")
          .evaluate((icon) => icon.getAnimations().length)
      ).toBe(1);
      expect(sent).toEqual([]);

      await answer.click();
      await expect(challengeOf(page)).toHaveCount(0);
      await expect.poll(() => sent.length).toBe(1);
    });

    test("shows the check a waiting game needs under its status", async ({
      page,
      context,
    }) => {
      await stubTurnstile(context, ["challenge"]);
      await page.goto(`/g/${WAITING_GAME_ID}`);

      await expect(
        page.getByRole("button", { name: CHALLENGE_BUTTON })
      ).toBeInViewport({ ratio: 1 });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth
        )
      ).toBe(true);
      await expect(
        page.getByRole("main").getByRole("region", { name: "Bot check" })
      ).toBeVisible();
    });
  });
}

test.describe("with a game open on a phone", () => {
  test.use({ viewport: { width: 375, height: 700 } });

  test("shows the check above a game open over the collection on a phone", async ({
    page,
    context,
  }) => {
    await stubTurnstile(context, ["challenge"]);
    const gamePath = routes.game({
      bggId: SEED_GAME.bggId,
      name: SEED_GAME.slug,
    });
    await page.goto(`${routes.collection(SEED_USERNAME)}${gamePath}`);
    await expect(page.locator("[data-game-pane][data-open]")).toBeVisible();
    const button = page.getByRole("button", { name: "Refresh from BGG" });
    await waitForHydratedEffects(button);
    await button.click();

    const answer = page.getByRole("button", { name: CHALLENGE_BUTTON });
    await expect(answer).toBeVisible();
    await expect
      .poll(() =>
        answer.evaluate((element) => {
          const { left, top, bottom, width } = element.getBoundingClientRect();
          const middle = left + width / 2;
          return [top + 2, bottom - 2].every(
            (y) => document.elementFromPoint(middle, y) === element
          );
        })
      )
      .toBe(true);
  });
});
